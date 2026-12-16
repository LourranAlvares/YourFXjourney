/* SMC Elite identity and reference composition. Existing account/storage keys remain stable. */
function eliteReferenceHome() {
  return smcHomeView();
}
function smcAssetStrip() {
  const p = taProfile(),
    instruments = taDailyRequestState("market").data?.instruments || [],
    utcDay = new Date().toISOString().slice(0, 10);
  return `<section class="scene-card reference-assets smc-assets-card"><div class="reference-card-heading">${terminalIcon("assets")}<h2>Seus ativos</h2><button class="scene-link" onclick="taAssetOpen()">Editar ${terminalIcon("open")}</button></div><div class="home-asset-columns" aria-hidden="true"><span>Ativo</span><span>Variação do dia (%)</span><span>Volatilidade</span></div><div class="reference-asset-grid">${
    p.instruments.slice(0, 3)
      .map((symbol) => {
        const record = instruments.find(
            (i) => i.symbol.replace(/\//g, "") === symbol.replace(/\//g, ""),
          ),
          v = record?.volatility,
          change =
            typeof record?.dayChangePercent === "number" &&
            Number.isFinite(record.dayChangePercent)
              ? record.dayChangePercent
              : null,
          day = record?.dayChangeDate,
          label =
            day && day !== utcDay
              ? "Último dia · " + day.split("-").reverse().slice(0, 2).join("/")
              : "Dia UTC";
        return `<article><span class="smc-asset-symbol">${eliteAssetIcon(symbol)}<b>${esc(symbol)}</b></span><div class="smc-asset-daily" aria-label="Variação do dia em percentual"><span class="home-asset-mobile-label">Variação do dia (%)</span><strong class="${change === null ? "" : cl(change)}" title="${esc(record?.dayChangeMethod || "Variação diária não disponível na consulta. O ATR não representa variação do dia.")}">${change === null ? "Indisponível" : (change > 0 ? "+" : "") + change.toFixed(2).replace(".", ",") + "%"}</strong><small>${esc(label)}${record?.dayChangeAsOf ? "<span class='home-quote-time'>" + esc(record.dayChangeAsOf.slice(11, 16)) + " UTC</span>" : ""}</small></div><span aria-label="Volatilidade: ${{ low: 'baixa', moderate: 'moderada', high: 'alta' }[v] || 'indisponível'}" class="ta-volatility-${["low", "moderate", "high"].includes(v) ? v : "unknown"}"><span class="home-asset-mobile-label">Volatilidade</span>${{ low: "Baixa", moderate: "Moderada", high: "Alta" }[v] || "Indisponível"}</span></article>`;
      })
      .join("") ||
    '<button class="b s" onclick="taAssetOpen()">Escolher ativos</button>'
  }</div>${p.instruments.length>3?`<button class="scene-link home-more-assets" onclick="taAssetOpen()">Ver e organizar os ${p.instruments.length} ativos selecionados</button>`:""}<small class="muted-note">Variação: último fechamento horário versus fechamento anterior ao dia UTC. Volatilidade: amplitude relativa medida pelo ATR de 14 velas horárias; não indica direção. ${instruments.length ? "Confira a data e o horário da consulta." : "Conecte os dados de mercado nas Configurações."}</small></section>`;
}
function smcWorkspaceGreeting() {
  const hour = Number(taDailyParts().hour);
  const name = String(taProfile().name || "trader").trim().split(/\s+/)[0] || "trader";
  const greeting = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
  const account = tradingAccountCurrent();
  const date = SessionEngine.formatInZone(new Date(), taProfile().timezone, { dateStyle: "full" });
  return `<div class="workspace-greeting"><span aria-hidden="true">${terminalIcon("user")}</span><div><strong>${greeting}, ${esc(name)}!</strong><small>${esc(date)}${tradingAccountsState?.length > 1 && account ? ` · ${esc(account.name)}` : ""}</small></div></div>`;
}

