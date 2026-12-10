const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  { createApp } = require("../server/index.cjs");
(async () => {
  const app = createApp({ env: {} });
  await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
  });
  try {
    const p = await browser.newPage({
        viewport: { width: 1440, height: 1100 },
      }),
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto("http://127.0.0.1:" + app.server.address().port);
    await p.waitForSelector(".reference-home");
    await p.evaluate(() => {
      S.balance = 10000;
      S.balanceConfirmed = true;
      S.currency = "GBP";
      S.trades = [
        mk({
          id: "a",
          symbol: "EURUSD",
          close: "2026-10-01T12:00",
          pnl: 300,
          risk: 100,
          emotion: "Calmo",
          notes: "Entrada confirmada",
          feelings: "Seguro",
        }),
        mk({
          id: "b",
          symbol: "EURUSD",
          close: "2026-10-02T12:00",
          pnl: -100,
          risk: 100,
        }),
        mk({
          id: "c",
          symbol: "EURUSD",
          side: "long",
          close: "2026-10-03T12:00",
          entry: 100,
          target: 130,
          exit: 120,
          plannedRR: 3,
          pnl: 200,
        }),
      ];
      S.trades.unshift(
        mk({ id: "old", symbol: "AUDUSD", close: "2025-09-30T12:00", pnl: 0 }),
        mk({ id: "spring", symbol: "USDJPY", close: "2026-05-04T12:00", pnl: 0 }),
      );
      SC.month = "2026-10";
      taGo("trades");
    });
    const period = p.getByLabel("Período do diário");
    const date = p.getByLabel("Data de referência");
    const entries = p.locator(".diary-entry");
    assert.equal(await entries.count(), 5);

    const filters = p.getByRole("region", { name: "Filtros das operações" });
    const metrics = p.locator(".diary-metrics");
    const saved = await p.evaluate(() => JSON.stringify(S));
    assert.equal(await metrics.locator(".diary-metric").count(), 5);
    const avgWinR = metrics.locator(".diary-metric").filter({ hasText: "Retorno médio dos ganhos" }).locator("strong");
    assert.equal(await avgWinR.innerText(), "+2.50R");
    assert.match(await avgWinR.getAttribute("title"), /2\/2 operações vencedoras/);
    const previousRiskReturn = await p.evaluate(() => {
      const previous = S.riskReturn ?? null;
      S.riskReturn = { ...S.riskReturn, includePrices: false };
      R();
      return previous;
    });
    assert.equal(await avgWinR.innerText(), "+3.00R");
    assert.match(await avgWinR.getAttribute("title"), /1\/2 operações vencedoras/);
    await p.evaluate((previous) => {
      if (previous === null) delete S.riskReturn;
      else S.riskReturn = previous;
      R();
    }, previousRiskReturn);
    await filters.getByLabel("Ativo", { exact: true }).selectOption("EURUSD");
    await filters.getByLabel("Direção", { exact: true }).selectOption("long");
    assert.equal(await entries.count(), 1);
    assert.match(await metrics.innerText(), /100%/);
    assert.equal(await avgWinR.innerText(), "+2.00R");
    await filters.getByLabel("Resultado", { exact: true }).selectOption("-1");
    assert.equal(await entries.count(), 0);
    await filters.getByLabel("Direção", { exact: true }).selectOption("");
    assert.equal(await entries.count(), 1);
    assert.match(await metrics.innerText(), /1 perda/);
    assert.equal(await avgWinR.innerText(), "—");
    await filters.getByLabel("Resultado", { exact: true }).selectOption("");
    const search = filters.getByRole("searchbox", { name: "Buscar operação" });
    await search.pressSequentially("confirmada");
    assert.equal(await search.inputValue(), "confirmada");
    assert.equal(await entries.count(), 1);
    assert.match(await entries.first().innerText(), /Entrada confirmada/);
    await p.getByRole("button", { name: "Resumo", exact: true }).click();
    const summary = p.getByRole("dialog", { name: "Resumo do Diário" });
    assert.match(await summary.innerText(), /1 de 1 operações com R disponível/);
    await summary.getByRole("button", { name: "Fechar", exact: true }).click();
    await p.getByRole("button", { name: "Insights", exact: true }).click();
    assert(await p.locator(".diary-patterns").evaluate((details) => details.open));
    await p.getByRole("button", { name: "Emocional", exact: true }).click();
    assert(await p.locator("#growth-dialog").evaluate((dialog) => dialog.open));
    await p.locator("#growth-dialog").getByRole("button", { name: "Fechar", exact: true }).click();
    await search.fill("");
    await filters.getByLabel("Ativo", { exact: true }).selectOption("");
    assert.equal(await entries.count(), 5);
    assert.equal(await p.evaluate(() => JSON.stringify(S)), saved);

    await period.selectOption("year");
    await date.fill("2026-10-01");
    assert.equal(await entries.count(), 4);
    await period.selectOption("week");
    await date.fill("2026-09-30");
    assert.equal(await entries.count(), 3);
    await period.selectOption("month");
    assert.equal(await entries.count(), 0);
    await date.fill("2026-10-01");
    await p.screenshot({ path: "/tmp/elitex-diary.png", fullPage: true });
    assert.match(await p.locator(".diary-gallery").innerText(), /Seguro/);
    assert.equal(await p.getByRole("dialog", { name: "Calendário do Diário" }).count(), 0);
    assert.equal(await p.locator(".diary-entry").count(), 3);
    await p.getByRole("button", { name: "+ Registrar operação" }).click();
    assert(await p.locator("#f_symbol").isVisible());
    assert.equal(
      await p.locator("#trade-technical").getAttribute("open"),
      null,
    );
    await p.locator("#f_symbol").fill("GBPUSD");
    await p.locator("#f_close").fill("2026-10-01T14:00");
    await p.locator("#f_pnl").fill("50");
    await p.locator("#journal-notes > summary").click();
    await p.locator("#f_feelings").fill("Concentrado");
    await p
      .locator("#dlg")
      .getByRole("button", { name: "Salvar", exact: true })
      .click();
    assert.equal(
      await p.evaluate(() => S.trades.at(-1).feelings),
      "Concentrado",
    );
    assert.equal(
      await p.evaluate(
        () => realizedTradeR(S.trades.find((t) => t.id === "c")).value,
      ),
      2,
    );
    assert.equal(
      await p.evaluate(() => realizedTradeR({ pnl: 100, plannedRR: 3 }).value),
      null,
    );
    assert.equal(await p.evaluate(() => shareRiskSuggestion()), 100);
    await p.evaluate(() => {
      F.from = "2026-10-03";
      F.sym = "OTHER";
      chartMode = "balance";
      taGo("dash");
    });
    assert(await p.locator('[data-terminal-chart="performance"] svg').count());
    assert.deepEqual(
      await p.evaluate(() =>
        accountHistoryCurve()
          .map((x) => x.value)
          .slice(-4),
      ),
      [10350, 10250, 10450, 10450],
    );
    assert.equal(await p.evaluate(() => chartMode), "balance");
    for (const mode of ["pnl", "daily", "dd"]) {
      await p.evaluate((mode) => {
        F = { from: "", to: "", sym: "", strat: "" };
        chartMode = mode;
        R();
      }, mode);
      assert.equal(
        await p.locator('[data-terminal-chart="performance"] svg').count(),
        1,
      );
    }
    await p.evaluate(() => taGo("home"));
    assert.equal(
      await p.locator("#main .card:not(.premium-lit-card)").count(),
      0,
    );
    for (const width of [320, 760, 1440, 1920]) {
      await p.setViewportSize({ width, height: 1100 });
      await p.evaluate(() => taGo("trades"));
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
    }
    await p.getByRole("button", { name: "+ Nova nota" }).click();
    const editor = p.locator("#diary-entry-dialog");
    await editor.getByLabel("Data").fill("2026-10-02");
    await editor.getByLabel("Nota").fill("Revisei meu plano.\nEsperei pela abertura.");
    await editor.getByRole("button", { name: "Salvar registro" }).click();
    await p.getByRole("button", { name: "+ Dia sem operar" }).click();
    await editor.getByLabel("Data").fill("2026-09-25");
    await editor.getByLabel("Detalhes (opcional)").fill("Mercado lateral.");
    await editor.getByRole("button", { name: "Salvar registro" }).click();
    const written = p.locator(".diary-written-entries");
    assert.match(await written.innerText(), /Mercado lateral/);
    assert.doesNotMatch(await written.innerText(), /Revisei meu plano/);
    await period.selectOption("all");
    assert.match(await written.innerText(), /Revisei meu plano/);
    const note = written.locator("article").filter({ hasText: "Revisei meu plano" });
    await note.getByRole("button", { name: "Editar registro" }).click();
    await editor.getByLabel("Nota").fill("Plano revisado.");
    await editor.getByRole("button", { name: "Salvar registro" }).click();
    await p.reload();
    await p.waitForSelector(".reference-home");
    await p.evaluate(() => taGo("trades"));
    assert.match(await written.innerText(), /Plano revisado/);
    assert.match(await written.innerText(), /Mercado lateral/);
    assert.equal(await p.evaluate(() => S.trades.length), 6);
    assert.equal(await p.evaluate(() => S.tradeDrafts?.length || 0), 0);
    await period.selectOption("month");
    await date.fill("2026-10-02");
    const calendarButton = p.getByRole("button", { name: "Calendário do Diário" });
    await calendarButton.click();
    const calendar = p.getByRole("dialog", { name: "Calendário do Diário" });
    const details = calendar.getByRole("region", { name: "Detalhes do dia" });
    assert.match(await calendar.locator(".diary-calendar-month").innerText(), /outubro de 2026/i);
    assert.equal(await calendar.locator("[data-calendar-date]").count(), 31);
    const loss = calendar.locator('[data-calendar-date="2026-10-02"]');
    assert((await calendar.boundingBox()).width >= 720);
    assert((await loss.boundingBox()).height >= 80);
    assert.match(await loss.innerText(), /[−-]100/);
    assert.match(await loss.innerText(), /Nota/);
    assert.match(await details.innerText(), /Plano revisado/);
    await calendar.getByRole("button", { name: "Mês anterior" }).click();
    assert.equal(await calendar.locator("[data-calendar-date]").count(), 30);
    const dayOff = calendar.locator('[data-calendar-date="2026-09-25"]');
    assert.match(await dayOff.innerText(), /Sem operar/);
    await dayOff.click();
    assert.match(await details.innerText(), /Mercado lateral/);
    await calendar.locator('[data-calendar-date="2026-09-26"]').click();
    assert.match(await details.innerText(), /Nenhum registro/);
    await p.setViewportSize({ width: 320, height: 640 });
    assert(await calendar.evaluate((d) => d.scrollWidth <= d.clientWidth + 1));
    await p.keyboard.press("Escape");
    assert.equal(await calendar.count(), 0);
    assert.equal(await date.inputValue(), "2026-10-02");
    assert.deepEqual(errors, []);
    console.log(
      "PASS diary calendar navigation, results, notes, non-trading days, mobile and quick editor persistence, evidence-based reconstructed R, risk suggestion, full balance baseline independent of filters, all chart modes, consistent card effect and 320–1920px",
    );
  } finally {
    await browser.close();
    await new Promise((r) => app.server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
