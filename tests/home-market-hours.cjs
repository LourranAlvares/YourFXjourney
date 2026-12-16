"use strict";
const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  { createApp } = require("../server/index.cjs");
(async () => {
  const app = createApp({ env: {} });
  await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
  const b = await chromium.launch({ executablePath: "/usr/bin/chromium" });
  try {
    const p = await b.newPage({
        viewport: { width: 1920, height: 1080 },
        timezoneId: "Europe/London",
        reducedMotion: "reduce",
      }),
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-12-16T15:00Z"));
    await p.route("**/api/status", (r) =>
      r.fulfill({
        json: { authenticated: false, authConfigured: false, services: {} },
      }),
    );
    await p.goto("http://127.0.0.1:" + app.server.address().port);
    await p.waitForSelector(".smc-home");
    const list = p.locator(".home-session-list");
    await list.waitFor({ timeout: 5000 });
    const rows = await list.locator("li small").allInnerTexts();
    assert.deepEqual(rows, ["08:00–16:30", "14:30–21:00", "00:00–02:30\n03:30–06:30"]);
    assert.deepEqual(errors, []);
    console.log("PASS Home market hours in London", rows);
  } finally {
    await b.close();
    app.server.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