function smcWorkspaceTopbar(menu, alerts) {
  const name = taProfile().name.trim() || "Trader";
  return `<div class="terminal-topbar reference-topbar workspace-topbar">${menu}${smcWorkspaceGreeting()}
    <button class="reference-search" onclick="eliteOpenTradeSearch()" aria-label="Buscar trades realizados">${terminalIcon("search")}<span>Buscar no SMC Elite...</span></button>
    <div class="reference-top-actions">${alerts}
      <button class="reference-icon" onclick="smcWorkspaceHelp()" aria-label="Ajuda">${terminalIcon("help")}</button>
      <button class="reference-icon" onclick="taGo('settings')" aria-label="Configurações" ${tab === "settings" ? 'aria-current="page"' : ""}>${terminalIcon("settings")}</button>
      <button class="reference-icon workspace-profile-trigger" onclick="smcWorkspaceProfile()" aria-label="Perfil e preferências">${esc(name[0].toUpperCase())}<span class="sr-only terminal-connection-label">${esc(eliteConnectionLabel())}</span></button>
    </div>
  </div>`;
}

function smcWorkspaceProfile() {
  growthDialog("Perfil e preferências", `
    <p>${esc(taProfile().name || "Trader")} · ${esc(eliteConnectionLabel())}</p>
    <p><time id="elite-live-clock">${eliteClockText()}</time> · ${esc(taProfile().timezone)}</p>
    <div class="row">${accountCurrencyControl()}
      ${CLOUD_BOOT ? '<button class="b s" type="button" onclick="communityOpenProfile()">Editar Perfil</button>' : ""}
      <button class="b s" type="button" onclick="tradingAccountsDialog()">Contas</button>
      <button class="b s" type="button" aria-pressed="${eliteContrast}" onclick="eliteToggleContrast();smcWorkspaceProfile()">Alternar contraste</button>
      <button class="b s" onclick="this.closest('dialog').close();taGo('settings')">Configurações</button>
    </div>`);
}

function smcWorkspaceHelp() {
  growthDialog("Ajuda · SMC Elite", `
    <p>Prepare a sessão no Trading Plan, registre as operações no Diário e consulte os resultados no Dashboard.</p>
    <div class="row"><button class="b s" onclick="smcOpenMetricsCoverage()">Como ler as métricas</button>
    <button class="b s" onclick="this.closest('dialog').close();eliteOpenTools()">Ferramentas</button></div>`);
}

function smcPreviewArea() {
  growthDialog("SMC Elite Pro", "<p>Esta área ainda não tem uma assinatura disponível no site.</p>");
}

function smcHomeView() {
  const week = taDailyWeekStats();
  const routine = smcRoutine();
  const actions = [
    ["target", "Plano do Dia", "Definir e revisar", "taGo('plan')"],
    ["trades", "Registrar Trade", "Abrir diário", "taGo('trades');diaryNew()"],
    ["ana", "Analisar Performance", "Ver estatísticas", "taGo('ana')"],
    ["brain", "Estado Emocional", "Check-in diário", "growthCheckin()"],
  ];
  return `<section class="smc-home reference-home home-overview">
    <section class="home-brand-hero">
      <div class="home-brand-copy">
        <h1 class="smc-brand-title">SMC <strong>ELITE</strong></h1>
        <p class="smc-brand-values">Disciplina <b>·</b> Execução <b>·</b> Evolução</p>
        <p>Sua plataforma completa para planejar, operar, registrar, analisar e evoluir como trader profissional.</p>
        <div class="home-hero-actions">
          <button class="home-primary" onclick="smcPrepareSession()">${terminalIcon("play")} Preparar Sessão</button>
          <button onclick="taGo('dash')">${terminalIcon("ana")} Ver Dashboard</button>
        </div>
      </div>
    </section>
    <div class="home-action-grid" role="group" aria-label="Atalhos do dia">
      ${actions.map(([icon, title, caption, action]) => `<button onclick="${action}">${terminalIcon(icon)}<span><strong>${title}</strong><small>${caption}</small></span>${terminalIcon("arrow")}</button>`).join("")}
    </div>
    <div class="home-overview-grid">
      ${smcMarketSessions()}
      ${smcWeekCard(week, routine)}
      ${smcAdherenceCard()}
      ${smcEconomicCard()}
      ${smcFocusCard(routine)}
      ${smcDecisionCard()}
    </div>
    <div class="home-supplement">
      ${smcMetricsCoverage(week)}
      <details class="home-more scene-card"><summary>Mercado e ferramentas adicionais</summary>
        ${smcAssetStrip()}
        <div class="home-hero-actions">
          <button onclick="growthOpenReview('week')">Revisar minha semana</button>
          <button onclick="taGo('analyst')">Analisar um Setup com SMC IA</button>
        </div>
        ${experienceSpeech()}
      </details>
    </div>
  </section>`;
}

