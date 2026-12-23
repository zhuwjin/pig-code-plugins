import {
  A2uiSurface,
  A2uiStore,
  BASIC_CATALOG_V1_ID,
  FunctionRegistry,
  type DispatchedActionEnvelope,
  type RendererErrorEnvelope,
} from "a2ui-nsh";
import { Scroll, Text, View, cleanup, computed, effect, openUrl, signal, type JSX } from "nsh";
import { Button, Dialog } from "nsh/base";
import {
  PIG_EXTENDED_CATALOG_ID,
  createExtendedCatalogRegistry,
  createExtendedComponentRegistry,
} from "./extended-catalog";

const PLUGIN_ID = "com.pigcode.ext.a2ui";
const STAGE_TAB_ID = "a2ui-stage";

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
  registerRightPanelTab?(tab: {
    readonly id: string;
    readonly title: string | Record<string, string>;
    readonly icon?: string;
    readonly order?: number;
    readonly render: (ctx: { readonly api: PigUiApi; readonly extensionId: string }) => JSX.Element;
  }): () => void;
  openRightPanelTab?(tabId: string): void;
  invokeBackend?<T = unknown>(pluginId: string, method: string, params?: unknown): Promise<T>;
  setDraft(text: string): void;
  sendMessage?(text: string): boolean;
  showNotice(message: string, kind?: "info" | "success" | "error"): void;
}

interface A2uiToolPayload {
  readonly kind: "pig.a2ui.v1";
  readonly title: string;
  readonly surfaceId: string;
  readonly messages: readonly Record<string, unknown>[];
  readonly handlers?: Readonly<Record<string, string>>;
}

interface LocalActionResult {
  readonly data?: Record<string, unknown>;
  readonly messages?: readonly Record<string, unknown>[];
  readonly notice?: string;
  readonly replyToAgent?: string;
  readonly stopAutoPlay?: boolean;
}

const EN = {
  badge: "A2UI",
  local_badge: "Interactive",
  playing_badge: "Playing · Pause",
  generating: "Generating interactive UI…",
  default_title: "Interactive UI",
  show_json: "JSON",
  hide_json: "Hide",
  open_panel: "Side Panel",
  fullscreen: "Expand",
  close: "Close",
  stage_empty: "Click \"Side Panel\" on any interactive UI card in the conversation to inspect it here.",
  action_sent: "Sent action \"{name}\"",
  action_drafted: "Filled draft with action \"{name}\"",
  action_error: "Action \"{name}\" failed: {error}",
  render_error: "Could not render A2UI surface",
} as const;

const ZH_CN: Record<keyof typeof EN, string> = {
  badge: "A2UI",
  local_badge: "本地交互",
  playing_badge: "播放中 · 暂停",
  generating: "正在生成交互界面…",
  default_title: "交互界面",
  show_json: "JSON",
  hide_json: "收起",
  open_panel: "右侧打开",
  fullscreen: "全屏",
  close: "关闭",
  stage_empty: "点击对话中任意交互卡片右上角的「右侧打开」，即可在此处大屏查看并边聊边改。",
  action_sent: "已发送操作「{name}」",
  action_drafted: "已将操作「{name}」填入输入框",
  action_error: "执行「{name}」失败：{error}",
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

function cloneJson<T>(value: T, fallback: T): T {
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    return fallback;
  }
}

