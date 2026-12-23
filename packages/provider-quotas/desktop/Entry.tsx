import { Canvas, Path2D, Text, View, computed, effect, signal, token, type JSX } from "nsh";
import { Button, Popover } from "nsh/base";

const PLUGIN_ID = "com.pigcode.ext.provider-quotas";
const AUTO_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

interface UiExtensionActiveProvider {
  readonly id: string;
  readonly name: string;
  readonly baseUrl: string;
  readonly billingMode: "api" | "plan" | "free";
  readonly planName?: string | null;
  readonly modelId: string | null;
}

interface UiSessionStatsSnapshot {
  readonly totals: {
    readonly turns: number;
  };
}

interface PigUiApi {
  readonly locale: () => string;
  readonly activeProvider?: () => UiExtensionActiveProvider | null;
  readonly sessionStats: () => UiSessionStatsSnapshot;
  invokeBackend<T = unknown>(pluginId: string, method: string, params?: unknown): Promise<T>;
  registerStatusWidget(widget: {
    readonly id: string;
    readonly order?: number;
    readonly render: () => JSX.Element | null;
  }): () => void;
}

export interface QuotaWindowSnapshot {
  readonly label: string;
  readonly used_percent: number;
  readonly remaining?: number | null;
  readonly limit?: number | null;
  readonly reset_at?: string | null;
}

export interface ProviderQuotaSnapshot {
  readonly provider: string;
  readonly source: string;
  readonly plan_name?: string | null;
  readonly balance_text?: string | null;
  readonly windows: readonly QuotaWindowSnapshot[];
  readonly updated_at_ms: number;
}

export interface ProviderQuotaEntry {
  readonly providerId: string;
  readonly providerName: string;
  readonly billingMode: "api" | "plan" | "free";
  readonly planName?: string | null;
  readonly adapter: string | null;
  readonly supported: boolean;
  readonly snapshot: ProviderQuotaSnapshot | null;
  readonly fetchedAtMs: number;
  readonly error: string | null;
}

interface QuotaQueryResponse {
  readonly providers: readonly ProviderQuotaEntry[];
  readonly updatedAtMs: number;
}

const EN = {
  title: "Provider Quotas",
  pill_fallback: "Quotas",
  refresh: "Refresh",
  refreshing: "Refreshing…",
  just_now: "Updated just now",
  mins_ago: "Updated {mins}m ago",
  active_badge: "Active",
  other_providers: "Other providers",
  no_data: "No quota data yet",
  unsupported: "Live quota API is not available for this provider.",
  remaining: "{remaining} / {limit} left",
  reset_in_hm: "Resets in {h}h {m}m",
  reset_in_m: "Resets in {m}m",
  reset_in_d: "Resets in {d}d {h}h",
  reset_at: "Resets {time}",
  win_5h: "5h window",
  win_7d: "Weekly",
  win_mcp: "MCP quota",
  win_credits: "Account credits",
  win_key: "Key limit",
  win_quota: "Quota",
  short_5h: "5h",
  short_7d: "7d",
} as const;

type CopyKey = keyof typeof EN;

const ZH_CN: Record<CopyKey, string> = {
  title: "供应商余额与额度",
  pill_fallback: "额度",
  refresh: "刷新",
  refreshing: "刷新中…",
  just_now: "刚刚更新",
  mins_ago: "{mins} 分钟前更新",
  active_badge: "当前",
  other_providers: "其他已配置供应商",
  no_data: "暂无额度数据",
  unsupported: "当前供应商暂不支持实时余额/额度查询。",
  remaining: "剩余 {remaining} / {limit}",
  reset_in_hm: "{h}小时{m}分后重置",
  reset_in_m: "{m}分钟后重置",
  reset_in_d: "{d}天{h}小时后重置",
  reset_at: "重置于 {time}",
  win_5h: "5 小时额度",
  win_7d: "每周额度",
  win_mcp: "MCP 额度",
  win_credits: "账户余额额度",
  win_key: "Key 限额",
  win_quota: "总额度",
  short_5h: "5h",
  short_7d: "周",
};

function copy(locale: string, key: CopyKey, vars?: Record<string, string | number>): string {
  const isZh = locale.toLowerCase().startsWith("zh");
  let template = isZh ? ZH_CN[key] : EN[key];
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      template = template.replaceAll(`{${k}}`, String(v));
    }
  }
  return template;
}

function formatCompactCount(value: number): string {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(Math.round(value));
}