function smcHomeCard(key, title, content, action = "", icon = key) {
  return `<section class="scene-card home-overview-card" data-home-card="${key}"><div class="home-card-heading">${terminalIcon(icon)}<h2>${title}</h2>${action}</div>${content}</section>`;
}

function smcPrepareSession() {
  const profile = taProfile();
  const session = taDailySession();
  const plan = taCurrentPlan();
  growthDialog("Preparar Sessão", `
    <p><strong>${session.configured ? esc(session.label + " · " + profile.session.start + "–" + profile.session.end + " (" + profile.session.timezone + ")") : "Configure seu horário de trading."}</strong></p>
    <p>${plan ? esc(plan.name) : "Defina os critérios do seu plano."}</p>
    ${smcDailyChecklist()}
    <div class="row"><button class="b s" onclick="this.closest('dialog').close();taGo('settings')">Ajustar sessão</button>
    <button class="b" onclick="this.closest('dialog').close();taGo('plan')">Abrir Trading Plan</button>
    <button class="b s" onclick="this.closest('dialog').close();taGo('risk')">Conferir risco</button>
    <button class="b s" onclick="this.closest('dialog').close();taGo('economic')">Ver calendário</button></div>`);
}

function smcMarketSessions(now = new Date()) {
  const zone = taProfile().timezone;
  // Regular local trading hours, including the Tokyo lunch break.
  const sessions = [
    ["Londres", "Europe/London", [["08:00", "16:30"]]],
    ["Nova York", "America/New_York", [["09:30", "16:00"]]],
    ["Ásia · Tóquio", "Asia/Tokyo", [["09:00", "11:30"], ["12:30", "15:30"]]],
  ];
  const format = instant => SessionEngine.zonedParts(instant, zone).time;
  const content = sessions.map(([label, timezone, periods]) => {
    const parts = periods.map(([start, end]) =>
      SessionEngine.sessionOverview({ label, timezone, start, end, days: [1, 2, 3, 4, 5] }, now)
    );
    const active = parts.some(part => part.current);
    const soon = !active && parts.some(part => part.configured && part.secondsRemaining <= 3600);
    const status = active ? "Aberta" : soon ? "Em breve" : "Fechada";
    // After the last close, use the next trading date for every period.
    const upcoming = parts.at(-1).status === "finished";
    const hours = parts.map(part => {
      if (!part.configured) return "—";
      const interval = upcoming ? part.next : part;
      return `${format(interval.startAt)}–${format(interval.endAt)}`;
    }).join("<br>");
    return `<li><b>${label}</b><span class="home-session-status ${active ? "home-session-open" : soon ? "home-session-soon" : ""}">${status}</span><small>${hours}</small></li>`;
  });
  // The globe uses Natural Earth public-domain land geometry.
  return smcHomeCard("clock", "Sessões do Mercado", `
    <ul class="home-session-list">${content.join("")}</ul>
    <img class="home-session-globe" src="public/smc-market-globe.webp" alt="" width="780" height="238" draggable="false">
  `, `<small class="home-session-zone" title="Horários de referência · ${esc(zone)}">${esc(zone.split("/").at(-1).replaceAll("_", " "))}</small>`, "globe");
}

function riskReturnCurrency(trade = null) {
  const accountId = trade && PanelEngine.account(trade);
  const account = accountId && (S.tradingAccounts || []).find((row) => String(row.id) === accountId);
  const currency = trade?.currency || account?.currency || S.currency;
  return /^[A-Z]{3}$/.test(currency || "") ? currency : "";
}

function riskReturnSuggestion(trade = null) {
  const value = S.riskReturn?.suggestions?.[riskReturnCurrency(trade)];
  return Number.isFinite(value) && value > 0 ? value : null;
}