function normalizePointer(path: unknown, fallback = "/"): string {
  if (typeof path !== "string" || !path.trim()) return fallback;
  const trimmed = path.trim();
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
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
      let handlers: Record<string, string> | undefined;
      if (parsed.handlers && typeof parsed.handlers === "object" && !Array.isArray(parsed.handlers)) {
        const clean: Record<string, string> = {};
        for (const [key, val] of Object.entries(parsed.handlers)) {
          if (typeof val === "string" && val.trim()) {
            clean[key] = val;
          }
        }
        if (Object.keys(clean).length > 0) handlers = clean;
      }
      return {
        kind: "pig.a2ui.v1",
        title: typeof parsed.title === "string" && parsed.title.trim() ? parsed.title.trim() : "",
        surfaceId: typeof parsed.surfaceId === "string" && parsed.surfaceId.trim() ? parsed.surfaceId.trim() : "main",
        messages: parsed.messages as readonly Record<string, unknown>[],
        ...(handlers ? { handlers } : {}),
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

interface AutoPlayController {
  readonly isRunning: () => boolean;
  readonly start: (config: {
    readonly action?: string;
    readonly intervalMs?: number;
    readonly runningPath?: string;
    readonly stepsPath?: string;
    readonly indexPath?: string;
    readonly targetPath?: string;
  }) => void;
  readonly stop: (runningPath?: string) => void;
}

function createLocalFunctionRegistry(
  getStore: () => A2uiStore,
  getSurfaceId: () => string,
  getInitialData: () => Record<string, unknown>,
  autoPlay: AutoPlayController,
): FunctionRegistry {
  const fnRegistry = FunctionRegistry.withBasicV1();

  const applyDataUpdate = (path: string, value: unknown) => {
    const store = getStore();
    store.processMessages([
      {
        version: "1.0",
        updateDataModel: {
          surfaceId: getSurfaceId(),
          path,
          value,
        },
      },
    ]);
  };

  const registerBoth = (
    spec: Parameters<FunctionRegistry["register"]>[1],
  ) => {
    fnRegistry.register(BASIC_CATALOG_V1_ID, spec);
    fnRegistry.register(PIG_EXTENDED_CATALOG_ID, spec);
  };

  registerBoth({
    name: "setData",
    returnType: "any",
    allowedCallers: "rendererOrAgent",
    requiresUserActivation: false,
    execute(args) {
      const path = normalizePointer(args.path, "/");
      applyDataUpdate(path, args.value);
      return args.value;
    },
  });

  registerBoth({
    name: "toggle",
    returnType: "boolean",
    allowedCallers: "rendererOrAgent",
    requiresUserActivation: false,
    execute(args, ctx) {
      const path = normalizePointer(args.path, "/");
      const next = !Boolean(ctx.dataContext.get(path));
      applyDataUpdate(path, next);
      return next;
    },
  });

  registerBoth({
    name: "increment",
    returnType: "number",
    allowedCallers: "rendererOrAgent",
    requiresUserActivation: false,
    execute(args, ctx) {
      const path = normalizePointer(args.path, "/");
      const current = Number(ctx.dataContext.get(path) ?? 0);
      const step = typeof args.by === "number" && Number.isFinite(args.by) ? args.by : 1;
      let next = (Number.isFinite(current) ? current : 0) + step;
      if (typeof args.min === "number" && Number.isFinite(args.min)) next = Math.max(args.min, next);
      if (typeof args.max === "number" && Number.isFinite(args.max)) next = Math.min(args.max, next);
      applyDataUpdate(path, next);
      return next;
    },
  });

  registerBoth({
    name: "resetData",
    returnType: "any",
    allowedCallers: "rendererOrAgent",
    requiresUserActivation: false,
    execute() {
      autoPlay.stop();
      const snapshot = cloneJson(getInitialData(), {});
      applyDataUpdate("/", snapshot);
      return snapshot;
    },
  });

  registerBoth({
    name: "stepTo",
    returnType: "number",
    allowedCallers: "rendererOrAgent",
    requiresUserActivation: false,
    execute(args, ctx) {
      const stepsPath = normalizePointer(args.stepsPath, "/steps");
      const indexPath = normalizePointer(args.indexPath, "/stepIndex");
      const targetPath = normalizePointer(args.targetPath, "/current");
      const steps = ctx.dataContext.get(stepsPath);
      if (!Array.isArray(steps) || steps.length === 0) return 0;
      const curIdx = Number(ctx.dataContext.get(indexPath) ?? 0);
      let nextIdx = Number.isFinite(curIdx) ? curIdx : 0;
      if (typeof args.index === "number" && Number.isFinite(args.index)) {
        nextIdx = Math.trunc(args.index);
      } else if (typeof args.delta === "number" && Number.isFinite(args.delta)) {
        nextIdx += Math.trunc(args.delta);
      }
      nextIdx = Math.max(0, Math.min(steps.length - 1, nextIdx));
      const frame = steps[nextIdx];
      const store = getStore();
      const surfaceId = getSurfaceId();
      if (targetPath === "/" && frame && typeof frame === "object" && !Array.isArray(frame)) {
        const root = cloneJson((ctx.dataContext.get("/") as Record<string, unknown>) ?? {}, {});
        Object.assign(root, frame, { [indexPath.slice(1)]: nextIdx });
        store.processMessages([
          { version: "1.0", updateDataModel: { surfaceId, path: "/", value: root } },
        ]);
      } else {
        store.processMessages([
          { version: "1.0", updateDataModel: { surfaceId, path: indexPath, value: nextIdx } },
          { version: "1.0", updateDataModel: { surfaceId, path: targetPath, value: frame } },
        ]);
      }
      return nextIdx;
    },
  });

  registerBoth({
    name: "toggleAutoPlay",
    returnType: "boolean",
    allowedCallers: "rendererOrAgent",
    requiresUserActivation: false,
    execute(args) {
      const runningPath = typeof args.runningPath === "string" ? args.runningPath : "/playing";
      if (autoPlay.isRunning()) {
        autoPlay.stop(runningPath);
        return false;
      }
      autoPlay.start({
        action: typeof args.action === "string" ? args.action : undefined,
        intervalMs: typeof args.intervalMs === "number" ? args.intervalMs : undefined,
        runningPath,
        stepsPath: typeof args.stepsPath === "string" ? args.stepsPath : undefined,
        indexPath: typeof args.indexPath === "string" ? args.indexPath : undefined,
        targetPath: typeof args.targetPath === "string" ? args.targetPath : undefined,
      });
      return true;
    },
  });

  registerBoth({
    name: "setAutoPlay",
    returnType: "boolean",
    allowedCallers: "rendererOrAgent",
    requiresUserActivation: false,
    execute(args) {
      const runningPath = typeof args.runningPath === "string" ? args.runningPath : "/playing";
      if (!Boolean(args.running)) {
        autoPlay.stop(runningPath);
        return false;
      }
      autoPlay.start({
        action: typeof args.action === "string" ? args.action : undefined,
        intervalMs: typeof args.intervalMs === "number" ? args.intervalMs : undefined,
        runningPath,
        stepsPath: typeof args.stepsPath === "string" ? args.stepsPath : undefined,
        indexPath: typeof args.indexPath === "string" ? args.indexPath : undefined,
        targetPath: typeof args.targetPath === "string" ? args.targetPath : undefined,
      });
      return true;
    },
  });

  return fnRegistry;
}

interface StageEntry {
  readonly itemId: string;
  readonly sessionId: string;
  readonly payload: A2uiToolPayload;
  readonly rawOutput: string;
}

function A2uiToolSurface(props: {
  readonly api: PigUiApi;
  readonly itemId: string;
  readonly payload: A2uiToolPayload;
  readonly rawOutput: string;
  readonly expanded?: boolean;
  readonly onExpand?: () => void;
}) {
  const showRaw = signal(false);
  const fullscreenOpen = signal(false);
  const lastAction = signal<string | null>(null);
  const actionError = signal<string | null>(null);
  const renderErrors = signal<string[]>([]);
  const autoPlaying = signal(false);

  let initialDataSnapshot: Record<string, unknown> = {};
  let activeStore!: A2uiStore;
  let timerHandle: ReturnType<typeof setInterval> | null = null;
  let activeRunningPath = "/playing";
  let tickInFlight = false;

  const currentSurfaceId = (): string => {
    const direct = activeStore.getSurface(props.payload.surfaceId);
    if (direct) return direct.surface.id;
    const all = activeStore.surfaces();
    return all.length > 0 ? all[0]!.surface.id : props.payload.surfaceId;
  };

  const currentDataSnapshot = (): Record<string, unknown> => {
    const surface = activeStore.getSurface(currentSurfaceId()) ?? activeStore.surfaces()[0];
    const root = surface?.surface.dataModel.get("/");
    return root && typeof root === "object" && !Array.isArray(root)
      ? cloneJson(root as Record<string, unknown>, {})
      : {};
  };

  const updatePlayingFlag = (path: string, playing: boolean) => {
    if (!activeStore || activeStore.disposed) return;
    try {
      activeStore.processMessages([
        {
          version: "1.0",
          updateDataModel: {
            surfaceId: currentSurfaceId(),
            path: normalizePointer(path, "/playing"),
            value: playing,
          },
        },
      ]);
    } catch {
      // Surface may not be initialized yet.
    }
  };

  const stopAutoPlay = (runningPath?: string) => {
    if (timerHandle !== null) {
      clearInterval(timerHandle);
      timerHandle = null;
    }
    const targetPath = runningPath ?? activeRunningPath;
    if (autoPlaying()) {
      autoPlaying.set(false);
      updatePlayingFlag(targetPath, false);
    }
  };

  const runLocalHandler = async (
    name: string,
    code: string,
    context: Record<string, unknown>,
  ): Promise<boolean> => {
    actionError.set(null);
    try {
      if (!props.api.invokeBackend) {
        throw new Error("Local action backend is unavailable");
      }
      const result = await props.api.invokeBackend<LocalActionResult>(
        PLUGIN_ID,
        "runAction",
        {
          action: name,
          code,
          data: currentDataSnapshot(),
          context,
          initialData: initialDataSnapshot,
        },
      );
      if (activeStore.disposed) return false;
      const surfaceId = currentSurfaceId();
      const updates: Record<string, unknown>[] = [];
      if (result && result.data && typeof result.data === "object" && !Array.isArray(result.data)) {
        updates.push({
          version: "1.0",
          updateDataModel: {
            surfaceId,
            path: "/",
            value: result.data,
          },
        });
      }
      if (result && Array.isArray(result.messages) && result.messages.length > 0) {
        updates.push(...result.messages);
      }
      if (updates.length > 0) {
        activeStore.processMessages(updates);
      }
      if (result?.notice) {
        props.api.showNotice(result.notice, "info");
      }
      if (result?.replyToAgent) {
        const sent = props.api.sendMessage ? props.api.sendMessage(result.replyToAgent) : false;
        if (sent) {
          lastAction.set(name);
          props.api.showNotice(tr(props.api.locale(), "action_sent", { name }), "success");
        } else {
          props.api.setDraft(result.replyToAgent);
          props.api.showNotice(tr(props.api.locale(), "action_drafted", { name }), "info");
        }
      }
      if (
        result?.stopAutoPlay === true
        || result?.data?.done === true
        || result?.data?.playing === false
      ) {
        stopAutoPlay();
      }
      return true;
    } catch (err) {
      stopAutoPlay();
      const msg = err instanceof Error ? err.message : String(err);
      actionError.set(tr(props.api.locale(), "action_error", { name, error: msg }));
      return false;
    }
  };

  const dispatchAction = (
    name: string,
    context: Record<string, unknown>,
    envelope?: DispatchedActionEnvelope,
  ) => {
    const localCode = props.payload.handlers?.[name];
    if (localCode) {
      void runLocalHandler(name, localCode, context);
      return;
    }
    actionError.set(null);
    const effectiveEnvelope: DispatchedActionEnvelope = envelope ?? {
      version: "1.0",
      action: {
        name,
        surfaceId: currentSurfaceId(),
        sourceComponentId: name,
        timestamp: new Date().toISOString(),
        context,
      },
    };
    const message = formatActionReply(props.payload.title, effectiveEnvelope);
    lastAction.set(name);
    const sent = props.api.sendMessage ? props.api.sendMessage(message) : false;
    if (sent) {
      props.api.showNotice(tr(props.api.locale(), "action_sent", { name }), "success");
    } else {
      props.api.setDraft(message);
      props.api.showNotice(tr(props.api.locale(), "action_drafted", { name }), "info");
    }
  };

  const autoPlayController: AutoPlayController = {
    isRunning: () => autoPlaying(),
    stop: stopAutoPlay,
    start: (config) => {
      stopAutoPlay();
      const intervalMs = Math.max(120, Math.min(10_000, Math.trunc(config.intervalMs ?? 500)));
      activeRunningPath = normalizePointer(config.runningPath, "/playing");
      autoPlaying.set(true);
      updatePlayingFlag(activeRunningPath, true);

      const actionName = config.action?.trim();
      const handlerCode = actionName ? props.payload.handlers?.[actionName] : undefined;

      timerHandle = setInterval(() => {
        if (activeStore.disposed || tickInFlight) return;
        if (handlerCode && actionName) {
          tickInFlight = true;
          void runLocalHandler(actionName, handlerCode, { autoPlay: true }).finally(() => {
            tickInFlight = false;
          });
          return;
        }
        if (config.stepsPath) {
          const surface = activeStore.getSurface(currentSurfaceId()) ?? activeStore.surfaces()[0];
          const stepsPath = normalizePointer(config.stepsPath, "/steps");
          const indexPath = normalizePointer(config.indexPath, "/stepIndex");
          const targetPath = normalizePointer(config.targetPath, "/current");
          const steps = surface?.surface.dataModel.get(stepsPath);
          if (!Array.isArray(steps) || steps.length === 0) {
            stopAutoPlay();
            return;
          }
          const curIdx = Number(surface?.surface.dataModel.get(indexPath) ?? 0);
          const nextIdx = (Number.isFinite(curIdx) ? Math.trunc(curIdx) : 0) + 1;
          if (nextIdx >= steps.length) {
            stopAutoPlay();
            return;
          }
          const frame = steps[nextIdx];
          const surfaceId = currentSurfaceId();
          if (targetPath === "/" && frame && typeof frame === "object" && !Array.isArray(frame)) {
            const root = currentDataSnapshot();
            Object.assign(root, frame, { [indexPath.slice(1)]: nextIdx });
            activeStore.processMessages([
              { version: "1.0", updateDataModel: { surfaceId, path: "/", value: root } },
            ]);
          } else {
            activeStore.processMessages([
              { version: "1.0", updateDataModel: { surfaceId, path: indexPath, value: nextIdx } },
              { version: "1.0", updateDataModel: { surfaceId, path: targetPath, value: frame } },
            ]);
          }
          if (nextIdx >= steps.length - 1) {
            stopAutoPlay();
          }
          return;
        }
        stopAutoPlay();
      }, intervalMs);
    },
  };

  const registry = createExtendedComponentRegistry({
    host: props.api.host,
    locale: props.api.locale,
    expanded: props.expanded,
    onCustomAction: (name, context) => dispatchAction(name, context),
    onNotice: (message, kind) => props.api.showNotice(message, kind),
  });

  const functionRegistry = createLocalFunctionRegistry(
    () => activeStore,
    currentSurfaceId,
    () => initialDataSnapshot,
    autoPlayController,
  );

  const store = new A2uiStore({
    registry: createExtendedCatalogRegistry(),
    functionRegistry,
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
      dispatchAction(name, (envelope.action.context ?? {}) as Record<string, unknown>, envelope);
    },
  });
  activeStore = store;

  try {
    store.processMessages(props.payload.messages);
    initialDataSnapshot = currentDataSnapshot();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    renderErrors.set([msg]);
  }

  cleanup(() => {
    stopAutoPlay();
    store.dispose();
  });

  const surface = computed(() => {
    const direct = store.surfaceSignal(props.payload.surfaceId)();
    if (direct) return direct;
    const all = store.surfaces();
    return all.length > 0 ? all[0] : undefined;
  });

  const title = () => props.payload.title || tr(props.api.locale(), "default_title");
  const hasLocalHandlers = () => Boolean(props.payload.handlers && Object.keys(props.payload.handlers).length > 0);
  const isMobile = props.api.host === "mobile";
  const canExpand = !props.expanded && (isMobile || Boolean(props.onExpand));

  return (
    <View
      testID={props.expanded ? `a2ui-stage-card-${props.itemId}` : `a2ui-card-${props.itemId}`}
      class={props.expanded
        ? "min-w-0 w-full gap-3 overflow-hidden rounded-xl border border-border/70 bg-card p-3.5"
        : isMobile
          ? "min-w-0 w-full gap-2.5 overflow-hidden rounded-2xl border border-border bg-card p-3.5"
          : "min-w-0 w-full gap-3 overflow-hidden rounded-xl border border-border bg-card p-4"}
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
          <If when={hasLocalHandlers()}>
            <View class="rounded-full bg-accent px-2 py-0.5">
              <Text class="text-[10px] font-medium text-muted-foreground">
                {tr(props.api.locale(), "local_badge")}
              </Text>
            </View>
          </If>
          <If when={autoPlaying()}>
            <Button
              testID={`a2ui-stop-autoplay-${props.itemId}`}
              class="rounded-full bg-primary/15 px-2 py-0.5 hover:bg-primary/25"
              onPress={() => stopAutoPlay()}
            >
              <Text class="text-[10px] font-medium text-primary">
                {tr(props.api.locale(), "playing_badge")}
              </Text>
            </Button>
          </If>
        </View>
        <View class="shrink-0 flex-row items-center gap-1.5">
          <If when={canExpand}>
            <Button
              testID={`a2ui-expand-${props.itemId}`}
              class="rounded-md border border-border px-2 py-0.5 hover:bg-accent"
              onPress={() => {
                if (isMobile) {
                  fullscreenOpen.set(true);
                } else {
                  props.onExpand?.();
                }
              }}
            >
              <Text class="text-[11px] text-foreground">
                {tr(props.api.locale(), isMobile ? "fullscreen" : "open_panel")}
              </Text>
            </Button>
          </If>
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
      </View>

      {/* Rendered A2UI Surface */}
      <If when={surface()}>
        {(activeSurface) => (
          <A2uiSurface
            store={activeSurface()}
            registry={registry}
            testIdPrefix={props.expanded ? `a2ui-stage-${props.itemId}` : `a2ui-${props.itemId}`}
            class="min-w-0 w-full gap-2"
          />
        )}
      </If>

      {/* Surface or local handler errors if any */}
      <If when={renderErrors().length > 0}>
        <View class="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2">
          <Text class="text-xs text-destructive">
            {`${tr(props.api.locale(), "render_error")}: ${renderErrors()[0]}`}
          </Text>
        </View>
      </If>
      <If when={Boolean(actionError())}>
        <View class="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2">
          <Text class="text-xs text-destructive">
            {actionError() ?? ""}
          </Text>
        </View>
      </If>

      {/* Subtle feedback badge after action sent to chat */}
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

      {/* Mobile fullscreen dialog */}
      <If when={isMobile && !props.expanded && fullscreenOpen()}>
        <Dialog
          testID={`a2ui-fullscreen-dialog-${props.itemId}`}
          open={fullscreenOpen()}
          animation="slide"
          backdropClass="bg-background/95"
          class="h-full w-full bg-background"
          onOpenChange={({ open }) => fullscreenOpen.set(open)}
        >
          <View class="flex-1 bg-background pt-10">
            <View class="flex-row items-center justify-between gap-2 border-b border-border px-4 py-3">
              <Text style={{ numberOfLines: 1 }} class="min-w-0 flex-1 text-sm font-semibold text-foreground">
                {title()}
              </Text>
              <Button
                testID={`a2ui-fullscreen-close-${props.itemId}`}
                class="rounded-md border border-border px-3 py-1"
                onPress={() => fullscreenOpen.set(false)}
              >
                <Text class="text-xs font-medium text-foreground">
                  {tr(props.api.locale(), "close")}
                </Text>
              </Button>
            </View>
            <Scroll class="flex-1 p-3">
              <A2uiToolSurface
                api={props.api}
                itemId={props.itemId}
                payload={props.payload}
                rawOutput={props.rawOutput}
                expanded
              />
            </Scroll>
          </View>
        </Dialog>
      </If>
    </View>
  );
}

function A2uiToolItem(props: {
  readonly api: PigUiApi;
  readonly item: () => UiToolRenderItem;
  readonly onReady?: (entry: StageEntry) => void;
  readonly onOpenStage?: (entry: StageEntry) => void;
}) {
  const isLoading = computed(() => {
    const status = props.item().status;
    return status === "input" || status === "running";
  });

  const loadingTitle = computed(
    () => parsePartialTitle(props.item().detail) || tr(props.api.locale(), "generating"),
  );

  const readyState = computed<StageEntry | null>(() => {
    const current = props.item();
    if (current.status === "input" || current.status === "running" || current.status === "error") {
      return null;
    }
    const payload = parseA2uiOutput(current.output);
    if (!payload) return null;
    return {
      itemId: current.id,
      sessionId: props.api.currentSession()?.id ?? "",
      payload,
      rawOutput: current.output,
    };
  });

  effect(() => {
    const state = readyState();
    if (state) props.onReady?.(state);
  });

  const errorText = computed(() => {
    const current = props.item();
    if (current.status !== "error") return "";
    const raw = current.output.trim();
    return raw || tr(props.api.locale(), "render_error");
  });

  return (
    <View class="w-full">
      <If when={isLoading()}>
        <View
          testID={`a2ui-loading-${props.item().id}`}
          class="w-full gap-2 rounded-xl border border-border bg-card p-3.5"
        >
          <View class="flex-row items-center gap-2">
            <View class="rounded-full bg-primary/10 px-2 py-0.5">
              <Text class="text-[10px] font-medium text-primary">
                {tr(props.api.locale(), "badge")}
              </Text>
            </View>
            <Text class="text-xs font-medium text-muted-foreground animate-pulse">
              {loadingTitle()}
            </Text>
          </View>
        </View>
      </If>
      <If when={readyState()}>
        {(state) => (
          <A2uiToolSurface
            api={props.api}
            itemId={state().itemId}
            payload={state().payload}
            rawOutput={state().rawOutput}
            onExpand={
              props.onOpenStage
                ? () => props.onOpenStage?.(state())
                : undefined
            }
          />
        )}
      </If>
      <If when={Boolean(errorText())}>
        <View class="w-full rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5">
          <Text class="text-xs text-destructive">{errorText()}</Text>
        </View>
      </If>
    </View>
  );
}

export default function activate(api: PigUiApi) {
  const stageEntries = signal<StageEntry[]>([]);
  const pinnedItemId = signal<string | null>(null);

  const registerStageEntry = (entry: StageEntry) => {
    stageEntries.update((prev) => {
      const idx = prev.findIndex((x) => x.itemId === entry.itemId);
      if (idx >= 0) {
        const existing = prev[idx]!;
        if (existing.rawOutput === entry.rawOutput && existing.sessionId === entry.sessionId) {
          return prev;
        }
        const next = [...prev];
        next[idx] = entry;
        return next;
      }
      const trimmed = prev.length >= 24 ? prev.slice(prev.length - 23) : prev;
      return [...trimmed, entry];
    });
  };

  const openInStage = (entry: StageEntry) => {
    registerStageEntry(entry);
    pinnedItemId.set(entry.itemId);
    api.openRightPanelTab?.(STAGE_TAB_ID);
  };

  const disposeTab =
    api.host === "desktop" && api.registerRightPanelTab
      ? api.registerRightPanelTab({
          id: STAGE_TAB_ID,
          title: { "zh-CN": "交互画布", en: "Interactive UI" },
          icon: "layers",
          order: 25,
          render: ({ api: tabApi }) => {
            const sessionEntries = computed(() => {
              const sid = tabApi.currentSession()?.id ?? "";
              const all = stageEntries();
              if (!sid) return all;
              const matching = all.filter((e) => !e.sessionId || e.sessionId === sid);
              return matching.length > 0 ? matching : all;
            });

            const activeEntry = computed<StageEntry | null>(() => {
              const list = sessionEntries();
              if (list.length === 0) return null;
              const pinned = pinnedItemId();
              if (pinned) {
                const found = list.find((e) => e.itemId === pinned);
                if (found) return found;
              }
              return list[list.length - 1] ?? null;
            });

            return (
              <View testID="a2ui-stage-panel" class="min-h-0 flex-1 bg-background">
                <If when={sessionEntries().length > 1}>
                  <View class="flex-row flex-wrap items-center gap-1.5 border-b border-border/60 px-3 py-2">
                    <Each of={sessionEntries()} key={(e) => e.itemId}>
                      {(entry) => {
                        const isActive = () => activeEntry()?.itemId === entry().itemId;
                        const label = () =>
                          entry().payload.title || tr(tabApi.locale(), "default_title");
                        return (
                          <Button
                            testID={`a2ui-stage-switch-${entry().itemId}`}
                            onPress={() => pinnedItemId.set(entry().itemId)}
                            class={
                              isActive()
                                ? "rounded-md bg-primary px-2 py-1"
                                : "rounded-md border border-border/60 bg-card px-2 py-1 hover:bg-accent"
                            }
                          >
                            <Text
                              style={{ numberOfLines: 1 }}
                              class={
                                isActive()
                                  ? "max-w-[180px] text-[11px] font-medium text-primary-foreground"
                                  : "max-w-[180px] text-[11px] text-muted-foreground"
                              }
                            >
                              {label()}
                            </Text>
                          </Button>
                        );
                      }}
                    </Each>
                  </View>
                </If>

                <If when={!activeEntry()}>
                  <View class="flex-1 items-center justify-center p-6">
                    <Text class="text-center text-xs text-muted-foreground">
                      {tr(tabApi.locale(), "stage_empty")}
                    </Text>
                  </View>
                </If>

                <If when={activeEntry()}>
                  <Scroll class="min-h-0 flex-1 p-3">
                    <Each of={activeEntry() ? [activeEntry()!] : []} key={(e) => `${e.itemId}:${e.rawOutput.length}`}>
                      {(entry) => (
                        <A2uiToolSurface
                          api={tabApi}
                          itemId={entry().itemId}
                          payload={entry().payload}
                          rawOutput={entry().rawOutput}
                          expanded
                        />
                      )}
                    </Each>
                  </Scroll>
                </If>
              </View>
            );
          },
        })
      : undefined;

  const disposeTool = api.registerToolRenderer({
    id: "a2ui-render-ui",
    tools: ["RenderUi", "CallTool"],
    priority: 10,
    render: ({ item }) => {
      const current = item();
      if (!isRenderUiItem(current)) {
        return null;
      }
      if (current.status === "error") {
        return null;
      }
      if (
        current.status !== "input"
        && current.status !== "running"
        && !parseA2uiOutput(current.output)
      ) {
        return null;
      }
      return (
        <A2uiToolItem
          api={api}
          item={item}
          onReady={registerStageEntry}
          onOpenStage={api.host === "desktop" && api.openRightPanelTab ? openInStage : undefined}
        />
      );
    },
  });

  return () => {
    disposeTool();
    disposeTab?.();
  };
}