function localizeWindowLabel(locale: string, raw: string, short = false): string {
  const lower = raw.trim().toLowerCase();
  if (lower === "5h") return short ? copy(locale, "short_5h") : copy(locale, "win_5h");
  if (lower === "7d" || lower === "weekly" || lower === "1w") {
    return short ? copy(locale, "short_7d") : copy(locale, "win_7d");
  }
  if (lower === "credits") return copy(locale, "win_credits");
  if (lower === "key limit") return copy(locale, "win_key");
  if (lower === "quota") return copy(locale, "win_quota");
  if (lower.startsWith("mcp")) return short ? "MCP" : copy(locale, "win_mcp");
  return raw;
}

function formatResetTime(locale: string, resetAt: string | null | undefined, nowMs: number): string | null {
  if (!resetAt) return null;
  const targetMs = Date.parse(resetAt);
  if (!Number.isFinite(targetMs)) {
    return copy(locale, "reset_at", { time: resetAt });
  }
  const diffMs = targetMs - nowMs;
  if (diffMs <= 60_000) {
    return copy(locale, "reset_in_m", { m: 1 });
  }
  const totalMins = Math.ceil(diffMs / 60_000);
  if (totalMins < 60) {
    return copy(locale, "reset_in_m", { m: totalMins });
  }
  const totalHours = Math.floor(totalMins / 60);
  const remMins = totalMins % 60;
  if (totalHours < 24) {
    return copy(locale, "reset_in_hm", { h: totalHours, m: remMins });
  }
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return copy(locale, "reset_in_d", { d: days, h: remHours });
}

function formatUpdatedAt(locale: string, ts: number): string {
  if (!ts) return "";
  const mins = Math.floor((Date.now() - ts) / 60_000);
  if (mins <= 0) return copy(locale, "just_now");
  return copy(locale, "mins_ago", { mins });
}

function maxUsedPercent(snapshot: ProviderQuotaSnapshot | null): number {
  if (!snapshot || snapshot.windows.length === 0) return 0;
  let hi = 0;
  for (const w of snapshot.windows) {
    if (w.used_percent > hi) hi = w.used_percent;
  }
  return hi;
}

function toneColor(percent: number): string {
  if (percent >= 92) return String(token("destructive"));
  if (percent >= 75) return String(token("warning" as never) || "") || "#f59e0b";
  return String(token("muted-foreground"));
}

function barColor(percent: number): string {
  if (percent >= 92) return String(token("destructive"));
  if (percent >= 75) return String(token("warning" as never) || "") || "#f59e0b";
  return String(token("primary"));
}

function summarizeEntry(locale: string, entry: ProviderQuotaEntry): string {
  const snap = entry.snapshot;
  if (!snap) return copy(locale, "pill_fallback");
  if (snap.windows.length > 0) {
    const topWindows = snap.windows.slice(0, 2).map((w) => {
      const lbl = localizeWindowLabel(locale, w.label, true);
      return `${lbl} ${Math.round(w.used_percent)}%`;
    });
    if (snap.balance_text) {
      return `${snap.balance_text} · ${topWindows[0]}`;
    }
    return topWindows.join(" · ");
  }
  if (snap.balance_text) return snap.balance_text;
  return copy(locale, "pill_fallback");
}

function QuotaIcon(props: { kind: "wallet" | "refresh"; size?: number; color?: string }) {
  const size = props.size ?? 12;
  return (
    <Canvas
      class="shrink-0"
      style={{ width: size, height: size }}
      draw={(cx, { width, height }) => {
        const stroke = props.color ?? token("muted-foreground");
        cx.clearRect(0, 0, width, height);
        cx.save();
        cx.scale(width / 24, height / 24);
        cx.strokeStyle = stroke;
        cx.lineWidth = 2;
        cx.lineCap = "round";
        cx.lineJoin = "round";
        if (props.kind === "wallet") {
          cx.stroke(new Path2D("M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"));
          cx.stroke(new Path2D("M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"));
        } else {
          cx.stroke(new Path2D("M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"));
          cx.stroke(new Path2D("M21 3v5h-5"));
          cx.stroke(new Path2D("M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"));
          cx.stroke(new Path2D("M8 16H3v5"));
        }
        cx.restore();
      }}
    />
  );
}

