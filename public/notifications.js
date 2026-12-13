const workspaceNotices = {
  owner: "", stream: null, analyses: [], news: [], events: [], seen: {}, delivered: {},
  initialized: false, analysisRequest: null, calendarRequest: null, calendarNext: 0, analysisNext: 0,
  analysisQueued: false, hiddenCountdown: "", toastTimer: null,
};

function workspaceNoticeOwner() {
  return CLOUD_BOOT ? (eliteCloud.ready ? eliteCloud.user?.id : "") : (taDailyConnection().ready ? "local" : "");
}
function workspaceNoticeKey() {
  return "smc-notifications:" + workspaceNotices.owner;
}
function workspaceNoticeSave() {
  const state = workspaceNotices;
  const cutoff = Date.now() - 2 * 86400000;
  for (const entries of [state.seen, state.delivered])
    for (const [id, time] of Object.entries(entries)) if (time < cutoff) delete entries[id];
  try {
    localStorage.setItem(workspaceNoticeKey(), JSON.stringify({
      seen: state.seen, delivered: state.delivered, news: state.news,
    }));
  } catch {}
}
function workspaceNoticeItems() {
  return [...workspaceNotices.analyses, ...workspaceNotices.news].sort((a, b) => b.time - a.time);
}
function workspaceNoticeUnread() {
  return workspaceNoticeItems().filter((item) => !workspaceNotices.seen[item.id]).length;
}
function workspaceNoticeBell() {
  const count = eliteAttentionModel().filter((item) => item.unread).length + workspaceNoticeUnread();
  return `<button class="reference-icon reference-alert ${count ? "has-alerts" : ""}" onclick="eliteOpenAlerts()"
    aria-label="Notificações" title="${count ? count + " nova(s) notificação(ões)" : "Notificações"}">${terminalIcon("alert")}
    ${count ? `<span class="elite-alert-count" aria-hidden="true">${count > 99 ? "99+" : count}</span><span class="sr-only">${count} notificações não lidas</span>` : ""}</button>`;
}
function workspaceNoticeList() {
  const items = workspaceNoticeItems();
  const canEnable = "Notification" in window && Notification.permission === "default";
  return `<section class="workspace-notice-list" aria-label="Comunidade e notícias">
    ${items.length ? items.map((item) => `<article class="elite-attention-item">
      <span class="badge">${item.signal ? "Comunidade" : "Calendário econômico"}${workspaceNotices.seen[item.id] ? "" : " · Nova"}</span>
      <h3>${esc(item.title)}</h3><p>${esc(item.text)}</p>
      <button class="b s" data-notice="${esc(item.id)}" onclick="workspaceOpenNotice(this.dataset.notice)">${item.signal ? "Abrir análise" : "Abrir calendário"}</button></article>`).join("") : "<p>Nenhum aviso recente da Comunidade ou do calendário.</p>"}
    <div class="row">${items.some((item) => !workspaceNotices.seen[item.id]) ? '<button class="b s" onclick="workspaceMarkNotices()">Marcar avisos como lidos</button>' : ""}
    ${canEnable ? '<button class="b s" onclick="workspaceEnableBrowserNotices()">Ativar avisos do navegador</button>' : ""}</div>
    <p data-browser-notice-status role="status"></p></section>`;
}
async function workspaceEnableBrowserNotices() {
  try { await Notification.requestPermission(); } catch {}
  const status = document.querySelector("[data-browser-notice-status]");
  if (status) status.textContent = Notification.permission === "granted"
    ? "Avisos do navegador ativados." : "Os avisos continuam disponíveis dentro do site.";
}
function workspaceNoticeRefresh(force = false) {
  const bell = document.querySelector(".reference-alert");
  if (bell) {
    const container = document.createElement("div");
    container.innerHTML = workspaceNoticeBell();
    if (bell.outerHTML !== container.firstElementChild.outerHTML) {
      const focused = document.activeElement === bell;
      bell.replaceWith(container.firstElementChild);
      if (focused) document.querySelector(".reference-alert")?.focus();
    }
  }
  const section = document.querySelector("#elite-alerts-dialog[open] .workspace-notice-list");
  if (section && (force || !section.contains(document.activeElement))) {
    const markup = workspaceNoticeList();
    const container = document.createElement("div");
    container.innerHTML = markup;
    if (section.outerHTML !== container.firstElementChild.outerHTML) section.replaceWith(container.firstElementChild);
  }
}
function workspaceMarkNotices() {
  for (const item of workspaceNoticeItems()) workspaceNotices.seen[item.id] = Date.now();
  workspaceNoticeSave();
  workspaceNoticeRefresh(true);
}
function workspaceOpenNotice(id) {
  const item = workspaceNoticeItems().find((entry) => entry.id === id);
  if (!item) return;
  workspaceNotices.seen[id] = Date.now();
  workspaceNoticeSave();
  document.getElementById("elite-alerts-dialog")?.close();
  const url = new URL(location.href);
  if (item.signal) {
    url.searchParams.set("signal", item.signal);
    history.replaceState(null, "", url);
    communityInitialLink();
    if (community.owner === eliteCloud.user.id) {
      communityLoad();
      R();
    } else R();
  } else {
    taOpenUpcomingEvent(new Date(item.eventTime).toISOString(), item.currency || "ALL");
  }
}
function workspaceNoticeNode(id) {
  let node = document.getElementById(id);
  if (!node) {
    node = document.createElement("aside");
    node.id = id;
    document.body.append(node);
  }
  return node;
}
function workspaceNotify(items) {
  if ("Notification" in window && Notification.permission === "granted") {
    for (const item of items) {
      try {
        const notice = new Notification(item.title, { body: item.text, tag: item.id });
        notice.onclick = () => {
          window.focus();
          workspaceOpenNotice(item.id);
          notice.close();
        };
      } catch {}
    }
  }
  const [item] = items;
  const toast = workspaceNoticeNode("workspace-notice-toast");
  toast.setAttribute("aria-live", "polite");
  toast.innerHTML = `<div><strong>${esc(item.title)}</strong><p>${esc(item.text)}</p></div>
    <button class="b s" type="button" data-notice="${esc(item.id)}" onclick="workspaceOpenNotice(this.dataset.notice)">Abrir</button>
    <button class="b s" type="button" aria-label="Dispensar aviso" onclick="this.parentElement.hidden=true">×</button>`;
  toast.hidden = false;
  clearTimeout(workspaceNotices.toastTimer);
  workspaceNotices.toastTimer = setTimeout(() => { toast.hidden = true; }, 9000);
}