function smcOpenRiskReturn() {
  const owner = K;
  const currency = riskReturnCurrency();
  const suggestion = riskReturnSuggestion();
  const dialog = growthDialog("Configurar risco e retorno", `
    <p>O Resumo da Semana e o Dashboard usam o R do Diário. Primeiro, dividem o P&amp;L líquido pelo risco monetário inicial ou usam o R líquido informado. Quando esses dados faltam, o cálculo por preços usa os níveis da operação disponíveis e não desconta custos. Por exemplo, um P&amp;L de −20 com risco inicial de 40 resulta em −0,5R.</p>
    <form class="home-goal-form">
      <label class="risk-return-option"><input type="checkbox" name="includePrices" ${S.riskReturn?.includePrices !== false ? "checked" : ""}> Incluir R por preços quando faltar R líquido</label>
      ${currency ? `<label>Risco inicial sugerido · ${esc(currency)}
        <input type="text" inputmode="decimal" name="risk" value="${suggestion === null ? "" : esc(suggestion)}" placeholder="Opcional">
      </label><p>Essa sugestão aparece no Diário. Aplique apenas quando o valor corresponder ao risco inicial da operação.</p>` :
        "<p>Defina a moeda da conta no perfil para salvar uma sugestão de risco monetário.</p>"}
      <button class="b" type="submit">Salvar configuração</button>
    </form>`);
  const form = dialog.querySelector("form");
  form.onsubmit = (event) => {
    event.preventDefault();
    if (owner !== K) return;
    const raw = form.elements.risk?.value.trim() || "";
    const risk = diaryNumericValue(raw);
    const status = dialog.querySelector("[role=status]");
    if (raw && !(risk > 0)) {
      status.textContent = "Informe um risco inicial maior que zero ou deixe o campo vazio.";
      return;
    }
    const suggestions = { ...S.riskReturn?.suggestions };
    if (currency) {
      if (risk === null) delete suggestions[currency];
      else suggestions[currency] = risk;
    }
    const next = {
      ...S,
      riskReturn: { includePrices: form.elements.includePrices.checked, suggestions },
    };
    try {
      persistState(next);
    } catch {
      status.textContent = "Não foi possível salvar a configuração. Tente novamente.";
      return;
    }
    S = next;
    dialog.close();
    R();
  };
}

function smcWeekCard(week, routine) {
  const risk = week.r;
  const displayR = (value) => value === null ? "—" : shareR(value).replace(".", ",");
  return smcHomeCard("ana", "Resumo da Semana", `
    <div class="home-week-result"><strong class="${risk.total === null ? "" : cl(risk.total)}">${displayR(risk.total)}</strong>
      ${eliteDashSpark([0, ...risk.curve], "#23cdf5", "home-week-spark-area")}</div>
    <dl class="home-week-metrics">
      <div><dt>Trades</dt><dd>${week.stats.n}</dd></div>
      <div><dt>Win rate</dt><dd>${week.stats.n ? week.stats.wr.toFixed(1).replace(".", ",") + "%" : "—"}</dd></div>
      <div><dt>Retorno médio dos ganhos</dt><dd title="${risk.knownWins}/${week.stats.w} operações vencedoras com R disponível">${displayR(risk.avgWinR)}</dd></div>
      <div><dt>Performance</dt><dd class="${risk.total === null ? "" : cl(risk.total)}">${displayR(risk.total)}</dd></div>
    </dl>${risk.n < week.stats.n || risk.priceN || risk.estimatedN ? `<small class="home-card-foot">${smcRiskCoverage(week)}${risk.priceN ? " · sem custos no R por preços" : ""}${risk.estimatedN ? " · inclui P&amp;L estimado" : ""}</small>` : ""}
    ${smcWeeklyGoal(routine)}`,
    '<div class="home-week-controls"><button onclick="growthOpenReview(\'week\')">Semana atual</button><button class="home-week-risk-settings" aria-label="Configurar R" title="Configurar R" onclick="smcOpenRiskReturn()">' + terminalIcon("settings") + '</button></div>');
}

function smcRecentClosedTrades() {
  return insUniverse().filter((t) => day(t) <= taDailyDate())
    .sort((a, b) => b.close.localeCompare(a.close)).slice(0, 12);
}

