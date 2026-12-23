import { expect, open, test } from "nsh/test";

test("renders active provider balance, switches to rolling windows, opens popover, refreshes, and obeys settings", async () => {
  const app = await open("./ProviderQuotas.fixture.tsx", {
    width: 640,
    height: 640,
    locale: "zh-CN",
  });

  // 1. Shows DeepSeek balance in bottom status bar
  await app.waitFor("id:provider-quotas-status");
  await app.waitFor("text:¥42.80");

  // 2. Opens popover showing active DeepSeek + other Zhipu Coding Plan windows
  await app.press("id:provider-quotas-status");
  await app.waitFor("id:provider-quotas-panel");
  const panelTexts = app.texts();
  expect(panelTexts).toContain("供应商余额与额度");
  expect(panelTexts).toContain("DeepSeek");
  expect(panelTexts).toContain("Zhipu Coding Plan");
  expect(panelTexts).toContain("5 小时额度");
  expect(panelTexts).toContain("每周额度");

  // 3. Manual refresh triggers refreshQuotas and updates balance
  await app.press("id:provider-quotas-refresh");
  await app.waitFor("text:¥41.20");
  expect(app.texts()).toContain("refreshes:1");

  // 4. Close popover with Escape, toggle provider name on in settings
  await app.keyboard.press("escape");
  await app.press("id:provider-quotas-setting-show-name");
  await app.waitFor("text:DeepSeek ¥41.20");

  // 5. Switch active provider to Zhipu Coding Plan
  await app.press("id:switch-zhipu");
  await app.waitFor("text:Zhipu Coding Plan 5h 38% · 周 12%");

  // 6. Toggle status bar off -> widget disappears immediately
  await app.press("id:provider-quotas-setting-show-bar");
  expect(app.texts()).not.toContain("Zhipu Coding Plan 5h 38% · 周 12%");

  // 7. Toggle status bar back on -> widget reappears
  await app.press("id:provider-quotas-setting-show-bar");
  await app.waitFor("text:Zhipu Coding Plan 5h 38% · 周 12%");
});
