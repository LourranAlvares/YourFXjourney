/* Original terminal components. Financial calculations remain in the journal. */
const terminalCharts = new Map();
const terminalNavState = { top: 0, route: null };
let terminalChartSequence = 0;
const terminalWindows = new Map();
let terminalCollapsed = false;
try {
  terminalCollapsed = localStorage.getItem("yfx-terminal-nav") === "collapsed";
} catch {}
function terminalIcon(name) {
  // All pictograms share a 24px vector grid, rounded strokes and semantic names.
  const paths = {
    award:
      "M8 3h8v7a4 4 0 0 1-8 0z M8 5H4v3a4 4 0 0 0 4 4 M16 5h4v3a4 4 0 0 1-4 4 M12 14v5 M8 21h8 M9 19h6",
    achievements:
      "M8 3h8v7a4 4 0 0 1-8 0z M8 5H4v3a4 4 0 0 0 4 4 M16 5h4v3a4 4 0 0 1-4 4 M12 14v5 M8 21h8",
    globe: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20 M2 12h20 M12 2c6 6 6 14 0 20-6-6-6-14 0-20 M4.5 6.5h15 M4.5 17.5h15",
    brain: "M12 18V5a3 3 0 0 0-5.8-1A4 4 0 0 0 3 10a4 4 0 0 0 .8 6.8A4 4 0 0 0 12 18Zm0 0a4 4 0 0 0 8.2-1.2A4 4 0 0 0 21 10a4 4 0 0 0-3.2-6A3 3 0 0 0 12 5 M3 10h4m0-4v2m-3 8h3v-3m14-3h-4m0-4v2m3 8h-3v-3",
    plus: "M12 5v14 M5 12h14",
    exchange: "M3 7h18 M7 3 3 7l4 4 M21 17H3 M17 13l4 4-4 4",
    trend: "M3 17l6-7 5 3 7-8 M16 5h5v5",
    decline: "M3 6l6 7 5-3 7 8 M16 18h5v-5",
    stack: "m12 3 9 5-9 5-9-5z M3 12l9 5 9-5 M3 16l9 5 9-5",
    cross: "M4 4l16 16 M15 20h5v-5 M20 4 4 20 M4 15v5h5",
    user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M4 21v-2a8 5 0 0 1 16 0v2z",
    help: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20 M9 8a3 3 0 1 1 4 3c-1 .5-1 1.5-1 3 M12 17h.01",
    play: "M8 5l12 7-12 7z",
    target: "M12 3a9 9 0 1 0 9 9 M12 6a6 6 0 1 0 6 6 M12 9a3 3 0 1 0 3 3 M12 12l9-9 M17 3h4v4",
    crown: "m3 6 4 4 5-6 5 6 4-4-2 13H5z M6 16h12",
    camera: "M4 6h4l2-3h4l2 3h4a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Zm8 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
    community: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M2 21v-2a7 5 0 0 1 14 0v2z M17 4a3 3 0 0 1 0 6 M18 14a4 4 0 0 1 4 4v3",
    list: "M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1",
    like: "M7 10v11H3V10h4Zm0 1 4-8c2 0 3 1 3 3l-1 4h6a2 2 0 0 1 2 2l-2 7a2 2 0 0 1-2 2H7",
    comment: "M21 11a8 8 0 0 1-8 8H8l-5 2 1-4a8 8 0 0 1 6-14h3a8 8 0 0 1 8 8Z",
    bookmark: "M6 3h12v18l-6-4-6 4Z",
    "share-link": "M6 12l12-7 M6 12l12 7 M5 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4 M19 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4 M19 18a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
    people: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M2 21v-2a7 5 0 0 1 14 0v2z M17 4a3 3 0 0 1 0 6 M18 14a4 4 0 0 1 4 4v3",
    home: "m3 10 9-7 9 7 M5 9v12h14V9 M9 21v-8h6v8",
    dash: "M3 3v18h18 M6 15l4-5 4 3 6-8",
    trades:
      "M5 3h12a2 2 0 0 1 2 2v16H6a3 3 0 0 1 0-6h13 M5 3v12 M8 7h7 M8 11h5 M6 18h10",
    cal: "M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2 M7 3v4 M17 3v4 M3 10h18 M7 14h2 M12 14h2 M7 18h2",
    analyst:
      "M3 3h13v14H3z M6 12V9 M9 12V6 M12 12v-2 M16 13a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M19 20l3 3",
    filter: "M4 6h16 M7 12h10 M10 18h4",
    search: "M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14 m5-2 6 6",
    plan: "M9 4H6a2 2 0 0 0-2 2v14h16V6a2 2 0 0 0-2-2h-3 M9 2h6v5H9z M8 12l2 2 5-5 M8 18h8",
    economic: "M4 4h16v17H4z M7 8h4v4H7z M14 8h3 M14 11h3 M7 16h10",
    idea: "M9 18h6 M10 21h4 M8 14a6 6 0 1 1 8 0l-1 2H9z M12 1v1 M2 9h1 M21 9h1 M4 3l1 1 M20 3l-1 1",
    alert:
      "M6 18v-7a6 6 0 0 1 12 0v7 M4 18h16v3H4z M12 1v2 M3 5l2 2 M21 5l-2 2 M10 9h2v5",
    gold: "M4 9h16l2 10H2z M4 9l4-4h8l4 4 M8 5l-2 10 M16 5l2 10 M2 19l4-4h12l4 4",
    coin: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20 M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12",
    crypto: "m12 3 8 9-8 9-8-9z M4 12l8 4 8-4 M12 3v18",
    bitcoin:
      "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20 M8 7h6a2.5 2.5 0 0 1 0 5H9h5a2.5 2.5 0 0 1 0 5H8 M9 7v10 M11 5v2 M14 5v2 M11 17v2 M14 17v2",
    assets: "M3 8h7l2 3h9v10H3z M3 8V5h7l2 3h7v3",
    oil: "M7 5h10v15H7z M6 5h12 M6 20h12 M7 9h10 M7 16h10 M11 9l-2 4a3 3 0 0 0 6 0l-2-4",
    stock: "M3 21V7l6 3V3h12v18z M13 7h4 M13 11h4 M13 15h4 M6 15v2",
    index: "M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z",
    ins: "M3 12h4l3-7 4 14 3-7h4",
    rev: "M5 3h10l4 4v14H5z M14 3v5h5 M8 12l2 2 4-4 M8 18h8",
    ana: "M4 20V10h4v10 M10 20V4h4v16 M16 20V7h4v13",
    pat: "M4 7h5l3 10h8 M4 17h5L12 7h8 M3 5v4 M21 5v4 M3 15v4 M21 15v4",
    risk: "m12 3-9 4v6c0 4 9 8 9 8s9-4 9-8V7z M12 8v5 M12 16v1",
    str: "M5 21V3h14l-3 5 3 5H5",
    share: "M5 5h14v16H5z M8 3v4 M16 3v4 M5 10h14 M9 16l3-3 3 3 M12 13v6",
    settings:
      "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2",
    clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v5l3 2",
    admin:
      "M12 3 3 7v6c0 4 9 8 9 8s9-4 9-8V7z M12 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4 M8 17c0-4 8-4 8 0",
    menu: "M4 6h16 M4 12h16 M4 18h16",
    sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.5 1.5 M17.5 17.5 19 19 M5 19l1.5-1.5 M17.5 6.5 19 5",
    moon: "M20.9 13A9 9 0 0 1 11 3a7 7 0 1 0 9.9 10z",
    contrast:
      "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 3v18 M12 3a9 9 0 0 1 0 18z",
    arrow: "M5 12h14 m-5-5 5 5-5 5",
    open: "M6 18 18 6 M6 6h12v12",
    tools: "M14 6a5 5 0 0 0-6 6l-5 5 4 4 5-5a5 5 0 0 0 6-6l-3 3-4-4z",
  };
  const path = paths[name];
  // Missing mappings render no decoration instead of an unrelated chart.
  return path
    ? `<svg class="elite-icon" data-icon="${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${path}"/></svg>`
    : "";
}