function smcAdherenceCard() {
  const rows = smcRecentClosedTrades();
  const process = panelProcess(rows);
  const followed = process.checked.filter(({ c }) => c.plan === true).length;
  const missed = process.plan.n - followed;
  const parts = [
    { label: "Seguiu o plano", n: followed, color: "#2bd98c" },
    { label: "Fora do plano", n: missed, color: "#ed506b" },
    { label: "Sem avaliação", n: rows.length - process.plan.n, color: "#345574" },
  ];
  const rate = process.plan.value;
  const ring = [{ ...parts[0], color: "#24cdf5" }, parts[1]];
  const percent = rate === null ? "—" : Math.round(rate) + "%";
  return smcHomeCard("risk", "Aderência ao Plano",
    eliteDashDistribution(parts, percent, "Aderência entre operações avaliadas", ring) +
    `<small class="home-card-foot">${process.plan.n} de ${rows.length} operação(ões) avaliada(s)</small>`,
    '<button onclick="smcOpenMetricsCoverage(\'recent\')">Avaliar</button>');
}

function smcEconomicCard() {
  const events = smcSessionUpcomingEvents();
  const connection = taDailyConnection();
  const request = taDailyRequestState("events", taDailyDate());
  const empty = !connection.ready ? connection.text
    : request.status === "loading" ? "Consultando o calendário…"
    : request.status === "error" ? "Calendário indisponível. Abra o calendário para tentar novamente."
    : "Nenhum próximo evento de médio ou alto impacto na cobertura disponível.";
  return smcHomeCard("cal", "Próximos Eventos Econômicos",
    events.length ? `<div class="home-economic-list">${events.map((e) => `<button class="reference-event home-economic-event" data-time="${esc(e.time)}" data-currency="${esc(e.currency)}" onclick="taOpenUpcomingEvent(this.dataset.time,this.dataset.currency)">
      <b class="impact-${e.impact}" role="img" aria-label="Impacto ${e.impact === "high" ? "alto" : "médio"}" title="Impacto ${e.impact === "high" ? "alto" : "médio"}">${taEventStars(e.impact)}</b>
      <span>${esc(e.currency)} · ${esc(e.name)}</span><time>${esc(taDailyFormatTime(e.time, SessionEngine.zonedParts(new Date(e.time), taProfile().timezone).date === taDailyDate() ? undefined : { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }))}</time>
    </button>`).join("")}</div>` : `<p>${esc(empty)}</p>`,
    '<button onclick="taGo(\'economic\')">Ver todos</button>');
}

function smcFocusCard(routine) {
  const criteria = taCurrentPlan()?.criteria?.filter((c) => c.required !== false).slice(0, 3) || [];
  const focus = taBriefingHasResult() ? taBriefing.result.action : experienceModel().focus;
  const ready = taConnection.authenticated && taConnection.services?.ai;
  return smcHomeCard("target", "Foco do Dia", `${smcDailyChecklist(routine)}
    <details class="home-focus-detail"><summary>Orientação do dia</summary><p>${esc(focus)}</p>
    ${criteria.length ? `<ul>${criteria.map((c) => `<li>${esc(c.label || c.definition)}</li>`).join("")}</ul>` : ""}
    ${ready ? `<button class="b s" onclick="taGenerateBriefing()" ${taBriefing.pending ? "disabled" : ""}>${taBriefing.pending ? "Preparando…" : "Atualizar com IA"}</button>` : '<button class="b s" onclick="taGo(\'settings\')">Conectar IA</button>'}
    </details>`, '<button onclick="smcPrepareSession()">Preparar</button>');
}

function smcDecisionCard() {
  const today = taDailyDate();
  const zone = taProfile().timezone;
  const log = growthData().checkins.filter((entry) =>
    GrowthEngine.emotions[entry.emotion] && Number.isFinite(Date.parse(entry.at)) &&
    Date.parse(entry.at) <= Date.now() && GrowthEngine.logDate(entry, zone) === today
  ).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  const emotion = log && GrowthEngine.emotions[log.emotion];
  return smcHomeCard("ins", "Estado de Decisão",
    emotion ? `<strong class="home-decision-state ${["calm", "confident"].includes(log.emotion) ? "home-decision-ready" : ""}">${esc(emotion[0])}</strong><p>${esc(emotion[1])}</p>` :
      '<p>Registre como você está se sentindo antes de operar.</p>',
    '<button onclick="growthCheckin()">Check-in</button>', "brain");
}
function smcRiskCoverage(week) {
  const { n, priceN } = week.r;
  return priceN
    ? `${n}/${week.stats.n} com R (${priceN} por preços)`
    : `${n}/${week.stats.n} com R líquido`;
}

