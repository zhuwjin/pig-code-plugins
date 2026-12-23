import { expect, open, test } from "nsh/test";

test("renders turn footer and status bar widgets and toggles visibility immediately via settings", async () => {
  const app = await open("./TokenStats.fixture.tsx", {
    width: 640,
    height: 640,
    locale: "zh-CN",
  });

  // Initial: turn footer + all 3 status bar pills visible
  await app.waitFor("id:turn-speed-t1");
  await app.waitFor("id:session-activity");
  await app.waitFor("id:session-usage");
  await app.waitFor("id:context-usage");
  expect(app.texts()).toContain("25%");

  // Toggle context ring off -> hides only context ring
  await app.press("id:token-stats-setting-context");
  expect(app.texts()).not.toContain("25%");
  expect(app.texts().some((t) => t.includes("2 回合 · 4 步"))).toBe(true);

  // Toggle entire bottom status bar off -> hides all status bar items
  await app.press("id:token-stats-setting-status-bar");
  expect(app.texts().some((t) => t.includes("2 回合 · 4 步"))).toBe(false);
  expect(app.texts().some((t) => t.includes("缓存命中 80.0%"))).toBe(false);

  // Toggle per-turn footer off -> hides turn footer stats
  await app.press("id:token-stats-setting-turn-footer");
  expect(app.texts().some((t) => t.includes("10.6K tok"))).toBe(false);

  // Toggle status bar back on -> activity & tokens return (context ring stays off!)
  await app.press("id:token-stats-setting-status-bar");
  await app.waitFor("id:session-activity");
  expect(app.texts()).not.toContain("25%");
});
