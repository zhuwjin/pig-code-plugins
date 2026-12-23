import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const mod = require("./backend/index.js");

// 1. Adapter detection
assert.equal(
  mod.detectAdapter({ baseUrl: "https://api.deepseek.com/anthropic", requiresApiKey: true }),
  "deepseek",
);
assert.equal(
  mod.detectAdapter({ baseUrl: "https://openrouter.ai/api/v1", requiresApiKey: true }),
  "openrouter",
);
assert.equal(
  mod.detectAdapter({ baseUrl: "https://api.moonshot.cn/v1", requiresApiKey: true }),
  "moonshot",
);
assert.equal(
  mod.detectAdapter({ baseUrl: "https://api.siliconflow.cn/v1", requiresApiKey: true }),
  "siliconflow",
);
assert.equal(
  mod.detectAdapter({ baseUrl: "https://open.bigmodel.cn/api/coding/paas/v4", requiresApiKey: true }),
  "zhipu",
);
assert.equal(
  mod.detectAdapter({ baseUrl: "https://api.z.ai/api/coding/paas/v4", requiresApiKey: true }),
  "zhipu",
);
assert.equal(
  mod.detectAdapter({ baseUrl: "https://api.kimi.com/coding/v1", requiresApiKey: true }),
  "kimi_code",
);
assert.equal(
  mod.detectAdapter({ baseUrl: "https://opencode.ai/inference/go/openai/v1", requiresApiKey: true }),
  "opencode_go",
);
assert.equal(
  mod.detectAdapter({ baseUrl: "https://opencode.ai/inference/openai/v1", requiresApiKey: true }),
  null,
);
assert.equal(
  mod.detectAdapter({ baseUrl: "https://relay.example.com/v1", requiresApiKey: true }),
  "oneapi",
);
assert.equal(
  mod.detectAdapter({ baseUrl: "https://api.openai.com/v1", requiresApiKey: true }),
  null,
);
assert.equal(
  mod.detectAdapter({ baseUrl: "https://ollama.com/v1", requiresApiKey: true }),
  null,
);

// 2. DeepSeek balance parser
const ds = mod.parseDeepSeekBalance(
  {
    is_available: true,
    balance_infos: [
      { currency: "CNY", total_balance: "42.80", granted_balance: "10.00", topped_up_balance: "32.80" },
    ],
  },
  { id: "deepseek", name: "DeepSeek" },
);
assert.equal(ds.provider, "DeepSeek");
assert.equal(ds.balance_text, "¥42.80");
assert.equal(ds.windows.length, 0);

// 3. OpenRouter key + credits parser
const or = mod.parseOpenRouterQuota(
  { data: { label: "dev", usage: 4.5, limit: 20, limit_remaining: 15.5, is_free_tier: false } },
  { data: { total_credits: 50, total_usage: 12.25 } },
  { id: "openrouter", name: "OpenRouter" },
);
assert.equal(or.balance_text, "$37.75");
assert.equal(or.windows.length, 2);
assert.equal(or.windows[0].label, "Credits");
assert.equal(or.windows[0].used_percent, 24.5);
assert.equal(or.windows[1].label, "Key Limit");
assert.equal(or.windows[1].used_percent, 22.5);

// 4. Moonshot / Kimi API parser
const ms = mod.parseMoonshotBalance(
  { code: 0, data: { available_balance: 86.5, voucher_balance: 10, cash_balance: 76.5 } },
  { id: "moonshot", name: "Moonshot" },
  "api.moonshot.cn",
);
assert.equal(ms.balance_text, "¥86.50");

// 5. SiliconFlow parser
const sf = mod.parseSiliconFlowBalance(
  { status: true, data: { balance: "11.20", chargeBalance: "20.00", totalBalance: "31.20" } },
  { id: "sf", name: "SiliconFlow" },
  "api.siliconflow.cn",
);
assert.equal(sf.balance_text, "¥31.20");

