import { Text, View, mount, signal, type JSX } from "nsh";
import { Button } from "nsh/base";
import activate from "../Entry";

const activeProviderId = signal<"deepseek" | "zhipu">("deepseek");
const refreshCount = signal(0);

const nowMs = Date.now();
const twoHoursLater = new Date(nowMs + 2 * 3600 * 1000 + 15 * 60 * 1000).toISOString();

const mockProviders = (refreshed: number) => [
  {
    providerId: "deepseek",
    providerName: "DeepSeek",
    billingMode: "api" as const,
    planName: null,
    adapter: "deepseek",
    supported: true,
    snapshot: {
      provider: "DeepSeek",
      source: "plugin:com.pigcode.ext.provider-quotas",
      plan_name: null,
      balance_text: refreshed > 0 ? "¥41.20" : "¥42.80",
      windows: [],
      updated_at_ms: nowMs,
    },
    fetchedAtMs: nowMs,
    error: null,
  },
  {
    providerId: "zhipu",
    providerName: "Zhipu Coding Plan",
    billingMode: "plan" as const,
    planName: "Coding Plan Pro",
    adapter: "zhipu",
    supported: true,
    snapshot: {
      provider: "Zhipu Coding Plan",
      source: "plugin:com.pigcode.ext.provider-quotas",
      plan_name: "Coding Plan Pro",
      balance_text: null,
      windows: [
        {
          label: "5h",
          used_percent: 38,
          remaining: 620,
          limit: 1000,
          reset_at: twoHoursLater,
        },
        {
          label: "7d",
          used_percent: 12,
          remaining: null,
          limit: null,
          reset_at: null,
        },
      ],
      updated_at_ms: nowMs,
    },
    fetchedAtMs: nowMs,
    error: null,
  },
];

let statusRender: (() => JSX.Element | null) | null = null;
let settingsRender: (() => JSX.Element) | null = null;

activate({
  locale: () => "zh-CN",
  activeProvider: () =>
    activeProviderId() === "deepseek"
      ? {
          id: "deepseek",
          name: "DeepSeek",
          baseUrl: "https://api.deepseek.com/anthropic",
          billingMode: "api",
          modelId: "deepseek-chat",
        }
      : {
          id: "zhipu",
          name: "Zhipu Coding Plan",
          baseUrl: "https://open.bigmodel.cn/api/coding/paas/v4",
          billingMode: "plan",
          planName: "Coding Plan Pro",
          modelId: "glm-4.7",
        },
  sessionStats: () => ({ totals: { turns: 1 } }),
  invokeBackend: async <T,>(_pluginId: string, method: string): Promise<T> => {
    if (method === "refreshQuotas") {
      refreshCount.update((n) => n + 1);
    }
    return {
      providers: mockProviders(refreshCount()),
      updatedAtMs: Date.now(),
    } as T;
  },
  registerStatusWidget: (widget) => {
    statusRender = widget.render;
    return () => {
      statusRender = null;
    };
  },
  registerSettingsSection: (section) => {
    settingsRender = section.render;
    return () => {
      settingsRender = null;
    };
  },
});

mount(() => (
  <View class="h-full w-full justify-between gap-4 bg-background p-6">
    <View class="gap-3">
      <View class="flex-row items-center gap-2">
        <Button
          testID="switch-zhipu"
          class="rounded border border-border px-2 py-1"
          onPress={() => activeProviderId.set("zhipu")}
        >
          <Text class="text-xs text-foreground">切换智谱</Text>
        </Button>
        <Text testID="refresh-count" class="text-xs text-muted-foreground">
          {`refreshes:${refreshCount()}`}
        </Text>
      </View>
      <View class="rounded-lg border border-border p-3">
        {settingsRender ? settingsRender() : null}
      </View>
    </View>
    <View class="w-full flex-row items-center justify-center">
      {statusRender ? statusRender() : null}
    </View>
  </View>
));
