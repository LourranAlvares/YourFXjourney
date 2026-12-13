/* Diary projections reuse existing records; no inferred profits or emotions. */
let diaryPeriod = "all",
  diaryDate = "",
  diaryPage = 0,
  diaryPageKey = "";
function accountHistoryCurve() {
  if (typeof PanelEngine !== "undefined" && PanelEngine.movements(S).length) {
    const capital = PanelEngine.capital(S, insUniverse(), "", taDailyDate());
    if (!capital.available) return [];
    return capital.curve;
  }
  if (!S.balanceConfirmed) return [];
  const rows = S.trades
    .filter((t) => t.close && rNumber(t.pnl) !== null)
    .sort((a, b) => a.close.localeCompare(b.close));
  if (!rows.length)
    return [
      { date: ymd(new Date()) + " · Inicial", value: Number(S.balance), n: 0 },
    ];
  let value = Number(S.balance);
  const points = [
    { date: rows[0].close.slice(0, 10) + " · Inicial", value, n: 0 },
  ];
  const groups = grp(rows, day);
  for (const date of Object.keys(groups).sort()) {
    value += groups[date].net;
    points.push({ date, value, net: groups[date].net, n: groups[date].n });
  }
  const today = ymd(new Date());
  if (points.at(-1).date < today) points.push({ date: today, value, n: 0 });
  return points;
}
function diarySetPeriod(period, date = diaryDate) {
  diaryPeriod = period;
  diaryDate = date;
  R();
}
function diaryRange() {
  const anchor = diaryDate || taDailyDate();
  if (diaryPeriod === "all") return null;
  if (diaryPeriod === "year") {
    const year = anchor.slice(0, 4);
    return { from: year + "-01-01", to: year + "-12-31" };
  }
  return GrowthEngine.bounds(diaryPeriod, anchor);
}
const diaryFilters = { symbol: "", side: "", outcome: "", search: "" };
const diaryPeriods = [
  ["all", "Todo o histórico"],
  ["week", "Semanal"],
  ["month", "Mensal"],
  ["year", "Anual"],
];
function diarySearchText(value) {
  return String(value ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}
function diaryFilterBy(key, value) {
  diaryFilters[key] = value;
  diaryPage = 0;
  R();
}
function diarySearch(input) {
  if (input.value === diaryFilters.search) return;
  const { selectionStart, selectionEnd } = input;
  diaryFilterBy("search", input.value);
  const search = document.querySelector("#diary-search");
  search.focus({ preventScroll: true });
  search.setSelectionRange(selectionStart, selectionEnd);
}
function diaryRows(universe = insUniverse(), range = diaryRange()) {
  const { symbol, side, outcome, search } = diaryFilters;
  const query = diarySearchText(search.trim());
  return universe.filter((trade) => {
    const date = day(trade);
    if (range && (date < range.from || date > range.to)) return false;
    if (symbol && trade.symbol !== symbol) return false;
    if (side && (side === "unknown" ? ["long", "short"].includes(trade.side) : trade.side !== side)) return false;
    if (outcome && tradeOutcome(trade) !== Number(outcome)) return false;
    if (!query) return true;
    return diarySearchText([trade.symbol, date, trade.strategy, trade.setup,
      trade.notes, trade.feelings, trade.lesson, trade.emotion].join(" ")).includes(query);
  }).sort((a, b) => b.close.localeCompare(a.close));
}
function diaryStats(rows) {
  const totals = st(rows);
  const results = rows.map((trade) => ({ pnl: tradeOutcome(trade), value: performanceTradeR(trade).value }))
    .filter(({ value }) => value !== null);
  const netR = results.reduce((sum, { value }) => sum + value, 0);
  const direction = tradeOutcome(rows[0]);
  const firstDifferent = direction ? rows.findIndex((t) => tradeOutcome(t) !== direction) : 0;
  const streak = firstDifferent < 0 ? rows.length : firstDifferent;
  return { totals, known: results.length, netR, ...averageWinningTradeR(results), direction, streak };
}
function diarySummary() {
  const rows = diaryRows();
  const { totals, known, netR } = diaryStats(rows);
  growthDialog("Resumo do Diário", `<div class="grid">
    ${kp("Ganhos", totals.w)}${kp("Perdas", totals.l)}${kp("Empates", totals.n - totals.w - totals.l)}
    ${kp(known === rows.length ? "R acumulado" : "R acumulado · parcial", known ? shareR(netR) : "—")}
    ${kp("Com diário", rows.filter((t) => t.notes || t.feelings || t.lesson || t.img?.length).length)}
    </div><p>${known} de ${rows.length} operações com R disponível.</p>
    <button class="b s" onclick="smcOpenRiskReturn()">Configurar R</button>`);
}
function diaryShowInsights() {
  const patterns = document.querySelector(".diary-patterns");
  patterns.open = true;
  patterns.scrollIntoView({ block: "nearest" });
  patterns.querySelector("summary").focus({ preventScroll: true });
}
function diaryHero() {
  return `<section class="diary-heading" aria-label="Navegação do Diário">
    <div class="diary-title">${terminalIcon("trades")}<div><h1>Diário de Trading</h1><p>Registre, analise e evolua a sua performance.</p></div></div>
    <div class="diary-hero-actions">
      <button class="b diary-register" aria-label="+ Registrar operação" onclick="diaryNew()">${terminalIcon("plus")}<span>Registrar operação</span></button>
      <button class="b s" onclick="diarySummary()">${terminalIcon("ana")}Resumo</button>
      <button class="b s" onclick="diaryShowInsights()">${terminalIcon("idea")}Insights</button>
      <button class="b s" onclick="growthCheckin()">${terminalIcon("ins")}Emocional</button>
    </div>
    <div class="diary-log-actions">
      <button class="b s diary-calendar-open" type="button" aria-label="Calendário do Diário" aria-haspopup="dialog" onclick="diaryOpenCalendar()">${terminalIcon("cal")}Calendário</button>
      <button class="b s" onclick="diaryOpenEntry('note')">+ Nova nota</button>
      <button class="b s" onclick="diaryOpenEntry('no-trade')">+ Dia sem operar</button>
    </div>
  </section>`;
}
function diaryMetrics(rows) {
  const { totals, knownWins, avgWinR, direction, streak } = diaryStats(rows);
  const tone = direction > 0 ? "g" : direction < 0 ? "r" : "";
  const streakLabel = direction > 0 ? ["ganho", "ganhos"] : ["perda", "perdas"];
  const run = streak ? streak + " " + streakLabel[streak === 1 ? 0 : 1] : "—";
  const items = [
    ["ana", "Resultado do período", (totals.net > 0 ? "+" : "") + money(totals.net), cl(totals.net)],
    ["exchange", "Operações", totals.n],
    ["target", "Win Rate", totals.n ? growthNum(totals.wr, 1) + "%" : "—"],
    ["stack", "Retorno médio dos ganhos", avgWinR === null ? "—" : shareR(avgWinR), "", `${knownWins}/${totals.w} operações vencedoras com R disponível`],
    ["ins", "Sequência atual", run, tone],
  ];
  return `<div class="diary-metrics" aria-label="Indicadores do período">${items.map(([icon, label, value, color = "", help = ""]) =>
    `<div class="diary-metric"><span class="diary-metric-icon ${color}">${terminalIcon(icon)}</span><div><small>${label}</small><strong class="${color}" ${help ? `title="${help}"` : ""}>${esc(value)}</strong></div></div>`).join("")}</div>`;
}
function diaryFilterBar(universe, range) {
  const select = (options, value) => options.map(([id, label]) =>
    `<option value="${esc(id)}" ${id === value ? "selected" : ""}>${esc(label)}</option>`).join("");
  const symbols = [...new Set(universe.map((t) => t.symbol).filter(Boolean))].sort();
  return `<section class="diary-filters" aria-label="Filtros das operações">
    <label>Período <select aria-label="Período do diário" onchange="diarySetPeriod(this.value)">${select(diaryPeriods, diaryPeriod)}</select></label>
    <label>Ativo <select aria-label="Ativo" onchange="diaryFilterBy('symbol', this.value)">${select([["", "Todos"], ...symbols.map((name) => [name, name])], diaryFilters.symbol)}</select></label>
    <label>Direção <select aria-label="Direção" onchange="diaryFilterBy('side', this.value)">${select([["", "Todas"], ["long", "Compra"], ["short", "Venda"], ["unknown", "Sem direção"]], diaryFilters.side)}</select></label>
    <label>Resultado <select aria-label="Resultado" onchange="diaryFilterBy('outcome', this.value)">${select([["", "Todos"], ["1", "Ganho"], ["-1", "Perda"], ["0", "Empate"]], diaryFilters.outcome)}</select></label>
    <label class="diary-search">${terminalIcon("search")}<input id="diary-search" type="search" aria-label="Buscar operação" placeholder="Buscar operação..." value="${esc(diaryFilters.search)}" oninput="if(!event.isComposing)diarySearch(this)" oncompositionend="diarySearch(this)"></label>
    ${range ? `<div class="diary-reference-date"><label>Data de referência <input type="date" value="${esc(diaryDate || taDailyDate())}" onchange="diarySetPeriod(diaryPeriod,this.value)"></label><small>${range.from} a ${range.to}</small></div>` : ""}
  </section>`;
}
function diaryWorkspace() {
  const range = diaryRange();
  const inRange = (date) => !range || (date >= range.from && date <= range.to);
  const entries = diaryWrittenEntries().filter((entry) => inRange(entry.date));
  const pending = (S.tradeDrafts || []).filter(
    (record) => !diaryIsLegacyNote(record) && inRange(record.close?.slice(0, 10)),
  );
  const universe = insUniverse();
  const rows = diaryRows(universe, range);
  const pageKey = range ? range.from + "|" + range.to : "all";
  if (pageKey !== diaryPageKey) {
    diaryPage = 0;
    diaryPageKey = pageKey;
  }
  const pageCount = Math.max(1, Math.ceil(rows.length / 12));
  diaryPage = Math.max(0, Math.min(diaryPage, pageCount - 1));
  const pageRows = rows.slice(diaryPage * 12, diaryPage * 12 + 12);
  const emotions = new Map();
  for (const trade of rows) {
    if (!trade.emotion) continue;
    const group = emotions.get(trade.emotion) || { n: 0, pnl: 0 };
    group.n++;
    group.pnl += trade.pnl;
    emotions.set(trade.emotion, group);
  }
  return `<div class="diary-workspace">
    ${diaryHero()}${diaryMetrics(rows)}${diaryFilterBar(universe, range)}
    <section class="diary-records-panel" aria-label="Histórico de operações">
      <div class="diary-gallery">${pageRows.map(diaryCard).join("") || '<section class="card diary-empty"><h2>Nenhuma operação nos filtros</h2><p>Ajuste os filtros ou registre uma operação.</p></section>'}</div>
      ${pageCount > 1 ? `<div class="diary-pagination"><span>${diaryPage * 12 + 1}–${Math.min(rows.length, diaryPage * 12 + 12)} de ${rows.length} registros</span><div><button class="b s" onclick="diaryPageMove(-1)" ${diaryPage === 0 ? "disabled" : ""}>Anteriores</button><span>Página ${diaryPage + 1} de ${pageCount}</span><button class="b s" onclick="diaryPageMove(1)" ${diaryPage >= pageCount - 1 ? "disabled" : ""}>Próximos</button></div></div>` : ""}
    </section>
    ${diaryEntryList(entries)}${diaryPartialList(pending)}
    <details class="card diary-patterns"><summary>Padrões nos seus registros</summary>${diaryPatterns(rows)}
      ${emotions.size ? Array.from(emotions, ([name, group]) => `<p><b>${esc(name)}</b> · ${group.n} operações · ${money(group.pnl)} ${group.n < 10 ? "· amostra pequena" : ""}</p>`).join("") : "<p>Registre como se sentiu para comparar sua execução ao longo do tempo.</p>"}
      <p class="muted-note">Somente sentimentos informados pelo usuário. Os filtros do diário também se aplicam aqui.</p>
    </details>
    <div class="diary-tools"></div>
  </div>`;
}
function diaryPageMove(delta) {
  diaryPage += delta;
  R();
  document
    .querySelector(".diary-records-panel")
    ?.scrollIntoView({ block: "start" });
}
function diaryCard(t) {
  const r = performanceTradeR(t), commission = diaryTradeCommission(t),
    image = (t.img || []).find((src) =>
      /^data:image\/(png|jpeg|webp|gif);base64,/.test(src),
    );
  return `<article class="card diary-entry">${image ? `<img class="diary-cover" src="${esc(image)}" alt="Print da operação ${esc(t.symbol)}" loading="lazy">` : '<div class="diary-no-print">Sem print · adicione ao revisar</div>'}<div class="section-head"><h3>${esc(t.symbol)}</h3><b class="${cl(t.pnl)}">${money(t.pnl)}${t.est ? " *" : ""}</b></div><small>${esc(t.close.replace("T", " "))} · ${t.side === "long" ? "Compra" : t.side === "short" ? "Venda" : "Lado não informado"}</small><div class="diary-tags">${tradeOutcome(t) === 0 ? '<span class="badge">Break-even</span>' : ""}<span class="badge" title="${esc(r.reason)}">${shareR(r.value)}</span> ${rNumber(t.plannedRR) > 0 ? `<span class="badge">Alvo planejado ${esc(t.plannedRR)}R</span>` : ""} ${t.emotion ? `<span class="badge">${esc(t.emotion)}</span>` : ""}${commission !== null ? `<span class="badge">Comissão ${money(commission)}</span>` : ""}</div><div class="diary-preview">${[
    ["Motivo", t.notes],
    ["Como me senti", t.feelings],
    ["Aprendizado", t.lesson],
  ]
    .filter((x) => x[1])
    .map(([label, text]) => `<p><small>${label}</small><br>${esc(text)}</p>`)
    .join(
      "",
    )}</div><div class="diary-entry-actions"><button class="b s" data-id="${esc(t.id)}" onclick="edit(this.dataset.id)">Abrir / completar diário</button></div></article>`;
}
function diaryNew() {
  edit(null);
  const details = document.querySelector("#trade-technical");
  if (details) details.open = false;
  document.querySelector("#f_notes")?.focus();
}

function diaryConfigureBalance() {
  const el = document.querySelector(".account-settings");
  if (el) {
    el.open = true;
    el.scrollIntoView({ block: "center" });
    document.querySelector("#account-baseline")?.focus();
  }
}
function shareRiskSuggestion() {
  const rows = shareMonthTrades().filter((t) => rNumber(t.risk) > 0),
    values = [...new Set(rows.map((t) => Number(t.risk)))];
  return rows.length >= 2 && values.length === 1 ? values[0] : null;
}
function shareUseSuggestedRisk() {
  const value = shareRiskSuggestion();
  if (value !== null) {
    document.querySelector("#share-common-risk").value = value;
    previewShareCommonRisk();
  }
}

function diaryPrepareEditor() {
  const details = document.querySelector("#trade-technical");
  if (!details) return;
  const quick = document.createElement("div");
  quick.className = "fg diary-quick-fields";
  for (const key of ["symbol", "close", "pnl"]) {
    const label = document.querySelector("#f_" + key)?.closest("label");
    if (label) quick.append(label);
  }
  details.before(quick);
  details.open = false;
}

function diaryPatterns(rows) {
  const summaries = [];
  for (const [label, fn] of [
    ["Ativo", (t) => t.symbol],
    ["Setup", (t) => t.setup],
    ["Sessão", (t) => (t.open ? sess(t) : null)],
  ]) {
    for (const [name, summary] of Object.entries(grp(rows, fn))) {
      if (summary.n >= 3) summaries.push({ label, name, summary });
    }
  }
  summaries.sort((a, b) => b.summary.n - a.summary.n);
  return (
    summaries
      .slice(0, 3)
      .map(
        ({ label, name, summary: g }) =>
          `<p><b>${esc(label)} · ${esc(name)}</b> · ${g.n} operações · ${g.wr.toFixed(0)}% vencedoras · ${money(g.net)}${g.n < 30 ? " · amostra pequena" : ""}</p>`,
      )
      .join("") ||
    '<p class="muted-note">Os agrupamentos por ativo, setup e sessão aparecem a partir de 3 registros comparáveis.</p>'
  );
}

const diaryCalendarMonthLabel = new Intl.DateTimeFormat("pt-BR", {
  month: "long", year: "numeric", timeZone: "UTC",
});
const diaryCalendarDayLabel = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "full", timeZone: "UTC",
});

