const profileChoices = {
  level: ["Iniciante", "Intermediário", "Avançado"],
  duration: ["Menos de 1 ano", "1–2 anos", "3–5 anos", "Mais de 5 anos"],
  markets: ["Forex", "Índices", "Commodities", "Criptomoedas", "Ações", "Outros"],
  styles: ["Scalping", "Day Trading", "Swing Trading", "Position Trading"],
  strategies: ["SMC", "ICT", "Wyckoff", "Price Action", "Supply & Demand", "Análise Técnica Clássica", "Outras"],
};
const profilePrivacy = {
  portrait: "Foto de perfil", bio: "Biografia", country: "País", city: "Cidade",
  profession: "Profissão", birthday: "Dia e mês do aniversário", trading: "Experiência no trading", goal: "Objetivo", activity: "Histórico na aba Atividade",
};
function communityIdentity(person, avatar, online = false) {
  const name = esc(person.name);
  const body = (avatar ? communityAvatar(person.name, person.id, person.portrait, online) : "") +
    `<span><strong>${name}</strong>${person.username ? `<small>@${esc(person.username)}</small>` : ""}</span>` +
    (person.official ? '<span class="profile-official" title="Analista oficial SMC Elite">Analista oficial</span>' : "");
  return person.id
    ? `<button type="button" class="profile-identity" data-profile="${esc(person.id)}" onclick="communityOpenPublicProfile(this.dataset.profile)">${body}</button>`
    : body;
}
function communityProfileDialog(title, content) {
  const dialog = communityDialog(title, content);
  dialog.classList.add("smc-profile-dialog");
  dialog.addEventListener("close", () => dialog.classList.remove("smc-profile-dialog"), { once: true });
  return dialog;
}
function communityCertificateOptions() {
  const states = tradingAccountDirectory(tradingAccountPack());
  const results = new Map();
  for (const { data } of states) for (const certificate of GrowthEngine.normalise(data.growth).certificates)
    if (certificate.status === "valid") results.set(certificate.id, certificate.description);
  return results;
}
async function communityOpenProfile() {
  const dialog = communityProfileDialog("Editar Perfil", '<p role="status">Carregando perfil…</p>');
  const loading = dialog.querySelector("p");
  try {
    const profile = await taApi(communityEndpoint + "?action=my_profile");
    if (!dialog.open || !loading.isConnected) return;
    if (!Object.hasOwn(profile, "details")) return communityOpenLegacyProfile();
    const d = profile.details || {};
    const input = (key, label, max, value = d[key], extra = "") =>
      `<label>${label}<input name="${key}" maxlength="${max}" value="${esc(value)}" ${extra}></label>`;
    const area = (key, label, max, value) => `<label>${label}<textarea name="${key}" maxlength="${max}" rows="3">${esc(value)}</textarea><small data-count="${key}"></small></label>`;
    const select = (key, label) => `<label>${label}<select name="${key}">${communityOption([["", "Selecionar (opcional)"], ...profileChoices[key].map((v) => [v, v])], d[key] || "")}</select></label>`;
    const checks = (key, label) => `<fieldset><legend>${label}</legend><div class="profile-checks">${profileChoices[key].map((v) =>
      `<label><input type="checkbox" name="${key}" value="${esc(v)}" ${d[key]?.includes(v) ? "checked" : ""}> ${esc(v)}</label>`).join("")}</div></fieldset>`;
    const certificates = communityCertificateOptions();
    const name = communityDisplayName(profile.name || eliteCloud.user.name, eliteCloud.user.role === "admin");
    loading.outerHTML = `<form class="community-form smc-profile-form">
      <div class="profile-preview">${communityAvatar(name, profile.id, profile.portrait)}<div><strong data-preview-name>${esc(name)}</strong><small data-preview-user></small><p data-preview-bio></p></div></div>
      <section class="card"><h3>Informações básicas</h3><div class="profile-form-grid">
        ${input("name", "Nome de exibição", 80, name, "required autocomplete=name")}
        ${input("username", "Nome de usuário", 41, profile.username || "", 'required autocomplete=username pattern="@?[A-Za-z0-9_]{3,40}" placeholder="seu_username"')}
        </div><small>Use 3 a 40 letras, números ou sublinhados.</small>
        <label>Foto de perfil (opcional)<input type="file" name="portrait" accept="image/png,image/jpeg,image/webp"></label>
        <div ${profile.portrait ? "" : "hidden"}><label class="profile-check"><input type="checkbox" name="removePhoto"> Remover foto atual</label></div>
        ${area("bio", "Biografia (opcional)", 300, profile.bio)}
      </section>
      <section class="card"><h3>Sobre mim</h3><div class="profile-form-grid">
        ${input("country", "País (opcional)", 80)}${input("city", "Cidade (opcional)", 80)}
        ${input("profession", "Profissão (opcional)", 100)}<label>Data de nascimento (opcional)<input type="date" name="birthDate" value="${esc(d.birthDate)}" min="1900-01-01" max="${new Date().toISOString().slice(0, 10)}"></label>
      </div></section>
      <section class="card"><h3>Meu perfil como trader</h3><div class="profile-form-grid">
        ${select("level", "Nível de experiência")}${select("duration", "Tempo de experiência")}</div>
        ${checks("markets", "Mercados operados")}${checks("styles", "Estilos operacionais")}${checks("strategies", "Estratégias")}
      </section>
      <section class="card"><h3>Objetivos</h3>${area("goal", "Objetivo no trading (opcional)", 500, d.goal)}</section>
      <section class="card"><h3>Privacidade</h3><p>Escolha o que aparece na Comunidade. O ano do nascimento fica privado.</p>
        <div class="profile-checks">${Object.entries(profilePrivacy).map(([key, label]) =>
          `<label><input type="checkbox" name="visibility" value="${key}" ${(d.privacy?.[key] ?? ["bio", "portrait"].includes(key)) ? "checked" : ""}> ${label}</label>`).join("")}</div>
        ${certificates.size ? `<fieldset><legend>Certificações públicas</legend><div class="profile-checks">${[...certificates].map(([id, title]) =>
          `<label><input type="checkbox" name="certificates" value="${esc(id)}" ${d.certificates?.includes(id) ? "checked" : ""}> ${esc(title)}</label>`).join("")}</div></fieldset>` : ""}
      </section>
      <div class="profile-save"><button class="b community-primary" type="submit">Salvar alterações</button><p class="community-form-status" role="status"></p></div>
    </form>`;
    const form = dialog.querySelector("form");
    const fields = form.elements;
    const portraitEditor = communityPortraitEditor(form);
    let dirty = false;
    function updatePreview() {
      form.querySelector("[data-preview-name]").textContent = fields.name.value.trim() || "Trader";
      form.querySelector("[data-preview-user]").textContent = fields.username.value.trim() ? "@" + fields.username.value.trim().replace(/^@/, "").toLowerCase() : "";
      form.querySelector("[data-preview-bio]").textContent = form.querySelector('[name="visibility"][value="bio"]').checked ? fields.bio.value : "";
      for (const key of ["bio", "goal"])
        form.querySelector('[data-count="' + key + '"]').textContent = fields[key].value.length + "/" + fields[key].maxLength;
      form.querySelector(".profile-preview .community-avatar").hidden = fields.removePhoto.checked ||
        !form.querySelector('[name="visibility"][value="portrait"]').checked;
    }
    function warnUnload(event) {
      if (dirty) { event.preventDefault(); event.returnValue = ""; }
    }
    function canClose() {
      return !form.querySelector('[type="submit"]').disabled && (!dirty || confirm("Descartar as alterações não salvas do perfil?"));
    }
    const cancel = (event) => { if (!canClose()) event.preventDefault(); };
    window.addEventListener("beforeunload", warnUnload);
    dialog.addEventListener("cancel", cancel);
    dialog.addEventListener("close", () => {
      window.removeEventListener("beforeunload", warnUnload);
      dialog.removeEventListener("cancel", cancel);
    }, { once: true });
    dialog.querySelector(".section-head button").onclick = () => { if (canClose()) dialog.close(); };
    for (const type of ["input", "change"]) form.addEventListener(type, () => { dirty = true; updatePreview(); });
    updatePreview();
    form.onsubmit = (event) => {
      event.preventDefault();
      communityFormSubmit(form, async () => {
        const values = new FormData(form);
        const data = { action: "save_profile", name: fields.name.value, username: fields.username.value, bio: fields.bio.value, details: {} };
        for (const key of ["country", "city", "profession", "birthDate", "level", "duration", "goal"]) data.details[key] = values.get(key);
        for (const key of ["markets", "styles", "strategies", "certificates"]) data.details[key] = values.getAll(key);
        data.details.privacy = Object.fromEntries(Object.keys(profilePrivacy).map((key) => [key, values.getAll("visibility").includes(key)]));
        if (fields.portrait.files[0]) data.portrait = await portraitEditor.export();
        else if (fields.removePhoto.checked) data.portrait = null;
        const saved = await communityPost(data);
        if (!saved?.username) throw Error("Atualize a migração da Comunidade para salvar o perfil completo.");
        form.querySelector(".community-avatar").outerHTML = communityAvatar(saved.name, saved.id, saved.portrait);
        fields.username.value = saved.username;
        fields.portrait.value = "";
        fields.removePhoto.checked = false;
        fields.removePhoto.closest("div").hidden = !saved.portrait;
        portraitEditor.reset();
        dirty = false;
        updatePreview();
        form.querySelector(".community-form-status").textContent = "Perfil salvo.";
        community.updatedAt = 0;
        if (tab === "community") void communityLoad();
      });
    };
  } catch (error) {
    if (loading.isConnected) loading.textContent = error.message;
  }
}