function smcMetricsCoverage(week) {
  const count = week.stats.n;
  const complete = count > 0 && week.r.n === count && week.process.plan.n === count;
  const message = count === 0
    ? "Registre ativo, fechamento e resultado líquido para começar."
    : complete
      ? `${smcRiskCoverage(week)} · todas com avaliação do plano.`
      : `${smcRiskCoverage(week)} · ${week.process.plan.n}/${count} com avaliação do plano`;
  return `<section class="scene-card home-coverage">
    <div><h2>Dados da sua semana</h2><p>${esc(message)}</p></div>
    <button class="b s" onclick="smcOpenMetricsCoverage()">${count && !complete ? "Completar registros" : "Como as métricas são calculadas"}</button>
  </section>`;
}

function smcOpenMetricsCoverage(scope = "week") {
  const recent = scope === "recent";
  const process = recent ? panelProcess(smcRecentClosedTrades()) : taDailyWeekStats().process;
  const pending = process.checked.flatMap(({ t, c }) => {
    const r = performanceTradeR(t);
    const missing = [
      !recent && r.value === null ? (r.source === "excluded" ? "R por preços desativado" : "Dados para calcular R") : "",
      c.plan == null ? "Avaliação do plano" : "",
    ].filter(Boolean);
    return missing.length ? [{ t, missing }] : [];
  }).sort((a, b) => b.t.close.localeCompare(a.t.close));
  growthDialog(recent ? "Avaliar aderência ao plano" : "Dados das métricas", `
    <p><strong>Resultado e taxa de acerto:</strong> registre o fechamento e o P&amp;L líquido, incluindo empates. O ativo, a estratégia e o setup permitem detalhar o Painel.</p>
    <p><strong>R líquido:</strong> preencha o risco inicial na moeda da operação ou informe o R líquido realizado. Em Configurar R, você pode incluir operações calculadas por preços, sem descontar custos.</p>
    <p><strong>Aderência:</strong> avalie se seguiu o plano na ficha da operação. Registros sem avaliação aparecem separados e podem deixar a cobertura insuficiente para calcular a taxa.</p>
    <p><strong>Retorno e saldo:</strong> confirme o capital inicial da conta e registre depósitos e saques em Risco &amp; Capital.</p>
    ${recent && !pending.length ? `<p>${process.checked.length ? "As operações recentes já foram avaliadas." : "Nenhuma operação fechada para avaliar."}</p>` : ""}
    ${pending.length ? `<ul class="home-coverage-list">${pending.slice(0, 12).map(({ t, missing }) =>
      `<li><span><strong>${esc(t.symbol || "Operação")}</strong> · ${esc(day(t))}<br><small>${missing.join(" · ")}</small></span><button class="b s" data-id="${esc(t.id)}" onclick="this.closest('dialog').close();taGo('trades');edit(this.dataset.id)">Editar operação</button></li>`
    ).join("")}</ul>` : ""}
    <div class="row"><button class="b s" onclick="smcOpenRiskReturn()">Configurar R</button>
    <button class="b s" onclick="this.closest('dialog').close();taGo('trades')">Abrir Diário</button>
    <button class="b s" onclick="this.closest('dialog').close();taGo('dash');panelSwitch('capital')">Risco &amp; Capital</button></div>`);
}

const smcRoutineSteps = [
  ["plan", "Revisar o plano"],
  ["risk", "Conferir o risco"],
  ["calendar", "Verificar o calendário econômico"],
];