function diaryOpenCalendar() {
  const today = taDailyDate();
  const date = diaryPeriod !== "all" && diaryValidClose(diaryDate + "T00:00")
    ? diaryDate
    : today;
  const dialog = document.getElementById("diary-calendar-dialog");
  diaryRenderCalendar(dialog, date, today);
  dialog.showModal();
}

function diaryRenderCalendar(dialog, selected, today, focusSelector) {
  const month = selected.slice(0, 7);
  const first = new Date(month + "-01T00:00Z");
  const next = new Date(first);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const lastDay = new Date(next.getTime() - 1).getUTCDate();
  const offset = (first.getUTCDay() + 6) % 7;
  const cells = Array.from({ length: lastDay }, (_, index) => ({
    date: month + "-" + String(index + 1).padStart(2, "0"),
    number: index + 1,
    trades: [],
    entries: [],
  }));
  const byDate = new Map(cells.map((cell) => [cell.date, cell]));
  for (const trade of insUniverse()) {
    byDate.get(day(trade))?.trades.push(trade);
  }
  for (const entry of diaryWrittenEntries()) byDate.get(entry.date)?.entries.push(entry);
  const monthNet = cells.reduce((total, cell) => total + diaryCalendarNet(cell), 0);
  const week = [["Seg", "Segunda"], ["Ter", "Terça"], ["Qua", "Quarta"], ["Qui", "Quinta"], ["Sex", "Sexta"], ["Sáb", "Sábado"], ["Dom", "Domingo"]];
  dialog.innerHTML = `<div class="diary-calendar-header">
    <h2 id="diary-calendar-title">Calendário do Diário</h2>
    <button class="b s" type="button" onclick="this.closest('dialog').close()">Fechar</button>
  </div>
  <div class="diary-calendar-toolbar">
    <button class="b s" type="button" data-month-step="-1" aria-label="Mês anterior" ${month === "0001-01" ? "disabled" : ""}>‹</button>
    <div class="diary-calendar-month" aria-live="polite">
      <h3>${esc(diaryCalendarMonthLabel.format(first))}</h3>
      <small>Resultado do mês <strong class="${cl(monthNet)}">${esc(money(monthNet))}</strong></small>
    </div>
    <button class="b s" type="button" data-month-step="1" aria-label="Próximo mês" ${month === "9999-12" ? "disabled" : ""}>›</button>
  </div>
  <div class="diary-calendar-board" aria-label="Dias do mês">
    ${week.map(([short, full]) => `<span class="diary-calendar-weekday" aria-label="${full}">${short}</span>`).join("")}
    ${'<span class="diary-calendar-blank" aria-hidden="true"></span>'.repeat(offset)}
    ${cells.map((cell) => diaryCalendarCell(cell, selected, today)).join("")}
    ${'<span class="diary-calendar-blank" aria-hidden="true"></span>'.repeat((7 - (offset + lastDay) % 7) % 7)}
  </div>
  <section class="diary-calendar-details" aria-live="polite" aria-label="Detalhes do dia"></section>`;

  const details = dialog.querySelector(".diary-calendar-details");
  function select(date) {
    const active = dialog.querySelector('[data-calendar-date][aria-pressed="true"]');
    active?.setAttribute("aria-pressed", "false");
    dialog.querySelector(`[data-calendar-date="${date}"]`).setAttribute("aria-pressed", "true");
    details.innerHTML = diaryCalendarDetails(byDate.get(date));
  }
  dialog.querySelectorAll("[data-calendar-date]").forEach((button) => {
    button.onclick = () => select(button.dataset.calendarDate);
  });
  dialog.querySelectorAll("[data-month-step]").forEach((button) => {
    button.onclick = () => {
      const step = button.dataset.monthStep;
      const target = new Date(first);
      target.setUTCMonth(target.getUTCMonth() + Number(step));
      const date = target.toISOString().slice(0, 10);
      const initial = date.slice(0, 7) === today.slice(0, 7) ? today : date;
      diaryRenderCalendar(dialog, initial, today, `[data-month-step="${step}"]`);
    };
  });
  select(selected);
  if (focusSelector) {
    const button = dialog.querySelector(focusSelector);
    (button.disabled ? dialog.querySelector('[data-calendar-date][aria-pressed="true"]') : button).focus();
  }
}

