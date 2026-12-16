/* Community state is fetched from the shared feed, never from the private journal. */
const communityMarkets = ["Forex", "Índices", "Metais", "Cripto", "Commodities", "Ações"];
const communityFrames = ["M1", "M5", "M15", "M30", "H1", "H4", "D1", "W1"];
const communityStatuses = {
  pending: "Aguardando configuração", active: "Em andamento", finalized: "Finalizada",
  not_triggered: "Não configurou", cancelled: "Cancelada",
};
const communityOutcomes = { target: "Take", stop: "Stop", breakeven: "Breakeven", manual: "Saída manual" };
const communityScenarioResults = { not_triggered: "Não configurou", stop: "Stop", target: "Take" };
function communityScenarioResult(post) {
  const key = post.scenarioResult;
  if (!key) return "";
  const tone = key === "target" ? "g" : key === "stop" ? "r" : "";
  return `<p class="community-result">Resultado do cenário <strong class="${tone}">${esc(communityScenarioResults[key])}</strong></p>`;
}
const communityTabs = [
  ["feed", "ana", "Feed de Análises"], ["following", "target", "Em Seguimento"],
  ["closed", "rev", "Finalizadas"], ["mine", "people", "Minhas Publicações"],
  ["saved", "bookmark", "Salvas"],
];
const community = {
  owner: "", view: "feed", layout: "list", data: null, loading: false, error: "",
  filters: {}, offset: 0, target: "", request: 0, busy: false, presence: 0,
  feedKey: "", updatedAt: 0, mobileOptions: false,
};
const communityPrice = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 10 });
const communityR = (n) => (n > 0 ? "+" : "") +
  Number(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "R";
const communityEndpoint = "/api/community";
const communityLive = { owner: "", data: null, loading: false, checked: 0, expiryTimer: null };
function communityLiveButton() {
  const live = communityLive.data;
  if (!CLOUD_BOOT || communityLive.owner !== eliteCloud.user?.id ||
      !live?.active || !(Date.parse(live.expiresAt) > Date.now())) return "";
  return `<a class="b community-live-link" href="${esc(live.zoomUrl)}" target="_blank" rel="noopener noreferrer">
    <span class="community-live-dot" aria-hidden="true"></span>Assista agora ao vivo
  </a>`;
}
function communityPaintLive() {
  const slot = document.querySelector(".community-live-slot");
  if (!slot || tab !== "community") return;
  const markup = communityLiveButton().trim();
  if (slot.innerHTML.trim() !== markup) slot.innerHTML = markup;
}
async function communityRefreshLive(force = false) {
  const owner = CLOUD_BOOT && eliteCloud.user?.id;
  if (!owner || tab !== "community") return;
  if (communityLive.owner !== owner) {
    clearTimeout(communityLive.expiryTimer);
    Object.assign(communityLive, { owner, data: null, loading: false, checked: 0 });
  }
  if (communityLive.loading || (!force && Date.now() - communityLive.checked < 15000)) return;
  communityLive.loading = true;
  communityLive.checked = Date.now();
  try {
    const live = await taApi(communityEndpoint + "?action=live");
    if (communityLive.owner !== owner || eliteCloud.user?.id !== owner) return;
    communityLive.data = live;
    clearTimeout(communityLive.expiryTimer);
    if (live.active) communityLive.expiryTimer = setTimeout(communityPaintLive, Math.max(0, Date.parse(live.expiresAt) - Date.now()));
  } catch {
    if (communityLive.owner === owner) communityLive.data = null;
  } finally {
    if (communityLive.owner === owner) {
      communityLive.loading = false;
      communityPaintLive();
    }
  }
}
setInterval(() => {
  if (!document.hidden) communityRefreshLive();
}, 15000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) communityRefreshLive(true);
});
function communityDisplayName(name, admin) {
  const normalized = String(name || "").trim();
  const generic = /^(?:(?:admin(?:istrador(?:a)?)?)(?: smc(?: elite)?)?|(?:analista|membro) smc elite)?$/i;
  return admin && generic.test(normalized) ? "Lourran" : normalized;
}
function communityOption(items, value) {
  return items.map(([id, label]) => `<option value="${esc(id)}" ${id === value ? "selected" : ""}>${esc(label)}</option>`).join("");
}
function communitySignalFromUrl() {
  const signal = new URLSearchParams(location.search).get("signal");
  return signal && /^[a-f0-9-]{36}$/i.test(signal) ? signal : "";
}
function communityInitialLink() {
  const signal = communitySignalFromUrl();
  if (signal) {
    community.target = signal;
    tab = "community";
    taRememberTab();
  }
}
function vCommunity() {
  if (CLOUD_BOOT && communityProfileTarget() && !communitySignalFromUrl())
    return '<section class="card smc-public-profile-page" aria-label="Perfil na Comunidade"><div class="section-head"><h2>Perfil na Comunidade</h2><button class="b s" type="button" onclick="taGo(&quot;community&quot;)">Voltar à Comunidade</button></div><p data-profile-loading role="status">Carregando perfil…</p></section>';
  return `<section class="community-workspace" aria-label="Comunidade SMC Elite">${communityContent()}</section>`;
}
function communityContent() {
  const data = community.data;
  return `<div class="community-heading">
    ${terminalIcon("people")}
    <div><h1>Comunidade SMC Elite</h1><p>Análises, ideias e acompanhamentos em tempo real com os traders da comunidade.</p></div>
    <img class="community-heading-bull" src="public/smc-community-bull.webp" width="440" height="220" alt="">
    <div class="community-heading-actions"><div class="community-live-slot" aria-live="polite">${communityLiveButton()}</div>
    ${data?.canPublish && CLOUD_BOOT ? `
      ${data.portraits ? `<button class="b s community-edit-photo" aria-label="Editar minha foto" title="Editar minha foto" onclick="communityEditPhoto()">${terminalIcon("camera")}</button>` : ""}
      <button class="b community-primary" onclick="communityPublish()">${terminalIcon("plus")} Publicar Análise</button>` : ""}
    </div>
    </div>${!CLOUD_BOOT ? '<p class="card community-empty">Entre na sua conta SMC Elite para acompanhar a Comunidade.</p>' :
      data ? communityWorkspace(data) :
      `<div class="card community-empty"><p role="status">${esc(community.error || "Carregando a Comunidade…")}</p>${community.error ? '<button class="b s" onclick="communityLoad()">Tentar novamente</button>' : ""}</div>`}`;
}
function communityAvatar(name, id, portrait, online = false) {
  const initials = String(name || "").trim().split(/\s+/u).slice(0, 2).map((part) => Array.from(part)[0] || "").join("");
  const photo = portrait ? `<img src="${communityEndpoint}?action=portrait&amp;id=${esc(id)}&amp;v=${esc(portrait)}" alt="" onerror="this.remove()">` : "";
  const badge = online ? '<span class="community-avatar-online" role="img" aria-label="Online" title="Online"></span>' : "";
  return `<span class="community-avatar"><span aria-hidden="true">${esc(initials.toUpperCase() || "SMC")}</span>${photo}${badge}</span>`;
}
function communityWorkspace(data) {
  const { analysts, summary, posts, viewer } = data;
  const following = summary.following;
  const isFeed = community.view === "feed" && !community.target;
  const grouped = isFeed && posts.some((p) => p.status === "active") && posts.some((p) => p.status === "pending");
  const onlineAnalysts = new Set(analysts.filter((person) => person.online).map((person) => person.id));
  const cards = (records) => `<div class="community-posts community-posts-${community.layout}">${records.map((post) => communityCard(post, viewer, onlineAnalysts.has(post.author_id))).join("")}</div>`;
  const shown = grouped
    ? ["pending", "active"].map((status) => `<section><h2 class="community-group-title">${communityStatuses[status]}</h2>${cards(posts.filter((p) => p.status === status))}</section>`).join("")
    : cards(posts);
  return `${analysts.length ? `<div class="community-analysts" aria-label="Analistas da comunidade">${analysts.map((person) =>
    `<button class="b s ${person.admin && !community.filters.analyst ? "community-analyst-featured" : ""}" aria-pressed="${community.filters.analyst === person.id}" aria-label="${esc(person.name)}" ${person.online ? 'aria-description="Online"' : ""} title="${esc(person.name)}${person.online ? " · Online" : ""}" data-id="${esc(person.id)}" onclick="communityOpenPublicProfile(this.dataset.id)">
      ${communityAvatar(person.name, person.id, person.portrait, person.online)}<span class="profile-roster-name"><strong>${esc(person.name.split(/\s+/u)[0])}</strong>${person.username ? `<small>@${esc(person.username)}</small>` : ""}</span></button>`).join("")}</div>` : ""}
    <div class="community-columns">
      <aside class="community-sidebar">${communitySidebar(analysts, summary)}</aside>
      <section class="community-feed" aria-label="Análises da comunidade">
        <div class="community-toolbar">
          <div class="community-tabs" aria-label="Visões do feed">${communityTabs.map(([view, icon, label]) =>
            `<button class="b s" aria-pressed="${community.view === view && !community.target}" ${view === "saved" ? 'aria-label="Salvas" title="Salvas"' : ""} onclick="communitySetView('${view}')">${terminalIcon(icon)}${view === "saved" ? "" : ` ${label}`}${view === "following" && following ? ` (${following})` : ""}</button>`).join("")}</div>
          <div class="community-display" aria-label="Formato do feed">
            <button class="b s" aria-label="Em grade" title="Em grade" aria-pressed="${community.layout === "grid"}" onclick="communitySetLayout('grid')">${terminalIcon("index")}</button>
            <button class="b s" aria-label="Em lista" title="Em lista" aria-pressed="${community.layout === "list"}" onclick="communitySetLayout('list')">${terminalIcon("list")}</button>
          </div>
        </div>
        <p class="community-feedback" role="status">${esc(community.error)}</p>
        ${community.target ? '<button class="b s" onclick="communitySetView(\'feed\')">Voltar ao feed</button>' : ""}
        ${posts.length ? shown : `<div class="card community-empty"><h2>${community.target ? "Análise indisponível" : "Nenhuma análise neste recorte"}</h2><p>${community.target ? "Confira o link recebido." : isFeed ? "As análises em andamento e os sinais aguardando configuração aparecem aqui." : "As publicações desta seção aparecem aqui assim que estiverem disponíveis."}</p></div>`}
        ${data.hasMore ? '<button class="b s community-more" onclick="communityLoad(true)">Carregar mais</button>' : ""}
      </section>
    </div>`;
}
function communitySidebar(analysts, summary) {
  const selected = analysts.find((a) => a.id === community.filters.analyst);
  const pct = summary.winRate == null ? "—" : Number(summary.winRate).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%";
  const fields = [
    ["analyst", "Trader", "Todos os Traders", analysts.map((a) => [a.id, a.name])],
    ["market", "Mercado", "Todos os Mercados", communityMarkets.map((v) => [v, v])],
    ["timeframe", "Timeframe", "Todos os Timeframes", communityFrames.map((v) => [v, v])],
    ["status", "Status", "Todos os Status", Object.entries(communityStatuses)],
  ];
  return `<section class="card community-live">${terminalIcon("people")}<div><h2>Comunidade Ao Vivo</h2><strong title="Presentes na Comunidade nos últimos cinco minutos">● ${summary.online} online</strong></div></section>
    <button class="b s community-mobile-options" aria-expanded="${community.mobileOptions}" aria-controls="community-sidebar-options" onclick="communityToggleOptions(this)">Resumo e filtros</button>
    <div id="community-sidebar-options" class="community-sidebar-options" data-expanded="${community.mobileOptions}">
    <section class="card community-summary"><h2>${terminalIcon("ana")}Resumo da Comunidade</h2><dl>
      <div title="Publicações de hoje em UTC"><dt>${terminalIcon("trades")}Análises Hoje</dt><dd>${summary.today}</dd></div>
      <div><dt>${terminalIcon("people")}Traders Ativos</dt><dd>${summary.analysts}</dd></div>
      <div title="Sinais configurados e finalizados com resultado positivo nos últimos sete dias"><dt>${terminalIcon("target")}Taxa de Acerto (7d)</dt><dd>${pct}</dd></div>
      <div><dt>${terminalIcon("rev")}Análises em Seguimento</dt><dd>${summary.following}</dd></div>
    </dl></section>
    <section class="card community-filters"><h2>${terminalIcon("filter")}Filtros</h2>${fields.map(([key, label, placeholder, items]) =>
      `<select aria-label="${label}" data-filter="${key}" onchange="communityFilter(this.dataset.filter,this.value)">${communityOption([["", placeholder], ...items], community.filters[key] || "")}</select>`).join("")}
      <button class="b s" onclick="communityClearFilters()">Limpar Filtros</button>
      ${selected?.bio ? `<p class="community-note">${esc(selected.bio)}</p>` : ""}
      ${selected && selected.id !== community.data.viewer ? `<button class="b s" data-analyst="${esc(selected.id)}" aria-pressed="${selected.following}" onclick="communityFollow(this)">
        ${selected.following ? "Deixar de seguir" : "Seguir"} ${esc(selected.name)}</button>` : ""}
    </section></div>`;
}
function communityDateTime(value) {
  return new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}