function WindowRow(props: { locale: string; win: QuotaWindowSnapshot }) {
  const pct = () => Math.max(0, Math.min(100, Math.round(props.win.used_percent)));
  const resetText = () => formatResetTime(props.locale, props.win.reset_at, Date.now());
  const rightText = () =>
    props.win.remaining != null && props.win.limit != null
      ? `${pct()}% · ${copy(props.locale, "remaining", {
          remaining: formatCompactCount(props.win.remaining),
          limit: formatCompactCount(props.win.limit),
        })}`
      : `${pct()}%`;

  return (
    <View class="gap-1">
      <View class="w-full flex-row items-center justify-between gap-2">
        <Text class="text-xs text-muted-foreground">
          {localizeWindowLabel(props.locale, props.win.label, false)}
        </Text>
        <Text class="font-mono text-xs text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
          {rightText()}
        </Text>
      </View>
      <View class="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <View
          class="h-full rounded-full"
          style={{
            width: `${pct()}%`,
            backgroundColor: barColor(pct()),
          }}
        />
      </View>
      <If when={Boolean(resetText())}>
        <Text class="text-[10px] text-muted-foreground">{resetText()}</Text>
      </If>
    </View>
  );
}

function ProviderQuotaCard(props: {
  locale: string;
  entry: ProviderQuotaEntry;
  isActive: boolean;
}) {
  const snap = () => props.entry.snapshot;
  const badge = () => snap()?.plan_name || props.entry.planName || null;

  return (
    <View class="gap-2 rounded-lg border border-border/70 bg-background/55 p-2.5">
      <View class="w-full flex-row items-center justify-between gap-2">
        <View class="min-w-0 flex-1 flex-row items-center gap-1.5">
          <Text style={{ numberOfLines: 1 }} class="text-xs font-semibold text-foreground">
            {props.entry.providerName}
          </Text>
          <If when={props.isActive}>
            <View class="rounded bg-primary/15 px-1.5 py-0.5">
              <Text class="text-[10px] font-medium" style={{ color: token("primary") }}>
                {copy(props.locale, "active_badge")}
              </Text>
            </View>
          </If>
          <If when={Boolean(badge())}>
            <View class="rounded bg-muted px-1.5 py-0.5">
              <Text class="text-[10px] text-muted-foreground">{badge()}</Text>
            </View>
          </If>
        </View>
        <If when={Boolean(snap()?.balance_text)}>
          <Text
            class="shrink-0 font-mono text-xs font-semibold text-foreground"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {snap()!.balance_text}
          </Text>
        </If>
      </View>

      <If when={Boolean(snap() && snap()!.windows.length > 0)}>
        <View class="gap-2">
          <Each of={snap()?.windows ?? []} key={(w) => w.label}>
            {(win) => <WindowRow locale={props.locale} win={win()} />}
          </Each>
        </View>
      </If>

      <If when={Boolean(props.entry.error)}>
        <Text class="text-[11px] text-destructive">{props.entry.error}</Text>
      </If>
      <If when={!snap() && !props.entry.error}>
        <Text class="text-[11px] text-muted-foreground">
          {props.entry.supported ? copy(props.locale, "no_data") : copy(props.locale, "unsupported")}
        </Text>
      </If>
    </View>
  );
}