function diaryCalendarNet(cell) {
  return cell.trades.reduce((total, trade) => total + trade.pnl, 0);
}

function diaryCalendarCell(cell, selected, today) {
  const { date, number, trades, entries } = cell;
  const net = diaryCalendarNet(cell);
  const noTrade = entries.some((entry) => entry.kind === "no-trade");
  const note = entries.some((entry) => entry.kind === "note");
  const status = [
    trades.length ? money(net) : "",
    noTrade ? "Sem operar" : "",
    note ? "Nota" : "",
  ].filter(Boolean).join(" · ");
  const label = diaryCalendarDayLabel.format(new Date(date + "T00:00Z"));
  return `<button type="button" class="diary-calendar-date" data-calendar-date="${date}"
    aria-label="${esc(label + (status ? " — " + status : ""))}" aria-pressed="${date === selected}"
    ${date === today ? 'aria-current="date"' : ""}>
    <span>${number}</span>
    ${trades.length ? `<strong class="diary-calendar-result ${cl(net)}" title="${esc(money(net))}">${esc(money(net))}</strong>` : ""}
    ${noTrade ? '<small class="diary-calendar-no-trade">Sem operar</small>' : ""}
    ${note ? '<small class="diary-calendar-note">Nota</small>' : ""}
  </button>`;
}

function diaryCalendarDetails(cell) {
  const date = diaryCalendarDayLabel.format(new Date(cell.date + "T00:00Z"));
  const trades = cell.trades.slice().sort((a, b) => b.close.localeCompare(a.close));
  const content = [
    ...trades.map((trade) => `<li>
      <div class="diary-calendar-line"><strong>${esc(trade.symbol || "Operação")}</strong>
      <span class="${cl(trade.pnl)}">${esc(money(trade.pnl))}</span></div>
      <small>${esc(trade.close.slice(11, 16))}${trade.strategy ? " · " + esc(trade.strategy) : ""}</small>
      ${[trade.notes, trade.feelings, trade.lesson].filter(Boolean).map((text) => `<p class="diary-entry-text">${esc(text)}</p>`).join("")}
    </li>`),
    ...cell.entries.map((entry) => `<li><strong>${entry.kind === "no-trade" ? "Dia sem operar" : "Nota"}</strong>
      ${entry.text ? `<p class="diary-entry-text">${esc(entry.text)}</p>` : ""}
    </li>`),
  ];
  return `<h3>${esc(date)}</h3>${content.length ? `<ul>${content.join("")}</ul>` : "<p>Nenhum registro neste dia.</p>"}`;
}