function smcRoutine(today = taDailyDate()) {
  const data = S.homeRoutine || {};
  const dates = GrowthEngine.bounds("week", today);
  const checkinDays = new Set(growthData().checkins
    .filter((log) => GrowthEngine.emotions[log.emotion] && Number.isFinite(Date.parse(log.at)) && Date.parse(log.at) <= Date.now())
    .map((log) => GrowthEngine.logDate(log, taProfile().timezone)));
  const daySteps = data.days?.[today] || {};
  const target = Object.entries(data.targets || {})
    .filter(([week, value]) => week <= dates.from && Number.isInteger(value) && value >= 0 && value <= 7)
    .sort(([a], [b]) => b.localeCompare(a))[0]?.[1] || 0;
  const prepared = [...checkinDays].filter((date) =>
    date >= dates.from && date <= today &&
    smcRoutineSteps.every(([key]) => data.days?.[date]?.[key] === true)
  ).length;
  return { today, week: dates.from, daySteps, checkin: checkinDays.has(today), target, prepared };
}

function smcDailyChecklist(routine = smcRoutine()) {
  return `<div class="home-checklist" data-routine-date="${esc(routine.today)}">
    ${smcRoutineSteps.map(([key, label]) => `<label><input type="checkbox" data-routine-step="${key}" ${routine.daySteps[key] === true ? "checked" : ""} onchange="smcSaveDailyStep(this)">${label}</label>`).join("")}
    <button type="button" class="home-checkin-step" onclick="growthCheckin()">
      <span aria-hidden="true">${routine.checkin ? "✓" : "○"}</span>
      <span>${routine.checkin ? "Check-in registrado" : "Fazer check-in emocional"}</span>
    </button>
    <p class="home-routine-error" aria-live="polite"></p>
  </div>`;
}

function smcStoreRoutine(data) {
  const next = { ...S, homeRoutine: data };
  persistState(next);
  S = next;
}

function smcSaveDailyStep(input) {
  const checklist = input.closest("[data-routine-date]");
  const error = checklist.querySelector(".home-routine-error");
  const date = checklist.dataset.routineDate;
  const key = input.dataset.routineStep;
  error.textContent = "";
  if (date !== taDailyDate()) {
    input.checked = !input.checked;
    error.textContent = "O dia mudou. Reabra a Home para ver o checklist de hoje.";
    return;
  }
  if (!smcRoutineSteps.some(([step]) => step === key)) return;
  const data = S.homeRoutine || {};
  try {
    smcStoreRoutine({ ...data, days: {
      ...data.days,
      [date]: { ...data.days?.[date], [key]: input.checked },
    } });
  } catch {
    input.checked = !input.checked;
    error.textContent = "Não foi possível salvar. Tente novamente.";
    return;
  }
  smcRefreshRoutine();
}

function smcWeeklyGoal(routine) {
  return `<button class="home-week-goal" type="button" onclick="smcEditWeeklyGoal()">
    <span>Meta semanal</span>
    ${routine.target ? `<progress aria-label="Dias de preparação concluídos" max="${routine.target}" value="${Math.min(routine.prepared, routine.target)}"></progress>
      <strong>${routine.prepared}/${routine.target} dias</strong>` : "<strong>Definir meta ›</strong>"}
  </button>`;
}

function smcEditWeeklyGoal() {
  const routine = smcRoutine();
  const dialog = growthDialog("Meta semanal de preparação", `
    <p>Escolha em quantos dias quer concluir o Foco do Dia. O progresso conta cada data uma vez, usando o checklist e o check-in que você já salvou.</p>
    <p>${routine.prepared} dia(s) de preparação concluído(s) nesta semana.</p>
    <form class="home-goal-form">
      <label>Dias por semana<input type="number" name="target" min="1" max="7" step="1" required value="${routine.target || ""}" inputmode="numeric"></label>
      <div class="row"><button class="b" type="submit">Salvar meta</button>
      ${routine.target ? '<button class="b s" type="button" data-remove-goal>Remover meta</button>' : ""}</div>
      <small>A meta se repete nas próximas semanas até você alterá-la.</small>
    </form>`);
  const form = dialog.querySelector(".home-goal-form");
  function save(target) {
    const status = dialog.querySelector("[role=status]");
    if (smcRoutine().week !== routine.week) {
      status.textContent = "A semana mudou. Reabra a meta para atualizar.";
      return;
    }
    const data = S.homeRoutine || {};
    try {
      smcStoreRoutine({ ...data, targets: { ...data.targets, [routine.week]: target } });
    } catch {
      status.textContent = "Não foi possível salvar a meta. Tente novamente.";
      return;
    }
    dialog.close();
    smcRefreshRoutine();
    document.querySelector(".home-overview .home-week-goal")?.focus();
  }
  form.onsubmit = (event) => {
    event.preventDefault();
    if (form.reportValidity()) save(form.elements.target.valueAsNumber);
  };
  const remove = form.querySelector("[data-remove-goal]");
  if (remove) remove.onclick = () => save(0);
}

