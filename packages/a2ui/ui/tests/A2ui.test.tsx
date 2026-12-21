import { expect, open, test } from "nsh/test";

test("supports local functionCall, sandboxed local handlers, and agent-routed events", async () => {
  const app = await open("./A2ui.fixture.tsx", {
    width: 640,
    height: 480,
    locale: "zh-CN",
  });

  await app.waitFor("id:a2ui-card-t1");
  expect(app.texts()).toContain("other-skipped-ok");
  expect(app.texts()).toContain("本地交互演示");
  expect(app.texts()).toContain("步骤 0");
  expect(app.texts()).toContain("计数: 1");
  expect(app.texts()).toContain("sent:0");

  // 1. Local handler runs via backend sandbox and updates in-place without sending to chat
  await app.press("text:下一步");
  await app.waitFor("text:步骤 1");
  expect(app.texts()).toContain("sent:0");
  expect(app.texts()).toContain("com.pigcode.ext.a2ui:runAction");

  // 2. Built-in local functionCall (increment) updates in-place at 0ms without sending to chat
  await app.press("text:加一");
  await app.waitFor("text:计数: 2");
  expect(app.texts()).toContain("sent:0");

  // 3. Built-in local functionCall (resetData) restores initial snapshot
  await app.press("text:重置");
  await app.waitFor("text:计数: 1");
  await app.waitFor("text:步骤 0");
  expect(app.texts()).toContain("sent:0");

  // 4. Advance once again, then submit non-local action to Agent with updated context
  await app.press("text:下一步");
  await app.waitFor("text:步骤 1");
  await app.press("text:确认部署");
  await app.waitFor("text:sent:1");

  const texts = app.texts();
  expect(texts.some((line) => line.includes("[A2UI Action: deploy_confirm]") && line.includes("\"step\": 1"))).toBe(true);
});