function communityAnalysisPlan(post) {
  if (post.minimum_r == null && post.target_r == null) return "";
  return `<dl class="community-analysis-plan">
    ${post.minimum_r != null ? `<div><dt>R/R mínimo</dt><dd>${communityPrice.format(post.minimum_r)}R</dd></div>` : ""}
    ${post.target_r != null ? `<div><dt>Alvo em R</dt><dd>${communityPrice.format(post.target_r)}R</dd></div>` : ""}
  </dl>`;
}
function communityCommentItem(comment) {
  return `<article class="community-comment">
    <div class="community-comment-content">
      <div class="community-comment-meta">${communityIdentity({name:comment.author_name,id:comment.author_id,
        username:comment.username,portrait:comment.portrait,official:comment.official}, true)}
        <time datetime="${esc(comment.created_at)}">${esc(communityDateTime(comment.created_at))}</time></div>
      <p>${esc(comment.message)}</p>
      ${comment.canDelete ? `<button class="b s community-delete-action community-comment-delete" type="button"
        data-comment-id="${esc(comment.id)}">Apagar pergunta</button>` : ""}
    </div>
  </article>`;
}
function communityCommentPreview(post) {
  if (!post.commentPreview?.length) return "";
  return `<section class="community-comment-preview" aria-label="Dúvidas recentes">
    <div class="community-comment-preview-heading">
      <strong>Dúvidas recentes</strong>
      <button type="button" class="b s" onclick="communityComments(this.closest('article').dataset.id)">Ver todas (${post.comments})</button>
    </div>
    <div class="community-comment-scroll" role="region" aria-label="Prévia das dúvidas com rolagem" tabindex="0">
      ${post.commentPreview.map(communityCommentItem).join("")}
    </div>
  </section>`;
}
function communityCard(post, viewer, online) {
  const id = esc(post.id);
  const author = esc(post.author_name);
  const instrument = post.symbol || post.title;
  const hasPrices = post.entry != null;
  const isBuy = post.side === "long";
  const chart = post.hasChart ? `<button class="community-chart" onclick="communityChart(this.closest('article').dataset.id)" aria-label="Ampliar gráfico de ${esc(instrument)}">
      <img loading="lazy" src="${communityEndpoint}?action=chart&amp;id=${id}" alt="Gráfico de ${esc(instrument)}">
      <span>${terminalIcon("open")}</span>
    </button>` : `<div class="community-chart community-chart-empty">${terminalIcon("dash")}<small>Análise sem gráfico</small></div>`;
  const rr = hasPrices ? Math.abs(post.target - post.entry) / Math.abs(post.entry - post.stop) : null;
  const hasResult = post.result_r != null;
  const priceInfo = [
    ["Entrada", post.entry, ""], ["Stop Loss", post.stop, "r"], ["Take Profit", post.target, "g"],
    ["R/R", null, "community-cyan"],
  ];
  return `<article class="card community-post" data-id="${id}">
    <div class="community-post-media">
      <div class="community-author">${communityIdentity({name:post.author_name,id:post.author_id,
        username:post.username,portrait:post.portrait,official:post.official}, true, online)}
        <time datetime="${esc(post.created_at)}">Publicada em ${esc(communityDateTime(post.created_at))}</time></div>
      ${chart}
    </div>
    <div class="community-post-main">
      <div class="community-post-labels">
        ${post.symbol ? `<span class="community-pill community-cyan">${esc(post.symbol)}</span>` : ""}
        ${post.market ? `<span class="community-pill">${esc(post.market)}</span>` : ""}
        ${post.timeframe ? `<span class="community-pill">${esc(post.timeframe)}</span>` : ""}
        <div class="community-post-state">
          ${post.side ? `<span class="community-pill community-direction ${isBuy ? "g" : "r"}">${terminalIcon("arrow")} ${isBuy ? "Compra" : "Venda"}</span>` : ""}
          <span class="community-pill community-status status-${esc(post.status)}">${esc(communityStatuses[post.status])}</span>
          <details class="community-menu"><summary aria-label="Opções da análise">•••</summary><div>
            <button class="b s" onclick="communityDetails(this.closest('article').dataset.id)">Ver detalhes</button>
            ${post.canManage && ["pending", "active"].includes(post.status) ? `<button class="b s" onclick="communityUpdate(this.closest('article').dataset.id)">${hasPrices ? "Atualizar sinal" : "Finalizar análise"}</button>` : ""}
            <button class="b s" onclick="communityShare(this.closest('article').dataset.id)">Compartilhar</button>
            ${post.author_id === viewer ? `<button class="b s community-delete-action" onclick="communityDelete(this.closest('article').dataset.id)">Apagar análise</button>` : ""}
          </div></details>
        </div>
      </div>
      <h2>${esc(post.title)}</h2>
      <p class="community-description">${esc(post.description)}</p>
      ${communityAnalysisPlan(post)}
      ${hasPrices ? `<dl class="community-prices">${priceInfo.map(([label, value, tone]) =>
        `<div><dt>${label}</dt><dd class="${tone}">${value === null ? rr.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "R" : communityPrice.format(value)}</dd></div>`).join("")}</dl>` : ""}
      ${communityScenarioResult(post)}
      ${hasResult ? `<p class="community-result"><strong>${esc(communityOutcomes[post.outcome])}</strong><span>Saída ${communityPrice.format(post.exit_price)}</span><b class="${cl(post.result_r)}">${communityR(post.result_r)}</b></p>` : ""}
      ${post.closed_at || post.activation_note || post.update_note ? `<dl class="community-card-history">
        ${post.closed_at ? `<div><dt>Encerrada em</dt><dd><time datetime="${esc(post.closed_at)}">${esc(communityDateTime(post.closed_at))}</time></dd></div>` : ""}
        ${post.activation_note ? `<div><dt>Nota de configuração</dt><dd>${esc(post.activation_note)}</dd></div>` : ""}
        ${post.update_note ? `<div><dt>Nota de acompanhamento</dt><dd>${esc(post.update_note)}</dd></div>` : ""}
      </dl>` : ""}
      <div class="community-actions">
        <button type="button" aria-label="${post.liked ? "Retirar curtida" : "Curtir"}" aria-pressed="${post.liked}" onclick="communityReact(this,'like')">${terminalIcon("like")} ${post.likes}</button>
        <button type="button" aria-label="Dúvidas (${post.comments})" onclick="communityComments(this.closest('article').dataset.id)">${terminalIcon("comment")} ${post.comments}</button>
        <button type="button" aria-pressed="${post.saved}" onclick="communityReact(this,'save')">${terminalIcon("bookmark")} ${post.saved ? "Salva" : "Salvar"}</button>
        <button type="button" aria-label="Compartilhar análise" title="Compartilhar análise" onclick="communityShare(this.closest('article').dataset.id)">${terminalIcon("share-link")}</button>
        ${post.author_id && post.author_id !== viewer && (post.verified || post.following) ?
          `<button class="community-follow b s" data-analyst="${esc(post.author_id)}" aria-pressed="${post.following}" onclick="communityFollow(this)">${post.following ? "✓ Seguindo" : "＋ Seguir"}</button>` : ""}
      </div>
      ${communityCommentPreview(post)}
    </div>
  </article>`;
}
function communityPaint() {
  const root = document.querySelector(".community-workspace");
  if (root && tab === "community") root.innerHTML = communityContent();
}
function communityAfterRender() {
  if (!CLOUD_BOOT || tab !== "community") return;
  const profilePage = document.querySelector(".smc-public-profile-page");
  if (profilePage) {
    if (!profilePage.dataset.requested) {
      profilePage.dataset.requested = "true";
      void communityOpenPublicProfile(communityProfileTarget(), profilePage);
    }
    return;
  }
  const owner = eliteCloud.user?.id;
  if (!owner) return;
  communityRefreshLive();
  if (community.owner !== owner) Object.assign(community, {
    owner, view: "feed", data: null, filters: {}, error: "", offset: 0, presence: 0, feedKey: "", updatedAt: 0,
    loading: false, request: community.request + 1,
  });
  if (!community.loading && !community.error && (!community.data || (!community.offset && Date.now() - community.updatedAt >= 60000))) {
    if (!community.data) communityPaint();
    communityLoad();
  }
}
const communityPost = (data) => taApi(communityEndpoint, { method: "POST", body: JSON.stringify(data) });
async function communityLoad(append = false) {
  if (!CLOUD_BOOT || !eliteCloud.user || (append && community.loading)) return;
  const owner = eliteCloud.user.id;
  const token = ++community.request;
  const offset = append ? community.offset + 12 : 0;
  let repaint = Boolean(community.error);
  community.loading = true;
  community.error = "";
  const query = new URLSearchParams({ view: community.view, offset });
  if (community.target) query.set("id", community.target);
  else for (const [key, value] of Object.entries(community.filters)) if (value) query.set(key, value);
  const feedKey = query.toString();
  try {
    if (!community.presence || Date.now() - community.presence >= 120000) {
      community.presence = Date.now();
      await communityPost({ action: "presence" }).catch(() => {});
    }
    const data = await taApi(communityEndpoint + "?" + feedKey);
    if (token !== community.request || eliteCloud.user?.id !== owner) return;
    for (const person of data.analysts) person.name = communityDisplayName(person.name, person.admin);
    for (const post of data.posts) post.author_name = communityDisplayName(post.author_name, post.authorAdmin);
    if (append && community.data) {
      const seen = new Set(community.data.posts.map((post) => post.id));
      data.posts = [...community.data.posts, ...data.posts.filter((post) => !seen.has(post.id))];
    }
    repaint ||= append || feedKey !== community.feedKey || JSON.stringify(data) !== JSON.stringify(community.data);
    community.data = data;
    community.feedKey = feedKey;
    community.updatedAt = Date.now();
    community.offset = offset;
  } catch (error) {
    if (token === community.request && eliteCloud.user?.id === owner) {
      community.error = error.message;
      repaint = true;
    }
  } finally {
    if (token === community.request) {
      community.loading = false;
      if (repaint) communityPaint();
    }
  }
}
function communityClearTarget() {
  if (!community.target) return;
  community.target = "";
  const url = new URL(location.href);
  url.searchParams.delete("signal");
  history.replaceState(null, "", url);
}
function communitySetView(view) {
  communityClearTarget();
  community.view = view;
  delete community.filters.status;
  communityLoad();
}
function communityFilter(key, value) {
  communityClearTarget();
  community.filters[key] = value;
  communityLoad();
}
function communitySelectAnalyst(id) {
  communityFilter("analyst", community.filters.analyst === id ? "" : id);
}
function communityClearFilters() {
  communityClearTarget();
  community.filters = {};
  communityLoad();
}
function communitySetLayout(layout) {
  community.layout = layout;
  communityPaint();
}
function communityToggleOptions(button) {
  community.mobileOptions = !community.mobileOptions;
  button.setAttribute("aria-expanded", String(community.mobileOptions));
  document.getElementById("community-sidebar-options").dataset.expanded = community.mobileOptions;
}
setInterval(() => {
  if (tab === "community" && !document.hidden && !document.querySelector("dialog[open]") &&
      !document.activeElement?.closest(".community-workspace") && !community.loading && !community.busy &&
      community.offset === 0 && community.data) communityLoad();
}, 60000);