function communityProfileTarget() {
  const value = new URLSearchParams(location.search).get("profile") || "";
  return /^[a-z0-9_]{3,40}$|^[a-f0-9-]{36}$/i.test(value) ? value : "";
}
function communityProfileLink(target) {
  const link = new URL("/", location.origin);
  link.searchParams.set("profile", target);
  return link.pathname + link.search;
}
async function communityOpenPublicProfile(target, page) {
  if (!CLOUD_BOOT || !eliteCloud.ready) return;
  if (!page) {
    location.assign(communityProfileLink(target));
    return;
  }
  const loading = page.querySelector("[data-profile-loading]");
  const params = new URLSearchParams({ action: "public_profile" });
  params.set(/^[a-f0-9-]{36}$/i.test(target) && target.includes("-") ? "id" : "username", target);
  try {
    const p = await taApi(communityEndpoint + "?" + params);
    if (!loading.isConnected) return;
    const roles = [p.admin ? "Administrador" : p.official ? "" : "Trader", p.official ? "Analista oficial" : "", p.mentor ? "Mentor" : "", p.student ? "Aluno" : ""].filter(Boolean);
    const town = [p.city, p.country].filter(Boolean).join(", ");
    loading.outerHTML = `<div class="profile-public-header">${communityAvatar(p.name, p.id, p.portrait)}
      <div><h3>${esc(communityDisplayName(p.name, p.admin))}</h3>${p.username ? `<small>@${esc(p.username)}</small>` : ""}
      <div class="profile-role-list">${roles.map((role) => `<span class="badge">${role}</span>`).join("")}</div>
      ${town ? `<p>${esc(town)}</p>` : ""}${p.bio ? `<p class="profile-public-bio">${esc(p.bio)}</p>` : ""}</div>
    </div><div class="row profile-public-actions">
      ${p.id !== eliteCloud.user.id ? `<button class="b s" type="button" data-profile-follow aria-pressed="${p.following}">${p.following ? "Seguindo" : "Seguir"}</button>` : ""}
      <button class="b s" type="button" data-copy-profile>Copiar link</button>
      ${p.admin || p.official ? '<button class="b s" type="button" data-profile-feed>Ver no feed</button>' : ""}
      <button class="b s" type="button" onclick="eliteOpenAlerts()">Notificações</button>
      <p data-profile-status role="status"></p>
    </div><div class="row profile-public-tabs" role="group" aria-label="Seções do perfil">
      ${["Análises", "Sobre", "Conquistas", "Atividade"].map((label, index) =>
        `<button class="b s" type="button" data-profile-section="${index}" aria-pressed="${index === 0}">${label}</button>`).join("")}
    </div><section data-profile-panel aria-label="Análises"></section>`;
    const status = page.querySelector("[data-profile-status]");
    const feed = page.querySelector("[data-profile-feed]");
    if (feed) feed.onclick = () => {
      taGo("community");
      communitySetView("feed");
      communityFilter("analyst", p.id);
    };
    page.querySelector("[data-copy-profile]").onclick = async () => {
      const link = new URL(communityProfileLink(p.username || p.id), location.origin).href;
      try { await navigator.clipboard.writeText(link); status.textContent = "Link copiado."; }
      catch { status.textContent = link; }
    };
    const follow = page.querySelector("[data-profile-follow]");
    if (follow) follow.onclick = async () => {
      follow.disabled = true;
      try {
        await communityPost({ action: "follow", analyst: p.id, enabled: !p.following });
        p.following = !p.following;
        follow.textContent = p.following ? "Seguindo" : "Seguir";
        follow.setAttribute("aria-pressed", String(p.following));
        community.updatedAt = 0;
      } catch (error) { status.textContent = error.message; }
      finally { follow.disabled = false; }
    };
    const panel = page.querySelector("[data-profile-panel]");
    const info = [["Profissão", p.profession], ["Aniversário", p.birthday?.split("-").reverse().join("/")],
      ["Nível", p.trading?.level], ["Tempo de experiência", p.trading?.duration],
      ["Mercados", p.trading?.markets?.join(", ")], ["Estilos", p.trading?.styles?.join(", ")],
      ["Estratégias", p.trading?.strategies?.join(", ")], ["Objetivo", p.goal]];
    const analyses = Object.entries(communityStatuses).map(([key, label]) => {
      const rows = p.analyses.filter((entry) => entry.status === key);
      return rows.length ? `<h4>${label}</h4><ul>${rows.map((entry) =>
        `<li><a href="/?signal=${esc(entry.id)}">${esc(entry.title)}</a><small>${esc(communityDateTime(entry.created_at))}</small></li>`).join("")}</ul>` : "";
    }).join("");
    const history = p.analyses.flatMap((entry) => [
      { title: "Publicou " + entry.title, at: entry.created_at },
      ...(entry.closed_at ? [{ title: "Encerrou " + entry.title, at: entry.closed_at }] : []),
    ]).concat((p.questions || []).map((entry) => ({
      title: "Publicou uma dúvida em " + entry.title, at: entry.created_at,
    }))).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    const sections = [
      analyses || "<p>Nenhuma análise publicada.</p>",
      info.some(([, value]) => value) ? `<dl>${info.filter(([, value]) => value).map(([label, value]) =>
        `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl>` : "<p>Sem informações adicionais compartilhadas.</p>",
      p.achievements.length ? `<ul>${p.achievements.map((entry) => `<li>${esc(entry.title)}</li>`).join("")}</ul>` : "<p>Nenhuma certificação pública.</p>",
      p.activity && history.length ? `<ul>${history.map((item) => `<li>${esc(item.title)}<small>${esc(communityDateTime(item.at))}</small></li>`).join("")}</ul>` : "<p>Nenhuma atividade pública.</p>",
    ];
    for (const button of page.querySelectorAll("[data-profile-section]")) button.onclick = () => {
      for (const item of page.querySelectorAll("[data-profile-section]")) item.setAttribute("aria-pressed", String(item === button));
      panel.setAttribute("aria-label", button.textContent);
      panel.innerHTML = sections[Number(button.dataset.profileSection)];
    };
    panel.innerHTML = sections[0];
  } catch (error) {
    if (loading.isConnected) loading.textContent = error.message;
  }
}