function workspaceNoticeLoadAnalyses() {
  const state = workspaceNotices;
  if (state.analysisRequest) {
    state.analysisQueued = true;
    return;
  }
  const owner = state.owner;
  state.analysisNext = Date.now() + 45000;
  state.analysisRequest = taApi("/api/community?action=notifications").then((rows) => {
    if (state.owner !== owner || workspaceNoticeOwner() !== owner || !Array.isArray(rows)) return;
    const list = rows.map((row) => ({
      id: "analysis:" + row.id, signal: row.id, time: Date.parse(row.created_at),
      title: "Nova análise · " + communityDisplayName(row.author_name, row.admin),
      text: row.title,
    }));
    const fresh = list.filter((item) => !state.delivered[item.id] && !state.seen[item.id]);
    state.analyses = list;
    for (const item of fresh) state.delivered[item.id] = Date.now();
    if (state.initialized && fresh.length) {
      workspaceNotify(fresh);
      if (tab === "community" && !document.querySelector("dialog[open]") && !community.loading && !community.offset)
        communityLoad();
    }
    state.initialized = true;
    if (fresh.length) workspaceNoticeSave();
    workspaceNoticeRefresh();
  }).catch(() => {}).finally(() => {
    if (state.owner !== owner) return;
    state.analysisRequest = null;
    if (state.analysisQueued) {
      state.analysisQueued = false;
      workspaceNoticeLoadAnalyses();
    }
  });
}