const communityFind = (id) => community.data?.posts.find((p) => p.id === id);
function communityDialog(title, body) {
  const dialog = growthDialog(title, body);
  dialog.classList.add("community-dialog");
  dialog.addEventListener("close", () => dialog.classList.remove("community-dialog"), { once: true });
  return dialog;
}
async function communityMutate(data, button) {
  if (community.busy) return;
  community.busy = true;
  button.disabled = true;
  try {
    await communityPost(data);
    await communityLoad();
  } catch (error) {
    const feedback = document.querySelector(".community-feedback");
    if (feedback) feedback.textContent = error.message;
  } finally {
    community.busy = false;
    button.disabled = false;
  }
}
function communityFollow(button) {
  return communityMutate({ action: "follow", analyst: button.dataset.analyst, enabled: button.getAttribute("aria-pressed") !== "true" }, button);
}
function communityReact(button, kind) {
  return communityMutate({ action: "react", id: button.closest("article").dataset.id, kind, enabled: button.getAttribute("aria-pressed") !== "true" }, button);
}
async function communityShare(id) {
  const url = new URL("/", location.origin);
  url.searchParams.set("signal", id);
  try {
    await navigator.clipboard.writeText(url.href);
    const feedback = document.querySelector(".community-feedback");
    if (feedback) feedback.textContent = "Link copiado.";
  } catch {
    const dialog = communityDialog("Compartilhar análise", `<label>Link da análise<input readonly value="${esc(url.href)}" onclick="this.select()"></label>`);
    dialog.querySelector("input").select();
  }
}
function communityChart(id) {
  const post = communityFind(id);
  if (!post?.hasChart) return;
  const instrument = post.symbol || post.title;
  const dialog = communityDialog("Gráfico · " + instrument, `
    <div class="community-chart-controls">
      <label>Tamanho <select data-chart-size>
        <option value="compact">Compacto</option><option value="wide" selected>Amplo</option><option value="full">Tela cheia</option>
      </select></label>
      <label>Zoom <select data-chart-zoom>
        <option value="0.5">50%</option><option value="0.75">75%</option>
        <option value="1" selected>Ajustar à janela</option><option value="1.25">125%</option>
        <option value="1.5">150%</option><option value="2">200%</option><option value="3">300%</option>
      </select></label>
    </div>
    <div class="community-chart-viewport" role="region" aria-label="Gráfico com rolagem" tabindex="0">
      <div class="community-chart-stage"><img class="community-chart-expanded"
        src="${communityEndpoint}?action=chart&amp;id=${esc(id)}" alt="Gráfico ampliado de ${esc(instrument)}"></div>
    </div>`);
  const size = dialog.querySelector("[data-chart-size]");
  const zoom = dialog.querySelector("[data-chart-zoom]");
  const viewport = dialog.querySelector(".community-chart-viewport");
  const image = viewport.querySelector("img");
  function resizeImage() {
    if (!image.naturalWidth) return;
    const fit = Math.min(viewport.clientWidth / image.naturalWidth, viewport.clientHeight / image.naturalHeight);
    image.style.width = Math.max(1, Math.floor(image.naturalWidth * fit * Number(zoom.value))) + "px";
  }
  dialog.classList.add("community-chart-viewer");
  dialog.dataset.chartSize = size.value;
  size.addEventListener("change", () => {
    dialog.dataset.chartSize = size.value;
    resizeImage();
  });
  zoom.addEventListener("change", resizeImage);
  image.addEventListener("load", resizeImage, { once: true });
  image.addEventListener("error", () => {
    dialog.querySelector('[role="status"]').textContent = "Não foi possível abrir o gráfico. Feche e tente novamente.";
  }, { once: true });
  const observer = new ResizeObserver(resizeImage);
  observer.observe(viewport);
  resizeImage();
  dialog.addEventListener("close", () => {
    observer.disconnect();
    dialog.classList.remove("community-chart-viewer");
    delete dialog.dataset.chartSize;
  }, { once: true });
}
function communityDelete(id) {
  const post = communityFind(id);
  if (!post || post.author_id !== community.data.viewer) return;
  const dialog = communityDialog("Apagar análise", `<form class="community-form">
    <p><strong>${esc(post.title)}</strong></p>
    <p>A análise, o gráfico e as dúvidas serão removidos da Comunidade e do histórico. A exclusão é permanente.</p>
    <button class="b s community-delete-action" type="submit">Apagar definitivamente</button>
    <p class="community-form-status" role="status"></p>
  </form>`);
  const form = dialog.querySelector("form");
  form.onsubmit = (event) => {
    event.preventDefault();
    communityFormSubmit(form, async () => {
      await communityPost({ action: "delete", id });
      community.data.posts = community.data.posts.filter((item) => item.id !== id);
      communityClearTarget();
      communityPaint();
      dialog.close();
      await communityLoad();
    });
  };
}
function communityDetails(id) {
  const post = communityFind(id);
  if (!post) return;
  communityDialog(post.title, `<p>${[post.author_name, post.symbol, post.timeframe].filter(Boolean).map(esc).join(" · ")}</p><p class="community-note">${esc(post.description)}</p>
    ${communityAnalysisPlan(post)}
    <dl class="community-timeline"><div><dt>Publicada</dt><dd>${esc(new Date(post.created_at).toLocaleString("pt-BR"))}</dd></div>
    ${post.activated_at && post.entry != null ? `<div><dt>Configuração confirmada</dt><dd>${esc(new Date(post.activated_at).toLocaleString("pt-BR"))}</dd></div>` : ""}
    ${post.closed_at ? `<div><dt>${esc(communityStatuses[post.status])}</dt><dd>${esc(new Date(post.closed_at).toLocaleString("pt-BR"))}</dd></div>` : ""}</dl>
    ${post.activation_note ? `<p class="community-note">${esc(post.activation_note)}</p>` : ""}
    ${communityScenarioResult(post)}
    ${post.outcome ? `<p>${esc(communityOutcomes[post.outcome])} · ${communityR(post.result_r)}</p>` : ""}
    ${post.update_note ? `<p class="community-note">${esc(post.update_note)}</p>` : ""}`);
}
async function communityComments(id) {
  const post = communityFind(id);
  if (!post) return;
  const dialog = communityDialog("Dúvidas", `
    <div class="community-thread-heading">${terminalIcon("comment")}<strong>${esc(post.title)}</strong></div>
    <div class="community-comments community-comment-scroll" role="region" aria-label="Lista de dúvidas" tabindex="0" aria-live="polite">Carregando…</div>
    <form class="community-form community-comment-form">
      <label>Sua pergunta sobre a análise<textarea name="message" maxlength="1000" rows="3" required></textarea></label>
      <button class="b community-primary" type="submit">Enviar pergunta</button><p class="community-form-status" role="status"></p>
    </form>`);
  dialog.classList.add("community-thread-dialog");
  dialog.addEventListener("close", () => dialog.classList.remove("community-thread-dialog"), { once: true });
  const list = dialog.querySelector(".community-comments");
  const load = async (scrollToLatest = false) => {
    try {
      const comments = await taApi(communityEndpoint + "?action=comments&id=" + encodeURIComponent(id));
      list.innerHTML = comments.length ? comments.map(communityCommentItem).join("") :
        '<p class="community-thread-empty">Ainda não há dúvidas sobre esta análise.</p>';
      if (scrollToLatest) list.scrollTop = list.scrollHeight;
    } catch (error) {
      list.textContent = error.message;
    }
  };
  const form = dialog.querySelector("form");
  const submit = form.querySelector('[type="submit"]');
  const message = form.querySelector(".community-form-status");
  list.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-comment-id]");
    if (!button || submit.disabled || !confirm("Apagar esta pergunta definitivamente?")) return;
    submit.disabled = button.disabled = true;
    message.textContent = "";
    try {
      await communityPost({ action: "delete_comment", id, commentId: button.dataset.commentId });
      await load();
      await communityLoad();
      if (dialog.open && list.isConnected) list.focus();
    } catch (error) {
      message.textContent = error.message;
    } finally {
      submit.disabled = button.disabled = false;
    }
  });
  let commentId = crypto.randomUUID();
  form.onsubmit = (event) => {
    event.preventDefault();
    communityFormSubmit(form, async () => {
      await communityPost({ action: "comment", id, commentId, message: form.elements.message.value });
      commentId = crypto.randomUUID();
      form.reset();
      await load(true);
      await communityLoad();
    });
  };
  await load();
}
async function communityFormSubmit(form, run) {
  const button = form.querySelector('[type="submit"]');
  if (button.disabled) return;
  const message = form.querySelector(".community-form-status");
  button.disabled = true;
  message.textContent = "";
  try {
    await run();
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}
async function communityLoadImage(file, label) {
  if (file.size > 12 * 1024 * 1024 || !["image/png", "image/jpeg", "image/webp"].includes(file.type))
    throw Error(`Use ${label} em PNG, JPG ou WebP de até 12 MB.`);
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } catch {
    throw Error(`Não foi possível abrir a imagem. Escolha ${label} diferente.`);
  } finally {
    URL.revokeObjectURL(url);
  }
}
function communityDrawImage(canvas, image, ...coordinates) {
  const context = canvas.getContext("2d");
  context.fillStyle = "#061421";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, ...coordinates);
}
async function communityImage(file) {
  if (!file?.size) return null;
  const image = await communityLoadImage(file, "um gráfico");
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1280 / Math.max(image.width, image.height));
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  communityDrawImage(canvas, image, 0, 0, canvas.width, canvas.height);
  const preview = canvas.toDataURL("image/jpeg", .8);
  return preview.length > 475000 ? canvas.toDataURL("image/jpeg", .58) : preview;
}
function communityPortraitEditor(form) {
  const input = form.elements.portrait;
  const status = form.querySelector(".community-form-status");
  input.closest("label").insertAdjacentHTML("afterend", `
    <fieldset class="community-portrait-editor" hidden>
      <legend>Ajustar foto</legend>
      <canvas width="144" height="144" role="img" aria-label="Prévia redonda da foto de perfil"></canvas>
      <label>Zoom<input type="range" min="1" max="4" step=".01" value="1"></label>
      <label>Posição horizontal<input type="range" min="0" max="100" value="50"></label>
      <label>Posição vertical<input type="range" min="0" max="100" value="50"></label>
    </fieldset>`);
  const editor = form.querySelector(".community-portrait-editor");
  const canvas = editor.querySelector("canvas");
  const [zoom, horizontal, vertical] = editor.querySelectorAll("input");
  let selected;
  let image;
  let loading;
  function render() {
    const side = Math.min(image.naturalWidth, image.naturalHeight) / zoom.valueAsNumber;
    const width = image.naturalWidth - side;
    const height = image.naturalHeight - side;
    horizontal.disabled = width === 0;
    vertical.disabled = height === 0;
    communityDrawImage(canvas, image, width * horizontal.valueAsNumber / 100,
      height * vertical.valueAsNumber / 100, side, side, 0, 0, canvas.width, canvas.height);
  }
  editor.addEventListener("input", render);
  function reset() {
    selected = image = loading = null;
    editor.hidden = true;
    zoom.value = 1;
    horizontal.value = vertical.value = 50;
  }
  input.addEventListener("change", () => {
    reset();
    selected = input.files[0];
    if (!selected) return;
    const file = selected;
    status.textContent = "Carregando foto…";
    loading = communityLoadImage(file, "uma foto").then((decoded) => {
      if (selected !== file) return;
      image = decoded;
      render();
      editor.hidden = false;
      status.textContent = "";
    }).catch((error) => {
      if (selected === file) status.textContent = error.message;
    });
  });
  return {
    reset,
    async export() {
      const file = selected;
      await loading;
      if (file !== selected || !image) throw Error("Selecione uma foto válida para ajustar.");
      return canvas.toDataURL("image/jpeg", .8);
    }
  };
}
async function communityOpenLegacyProfile() {
  const dialog = communityDialog("Perfil", '<p role="status">Carregando perfil…</p>');
  const loading = dialog.querySelector("p");
  try {
    const profile = await taApi(communityEndpoint + "?action=my_profile");
    if (!dialog.open || !loading.isConnected) return;
    loading.outerHTML = `<form class="community-form">
      ${communityAvatar(profile.name || eliteCloud.user.name, profile.id, profile.portrait)}
      <label>Nome público<input name="name" maxlength="80" value="${esc(profile.name || "")}" placeholder="${esc(eliteCloud.user.name || "")}"></label>
      <label>Bio<textarea name="bio" maxlength="300" rows="4">${esc(profile.bio)}</textarea></label>
      <label>Foto opcional<input name="portrait" type="file" accept="image/png,image/jpeg,image/webp"></label>
      <div ${profile.portrait ? "" : "hidden"}><label><input type="checkbox" name="removePhoto"> Remover foto atual</label></div>
      <button class="b" type="submit">Salvar perfil</button><p class="community-form-status" role="status"></p>
    </form>`;
    const form = dialog.querySelector("form");
    const portraitEditor = communityPortraitEditor(form);
    form.onsubmit = (event) => {
      event.preventDefault();
      communityFormSubmit(form, async () => {
        const fields = form.elements;
        const data = { action: "save_profile", name: fields.name.value, bio: fields.bio.value };
        if (fields.portrait.files[0]) data.portrait = await portraitEditor.export();
        else if (fields.removePhoto?.checked) data.portrait = null;
        const saved = await communityPost(data);
        form.querySelector(".community-avatar").outerHTML = communityAvatar(saved.name || eliteCloud.user.name, saved.id, saved.portrait);
        fields.portrait.value = "";
        portraitEditor.reset();
        fields.removePhoto.checked = false;
        fields.removePhoto.closest("div").hidden = !saved.portrait;
        community.updatedAt = 0;
        form.querySelector('[role="status"]').textContent = "Perfil salvo.";
      });
    };
  } catch (error) {
    loading.textContent = error.status === 404 ? "Atualize o SQL da Comunidade no Supabase para ativar o perfil." : error.message;
  }
}
function communityEditPhoto() {
  const profile = community.data?.analysts.find((person) => person.id === community.data.viewer);
  if (!profile || !community.data.portraits) return;
  const dialog = communityDialog("Minha foto na Comunidade", `
    <form class="community-form">
      ${communityAvatar(profile.name, profile.id, profile.portrait)}
      <label>Foto de perfil<input type="file" name="portrait" accept="image/png,image/jpeg,image/webp" required></label>
      <div class="row"><button class="b community-primary" type="submit">Salvar foto</button>
      ${profile.portrait ? '<button class="b s" type="button" data-remove-portrait>Remover foto</button>' : ""}</div>
      <p class="community-form-status" role="status"></p>
    </form>`);
  const form = dialog.querySelector("form");
  const portraitEditor = communityPortraitEditor(form);
  const save = async (file) => {
    const portrait = file ? await portraitEditor.export() : null;
    await communityPost({ action: "set_portrait", portrait });
    dialog.close();
    await communityLoad();
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    communityFormSubmit(form, () => save(form.elements.portrait.files[0]));
  };
  form.querySelector("[data-remove-portrait]")?.addEventListener("click", () =>
    communityFormSubmit(form, () => save(null)));
}
function communityPriceInput(name, label) {
  return `<label>${label}<input name="${name}" inputmode="decimal" placeholder="0,00" required></label>`;
}
function communityNumber(value) {
  const normalized = String(value).trim().replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/.test(normalized) || Number(normalized) <= 0) throw Error("Informe preços positivos. Use vírgula ou ponto decimal.");
  return Number(normalized);
}
function communityPublish() {
  if (!community.data?.canPublish) return;
  const dialog = communityDialog("Publicar Análise", `<form class="community-form">
    <label>Título<input name="title" maxlength="120" required></label>
    <label>Análise<textarea name="description" rows="5" maxlength="3000" required></textarea></label>
    <div class="community-form-grid community-plan-inputs">
      <label>Direção<select name="side" aria-label="Direção"><option value="">Selecione (opcional)</option><option value="long">Compra</option><option value="short">Venda</option></select></label>
      <label>R/R mínimo (opcional)<input name="minimumR" inputmode="decimal" maxlength="12" placeholder="Ex. 2"></label>
      <label>Alvo em R (opcional)<input name="targetR" inputmode="decimal" maxlength="12" placeholder="Ex. 3,5"></label>
    </div>
    <details><summary>Detalhes opcionais</summary>
      <div class="community-form-grid">
        <label>Ativo<input name="symbol" maxlength="20" placeholder="XAUUSD"></label>
        <label>Mercado<select name="market"><option value="">Selecione</option>${communityOption(communityMarkets.map((v) => [v, v]))}</select></label>
        <label>Timeframe<select name="timeframe"><option value="">Selecione</option>${communityOption(communityFrames.map((v) => [v, v]))}</select></label>
      </div>
    </details>
    <label>Imagem do gráfico (opcional)<input type="file" name="chart" accept="image/png,image/jpeg,image/webp"></label>
    <p class="community-form-status" role="status"></p>
    <button class="b community-primary" type="submit">Publicar análise</button>
    </form>`);
  const form = dialog.querySelector("form");
  const id = crypto.randomUUID();
  form.onsubmit = (event) => {
    event.preventDefault();
    communityFormSubmit(form, async () => {
      const f = Object.fromEntries(new FormData(form));
      const chart = await communityImage(f.chart);
      await communityPost({ ...f, action: "publish", id, chart });
      dialog.close();
      community.filters = {};
      communitySetView("mine");
    });
  };
}
function communityUpdate(id) {
  const post = communityFind(id);
  if (!post?.canManage) return;
  const active = post.status === "active";
  const hasPrices = post.entry != null;
  const statuses = [["active", "Confirmar configuração e entrada"], ["not_triggered", "Não configurou"], ["cancelled", "Cancelar sinal"]];
  const dialog = communityDialog(hasPrices ? "Atualizar sinal" : "Finalizar análise", `<form class="community-form">
    <p>${esc(post.title)}</p>
    ${!hasPrices ? `<label>Resultado do cenário<select name="scenarioResult" required>
      <option value="">Selecione o resultado</option>${communityOption(Object.entries(communityScenarioResults))}
    </select></label>` : active ? `<label>Resultado<select name="outcome" aria-label="Resultado" required><option value="">Selecione o resultado</option>${communityOption(Object.entries(communityOutcomes))}</select></label>
      <div data-manual-exit hidden>${communityPriceInput("exit", "Preço de saída")}</div>` :
      `<label>Novo status<select name="status" aria-label="Novo status">${communityOption(statuses)}</select></label>`}
    <p>Ao finalizar, a análise e o resultado ficarão disponíveis em Finalizadas e em Minhas Publicações.</p>
    <label>Observação (opcional)<textarea name="note" maxlength="600" rows="3"></textarea></label>
    <p class="community-form-status" role="status"></p><button class="b community-primary" type="submit">Salvar atualização</button>
    </form>`);
  const form = dialog.querySelector("form");
  if (active && hasPrices) {
    form.elements.exit.required = false;
    form.elements.outcome.onchange = () => {
      const manual = form.elements.outcome.value === "manual";
      form.querySelector("[data-manual-exit]").hidden = !manual;
      form.elements.exit.required = manual;
    };
  }
  form.onsubmit = (event) => {
    event.preventDefault();
    communityFormSubmit(form, async () => {
      const fields = Object.fromEntries(new FormData(form));
      fields.status = active ? "finalized" : fields.status;
      if (fields.outcome === "manual") fields.exit = communityNumber(fields.exit);
      await communityPost({ ...fields, action: "status", id });
      dialog.close();
      if (fields.status === "active") await communityLoad();
      else {
        community.filters = {};
        communitySetView("closed");
      }
    });
  };
}
