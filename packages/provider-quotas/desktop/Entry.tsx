import { Canvas, Path2D, Storage, Text, View, computed, effect, signal, token, type JSX } from "nsh";
import { Button, Popover, Switch } from "nsh/base";

const PLUGIN_ID = "com.pigcode.ext.provider-quotas";
const SETTINGS_STORAGE_KEY = "pig.ext.provider-quotas.settings.v1";

type AutoRefreshMinutes = 0 | 5 | 15 | 30;

interface ProviderQuotaSettings {
  readonly showStatusBar: boolean;
  readonly showProviderName: boolean;
  readonly showFallbackPill: boolean;
  readonly autoRefreshMinutes: AutoRefreshMinutes;
}

const DEFAULT_SETTINGS: ProviderQuotaSettings = {
  showStatusBar: true,
  showProviderName: false,
  showFallbackPill: true,
  autoRefreshMinutes: 5,
};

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
  registerSettingsSection?(section: {
    readonly id: string;
    readonly target: "appearance" | "plugins";
    readonly title: string | Record<string, string>;
    readonly description?: string | Record<string, string>;
    readonly order?: number;
    readonly render: () => JSX.Element;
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
  win_30d: "Monthly",
  win_mcp: "MCP quota",
  win_credits: "Account credits",
  win_key: "Key limit",
  win_quota: "Quota",
  short_5h: "5h",
  short_7d: "7d",
  short_30d: "mo",
  setting_show_bar: "Show in bottom status bar",
  setting_show_bar_desc: "Display active provider balance or rolling window usage below the composer",
  setting_show_name: "Show provider name in status bar",
  setting_show_name_desc: "Prefix the compact reading with the provider name (e.g. DeepSeek ¥42.80)",
  setting_show_fallback: "Keep Quotas entry for unsupported providers",
  setting_show_fallback_desc: "Still show a compact button when other configured providers have quota data",
  setting_refresh_interval: "Auto-refresh interval",
  setting_refresh_desc: "How often to refresh quotas after completed turns or opening the popover",
  interval_manual: "Manual only",
  interval_5m: "5 min",
  interval_15m: "15 min",
  interval_30m: "30 min",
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
  win_30d: "每月额度",
  win_mcp: "MCP 额度",
  win_credits: "账户余额额度",
  win_key: "Key 限额",
  win_quota: "总额度",
  short_5h: "5h",
  short_7d: "周",
  short_30d: "月",
  setting_show_bar: "在底部状态栏显示",
  setting_show_bar_desc: "在输入框下方显示当前供应商的实时余额或周期额度",
  setting_show_name: "状态栏附带供应商名称",
  setting_show_name_desc: "在余额或额度前显示供应商简称（例如 DeepSeek ¥42.80）",
  setting_show_fallback: "当前供应商不支持时保留「额度」入口",
  setting_show_fallback_desc: "当其他已配置供应商有额度数据时，仍显示快捷入口查看汇总",
  setting_refresh_interval: "自动刷新间隔",
  setting_refresh_desc: "对话回合结束或展开浮层时自动拉取最新额度的最小间隔",
  interval_manual: "仅手动",
  interval_5m: "5 分钟",
  interval_15m: "15 分钟",
  interval_30m: "30 分钟",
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

function normalizeSettings(raw: unknown): ProviderQuotaSettings {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return DEFAULT_SETTINGS;
  const obj = raw as Record<string, unknown>;
  const interval = obj.autoRefreshMinutes;
  const validInterval: AutoRefreshMinutes =
    interval === 0 || interval === 5 || interval === 15 || interval === 30
      ? interval
      : DEFAULT_SETTINGS.autoRefreshMinutes;
  return {
    showStatusBar:
      typeof obj.showStatusBar === "boolean" ? obj.showStatusBar : DEFAULT_SETTINGS.showStatusBar,
    showProviderName:
      typeof obj.showProviderName === "boolean"
        ? obj.showProviderName
        : DEFAULT_SETTINGS.showProviderName,
    showFallbackPill:
      typeof obj.showFallbackPill === "boolean"
        ? obj.showFallbackPill
        : DEFAULT_SETTINGS.showFallbackPill,
    autoRefreshMinutes: validInterval,
  };
}

function createSettingsStore() {
  const state = signal<ProviderQuotaSettings>(DEFAULT_SETTINGS);
  void (async () => {
    try {
      const raw = await Storage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) {
        state.set(normalizeSettings(JSON.parse(raw)));
      }
    } catch {
      // Ignore storage read errors in headless tests or restricted runtimes.
    }
  })();

  const update = (patch: Partial<ProviderQuotaSettings>) => {
    const next: ProviderQuotaSettings = { ...state(), ...patch };
    state.set(next);
    try {
      void Storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next)).catch(() => {});
    } catch {
      // Ignore storage write errors.
    }
  };

  return { state, update };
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
  if (lower === "30d" || lower === "monthly" || lower === "1m" || lower === "1mo") {
    return short ? copy(locale, "short_30d") : copy(locale, "win_30d");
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

function summarizeEntry(
  locale: string,
  entry: ProviderQuotaEntry,
  showProviderName: boolean,
): string {
  const snap = entry.snapshot;
  if (!snap) return copy(locale, "pill_fallback");
  let body = "";
  if (snap.windows.length > 0) {
    const topWindows = snap.windows.slice(0, 2).map((w) => {
      const lbl = localizeWindowLabel(locale, w.label, true);
      return `${lbl} ${Math.round(w.used_percent)}%`;
    });
    body = snap.balance_text ? `${snap.balance_text} · ${topWindows[0]}` : topWindows.join(" · ");
  } else if (snap.balance_text) {
    body = snap.balance_text;
  } else {
    body = copy(locale, "pill_fallback");
  }
  return showProviderName && entry.providerName ? `${entry.providerName} ${body}` : body;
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

function SettingSwitchRow(props: {
  testID: string;
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <View class={`flex-row items-center justify-between gap-3 ${props.disabled ? "opacity-50" : ""}`}>
      <View class="min-w-0 flex-1 gap-0.5">
        <Text class="text-xs font-medium text-foreground">{props.label}</Text>
        <Text class="text-[11px] text-muted-foreground">{props.description}</Text>
      </View>
      <Switch
        testID={props.testID}
        checked={props.checked}
        disabled={props.disabled}
        accessibilityLabel={props.label}
        onChange={({ checked }) => props.onChange(checked)}
        trackClass="h-5 w-9 rounded-full bg-muted p-0.5 transition-colors checked:bg-primary disabled:opacity-40"
        thumbClass="h-4 w-4 rounded-full bg-background shadow-sm transition-transform checked:translate-x-4"
      />
    </View>
  );
}

function ProviderQuotaSettingsPanel(props: {
  api: PigUiApi;
  settings: ReturnType<typeof createSettingsStore>;
}) {
  const locale = () => props.api.locale();
  const cfg = () => props.settings.state();
  const intervals: readonly { value: AutoRefreshMinutes; key: CopyKey }[] = [
    { value: 5, key: "interval_5m" },
    { value: 15, key: "interval_15m" },
    { value: 30, key: "interval_30m" },
    { value: 0, key: "interval_manual" },
  ];

  return (
    <View testID="provider-quotas-settings" class="gap-3">
      <SettingSwitchRow
        testID="provider-quotas-setting-show-bar"
        label={copy(locale(), "setting_show_bar")}
        description={copy(locale(), "setting_show_bar_desc")}
        checked={cfg().showStatusBar}
        onChange={(checked) => props.settings.update({ showStatusBar: checked })}
      />
      <SettingSwitchRow
        testID="provider-quotas-setting-show-name"
        label={copy(locale(), "setting_show_name")}
        description={copy(locale(), "setting_show_name_desc")}
        checked={cfg().showProviderName}
        disabled={!cfg().showStatusBar}
        onChange={(checked) => props.settings.update({ showProviderName: checked })}
      />
      <SettingSwitchRow
        testID="provider-quotas-setting-show-fallback"
        label={copy(locale(), "setting_show_fallback")}
        description={copy(locale(), "setting_show_fallback_desc")}
        checked={cfg().showFallbackPill}
        disabled={!cfg().showStatusBar}
        onChange={(checked) => props.settings.update({ showFallbackPill: checked })}
      />
      <View class="gap-1.5">
        <View class="gap-0.5">
          <Text class="text-xs font-medium text-foreground">
            {copy(locale(), "setting_refresh_interval")}
          </Text>
          <Text class="text-[11px] text-muted-foreground">
            {copy(locale(), "setting_refresh_desc")}
          </Text>
        </View>
        <View class="flex-row flex-wrap items-center gap-1.5">
          <Each of={intervals} key={(item) => String(item.value)}>
            {(item) => {
              const selected = () => cfg().autoRefreshMinutes === item().value;
              return (
                <Button
                  testID={`provider-quotas-interval-${item().value}`}
                  selected={selected()}
                  class="rounded-(--radius) border border-border bg-card px-2.5 py-1 hover:bg-accent selected:border-primary/60 selected:bg-primary/15"
                  onPress={() => props.settings.update({ autoRefreshMinutes: item().value })}
                >
                  <Text
                    class="text-xs text-foreground"
                    style={selected() ? { color: token("primary") } : undefined}
                  >
                    {copy(locale(), item().key)}
                  </Text>
                </Button>
              );
            }}
          </Each>
        </View>
      </View>
    </View>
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

function ProviderQuotaStatusWidget(props: {
  api: PigUiApi;
  settings: ReturnType<typeof createSettingsStore>;
}) {
  const open = signal(false);
  const loading = signal(false);
  const entries = signal<readonly ProviderQuotaEntry[]>([]);
  const lastFetchedMs = signal(0);
  const lastError = signal("");

  const locale = () => props.api.locale();
  const active = () => props.api.activeProvider?.() ?? null;
  const cfg = () => props.settings.state();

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
    const currentCfg = cfg();
    if (!currentCfg.showStatusBar) return false;
    const act = activeEntry();
    if (act && (act.snapshot || act.supported)) return true;
    return currentCfg.showFallbackPill && supportedEntries().some((item) => Boolean(item.snapshot));
  });

  const pillLabel = computed(() => {
    const loc = locale();
    const act = activeEntry();
    if (act && act.snapshot) {
      return summarizeEntry(loc, act, cfg().showProviderName);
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

  const autoIntervalMs = () => {
    const mins = cfg().autoRefreshMinutes;
    return mins > 0 ? mins * 60 * 1000 : 0;
  };

  const fetchQuotas = async (force: boolean, providerId?: string | null) => {
    if (loading()) return;
    loading.set(true);
    lastError.set("");
    try {
      const method = force ? "refreshQuotas" : "getQuotas";
      const res = await props.api.invokeBackend<QuotaQueryResponse>(PLUGIN_ID, method, {
        providerId: providerId ?? null,
        force,
        refreshIfStale: force || cfg().autoRefreshMinutes > 0,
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
    const visible = cfg().showStatusBar;
    const providerId = active()?.id ?? "";
    const turns = props.api.sessionStats().totals.turns;
    const providerChanged = providerId !== lastProviderKey;
    const turnsChanged = lastTurns !== -1 && turns !== lastTurns;
    lastProviderKey = providerId;
    lastTurns = turns;

    if (!visible) return;
    if (providerChanged) {
      queueMicrotask(() => {
        void fetchQuotas(false, providerId || null);
      });
      return;
    }
    const interval = autoIntervalMs();
    if (turnsChanged && interval > 0 && Date.now() - lastFetchedMs() >= interval) {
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
          const interval = autoIntervalMs();
          if (next && interval > 0 && Date.now() - lastFetchedMs() >= interval) {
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
  const settings = createSettingsStore();

  const disposeStatus = api.registerStatusWidget({
    id: "com.pigcode.ext.provider-quotas:status",
    order: 20,
    render: () => <ProviderQuotaStatusWidget api={api} settings={settings} />,
  });

  const disposeSettings = api.registerSettingsSection?.({
    id: "com.pigcode.ext.provider-quotas:settings",
    target: "plugins",
    title: {
      en: "Provider Quotas",
      "zh-CN": "供应商额度显示设置",
    },
    order: 20,
    render: () => <ProviderQuotaSettingsPanel api={api} settings={settings} />,
  });

  return () => {
    disposeStatus();
    disposeSettings?.();
  };
}
