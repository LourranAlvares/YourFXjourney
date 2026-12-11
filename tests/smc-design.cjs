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
        viewport: { width: 1536, height: 1024 },
        reducedMotion: "reduce",
      }),
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.clock.setFixedTime(new Date("2026-10-30T09:12:34Z"));
    await p.route("**/api/status", (r) =>
      r.fulfill({
        json: {
          authenticated: true,
          authConfigured: true,
          services: {
            ai: false,
            economicCalendar: true,
            marketConditions: true,
          },
        },
      }),
    );
    await p.route("**/api/economic-calendar?*", (r) =>
      r.fulfill({
        json: {
          events: [
            {
              id: "1",
              currency: "USD",
              name: "Divulgação econômica dos EUA",
              time: "2026-10-30T13:30:00Z",
              impact: "high",
            },
            {
              id: "2",
              currency: "CAD",
              name: "Indicador econômico do Canadá",
              time: "2026-10-31T10:00:00Z",
              impact: "medium",
            },
            {
              id: "3",
              currency: "GBP",
              name: "Próximo evento da libra",
              time: "2026-11-02T09:00:00Z",
              impact: "high",
            },
          ],
        },
      }),
    );
    await p.route("**/api/market-conditions?*", (r) =>
      r.fulfill({
        json: {
          instruments: [
            { symbol: "GBP/USD", volatility: "low", atrPercent: 0.07 },
            { symbol: "EUR/USD", volatility: "moderate", atrPercent: 0.14 },
            { symbol: "XAU/USD", volatility: "high", atrPercent: 0.24 },
          ],
        },
      }),
    );
    const base = "http://127.0.0.1:" + app.server.address().port;
    await p.goto(base);
    await p.waitForSelector(".smc-home");
    await p.evaluate(() => {
      S.currency = "GBP";
      S.balance = 10000;
      S.balanceConfirmed = true;
      S.assistantProfile = {
        ...taProfile(),
        name: "Lourran Alvares",
        instruments: ["GBPUSD", "EURUSD", "XAUUSD"],
      };
      S.trades = Array.from({ length: 48 }, (_, i) =>
        mk({
          id: "s" + i,
          symbol: ["EURUSD", "GBPUSD", "XAUUSD"][i % 3],
          side: i % 2 ? "long" : "short",
          open: `2026-10-${String(1 + Math.floor(i / 2)).padStart(2, "0")}T09:00`,
          close: `2026-10-${String(1 + Math.floor(i / 2)).padStart(2, "0")}T10:00`,
          pnl: i % 3 === 0 ? -70 : 40 + i,
          risk: 50,
        }),
      );
      for (const [i, pnl] of [150, 200, -50].entries()) {
        S.trades.push(mk({
          id: "current-week-" + i,
          symbol: "EURUSD",
          close: `2026-10-${27 + i}T10:00`,
          pnl,
          risk: 50,
        }));
      }
      R();
    });
    await p.waitForSelector(".reference-event");
    await p.evaluate(() => document.fonts.ready);
    const snapshot = await p.evaluate(() => JSON.stringify(S));
    const originalTrades = await p.evaluate(() => {
      const previous = S.trades;
      S.trades = previous.map((trade) => ({ ...trade, behavior: { ...trade.behavior, plan: true } }));
      R();
      return previous;
    });
    for (const width of [320, 390, 768, 1280, 1920]) {
      await p.setViewportSize({ width, height: 900 });
      for (const [route, card] of [["home", '[data-home-card="risk"]'], ["dash", ".panel-adherence"]]) {
        await p.evaluate((route) => taGo(route), route);
        const ring = p.locator(card).locator(".elite-dash-donut");
        assert.equal(await ring.locator("b").innerText(), "100%");
        assert(await ring.evaluate((node) => {
          const graphic = node.querySelector("svg").getBoundingClientRect();
          const number = node.querySelector("b").getBoundingClientRect();
          const legend = node.nextElementSibling.getBoundingClientRect();
          const cx = graphic.x + graphic.width / 2;
          const cy = graphic.y + graphic.height / 2;
          const dx = Math.max(Math.abs(number.left - cx), Math.abs(number.right - cx));
          const dy = Math.max(Math.abs(number.top - cy), Math.abs(number.bottom - cy));
          return Math.hypot(dx, dy) < graphic.width * .35 &&
            Math.abs(number.x + number.width / 2 - cx) < 1 &&
            number.right < legend.left;
        }), `adherence label overlaps on ${route} at ${width}px`);
        if (width === 1280 && route === "home")
          await p.locator(card).screenshot({ path: "/tmp/smc-adherence-ring.png" });
      }
    }
    await p.evaluate((trades) => {
      S.trades = trades;
      taGo("home");
    }, originalTrades);
    assert.match(await p.locator(".workspace-greeting strong").innerText(), /Lourran!/);
    assert.equal(await p.locator(".home-overview-card").count(), 6);
    const market = p.locator('[data-home-card="clock"]');
    assert.equal(await market.locator(".home-session-list li").count(), 3);
    assert.match(await market.locator("li").first().innerText(), /Londres.*Aberta/s);
    assert(await market.locator(".home-session-globe").evaluate(async (img) => {
      await img.decode();
      const globe = img.getBoundingClientRect();
      const hours = img.previousElementSibling.getBoundingClientRect();
      return img.naturalWidth > 0 && globe.height >= 40 && globe.top >= hours.bottom;
    }));
    await p.clock.setFixedTime(new Date("2026-10-30T11:30:00Z"));
    await p.evaluate(() => R());
    assert.match(await market.locator("li").nth(1).innerText(), /Nova York.*Em breve/s);
    await p.clock.setFixedTime(new Date("2026-10-30T09:12:34Z"));
    await p.evaluate(() => R());
    assert.equal(await p.locator(".home-action-grid button").count(), 4);
    assert.match(await p.locator(".home-week-result").innerText(), /6[.,]00R/);
    await p.setViewportSize({ width: 390, height: 844 });
    const winReturn = p.locator(".home-week-metrics > div").filter({ hasText: "Retorno médio dos ganhos" });
    assert.equal(await winReturn.locator("dd").innerText(), "+3,50R");
    assert.match(await winReturn.locator("dd").getAttribute("title"), /2\/2 operações vencedoras/);
    const eventCount = await p.locator(".home-economic-event").count();
    assert(eventCount >= 1 && eventCount <= 3);
    await p.setViewportSize({ width: 1280, height: 720 });
    await p.screenshot({ path: "/tmp/smc-home-1280x720.png" });
    await p.getByRole("button", { name: "Perfil e preferências", exact: true }).click();
    assert(await p.getByLabel("Moeda da conta", { exact: true }).isVisible());
    await p.keyboard.press("Escape");
    await p.getByRole("button", { name: "Ferramentas", exact: true }).click();
    assert(await p.getByLabel("Buscar ferramentas").isVisible());
    await p.keyboard.press("Escape");
    await p.getByRole("button", { name: "Comunidade", exact: true }).click();
    assert(await p.getByRole("heading", { name: "Comunidade SMC Elite" }).isVisible());
    assert.match(await p.locator(".community-workspace").innerText(), /Entre na sua conta/);
    await p.getByRole("button", { name: "Home", exact: true }).click();
    await p.setViewportSize({ width: 1536, height: 1024 });
    await p.getByRole("button", { name: "Preparar Sessão", exact: true }).click();
    assert(await p.getByRole("dialog", { name: "Preparar Sessão" }).isVisible());
    await p.keyboard.press("Escape");
    await p.getByRole("button", { name: "Registrar Trade" }).click();
    assert(await p.locator("#dlg").isVisible());
    await p.keyboard.press("Escape");
    await p.evaluate(() => taGo("home"));
    await p.getByRole("button", { name: "Estado Emocional" }).click();
    assert(await p.locator("#growth-dialog").isVisible());
    await p.keyboard.press("Escape");
    assert.equal(await p.locator(".smc-home-metrics .k").count(), 0);
    assert.equal(await p.locator(".smc-home-chart-grid .card").count(), 0);
    assert.equal(await p.locator("#elite-question").count(), 0);
    assert(await p.evaluate(() => document.fonts.check('16px "SMC Inter"')));
    await p.screenshot({ path: "/tmp/smc-home-desktop.png", fullPage: true });
    await p.evaluate(() => taGo("dash"));
    await p.screenshot({
      path: "/tmp/smc-dashboard-desktop.png",
      fullPage: true,
    });
    const workspaceFrame = () => p.evaluate(() => {
      const bounds = (element) => {
        const rect = element.getBoundingClientRect();
        return [rect.x, rect.y, rect.width, rect.height].map((n) => Math.round(n));
      };
      return {
        geometry: ["header", ".smc-logo", ".workspace-topbar", ".workspace-greeting",
          ".reference-search", ".workspace-profile-trigger"].map((selector) =>
          bounds(document.querySelector(selector))),
        navigation: Array.from(document.querySelectorAll(".workspace-sidebar > button"), (button) => {
          const label = button.querySelector(".elite-nav-label");
          return [label.textContent.trim(), getComputedStyle(label).fontSize, ...bounds(button)];
        }),
      };
    });
    await p.getByRole("button", { name: "Perfil e preferências", exact: true }).click();
    assert(await p.getByLabel("Moeda da conta", { exact: true }).isVisible());
    assert(await p.getByRole("button", { name: "Alternar contraste" }).isVisible());
    await p.keyboard.press("Escape");
    for (const width of [1024, 1280, 1536, 1920, 2560, 3840]) {
      await p.setViewportSize({ width, height: 1100 });
      await p.evaluate(() => taGo("home"));
      const chrome = await workspaceFrame();
      for (const route of [
        "home",
        "dash",
        "trades",
        "plan",
        "analyst",
        "ana",
        "risk",
        "settings",
        "economic",
      ]) {
        await p.evaluate((route) => taGo(route), route);
        assert.deepEqual(await workspaceFrame(), chrome, `workspace shell shifted on ${route} at ${width}px`);
        assert(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
          route + " overflow " + width,
        );
        assert(
          !(await p
            .locator("body")
            .innerText()
            .then((t) => /EliteX|ELITEX/.test(t))),
          route + " old brand",
        );
      }
    }
    await p.setViewportSize({ width: 1280, height: 1000 });
    await p.evaluate(() => {
      taGo("home");
      terminalToggleNav();
    });
    const collapsedChrome = await workspaceFrame();
    assert(await p.locator("body").evaluate((node) => node.classList.contains("terminal-collapsed")));
    await p.locator("#nav").getByRole("button", { name: "Trading Plan", exact: true }).click();
    assert.deepEqual(await workspaceFrame(), collapsedChrome);
    assert.equal(await p.locator('#nav [aria-current="page"]').getAttribute("aria-label"), "Trading Plan");
    await p.evaluate(() => terminalToggleNav());
    await p.evaluate(() => {
      S.trades[0].pnl = 123456789.12;
      taGo("dash");
    });
    assert(
      await p.locator(".primary-metrics .k").evaluateAll((cards) =>
        cards.every((card) => {
          const value = card.querySelector("b"),
            diagram = card.querySelector(".elite-dash-spark,.elite-dash-donut");
          if (!value || !diagram) return true;
          const a = value.getBoundingClientRect(),
            b = diagram.getBoundingClientRect();
          return (
            a.right <= b.left + 1 ||
            b.right <= a.left + 1 ||
            a.bottom <= b.top + 1 ||
            b.bottom <= a.top + 1
          );
        }),
      ),
      "metric diagram overlaps number",
    );

    await p.evaluate((v) => {
      Object.assign(S, JSON.parse(v));
      R();
    }, snapshot);
    for (const width of [320, 360, 390, 430, 600, 760]) {
      await p.setViewportSize({ width, height: 844 });
      await p.evaluate(() => taGo("home"));
      const chrome = await workspaceFrame();
      for (const route of [
        "home",
        "dash",
        "trades",
        "plan",
        "analyst",
        "ana",
        "risk",
        "settings",
        "economic",
        "cal",
        "pat",
        "rev",
        "str",
        "ins",
        "share",
      ]) {
        await p.evaluate((route) => taGo(route), route);
        assert.deepEqual(await workspaceFrame(), chrome, `workspace shell shifted on ${route} at ${width}px`);
        assert(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
          route + " phone overflow " + width,
        );
      }
    }
    await p.setViewportSize({ width: 390, height: 844 });
    await p.evaluate(() => taGo("home"));
    await p.screenshot({ path: "/tmp/smc-home-phone.png", fullPage: true });
    assert.equal(await p.locator(".home-economic-event").count(), eventCount);
    await p.locator(".reference-topbar > .terminal-icon-button").click();
    assert(await p.evaluate(() => document.getElementById("main").inert));
    await p.locator(".scene-more-nav summary").click();
    await p.keyboard.press("Escape");
    assert(!(await p.evaluate(() => document.getElementById("main").inert)));
    await p.evaluate(() => taGo("dash"));
    await p.screenshot({
      path: "/tmp/smc-dashboard-phone.png",
      fullPage: true,
    });
    await p.evaluate(() => panelSwitch("performance"));
    assert.equal(await p.locator(".panel-block[open]").count(), 1);
    await p.locator(".panel-block>summary").nth(1).click();
    assert(
      await p
        .getByRole("heading", { name: "Por ativo", exact: true })
        .isVisible(),
    );
    await p.setViewportSize({ width: 1536, height: 1024 });
    assert.equal(await p.locator(".panel-block[open]").count(), 2);
    assert.equal(
      await p.evaluate(() => JSON.stringify(S)),
      snapshot,
      "navigation changes stored records",
    );
    await p.evaluate(() => taGo("home"));
    const beforeTrade = await p.evaluate(() => ({ net: panelModel().s.net, n: panelModel().s.n }));
    await p.getByRole("button", { name: "Registrar Trade" }).click();
    await p.locator("#f_symbol").fill("USDJPY");
    await p.locator("#f_close").fill("2026-10-30T08:00");
    await p.locator("#f_pnl").fill("125,00");
    await p.locator('.journal-plan-check input[value="yes"]').check();
    await p.locator("#journal-prices summary").click();
    await p.locator("#f_risk").fill("50");
    await p.locator("#f_strategy").fill("Rompimento");
    await p.locator("#f_setup").fill("Pullback");
    await p.locator("#dlg").getByRole("button", { name: "Salvar", exact: true }).click();
    await p.reload();
    await p.waitForSelector(".home-overview");
    await p.evaluate(() => taGo("home"));
    assert.match(await p.locator(".home-week-result").innerText(), /8[.,]50R/);
    assert.match(await p.locator(".home-coverage").innerText(), /4\/4 com R líquido · 1\/4/);
    assert.match(await p.locator('[data-home-card="risk"]').innerText(), /1 de 12/);
    await p.getByRole("button", { name: "Completar registros" }).click();
    assert(await p.getByRole("dialog", { name: "Dados das métricas" }).isVisible());
    await p.keyboard.press("Escape");
    await p.getByRole("button", { name: "Estado Emocional" }).click();
    await p.locator('#growth-dialog button[data-emotion="calm"]').click();
    await p.keyboard.press("Escape");
    assert.match(await p.locator(".home-decision-state").innerText(), /Calm/);
    await p.setViewportSize({ width: 1280, height: 800 });
    const desktopGeometry = await p.locator(".home-overview-grid").evaluate((grid) => {
      const cards = Array.from(grid.children).map((card) => card.getBoundingClientRect());
      const spark = grid.querySelector(".elite-dash-spark").getBoundingClientRect();
      return cards.every((card, i) => cards.slice(i + 1).every((other) =>
        card.right <= other.left || other.right <= card.left ||
        card.bottom <= other.top || other.bottom <= card.top
      )) && spark.left >= cards[1].left && spark.right <= cards[1].right &&
        spark.top >= cards[1].top && spark.bottom <= cards[1].bottom;
    });
    assert(desktopGeometry, "overview cards or chart overlap");
    await p.getByRole("button", { name: "Ver Dashboard" }).click();
    const afterTrade = await p.evaluate(() => {
      const model = panelModel();
      const saved = model.rows.find((trade) => trade.symbol === "USDJPY");
      return { n: model.s.n, net: model.s.net, strategy: saved.strategy, setup: saved.setup };
    });
    assert.deepEqual(afterTrade, {
      n: beforeTrade.n + 1, net: beforeTrade.net + 125, strategy: "Rompimento", setup: "Pullback",
    });
    await p.evaluate(() => taGo("home"));
    const focusCard = p.locator('[data-home-card="target"]');
    assert.match(await focusCard.innerText(), /Check-in registrado/);
    await p.getByRole("button", { name: /Meta semanal/ }).click();
    await p.getByLabel("Dias por semana").fill("3");
    await p.getByRole("button", { name: "Salvar meta" }).click();
    assert.match(await p.locator(".home-week-goal").innerText(), /0\/3 dias/);
    await p.getByRole("button", { name: "Preparar Sessão", exact: true }).click();
    const prep = p.getByRole("dialog", { name: "Preparar Sessão" });
    await prep.getByLabel("Revisar o plano").check();
    await prep.getByLabel("Conferir o risco").check();
    await prep.getByLabel("Verificar o calendário econômico").check();
    await p.keyboard.press("Escape");
    assert(await focusCard.getByLabel("Revisar o plano").isChecked());
    assert.match(await p.locator(".home-week-goal").innerText(), /1\/3 dias/);
    await focusCard.getByLabel("Conferir o risco").uncheck();
    assert.match(await p.locator(".home-week-goal").innerText(), /0\/3 dias/);
    await focusCard.getByLabel("Conferir o risco").check();
    await p.reload();
    await p.waitForSelector(".home-overview");
    assert(await focusCard.getByLabel("Conferir o risco").isChecked());
    assert.match(await p.locator(".home-week-goal").innerText(), /1\/3 dias/);
    await p.getByRole("button", { name: "Avaliar", exact: true }).click();
    assert(await p.getByRole("dialog", { name: "Avaliar aderência ao plano" }).getByRole("button", { name: "Editar operação" }).first().isVisible());
    await p.keyboard.press("Escape");
    await p.clock.setFixedTime(new Date("2026-10-31T09:12:34Z"));
    await p.evaluate(() => taGo("home"));
    assert(!(await focusCard.getByLabel("Revisar o plano").isChecked()));
    assert.match(await p.locator(".home-week-goal").innerText(), /1\/3 dias/);
    await p.clock.setFixedTime(new Date("2026-11-02T09:12:34Z"));
    await p.evaluate(() => taGo("home"));
    assert.match(await p.locator(".home-week-goal").innerText(), /0\/3 dias/);
    await p.evaluate(() => {
      S.assistantProfile = {
        ...taProfile(),
        session: { enabled: true, label: "Londres", timezone: "Europe/London",
          start: "08:00", end: "17:00", days: [1, 2, 3, 4, 5] },
      };
      const growth = growthData();
      growth.monitor = { ...growth.monitor, enabled: true, mode: "auto" };
      const session = growthSession();
      if (session.key) growth.prompts[session.key] = { ignored: true };
      S.growth = growth;
      R();
    });
    const monitor = p.locator(".growth-monitor-status");
    await monitor.locator("summary").click();
    assert(await monitor.getByRole("button", { name: "Configurar lembretes automáticos" }).isVisible());
    await monitor.locator("summary").click();
    for (const [width, height] of [[1978, 1170], [1440, 900], [390, 844]]) {
      await p.setViewportSize({ width, height });
      const layout = await p.evaluate(() => {
        const blocks = Array.from(document.querySelectorAll(
          ".workspace-topbar, .home-brand-hero, .home-action-grid, .home-overview-grid, .home-supplement",
        ), (e) => e.getBoundingClientRect());
        return {
          gaps: blocks.slice(1).map((rect, i) => rect.top - blocks[i].bottom),
          trailing: innerHeight - blocks.at(-1).bottom,
          overflow: document.documentElement.scrollWidth > innerWidth + 1,
        };
      });
      assert(layout.gaps.every((gap) => Math.abs(gap - 14) <= 1), `Home gaps at ${width}px: ${layout.gaps}`);
      assert(!layout.overflow, `Home horizontal overflow at ${width}px`);
      if (width === 1978) assert(layout.trailing <= 30, `blank area under Home: ${layout.trailing}px`);
    }
    await p.clock.setFixedTime(new Date("2026-10-30T09:12:34Z"));
    await p.evaluate(() => {
      S.trades.push(
        mk({ id: "audit-price-r", symbol: "GBPUSD", close: "2026-10-29T10:00",
          pnl: 80, side: "long", entry: 100, stop: 90, exit: 120 }),
        mk({ id: "audit-mt5-unconfirmed", symbol: "EURUSD", close: "2026-10-29T11:00",
          pnl: 35, side: "long", entry: 100, stop: 90, exit: 120, importSource: "mt5" }),
      );
      taGo("home");
    });
    assert.match(await p.locator(".home-week-result").innerText(), /10[.,]50R/);
    assert.match(await p.locator('[data-home-card="ana"]').innerText(), /1 por preços/);
    assert.equal(await p.evaluate(() => performanceTradeR(S.trades.find(t => t.id === "audit-mt5-unconfirmed")).value), null);
    await p.getByRole("button", { name: "Ver Dashboard" }).click();
    assert.equal(await p.evaluate(() => panelModel().priceR), 1);
    await p.locator(".panel-options > summary").click();
    await p.getByRole("button", { name: "Configurar R", exact: true }).click();
    const riskConfig = p.getByRole("dialog", { name: "Configurar risco e retorno" });
    await riskConfig.getByLabel("Incluir R por preços").uncheck();
    await riskConfig.getByLabel("Risco inicial sugerido").fill("50,00");
    await riskConfig.getByRole("button", { name: "Salvar configuração" }).click();
    assert.equal(await p.evaluate(() => panelModel().priceR), 0);
    await p.reload();
    await p.waitForSelector(".home-overview");
    assert.match(await p.locator(".home-week-result").innerText(), /8[.,]50R/);
    assert.equal(await p.evaluate(() => S.trades.find(t => t.id === "audit-price-r").risk), null);
    await p.getByRole("button", { name: "Registrar Trade" }).click();
    await p.locator("#f_symbol").fill("GBPUSD");
    await p.locator("#f_close").fill("2026-10-30T09:00");
    await p.locator("#f_pnl").fill("25");
    await p.locator("#journal-prices summary").click();
    assert.equal(await p.locator("#f_risk").inputValue(), "");
    await p.getByRole("button", { name: /Usar risco sugerido/ }).click();
    assert.equal(await p.locator("#f_risk").inputValue(), "50");
    await p.locator("#dlg").getByRole("button", { name: "Salvar", exact: true }).click();
    await p.evaluate(() => taGo("home"));
    assert.match(await p.locator(".home-week-result").innerText(), /9[.,]00R/);
    await p.goto(base + "/account");
    await p.getByRole("button", { name: "Criar conta", exact: true }).click();
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: "/tmp/smc-signup-desktop.png", fullPage: true });
    assert.match(await p.title(), /SMC Elite/);
    assert(await p.getByAltText("SMC Elite", { exact: true }).isVisible());
    await p.setViewportSize({ width: 390, height: 844 });
    await p.screenshot({ path: "/tmp/smc-signup-phone.png", fullPage: true });
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      "signup phone overflow",
    );
    await p.goto(base + "/YourFXjourney-standalone.html");
    await p.waitForSelector(".smc-home");
    await p.evaluate(() => document.fonts.ready);
    assert(await p.evaluate(() => document.fonts.check('16px "SMC Inter"')));
    assert.equal(await p.locator('script[src^="public/"]').count(), 0);
    assert.match(
      await p.locator(".smc-logo").getAttribute("src"),
      /^data:image/,
    );
    assert.match(await p.locator(".home-session-globe").getAttribute("src"), /^data:image\/webp/);
    await p.locator(".home-session-globe").evaluate((img) => img.decode());
    assert.deepEqual(errors, []);
    console.log(
      "PASS Home and Dashboard metrics from saved trades, immediate check-in refresh, responsive layout, registration and standalone build",
    );
  } finally {
    await b.close();
    app.server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
