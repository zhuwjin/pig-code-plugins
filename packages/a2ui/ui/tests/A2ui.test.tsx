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

test("renders all 10 extended native components and drives local autoPlay to completion", async () => {
  const app = await open("./A2ui.extended.fixture.tsx", {
    width: 800,
    height: 1800,
    locale: "zh-CN",
  });

  await app.waitFor("id:a2ui-card-ext1");
  const texts = app.texts();
  expect(texts).toContain("扩展组件总览");
  expect(texts).toContain("帧 0");
  expect(texts).toContain("异常低产 2 天");
  expect(texts).toContain("每日报工条数");
  expect(texts).not.toContain("**每日报工条数**");
  expect(texts).toContain("所有扩展组件均使用原生渲染");
  expect(texts).toContain("演示进度");
  expect(texts).toContain("原生柱状图");
  expect(texts).toContain("原生画布演示");
  expect(texts).toContain("分层流程图");
  expect(texts).toContain("4 节点 · 3 连线");
  expect(texts).toContain("架构关系图");
  expect(texts).toContain("4 节点 · 3 边");
  expect(texts).toContain("语言评分");
  expect(texts).toContain("Rust");
  expect(texts).toContain("main.rs");
  expect(texts).toContain("config.ts");
  expect(texts).toContain("sent:0");

  // Verify no validation/render errors occurred for any extended component
  expect(texts.some((line) => line.includes("渲染失败"))).toBe(false);

  // Switch Flow direction and Graph layout via built-in toolbars cleanly
  await app.press("id:a2ui-ext1:arch_flow:dir:LR");
  await app.press("id:a2ui-ext1:arch_flow:fit");
  await app.press("id:a2ui-ext1:arch_graph:layout:force");
  await app.press("id:a2ui-ext1:arch_graph:fit");

  // Trigger DataTable rowAction locally without sending to chat
  await app.press("id:a2ui-ext1:tbl:row:0");
  await app.waitFor("text:选中行: Rust");
  expect(app.texts()).toContain("sent:0");

  // Verify "Side Panel" button opens the desktop right-panel stage with expanded surface
  await app.press("id:a2ui-expand-ext1");
  await app.waitFor("id:a2ui-stage-panel");
  await app.waitFor("id:a2ui-stage-card-ext1");
  expect(app.texts()).toContain("tab:a2ui-stage");

  // Verify streaming transition (running -> done) swaps loading placeholder for rendered card without remounting
  await app.waitFor("id:a2ui-loading-stream1");
  expect(app.texts()).toContain("流式关系图");
  await app.press("id:finish-stream-btn");
  await app.waitFor("id:a2ui-card-stream1");
  expect(app.texts().some((line) => line.includes("渲染失败"))).toBe(false);

  // Trigger toggleAutoPlay and confirm it ticks through tick() and stops automatically on stopAutoPlay
  await app.press("id:a2ui-ext1:play_btn");
  await app.waitFor("text:播放完成", { timeout: 5000 });
  expect(app.texts()).toContain("100%");
  expect(app.texts()).toContain("sent:0");
});