function ProviderQuotaStatusWidget(props: { api: PigUiApi }) {
  const open = signal(false);
  const loading = signal(false);
  const entries = signal<readonly ProviderQuotaEntry[]>([]);
  const lastFetchedMs = signal(0);
  const lastError = signal("");

  const locale = () => props.api.locale();
  const active = () => props.api.activeProvider?.() ?? null;

  const activeEntry = computed(() => {
    const current = active();
    const list = entries();
    if (!current) return null;
    return (
      list.find((item) => item.providerId === current.id) ??
      list.find((item) => item.providerName === current.name) ??
      null
    );
  });

  const supportedEntries = computed(() =>
    entries().filter((item) => item.supported || Boolean(item.snapshot)),
  );

  const otherEntries = computed(() => {
    const current = activeEntry();
    return supportedEntries().filter(
      (item) => !current || item.providerId !== current.providerId,
    );
  });

  const shouldRenderPill = computed(() => {
    const act = activeEntry();
    if (act && (act.snapshot || act.supported)) return true;
    return supportedEntries().some((item) => Boolean(item.snapshot));
  });

  const pillLabel = computed(() => {
    const loc = locale();
    const act = activeEntry();
    if (act && act.snapshot) {
      return summarizeEntry(loc, act);
    }
    if (act && act.supported) {
      return loading() ? copy(loc, "refreshing") : copy(loc, "pill_fallback");
    }
    return copy(loc, "pill_fallback");
  });

  const pillAccent = computed(() => {
    const act = activeEntry();
    return toneColor(maxUsedPercent(act?.snapshot ?? null));
  });

  const fetchQuotas = async (force: boolean, providerId?: string | null) => {
    if (loading()) return;
    loading.set(true);
    lastError.set("");
    try {
      const method = force ? "refreshQuotas" : "getQuotas";
      const res = await props.api.invokeBackend<QuotaQueryResponse>(PLUGIN_ID, method, {
        providerId: providerId ?? null,
        force,
        refreshIfStale: true,
      });
      if (res && Array.isArray(res.providers)) {
        entries.set(res.providers);
        lastFetchedMs.set(res.updatedAtMs || Date.now());
      }
    } catch (error) {
      lastError.set(error instanceof Error ? error.message : String(error));
    } finally {
      loading.set(false);
    }
  };

  let lastProviderKey = "";
  let lastTurns = -1;

  effect(() => {
    const providerId = active()?.id ?? "";
    const turns = props.api.sessionStats().totals.turns;
    const providerChanged = providerId !== lastProviderKey;
    const turnsChanged = lastTurns !== -1 && turns !== lastTurns;
    lastProviderKey = providerId;
    lastTurns = turns;

    if (providerChanged) {
      queueMicrotask(() => {
        void fetchQuotas(false, providerId || null);
      });
      return;
    }
    if (turnsChanged && Date.now() - lastFetchedMs() >= AUTO_REFRESH_INTERVAL_MS) {
      queueMicrotask(() => {
        void fetchQuotas(false, providerId || null);
      });
    }
  });

  return (
    <If when={shouldRenderPill()}>
      <Popover
        open={open()}
        onOpenChange={({ open: next }) => {
          open.set(next);
          if (next && Date.now() - lastFetchedMs() >= AUTO_REFRESH_INTERVAL_MS) {
            void fetchQuotas(false, null);
          }
        }}
        placement="top"
        align="center"
        offset={6}
        margin={8}
        popupMacos={{ backdrop: { material: "popover", blending: "behindWindow" } }}
        popupWindows={{ backdrop: { material: "blur" } }}
        popupStyle={{ backdropFilter: "blur(18px)" }}
        popupClass="w-80 overflow-hidden rounded-xl border border-border bg-popover/90 shadow-xl"
        trigger={
          <Button
            testID="provider-quotas-status"
            accessibilityLabel={copy(locale(), "title")}
            selected={open()}
            class="h-5 shrink-0 flex-row items-center gap-1.5 rounded px-1.5 hover:bg-accent selected:bg-accent"
          >
            <QuotaIcon kind="wallet" size={12} color={pillAccent()} />
            <Text
              class="shrink-0 font-mono text-xs"
              style={{ color: pillAccent(), fontVariant: ["tabular-nums"] }}
            >
              {pillLabel()}
            </Text>
          </Button>
        }
      >
        <View testID="provider-quotas-panel" class="gap-2.5 p-3">
          <View class="w-full flex-row items-center justify-between gap-2">
            <View class="flex-row items-center gap-1.5">
              <QuotaIcon kind="wallet" size={15} color={token("primary")} />
              <Text class="text-sm font-medium text-foreground">{copy(locale(), "title")}</Text>
            </View>
            <Button
              testID="provider-quotas-refresh"
              disabled={loading()}
              class="h-6 flex-row items-center gap-1 rounded border border-border bg-card px-2 hover:bg-accent disabled:opacity-50"
              onPress={() => {
                void fetchQuotas(true, null);
              }}
            >
              <QuotaIcon kind="refresh" size={11} color={token("foreground")} />
              <Text class="text-[11px] text-foreground">
                {loading() ? copy(locale(), "refreshing") : copy(locale(), "refresh")}
              </Text>
            </Button>
          </View>

          <If when={Boolean(lastError())}>
            <Text class="text-[11px] text-destructive">{lastError()}</Text>
          </If>

          <If when={Boolean(activeEntry())}>
            <ProviderQuotaCard locale={locale()} entry={activeEntry()!} isActive={true} />
          </If>

          <If when={otherEntries().length > 0}>
            <View class="gap-2">
              <Text class="text-[11px] font-medium text-muted-foreground">
                {copy(locale(), "other_providers")}
              </Text>
              <Each of={otherEntries()} key={(item) => item.providerId}>
                {(item) => (
                  <ProviderQuotaCard locale={locale()} entry={item()} isActive={false} />
                )}
              </Each>
            </View>
          </If>

          <If when={lastFetchedMs() > 0}>
            <Text class="text-[10px] text-muted-foreground">
              {formatUpdatedAt(locale(), lastFetchedMs())}
            </Text>
          </If>
        </View>
      </Popover>
    </If>
  );
}

export default function activate(api: PigUiApi) {
  const disposeStatus = api.registerStatusWidget({
    id: "com.pigcode.ext.provider-quotas:status",
    order: 20,
    render: () => <ProviderQuotaStatusWidget api={api} />,
  });

  return () => {
    disposeStatus();
  };
}