function terminalToggleNav() {
  if (innerWidth <= 760 && typeof eliteMobileToggle === "function") {
    eliteMobileToggle();
    return;
  }
  terminalCollapsed = !terminalCollapsed;
  try {
    localStorage.setItem(
      "yfx-terminal-nav",
      terminalCollapsed ? "collapsed" : "expanded",
    );
  } catch {}
  R();
}
function terminalBackdrop() {
  if (document.querySelector(".terminal-market-backdrop")) return;
  const layer = document.createElement("div");
  layer.className = "terminal-market-backdrop";
  layer.setAttribute("aria-hidden", "true");
  layer.setAttribute("role", "presentation");
  const candles = Array.from({ length: 48 }, (_, i) => {
    const x = i * 40 + 8,
      center = 150 + Math.sin(i * 0.55) * 56 + Math.cos(i * 0.19) * 30,
      body = 12 + ((i * 13) % 35),
      up = i % 3 !== 0;
    return `<g class="ambient-candle ${up ? "ambient-rise" : "ambient-fall"}"><line x1="${x}" x2="${x}" y1="${center - body - 20}" y2="${center + body + 18}"/><rect x="${x - 6}" y="${center - body / 2}" width="12" height="${body}" rx="2"/></g>`;
  }).join("");
  const points = Array.from(
    { length: 97 },
    (_, i) =>
      `${i * 20},${230 + Math.sin(i * 0.23) * 48 + Math.cos(i * 0.11) * 24 - i * 0.6}`,
  ).join(" ");
  layer.innerHTML = `<svg viewBox="0 0 1920 400" preserveAspectRatio="none" focusable="false"><g class="ambient-market-track">${candles}<g transform="translate(1920 0)">${candles}</g></g><g class="ambient-price-track"><polyline points="${points}"/><polyline points="${points}" transform="translate(1920 0)"/></g></svg>`;
  document.body.prepend(layer);
}
function terminalBeginRender() {
  terminalNavState.top = document.querySelector("#nav")?.scrollTop || 0;
  if (typeof premiumBeforeRender === "function") premiumBeforeRender();
  document.body.classList.add("elitex-unified", "smc-shell");
  terminalBackdrop();
  terminalCharts.clear();
  if (typeof premiumKeepExpanded === "function") premiumKeepExpanded();
  terminalChartSequence = 0;
  document.body.classList.toggle("terminal-collapsed", terminalCollapsed);
  document.body.dataset.workspace = tab;
}
function terminalLegacyTopbar() {
  const title = tabs.find((t) => t[0] === tab)?.[1] || "Início";
  return `<div class="terminal-topbar"><div class="terminal-breadcrumb"><button class="terminal-icon-button" onclick="terminalToggleNav()" aria-label="${terminalCollapsed ? "Expandir" : "Recolher"} navegação" aria-expanded="${!terminalCollapsed}">☰</button><span class="terminal-wordmark">SMC <strong>ELITE</strong><span> / </span></span><span>${esc(title)}</span></div><div class="terminal-top-status">${accountCurrencyControl()}<span class="terminal-storage" title="Trades e planos permanecem no armazenamento deste navegador">Dados neste navegador</span><button class="terminal-connection" onclick="taGo('settings')"><i class="${taConnection.authenticated ? "connected" : ""}"></i><span class="terminal-connection-label">${esc(taApiState())}</span></button></div></div>`;
}
function terminalChart(
  data,
  {
    id,
    height = 300,
    format = money,
    label = "Performance",
    daily = false,
    includeZero = true,
    readout = false,
    color = null,
    netFormat = money,
    skin = null,
  } = {},
) {
  id = id || "terminal-chart-" + ++terminalChartSequence;
  const signature = data.map((p) => p.date + ":" + p.value).join("|");
  let windowState = terminalWindows.get(id);
  if (!windowState || windowState.signature !== signature) {
    windowState = { signature, start: 0, end: data.length };
    terminalWindows.set(id, windowState);
  }
  const model = {
    id,
    data,
    height,
    format,
    label,
    daily,
    includeZero,
    readout,
    color,
    netFormat,
    skin,
    state: windowState,
  };
  terminalCharts.set(id, model);
  return `<div class="terminal-chart" data-terminal-chart="${id}" role="group" aria-label="${esc(label)}">${terminalDrawChart(model)}</div>`;
}
function terminalDrawChart(model) {
  const { id, data, height: H, format, label, daily, readout, state } = model;
  const dashboard = model.skin === "dashboard";
  const visible = data.slice(state.start, state.end),
    n = visible.length;
  if (!n)
    return '<div class="empty-chart"><b>Aguardando operações</b><span>O gráfico usa somente seus registros.</span></div>';
  const W =
      model.plotWidth ||
      Math.max(
        290,
        Math.min(
          1200,
          window.innerWidth - (window.innerWidth > 760 ? 260 : 40),
        ),
      ),
    T = dashboard ? 16 : 20,
    B = H - (dashboard ? 27 : 34),
    R = W - (dashboard ? 14 : 114);
  const lo = Math.min(
      ...(model.includeZero === false ? [] : [0]),
      ...visible.map((p) => p.value),
    ),
    hi = Math.max(
      ...(model.includeZero === false ? [] : [0]),
      ...visible.map((p) => p.value),
    ),
    span = hi - lo || Math.max(1, Math.abs(hi) * 0.01),
    min = lo - span * 0.08,
    max = hi + span * 0.08;
  const L = dashboard ? Math.min(100, Math.max(34, 8 + Math.max(format(min).length, format(max).length) * 7)) : 14;
  const x = (i) => (n === 1 ? (L + R) / 2 : L + (i / (n - 1)) * (R - L)),
    y = (v) => B - ((v - min) / (max - min)) * (B - T);
  const areaBase = Math.max(T, Math.min(B, y(0)));
  model.geometry = { W, L, T, B, R, x, y, visible };
  const describe = (p) =>
    `${p.date} · ${label}: ${format(p.value)}${p.net != null ? " · Resultado diário: " + (model.netFormat || money)(p.net) : ""}${p.n != null ? " · " + p.n + " trades" : ""}${p.r != null ? " · " + p.r.toFixed(2) + "R" : ""}${p.coverage != null ? " · " + p.coverage + " com risco" : ""}`;
  model.describe = describe;
  let grid = "";
  for (let i = 0; i <= 4; i++) {
    const v = min + ((max - min) * i) / 4,
      Y = y(v);
    grid += `<line x1="${L}" x2="${R}" y1="${Y}" y2="${Y}" class="terminal-gridline"/><text x="${dashboard ? L - 7 : R + 12}" y="${Y + 4}" ${dashboard ? 'text-anchor="end"' : ""} class="terminal-axis">${esc(format(v))}</text>`;
  }
  const dates = [
    ...new Set(
      dashboard && n <= 7 && R - L >= 48 * n
        ? visible.map((_, i) => i)
        : R - L < 400
          ? [0, n - 1]
          : [0, Math.floor((n - 1) / 3), Math.floor(((n - 1) * 2) / 3), n - 1],
    ),
  ];
  const dateFormat = dashboard && new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" });
  for (const i of dates) {
    const date = visible[i].date;
    const displayDate = dateFormat && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date))
      ? dateFormat.format(new Date(date)).replace(" de ", " ").replace(".", "")
      : date;
    grid += `<line x1="${x(i)}" x2="${x(i)}" y1="${T}" y2="${B}" class="terminal-gridline"/><text x="${x(i)}" y="${H - 10}" text-anchor="${i === 0 ? "start" : i === n - 1 ? "end" : "middle"}" class="terminal-axis">${esc(displayDate)}</text>`;
  }
  const color =
      model.color ||
      (visible.at(-1).value < 0
        ? "var(--r)"
        : visible.at(-1).value > 0
          ? "var(--g)"
          : "var(--secondary)"),
    points = visible.map((p, i) => x(i) + "," + y(p.value)).join(" ");
  const graph = daily
    ? visible
        .map((p, i) => {
          const width = Math.min(40, ((R - L) / n) * 0.65);
          return `<rect x="${x(i) - width / 2}" y="${Math.min(y(0), y(p.value))}" width="${width}" height="${Math.max(1, Math.abs(y(p.value) - y(0)))}" fill="${p.value < 0 ? "var(--r)" : "var(--g)"}" opacity=".75"/>`;
        })
        .join("")
    : dashboard
      ? `<defs><linearGradient id="${id}-area" x1="0" x2="0" y1="0" y2="1"><stop stop-color="${color}" stop-opacity=".42"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
        <polygon points="${x(0)},${B} ${points} ${x(n - 1)},${B}" fill="url(#${id}-area)"/>
        <polyline class="panel-chart-glow" points="${points}" fill="none" stroke="${color}" stroke-width="2.2" vector-effect="non-scaling-stroke"/>
        ${visible.length <= 24 ? visible.map((p, i) => `<circle class="panel-chart-dot" cx="${x(i)}" cy="${y(p.value)}" r="3.2" fill="#bdfbff" stroke="${color}"/>`).join("") : `<circle cx="${x(n - 1)}" cy="${y(visible.at(-1).value)}" r="3" fill="${color}"/>`}`
      : `<polygon points="${x(0)},${areaBase} ${points} ${x(n - 1)},${areaBase}" fill="${color}" opacity=".045"/><polyline points="${points}" fill="none" stroke="${color}" stroke-width="1.6" vector-effect="non-scaling-stroke"/><circle cx="${x(n - 1)}" cy="${y(visible.at(-1).value)}" r="2.5" fill="${color}"/>`;
  let lastBadge = "";
  if (dashboard && !daily) {
    const value = visible.at(-1).value;
    const text = format(value);
    const width = 15 + text.length * 7;
    const px = Math.max(L, Math.min(W - width - 1, x(n - 1) - width / 2));
    const py = Math.max(1, y(value) - 32);
    lastBadge = `<g class="panel-chart-last" aria-hidden="true">
      <rect x="${px}" y="${py}" width="${width}" height="21" rx="6"/>
      <text x="${px + width / 2}" y="${py + 14}" text-anchor="middle">${esc(text)}</text>
    </g>`;
  }
  const marks = visible
    .map(
      (p, i) =>
        `<circle class="chart-point" cx="${x(i)}" cy="${y(p.value)}" r="8" fill="transparent" tabindex="0" role="img" aria-label="${esc(describe(p))}" data-terminal-point="${i}" data-info="${esc(describe(p))}"></circle>`,
    )
    .join("");
  return `<div class="terminal-chart-toolbar"><span class="terminal-chart-label">${esc(label)}</span><div class="terminal-chart-tools"><button type="button" aria-label="Pontos anteriores" data-chart-action="previous" ${state.start === 0 ? "disabled" : ""}>‹</button><button type="button" aria-label="Diminuir zoom" data-chart-action="out" ${n === data.length ? "disabled" : ""}>−</button><span>${n}/${data.length}</span><button type="button" aria-label="Aumentar zoom" data-chart-action="in" ${n <= 2 ? "disabled" : ""}>+</button><button type="button" aria-label="Próximos pontos" data-chart-action="next" ${state.end === data.length ? "disabled" : ""}>›</button><button type="button" aria-label="Restaurar gráfico" data-chart-action="reset">Tudo</button><button type="button" aria-label="${model.expanded ? "Fechar gráfico ampliado" : "Ampliar gráfico"}" data-chart-action="expand">${model.expanded ? "⤡" : "⤢"}</button></div></div><div ${readout ? 'id="chart-readout"' : ""} class="chart-readout" role="status">${esc(describe(visible.at(-1)))}</div><svg class="chart-svg terminal-chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="group" aria-label="${esc(label)} por data" style="height:${H}px">${grid}<line x1="${dashboard ? L : R}" x2="${dashboard ? L : R}" y1="${dashboard ? T : 0}" y2="${dashboard ? B : H}" stroke="var(--bd)"/><line x1="${L}" x2="${R}" y1="${areaBase}" y2="${areaBase}" stroke="var(--mu)" opacity=".25"/>${graph}${lastBadge}<g class="terminal-crosshair" visibility="hidden"><line class="terminal-cross-x" y1="${T}" y2="${B}"/><line class="terminal-cross-y" x1="${L}" x2="${R}"/><circle r="3" fill="${color}"/></g>${marks}</svg><output class="premium-chart-tooltip" aria-hidden="true" hidden></output><div class="terminal-chart-caption">${state.start + 1}–${state.end} de ${data.length} pontos · Cursor / toque para inspecionar · Arraste para navegar · Ctrl + roda para zoom</div>`;
}
function terminalAfterRender() {
  if (typeof eliteEnsureAnalysisSummary === "function")
    eliteEnsureAnalysisSummary();
  if (typeof eliteUpdateProfile === "function") eliteUpdateProfile();
  const nav = document.querySelector("#nav");
  if (nav && innerWidth > 760) {
    nav.scrollTop = terminalNavState.top;
    if (terminalNavState.route !== tab) {
      const active = nav.querySelector('[aria-current="page"]');
      if (active) {
        const a = active.getBoundingClientRect(),
          n = nav.getBoundingClientRect();
        if (a.top < n.top) nav.scrollTop -= n.top - a.top;
        else if (a.bottom > n.bottom) nav.scrollTop += a.bottom - n.bottom;
      }
    }
  }
  terminalNavState.route = tab;

  document.querySelectorAll("[data-terminal-chart]").forEach((element) => {
    const model = terminalCharts.get(element.dataset.terminalChart);
    if (!model) return;
    model.plotWidth = Math.max(260, Math.round(element.clientWidth));
    element.innerHTML = terminalDrawChart(model);
  });
}
function terminalChartAction(id, action) {
  const model = terminalCharts.get(id);
  if (!model) return;
  if (action === "expand") {
    premiumExpandChart(id);
    return;
  }
  if (action === "in" || action === "out") {
    premiumZoom(id, action === "in" ? 0.65 : 1.6);
    return;
  }
  const s = model.state,
    n = s.end - s.start,
    total = model.data.length,
    step = Math.max(1, Math.floor(n / 4));
  if (action === "reset") {
    s.start = 0;
    s.end = total;
  }
  if (action === "in" && n > 2) {
    const size = Math.max(2, Math.ceil(n * 0.65));
    s.start += Math.floor((n - size) / 2);
    s.end = s.start + size;
  }
  if (action === "out") {
    const size = Math.min(total, Math.ceil(n * 1.6));
    s.start = Math.max(
      0,
      Math.min(total - size, s.start - Math.floor((size - n) / 2)),
    );
    s.end = s.start + size;
  }
  if (action === "previous") {
    s.start = Math.max(0, s.start - step);
    s.end = s.start + n;
  }
  if (action === "next") {
    s.end = Math.min(total, s.end + step);
    s.start = s.end - n;
  }
  const element = document.querySelector(`[data-terminal-chart="${id}"]`);
  if (element) premiumRedrawChart(model, element);
}
function terminalInspect(root, index) {
  const model = terminalCharts.get(root.dataset.terminalChart);
  if (!model?.geometry) return;
  const svg = root.querySelector("svg");
  if (model.inspectedSVG === svg && model.inspectedIndex === index) return;
  model.inspectedSVG = svg;
  model.inspectedIndex = index;
  const { visible, x, y } = model.geometry;
  index = Math.max(0, Math.min(visible.length - 1, index));
  const point = root.querySelectorAll(".chart-point")[index];
  if (!point) return;
  const readout = root.querySelector(".chart-readout");
  if (readout.textContent !== point.dataset.info)
    readout.textContent = point.dataset.info;
  const cross = root.querySelector(".terminal-crosshair");
  cross.setAttribute("visibility", "visible");
  cross.querySelector(".terminal-cross-x").setAttribute("x1", x(index));
  cross.querySelector(".terminal-cross-x").setAttribute("x2", x(index));
  cross
    .querySelector(".terminal-cross-y")
    .setAttribute("y1", y(visible[index].value));
  cross
    .querySelector(".terminal-cross-y")
    .setAttribute("y2", y(visible[index].value));
  cross.querySelector("circle").setAttribute("cx", x(index));
  cross.querySelector("circle").setAttribute("cy", y(visible[index].value));
}
document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-chart-action]");
  if (button) {
    const root = button.closest("[data-terminal-chart]");
    terminalChartAction(root.dataset.terminalChart, button.dataset.chartAction);
  }
});
document.addEventListener("focusin", (event) => {
  const point = event.target.closest("[data-terminal-point]");
  if (point)
    terminalInspect(
      point.closest("[data-terminal-chart]"),
      +point.dataset.terminalPoint,
    );
});
function terminalPerformanceChart(ts) {
  const canBalance = S.balanceConfirmed,
    canR = ts.some((t) => t.risk > 0);
  if ((chartMode === "balance" && !canBalance) || (chartMode === "r" && !canR))
    chartMode = "pnl";
  const data =
      chartMode === "balance"
        ? accountHistoryCurve()
        : chartData(ts, chartMode),
    isR = chartMode === "r";
  return `<section class="card terminal-performance"><div class="section-head"><div><div class="eyebrow">Performance da conta</div><h2>Evolução dos resultados</h2><p>${chartMode === "balance" ? "Histórico completo: saldo inicial + resultados fechados. Não inclui posições abertas, depósitos ou saques. Escala vertical ajustada para mostrar a variação do saldo." : "Resultados fechados · período selecionado"}</p></div><button class="b s" onclick="chartMode='balance';R()" ${canBalance ? "" : "disabled"}>Saldo desde o início</button>${!canBalance ? '<button class="b s" onclick="diaryConfigureBalance()">Configurar saldo inicial abaixo</button>' : ""}<label><span class="sr-only">Visualização do gráfico</span><select aria-label="Visualização do gráfico" onchange="chartMode=this.value;R()">${Object.entries(
    chartNames,
  )
    .map(
      ([key, name]) =>
        `<option value="${key}" ${chartMode === key ? "selected" : ""} ${(key === "balance" && !canBalance) || (key === "r" && !canR) ? "disabled" : ""}>${name}</option>`,
    )
    .join(
      "",
    )}</select></label></div>${data.length ? terminalChart(data, { id: "performance", height: 400, label: chartNames[chartMode], format: isR ? (v) => v.toFixed(2) + "R" : money, daily: chartMode === "daily", includeZero: chartMode !== "balance", readout: true }) : '<div class="empty-chart"><b>A sua performance começa aqui</b><span>Adicione ou importe trades para visualizar os resultados.</span><button class="b s" onclick="taGo(\'trades\')">Abrir Trades</button></div>'}<div class="chart-foot"><span>${isR ? "R inclui apenas trades com risco informado." : "Datas e horários seguem os registros originais, sem conversão de fuso."}</span><span>${chartMode === "balance" ? S.trades.filter((t) => t.close && rNumber(t.pnl) !== null).length : ts.length} trades${(chartMode === "balance" ? S.trades : ts).some((t) => t.est) ? " · contém P&L estimado *" : ""}</span></div></section>`;
}
function terminalLine(values, height = 170, dates = []) {
  return terminalChart(
    values.map((value, i) => ({ date: dates[i] || "Trade " + (i + 1), value })),
    { height: Math.max(190, height), label: "Performance registrada" },
  );
}
function terminalBars(groups, keys) {
  keys = keys.filter((key) => Object.hasOwn(groups, key));
  if (!keys.length) return '<p class="mu">Sem dados no período.</p>';
  const maximum = Math.max(
    1e-9,
    ...keys.map((key) => Math.abs(groups[key].net)),
  );
  return `<div class="terminal-bars">${keys
    .map((key) => {
      const s = groups[key],
        negative = s.net < 0;
      return `<div class="terminal-bar-row" tabindex="0" title="${esc(key)} · ${s.n} trades · ${s.wr.toFixed(1)}% win"><div><span>${esc(key)}</span><b class="${cl(s.net)}">${signed(s.net)}</b></div><div class="terminal-bar-track"><i style="${negative ? "right:50%" : "left:50%"};width:${(Math.abs(s.net) / maximum) * 50}%;background:var(--${negative ? "r" : "g"})"></i></div><small>${s.n} trades · ${s.wr.toFixed(0)}% win · PF ${Number.isFinite(s.pf) ? s.pf.toFixed(2) : "∞"}</small></div>`;
    })
    .join("")}</div>`;
}
function terminalDashboardPanels(ts) {
  const s = st(ts),
    dd = chartData(ts, "dd");
  return `<div class="terminal-analysis-grid">${performanceChart(ts)}<aside class="card terminal-context"><div class="section-head"><div><div class="eyebrow">Risco observado</div><h2>Drawdown</h2></div><span class="badge">Fechamento diário</span></div>${dd.length ? terminalChart(dd, { id: "dashboard-drawdown", height: 210, label: "Drawdown", format: money }) : '<p class="mu">Sem operações no período.</p>'}<dl><div><dt>Queda máxima no período</dt><dd class="r">${s.n ? money(s.dd) : "—"}</dd></div><div><dt>R realizado conhecido</dt><dd>${s.rn ? s.totR.toFixed(2) + "R" : "—"}</dd></div><div><dt>Cobertura de risco</dt><dd>${s.rn} / ${s.n} trades</dd></div></dl></aside></div><div class="terminal-breakdowns"><section class="card"><div class="eyebrow">Distribuição do resultado</div><h2>Por ativo</h2>${terminalBars(
    grp(ts, (t) => t.symbol || "Não informado"),
    [...new Set(ts.map((t) => t.symbol || "Não informado"))],
  )}</section><section class="card"><div class="eyebrow">Horário registrado</div><h2>Por sessão</h2>${terminalBars(grp(ts, sess), [...new Set(ts.map(sess))])}<p class="muted-note">Sessões calculadas conforme os horários originais dos trades.</p></section></div><section class="card terminal-recent"><div class="section-head"><h2>Operações recentes</h2><button class="b s" onclick="taGo('trades')">Abrir histórico ↗</button></div>${ts.length ? terminalRecentTrades(ts) : '<p class="mu">Nenhuma operação no período.</p>'}</section>`;
}
function terminalRecentTrades(ts) {
  /* The dashboard privacy preference also covers this supporting table. */
  const rows = [...ts]
    .sort((a, b) => b.close.localeCompare(a.close))
    .slice(0, 5);
  return `<div class="table-wrap"><table><thead><tr><th>Fechamento</th><th>Ativo</th><th>Lado</th><th>P&L</th><th>R realizado</th></tr></thead><tbody>${rows.map((t) => `<tr tabindex="0" data-trade-id="${esc(t.id)}" onclick="edit(this.dataset.tradeId)" onkeydown="if(event.key==='Enter')edit(this.dataset.tradeId)"><td>${esc(t.close.replace("T", " "))}</td><td>${esc(t.symbol)}</td><td>${t.side === "long" ? "Compra" : "Venda"}</td><td class="${cl(t.pnl)}">${signed(t.pnl)}</td><td>${t.risk > 0 ? (t.pnl / t.risk).toFixed(2) + "R" : "—"}</td></tr>`).join("")}</tbody></table></div>`;
}
let terminalTradeSort = { key: "close", direction: -1 };
function terminalSortTrades(key) {
  terminalTradeSort = {
    key,
    direction: terminalTradeSort.key === key ? -terminalTradeSort.direction : 1,
  };
  R();
}
function terminalTradeTable(ts) {
  if (!ts.length) return "";
  const columns = [
    ["close", "Fechamento"],
    ["symbol", "Ativo"],
    ["side", "Lado"],
    ["entry", "Entrada"],
    ["exit", "Saída"],
    ["pnl", "P&L"],
    ["r", "R"],
    ["strategy", "Estratégia"],
  ];
  const value = (t, key) =>
    key === "r" ? (t.risk > 0 ? t.pnl / t.risk : null) : t[key];
  const sorted = [...ts].sort((a, b) => {
    const av = value(a, terminalTradeSort.key),
      bv = value(b, terminalTradeSort.key);
    if (av == null) return bv == null ? 0 : 1;
    if (bv == null) return -1;
    return (
      (typeof av === "number" && typeof bv === "number"
        ? av - bv
        : String(av).localeCompare(String(bv))) * terminalTradeSort.direction
    );
  });
  return `<div class="table-wrap terminal-trade-table"><table><thead><tr>${columns.map(([key, label]) => `<th scope="col" aria-sort="${terminalTradeSort.key === key ? (terminalTradeSort.direction === 1 ? "ascending" : "descending") : "none"}"><button onclick="terminalSortTrades('${key}')">${label}<span aria-hidden="true">${terminalTradeSort.key === key ? (terminalTradeSort.direction === 1 ? "↑" : "↓") : "↕"}</span></button></th>`).join("")}<th scope="col">Diário</th></tr></thead><tbody>${sorted.map((t) => `<tr tabindex="0" data-trade-id="${esc(t.id)}" onclick="edit(this.dataset.tradeId)" onkeydown="if(event.key==='Enter')edit(this.dataset.tradeId)"><td>${esc(t.close.replace("T", " "))}</td><td><b>${esc(t.symbol)}</b></td><td><span class="badge">${t.side === "long" ? "Compra" : "Venda"}</span></td><td>${esc(t.entry ?? "—")}</td><td>${esc(t.exit ?? "—")}</td><td class="${cl(t.pnl)}">${money(t.pnl)}${t.est ? " *" : ""}</td><td class="${cl(t.pnl)}">${t.risk > 0 ? (t.pnl / t.risk).toFixed(2) : "—"}</td><td>${esc(t.strategy)}</td><td>${t.img?.length ? '<span class="badge">Print</span> ' : ""}${t.notes || t.lesson ? '<span class="badge">Nota</span>' : ""}</td></tr>`).join("")}</tbody></table></div>`;
}
