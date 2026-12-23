import { View, mount, type JSX } from "nsh";
import activate from "../Entry";

let statusRender: (() => JSX.Element | null) | null = null;
let turnRender: ((ctx: { readonly turn: () => {
  readonly id: string;
  readonly status: "done";
  readonly durationMs: number;
  readonly stats: {
    readonly input: number;
    readonly cache_read: number;
    readonly output: number;
    readonly duration_ms: number;
    readonly api_ms: number;
    readonly ttft_ms: number;
    readonly ttft_steps: number;
    readonly api_steps: number;
    readonly tool_ms: number;
    readonly ended_at_ms: number;
  };
} }) => JSX.Element | null) | null = null;
let settingsRender: (() => JSX.Element) | null = null;

activate({
  locale: () => "zh-CN",
  sessionStats: () => ({
    totals: {
      turns: 2,
      steps: 4,
      output: 1200,
      decodeMs: 6000,
      apiMs: 8000,
      toolMs: 500,
      toolExecMs: 400,
      toolWallMs: 400,
      userWaitMs: 0,
      compactMs: 0,
      hookMs: 0,
      reviewMs: 0,
      overheadMs: 100,
      ttftMs: 1200,
      ttftSteps: 4,
    },
    usage: {
      used: 25_000,
      total: 100_000,
      input: 5000,
      cacheRead: 20_000,
      output: 1200,
      steps: 4,
      decodeMs: 6000,
    },
    breakdown: {
      system: 4000,
      tools: 6000,
      messages: 15_000,
    },
  }),
  registerStatusWidget: (w) => {
    statusRender = w.render;
    return () => { statusRender = null; };
  },
  registerTurnFooterWidget: (w) => {
    turnRender = w.render as typeof turnRender;
    return () => { turnRender = null; };
  },
  registerSettingsSection: (s) => {
    settingsRender = s.render;
    return () => { settingsRender = null; };
  },
});

const sampleTurn = () => ({
  id: "t1",
  status: "done" as const,
  durationMs: 3200,
  stats: {
    input: 2000,
    cache_read: 8000,
    output: 600,
    duration_ms: 3200,
    api_ms: 3000,
    ttft_ms: 500,
    ttft_steps: 1,
    api_steps: 1,
    tool_ms: 0,
    ended_at_ms: Date.now(),
  },
});

mount(() => (
  <View class="h-full w-full justify-between gap-4 bg-background p-6">
    <View class="rounded-lg border border-border p-3">
      {settingsRender ? settingsRender() : null}
    </View>
    <View class="flex-row items-center gap-2">
      {turnRender ? turnRender({ turn: sampleTurn }) : null}
    </View>
    <View class="w-full flex-row items-center justify-center">
      {statusRender ? statusRender() : null}
    </View>
  </View>
));
