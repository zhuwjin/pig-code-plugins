import { expect, open, test } from "nsh/test";

test("renders A2UI 1.0 surface inline and dispatches button action back to sendMessage", async () => {
  const app = await open("./A2ui.fixture.tsx", {
    width: 640,
    height: 480,
    locale: "zh-CN",
  });

  await app.waitFor("id:a2ui-card-t1");
  expect(app.texts()).toContain("other-skipped-ok");
  expect(app.texts()).toContain("部署确认");
  expect(app.texts()).toContain("准备部署到 Staging");
  expect(app.texts()).toContain("确认部署");

  await app.press("text:确认部署");
  await app.wait(80);

  const texts = app.texts();
  expect(texts.some((line) => line.includes("已发送操作「deploy_confirm」"))).toBe(true);
  expect(texts.some((line) => line.includes("[A2UI Action: deploy_confirm]") && line.includes("\"env\": \"staging\""))).toBe(true);
});