function smcRefreshRoutine() {
  if (!document.querySelector(".home-overview, [data-routine-date]")) return;
  const routine = smcRoutine();
  document.querySelectorAll("[data-routine-date]").forEach((checklist) => {
    if (checklist.dataset.routineDate !== routine.today) return;
    checklist.querySelectorAll("[data-routine-step]").forEach((input) => {
      input.checked = routine.daySteps[input.dataset.routineStep] === true;
    });
    const checkin = checklist.querySelector(".home-checkin-step");
    checkin.children[0].textContent = routine.checkin ? "✓" : "○";
    checkin.children[1].textContent = routine.checkin ? "Check-in registrado" : "Fazer check-in emocional";
  });
  const goal = document.querySelector(".home-overview .home-week-goal");
  if (goal) goal.outerHTML = smcWeeklyGoal(routine);
}

// Rendering stays local; no extra model calls or changes to stored trading data.
matchMedia("(max-width:760px)").addEventListener("change", () => {
  if (["home", "dash"].includes(tab) && (!CLOUD_BOOT || eliteCloud.ready)) R();
});

// Disclosure state belongs to the view; opening or closing never changes filters.
const smcFilterDisclosure = new Map();
function smcRememberFilters(node) {
  if (node.isConnected) smcFilterDisclosure.set(node.dataset.view, node.open);
}
function filt() {
  const names = {
      all: "Todo o histórico",
      today: "Hoje",
      quarter: "3 meses",
      half: "6 meses",
      week: "Esta semana",
      month: "Este mês",
      lastmonth: "Mês passado",
      7: "Últimos 7 dias",
      30: "Últimos 30 dias",
      90: "Últimos 90 dias",
      year: "Este ano",
      custom: "Período personalizado",
    },
    date = (value) => (value ? value.split("-").reverse().join("/") : ""),
    range =
      rangePreset === "custom"
        ? [date(F.from) || "Início", date(F.to) || "Hoje"].join(" – ")
        : names[rangePreset] || "Todo o histórico",
    active = [
      range,
      F.sym,
      F.strat,
      tab === "dash" ? eliteDashSession : "",
      tab === "dash" && eliteDashUnit === "r" ? "R realizado" : "",
    ].filter(Boolean),
    changed = !!(
      F.from ||
      F.to ||
      F.sym ||
      F.strat ||
      (tab === "dash" && eliteDashSession)
    );
  return `<details class="smc-filters-disclosure" data-view="${esc(tab)}" ${smcFilterDisclosure.get(tab) ? "open" : ""} ontoggle="smcRememberFilters(this)"><summary><span class="smc-filter-label">${terminalIcon("filter")}<b>Filtros</b>${changed ? '<i aria-label="Filtros ativos"></i>' : ""}</span><span class="smc-filter-summary">${active.map(esc).join(" · ")}</span><span class="smc-filter-chevron" aria-hidden="true">⌄</span></summary><div class="smc-filter-fields">${filterFields()}${tab === "dash" ? smcDashboardFilterControls(ft()) : ""}</div></details>`;
}

function smcSessionUpcomingEvents() {
  const currencies = taDailyCurrencies();
  const all = taUpcomingEvents(Infinity).filter(e => e.impact === "high" || e.impact === "medium");
  const relevant = all.filter(e => e.currency === "ALL" || currencies.includes(e.currency));
  const source = relevant.length ? relevant : all;
  // Keep chronological order inside each group without dropping later releases.
  const inside = [], outside = [];
  for (const event of source) {
    (taDailyEventWindow(event).withinSession ? inside : outside).push(event);
  }
  return inside.concat(outside);
}
