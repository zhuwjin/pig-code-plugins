import {
  A2uiSurface,
  A2uiStore,
  CatalogRegistry,
  createBasicCatalogRegistry,
  type DispatchedActionEnvelope,
  type RendererErrorEnvelope,
} from "a2ui-nsh";
import { Text, View, cleanup, computed, openUrl, signal, type JSX } from "nsh";
import { Button } from "nsh/base";

// Structural subset of `pig/ui-plugin` API 1.0 so this extension compiles standalone.
interface UiToolRenderItem {
  readonly id: string;
  readonly tool: string;
  readonly summary: string;
  readonly detail: string;
  readonly output: string;
  readonly status: "input" | "running" | "done" | "error" | "stopped";
  readonly approvalPending: boolean;
  readonly liveNote?: string | null;
}

interface PigUiApi {
  readonly host: "desktop" | "mobile";
  readonly locale: () => string;
  readonly currentSession: () => { readonly id: string; readonly running: boolean } | null;
  registerToolRenderer(renderer: {
    readonly id: string;
    readonly tools: string | readonly string[];
    readonly priority?: number;
    readonly render: (props: {
      readonly api: PigUiApi;
      readonly extensionId: string;
      readonly item: () => UiToolRenderItem;
    }) => JSX.Element | null;
  }): () => void;
  setDraft(text: string): void;
  sendMessage?(text: string): boolean;
  showNotice(message: string, kind?: "info" | "success" | "error"): void;
}

interface A2uiToolPayload {
  readonly kind: "pig.a2ui.v1";
  readonly title: string;
  readonly surfaceId: string;
  readonly messages: readonly Record<string, unknown>[];
}

const EN = {
  badge: "A2UI",
  generating: "Generating interactive UI…",
  default_title: "Interactive UI",
  show_json: "JSON",
  hide_json: "Hide",
  action_sent: "Sent action \"{name}\"",
  action_drafted: "Filled draft with action \"{name}\"",
  render_error: "Could not render A2UI surface",
} as const;

const ZH_CN: Record<keyof typeof EN, string> = {
  badge: "A2UI",
  generating: "正在生成交互界面…",
  default_title: "交互界面",
  show_json: "JSON",
  hide_json: "收起",
  action_sent: "已发送操作「{name}」",
  action_drafted: "已将操作「{name}」填入输入框",
  render_error: "A2UI 界面渲染失败",
};

function tr(locale: string, key: keyof typeof EN, vars?: Record<string, string>): string {
  const table = locale.toLowerCase().startsWith("zh") ? ZH_CN : EN;
  let text: string = table[key] ?? EN[key];
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replaceAll(`{${k}}`, v);
    }
  }
  return text;
}

function parseA2uiOutput(raw: string): A2uiToolPayload | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(trimmed) as Partial<A2uiToolPayload>;
    if (
      parsed
      && parsed.kind === "pig.a2ui.v1"
      && Array.isArray(parsed.messages)
      && parsed.messages.length > 0
    ) {
      return {
        kind: "pig.a2ui.v1",
        title: typeof parsed.title === "string" && parsed.title.trim() ? parsed.title.trim() : "",
        surfaceId: typeof parsed.surfaceId === "string" && parsed.surfaceId.trim() ? parsed.surfaceId.trim() : "main",
        messages: parsed.messages as readonly Record<string, unknown>[],
      };
    }
  } catch {
    return null;
  }
  return null;
}

function parsePartialTitle(detail: string): string {
  const match = /"title"\s*:\s*"([^"]+)"/.exec(detail);
  return match?.[1]?.trim() ?? "";
}

function isRenderUiItem(current: UiToolRenderItem): boolean {
  if (current.tool === "RenderUi") return true;
  if (current.tool !== "CallTool") return false;
  if (parseA2uiOutput(current.output)) return true;
  const summary = current.summary.trimStart();
  if (summary === "RenderUi" || summary.startsWith("RenderUi ") || summary.startsWith("RenderUi·")) {
    return true;
  }
  return /"name"\s*:\s*"RenderUi"/.test(current.detail);
}

function formatActionReply(title: string, envelope: DispatchedActionEnvelope): string {
  const action = envelope.action;
  const userMessage = (action as { userMessage?: unknown }).userMessage;
  if (typeof userMessage === "string" && userMessage.trim()) {
    return userMessage.trim();
  }
  const summary = {
    ui: title || action.surfaceId,
    action: action.name,
    ...(action.context && Object.keys(action.context).length > 0 ? { context: action.context } : {}),
  };
  return `[A2UI Action: ${action.name}]\n\`\`\`json\n${JSON.stringify(summary, null, 2)}\n\`\`\``;
}