function workspaceNoticeLoadCalendar() {
  const state = workspaceNotices;
  if (!taConnection.services?.economicCalendar || state.calendarRequest) return;
  const owner = state.owner;
  const today = taDailyDate();
  const params = new URLSearchParams({
    from: taDailyAdd(today, -1), to: taDailyAdd(today, 1), timezone: taDailyProfile().timezone,
  });
  state.calendarNext = Date.now() + 5 * 60000;
  state.calendarRequest = taApi("/api/economic-calendar?" + params).then((data) => {
    if (state.owner === owner && Array.isArray(data.events)) state.events = data.events;
  }).catch(() => {
    if (state.owner === owner) state.calendarNext = Date.now() + 60000;
  }).finally(() => { if (state.owner === owner) state.calendarRequest = null; });
}
function workspaceNoticeEventStage(ms) {
  if (ms <= 0 || ms > 15 * 60000) return null;
  return ms <= 60000 ? 1 : ms <= 5 * 60000 ? 5 : 15;
}
function workspaceNoticeCalendarTick(now) {
  const state = workspaceNotices;
  const events = new Map();
  for (const event of state.events) {
    const time = taDailyEventTime(event);
    const stage = workspaceNoticeEventStage(time - now);
    const status = String(event.status || "").toLowerCase();
    if (!stage || event.impact !== "high" || ["cancelled", "canceled", "postponed"].includes(status)) continue;
    const key = [event.id || event.name, event.currency, time].join("|");
    events.set(key, { key, time, stage, currency: event.currency, label: [event.currency, event.name].filter(Boolean).join(" · ") });
  }
  const upcoming = [...events.values()].sort((a, b) => a.time - b.time);
  const fresh = [];
  for (const event of upcoming) {
    const id = "news:" + event.key + ":" + event.stage;
    if (state.delivered[id]) continue;
    for (const stage of [15, 5, 1])
      if (stage >= event.stage) state.delivered["news:" + event.key + ":" + stage] = now;
    fresh.push({
      id, time: now, eventTime: event.time, currency: event.currency, title: event.label,
      text: "Alto impacto · até " + event.stage + " min para a divulgação",
    });
  }
  if (fresh.length) {
    state.news = [...fresh, ...state.news].slice(0, 40);
    workspaceNoticeSave();
    workspaceNotify(fresh);
    workspaceNoticeRefresh();
  }
  const next = upcoming.find((event) => event.key !== state.hiddenCountdown);
  const existing = document.getElementById("workspace-news-countdown");
  if (!next) {
    if (existing) existing.hidden = true;
    return;
  }
  const node = existing || workspaceNoticeNode("workspace-news-countdown");
  const label = next.label + (upcoming.length > 1 ? " · +" + (upcoming.length - 1) + " evento(s)" : "");
  if (node.dataset.label !== label) {
    node.dataset.label = label;
    node.innerHTML = `<div><strong>Notícia de alto impacto</strong><p>${esc(label)}</p></div>
      <time aria-label="Tempo restante"></time>
      <button class="b s" type="button" aria-label="Dispensar contagem regressiva">×</button>`;
  }
  const seconds = Math.ceil((next.time - now) / 1000);
  node.querySelector("time").textContent = String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
  node.querySelector("button").onclick = () => { state.hiddenCountdown = next.key; node.hidden = true; };
  node.hidden = false;
}
function workspaceNoticeTick() {
  const state = workspaceNotices;
  const owner = workspaceNoticeOwner();
  if (state.owner !== owner) {
    state.stream?.close();
    Object.assign(state, {
      owner, stream: null, analyses: [], news: [], events: [], seen: {}, delivered: {}, initialized: false,
      analysisNext: 0, calendarNext: 0, analysisRequest: null, calendarRequest: null, analysisQueued: false, hiddenCountdown: "",
    });
    for (const id of ["workspace-notice-toast", "workspace-news-countdown"])
      document.getElementById(id)?.remove();
    if (owner) {
      try {
        const data = JSON.parse(localStorage.getItem(workspaceNoticeKey()) || "{}");
        state.seen = data.seen || {};
        state.delivered = data.delivered || {};
        state.news = (data.news || []).filter((item) => Date.now() - item.time < 86400000);
      } catch {}
      if (CLOUD_BOOT && "EventSource" in window) {
        state.stream = new EventSource("/api/community/stream");
        state.stream.addEventListener("open", workspaceNoticeLoadAnalyses);
        state.stream.addEventListener("publication", workspaceNoticeLoadAnalyses);
      }
    }
    workspaceNoticeRefresh();
  }
  if (!owner) return;
  const now = Date.now();
  if (CLOUD_BOOT && now >= state.analysisNext) workspaceNoticeLoadAnalyses();
  if (now >= state.calendarNext) workspaceNoticeLoadCalendar();
  workspaceNoticeCalendarTick(now);
}
setInterval(workspaceNoticeTick, 1000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) workspaceNoticeTick();
});