// 6. Zhipu BigModel / Z.ai Coding Plan parser
const zhipu = mod.parseZhipuQuota(
  {
    code: 200,
    data: {
      level: "pro",
      limits: [
        { type: "TOKENS_LIMIT", unit: 3, number: 5, percentage: 38, nextResetTime: 1800000000000 },
        { type: "TOKENS_LIMIT", unit: 6, number: 1, percentage: 12, nextResetTime: 1800500000000 },
        { type: "TIME_LIMIT", unit: 5, number: 1, usage: 1000, currentValue: 250, remaining: 750, percentage: 25 },
      ],
    },
  },
  { id: "zhipu", name: "Zhipu Coding Plan" },
);
assert.equal(zhipu.plan_name, "Coding Plan (pro)");
assert.equal(zhipu.windows.length, 3);
assert.equal(zhipu.windows[0].label, "5h");
assert.equal(zhipu.windows[0].used_percent, 38);
assert.ok(zhipu.windows[0].reset_at.endsWith("Z"));
assert.equal(zhipu.windows[1].label, "7d");
assert.equal(zhipu.windows[1].used_percent, 12);
assert.equal(zhipu.windows[2].label, "MCP (1m)");
assert.equal(zhipu.windows[2].remaining, 750);

// 7. Kimi Code parser
const kimi = mod.parseKimiCodeQuota(
  {
    user: { membership: { level: "LEVEL_PRO" } },
    usage: { limit: "1000", used: "150", remaining: "850", resetTime: "2026-12-30T00:00:00Z" },
    limits: [
      {
        window: { duration: 5, timeUnit: "TIME_UNIT_HOUR" },
        detail: { limit: "200", used: "80", remaining: "120", resetTime: "2026-12-23T18:00:00Z" },
      },
    ],
  },
  { id: "kimi-code", name: "Kimi Code" },
);
assert.equal(kimi.plan_name, "Kimi Code Pro");
assert.equal(kimi.windows.length, 2);
assert.equal(kimi.windows[0].label, "5h");
assert.equal(kimi.windows[0].used_percent, 40);
assert.equal(kimi.windows[0].remaining, 120);
assert.equal(kimi.windows[1].label, "7d");
assert.equal(kimi.windows[1].used_percent, 15);

// 8. OpenCode Go parser
const oc = mod.parseOpenCodeGoQuota(
  {
    usage: {
      rolling: { status: "ok", percent: 30, resetsAt: "2026-11-21T15:00:00.000Z" },
      weekly: { status: "rate-limited", percent: 100, resetsAt: "2026-11-23T00:00:00.000Z" },
      monthly: { status: "ok", percent: 50, resetsAt: "2026-12-01T00:00:00.000Z" },
    },
  },
  { id: "opencode-go", name: "OpenCode Go" },
);
assert.equal(oc.plan_name, "OpenCode Go");
assert.equal(oc.balance_text, null);
assert.equal(oc.windows.length, 3);
assert.equal(oc.windows[0].label, "5h");
assert.equal(oc.windows[0].used_percent, 30);
assert.equal(oc.windows[0].reset_at, "2026-11-21T15:00:00.000Z");
assert.equal(oc.windows[1].label, "7d");
assert.equal(oc.windows[1].used_percent, 100);
assert.equal(oc.windows[2].label, "30d");
assert.equal(oc.windows[2].used_percent, 50);

// 9. OneAPI / NewAPI parser
const oneapi = mod.parseOneApiQuota(
  { hard_limit_usd: 100, access_until: 1800000000 },
  { total_usage: 2450 },
  { id: "relay", name: "My Relay" },
);
assert.equal(oneapi.balance_text, "$75.50");
assert.equal(oneapi.windows.length, 1);
assert.equal(oneapi.windows[0].used_percent, 24.5);

console.log("provider-quotas backend parser tests: ALL PASSED");