function A2uiToolSurface(props: {
  readonly api: PigUiApi;
  readonly itemId: string;
  readonly payload: A2uiToolPayload;
  readonly rawOutput: string;
}) {
  const showRaw = signal(false);
  const lastAction = signal<string | null>(null);
  const renderErrors = signal<string[]>([]);
  const registry = createBasicCatalogRegistry();

  const store = new A2uiStore({
    registry: CatalogRegistry.withBasicV1(),
    strictMode: false,
    locale: props.api.locale(),
    openUrl: (url: string) => {
      void openUrl(url).catch(() => {});
    },
    onError: (envelope: RendererErrorEnvelope) => {
      const msg = envelope.error?.message || "A2UI validation error";
      renderErrors.update((prev) => (prev.includes(msg) ? prev : [...prev, msg]));
    },
    onAction: (envelope: DispatchedActionEnvelope) => {
      const name = envelope.action.name || "action";
      const message = formatActionReply(props.payload.title, envelope);
      lastAction.set(name);
      const sent = props.api.sendMessage ? props.api.sendMessage(message) : false;
      if (sent) {
        props.api.showNotice(tr(props.api.locale(), "action_sent", { name }), "success");
      } else {
        props.api.setDraft(message);
        props.api.showNotice(tr(props.api.locale(), "action_drafted", { name }), "info");
      }
    },
  });

  try {
    store.processMessages(props.payload.messages);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    renderErrors.set([msg]);
  }

  cleanup(() => {
    store.dispose();
  });

  const surface = computed(() => {
    const direct = store.surfaceSignal(props.payload.surfaceId)();
    if (direct) return direct;
    const all = store.surfaces();
    return all.length > 0 ? all[0] : undefined;
  });

  const title = () => props.payload.title || tr(props.api.locale(), "default_title");
  const isMobile = props.api.host === "mobile";

  return (
    <View
      testID={`a2ui-card-${props.itemId}`}
      class={isMobile
        ? "w-full gap-2.5 rounded-2xl border border-border bg-card p-3.5"
        : "w-full gap-3 rounded-xl border border-border bg-card p-4"}
    >
      {/* Header */}
      <View class="flex-row items-center justify-between gap-2 border-b border-border/60 pb-2">
        <View class="min-w-0 flex-1 flex-row items-center gap-2">
          <Text style={{ numberOfLines: 1 }} class="min-w-0 shrink text-sm font-semibold text-foreground">
            {title()}
          </Text>
          <View class="rounded-full bg-primary/10 px-2 py-0.5">
            <Text class="text-[10px] font-medium text-primary">
              {tr(props.api.locale(), "badge")}
            </Text>
          </View>
        </View>
        <Button
          testID={`a2ui-toggle-raw-${props.itemId}`}
          class="rounded-md border border-border px-2 py-0.5 hover:bg-accent"
          onPress={() => showRaw.update((prev) => !prev)}
        >
          <Text class="text-[11px] text-muted-foreground">
            {tr(props.api.locale(), showRaw() ? "hide_json" : "show_json")}
          </Text>
        </Button>
      </View>

      {/* Rendered A2UI Surface */}
      <If when={surface()}>
        {(activeSurface) => (
          <A2uiSurface
            store={activeSurface()}
            registry={registry}
            testIdPrefix={`a2ui-${props.itemId}`}
            class="w-full gap-2"
          />
        )}
      </If>

      {/* Surface errors if any */}
      <If when={renderErrors().length > 0}>
        <View class="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2">
          <Text class="text-xs text-destructive">
            {`${tr(props.api.locale(), "render_error")}: ${renderErrors()[0]}`}
          </Text>
        </View>
      </If>

      {/* Subtle feedback badge after action */}
      <If when={Boolean(lastAction())}>
        <Text class="text-[11px] text-muted-foreground">
          {tr(props.api.locale(), "action_sent", { name: lastAction() ?? "" })}
        </Text>
      </If>

      {/* Optional collapsible raw JSON payload */}
      <If when={showRaw()}>
        <View class="rounded-lg border border-border bg-muted/40 p-2.5">
          <Text style={{ userSelect: "text" }} class="font-mono text-[11px] leading-4 text-muted-foreground">
            {props.rawOutput.length > 4000 ? `${props.rawOutput.slice(0, 4000)}…` : props.rawOutput}
          </Text>
        </View>
      </If>
    </View>
  );
}

export default function activate(api: PigUiApi) {
  return api.registerToolRenderer({
    id: "a2ui-render-ui",
    tools: ["RenderUi", "CallTool"],
    priority: 10,
    render: ({ item }) => {
      const current = item();
      if (!isRenderUiItem(current)) {
        return null;
      }
      if (current.status === "input" || current.status === "running") {
        const title = parsePartialTitle(current.detail) || tr(api.locale(), "generating");
        return (
          <View
            testID={`a2ui-loading-${current.id}`}
            class="w-full gap-2 rounded-xl border border-border bg-card p-3.5"
          >
            <View class="flex-row items-center gap-2">
              <View class="rounded-full bg-primary/10 px-2 py-0.5">
                <Text class="text-[10px] font-medium text-primary">
                  {tr(api.locale(), "badge")}
                </Text>
              </View>
              <Text class="text-xs font-medium text-muted-foreground animate-pulse">
                {title}
              </Text>
            </View>
          </View>
        );
      }
      if (current.status === "error") {
        return null;
      }
      const payload = parseA2uiOutput(current.output);
      if (!payload) {
        return null;
      }
      return (
        <A2uiToolSurface
          api={api}
          itemId={current.id}
          payload={payload}
          rawOutput={current.output}
        />
      );
    },
  });
}
