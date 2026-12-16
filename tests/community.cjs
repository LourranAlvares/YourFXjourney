"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const net = require("node:net");
const { randomUUID } = require("node:crypto");
const { PGlite } = require("@electric-sql/pglite");
const { chromium } = require("playwright");
const { createApp } = require("../server/index.cjs");
const { managementFixture } = require("../server/tests/helpers/management-fixture.cjs");

(async () => {
  const db = new PGlite();
  const fixture = managementFixture();
  let browser, server;
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}');
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;`);
    await db.exec(await fs.readFile("server/cloud/schema.sql", "utf8"));
    const migration = await fs.readFile("server/cloud/community.sql", "utf8");
    await db.exec(migration);
    await db.exec(migration);
    Object.assign(fixture.profiles.get(fixture.owner.id), { role: "admin", status: "active", name: "Admin SMC" });
    fixture.owner.user_metadata.first_name = "Lourran";
    for (const user of fixture.profiles.values()) {
      await db.query("insert into auth.users(id,email) values($1,$2)", [user.id, user.email]);
      await db.query("update public.elitex_profiles set role=$2,status=$3,name=$4 where id=$1", [user.id, user.role, user.status, user.name]);
    }
    for (const name of ["Fábio Teste", "Guilherme Teste", "Jorge Teste", "Ramon Teste", "Sidney Teste", "Vinícius Teste"]) {
      const id = randomUUID();
      await db.query("insert into auth.users(id,email) values($1,$2)", [id, id + "@example.test"]);
      await db.query("update public.elitex_profiles set status='active',name=$2 where id=$1", [id, name]);
      await db.query("insert into public.elitex_community_analysts(user_id) values($1)", [id]);
    }
    const privilege = (await db.query(`select has_function_privilege('authenticated','public.elitex_community(uuid,text,jsonb)','execute') as execution,
      has_table_privilege('authenticated','public.elitex_community_signals','select') as reading`)).rows[0];
    assert.deepEqual(privilege, { execution: false, reading: false });

    const reservation = net.createServer();
    await new Promise((resolve) => reservation.listen(0, "127.0.0.1", resolve));
    const port = reservation.address().port;
    await new Promise((resolve) => reservation.close(resolve));
    const origin = "http://127.0.0.1:" + port;
    const json = (value, status = 200) => new Response(JSON.stringify(value), {
      status, headers: { "content-type": "application/json" },
    });
    ({ server } = createApp({
      env: fixture.env(origin),
      async fetchFn(url, options) {
        if (new URL(url).pathname !== "/rest/v1/rpc/elitex_community") return fixture.fetchFn(url, options);
        assert.equal(options.headers.apikey, "service-test-key");
        const { viewer, operation, payload } = JSON.parse(options.body);
        try {
          const { rows } = await db.query("select public.elitex_community($1,$2,$3::jsonb) as result",
            [viewer, operation, JSON.stringify(payload)]);
          return json(rows[0].result);
        } catch (error) {
          if (!/^PT\d{3}$/.test(error.code)) console.error("Database:", error.message, error.code, error.where);
          return json({ code: error.code, message: error.message },
            /^PT\d{3}$/.test(error.code) ? Number(error.code.slice(2)) : 500);
        }
      },
    }));
    await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
    const unauthenticated = await fetch(origin + "/api/community");
    assert.equal(unauthenticated.status, 401);

    browser = await chromium.launch({ executablePath: "/usr/bin/chromium" });
    const errors = [];
    async function login(user) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      page.on("pageerror", (error) => errors.push(error.message));
      const response = await page.request.post(origin + "/api/auth/login", {
        data: { email: user.email, password: user.password },
      });
      assert.equal(response.status(), 200);
      const { csrf } = await response.json();
      const write = (data, token = csrf) => page.request.post(origin + "/api/community", {
        data, headers: token ? { "x-csrf-token": token } : {},
      });
      const get = (query = "") => page.request.get(origin + "/api/community" + query);
      await page.goto(origin);
      await page.locator(".workspace-topbar").waitFor();
      const skip = page.getByRole("button", { name: "Pular e descobrir sozinho" });
      if (await skip.isVisible()) await skip.click();
      return { page, write, get };
    }
    const admin = await login(fixture.owner);
    const analyst = await login(fixture.a);
    const reader = await login(fixture.b);
    const sample = {
      action: "publish", id: randomUUID(), symbol: "GBPJPY", market: "Forex", timeframe: "H1",
      side: "long", title: "GBPJPY · Pullback na demanda", description: "Cenário após a confirmação da entrada.",
      entry: 199.42, stop: 198.98, target: 200.74,
    };
    assert.equal((await reader.write({ action: "presence" }, "")).status(), 403);
    assert.equal((await reader.write(sample)).status(), 403);
    assert.equal((await reader.write({ action: "grant", analyst: fixture.b.id, enabled: true })).status(), 403);
    assert.equal((await admin.write({ action: "grant", analyst: fixture.pending.id, enabled: true })).status(), 400);
    await admin.page.getByRole("button", { name: "Administração", exact: true }).click();
    const account = admin.page.locator(".smc-admin-user").filter({ hasText: fixture.a.email });
    await account.getByRole("button", { name: "Autorizar analista" }).click();
    await account.getByRole("button", { name: "Revogar acesso de analista" }).waitFor();
    assert.equal((await analyst.write({ ...sample, stop: 200 })).status(), 400);

    const p = analyst.page;
    await p.getByRole("button", { name: "Comunidade", exact: true }).click();
    const chart = await p.evaluate(() => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 640, height: 270 });
      const c = canvas.getContext("2d");
      c.fillStyle = "#061422"; c.fillRect(0, 0, 640, 270);
      c.fillStyle = "#125749"; c.fillRect(440, 51, 142, 100);
      c.fillStyle = "#28475c"; c.fillRect(36, 195, 470, 29);
      for (let i = 0; i < 63; i++) {
        const x = 12 + i * 9.5, y = 195 - i * 1.8 + Math.sin(i / 3.7) * 24 + Math.sin(i * 3) * 6;
        c.fillStyle = i % 3 === 0 ? "#6f9fae" : "#25d6dc";
        c.fillRect(x + 2, y - 9, 1, 23);
        c.fillRect(x, y, 5, 10);
      }
      return canvas.toDataURL("image/png").split(",")[1];
    });
    await reader.page.waitForFunction(() =>
      workspaceNotices.initialized && workspaceNotices.stream?.readyState === EventSource.OPEN);
    assert.equal((await analyst.write({ ...sample, chart: "data:image/png;base64," + chart })).status(), 200);
    await reader.page.locator("#workspace-notice-toast").getByText(sample.title, { exact: true }).waitFor({ timeout: 8000 });
    const notifications = await (await reader.get("?action=notifications")).json();
    assert.equal(notifications[0].id, sample.id);
    await reader.page.getByRole("button", { name: "Notificações", exact: true }).click();
    const bellDialog = reader.page.getByRole("dialog", { name: "Notificações" });
    await bellDialog.getByText(sample.title, { exact: true }).waitFor();
    await bellDialog.getByRole("button", { name: "Marcar avisos como lidos" }).click();
    assert.equal(await bellDialog.getByRole("button", { name: "Marcar avisos como lidos" }).count(), 0);
    await bellDialog.getByRole("button", { name: "Abrir análise", exact: true }).click();
    await reader.page.getByRole("heading", { name: sample.title, exact: true }).waitFor();
    assert.equal(new URL(reader.page.url()).searchParams.get("signal"), sample.id);
    await reader.page.getByRole("button", { name: "Home", exact: true }).click();
    assert.equal((await (await analyst.get("?action=notifications")).json()).some((item) => item.id === sample.id), false);
    const countdown = await reader.page.evaluate(() => {
      const base = Date.now();
      const time = new Date(base + 15 * 60000).toISOString();
      workspaceNotices.events = [
        { id: "calendar-test", time, impact: "high", name: "Inflação", currency: "USD" },
        { id: "low-test", time, impact: "low", name: "Evento secundário", currency: "USD" },
      ];
      const marks = [];
      for (const minutes of [0, 10, 14]) {
        workspaceNoticeCalendarTick(base + minutes * 60000);
        marks.push(document.querySelector("#workspace-news-countdown time").textContent);
      }
      workspaceNoticeCalendarTick(base + 15 * 60000);
      const data = {
        marks, hidden: document.querySelector("#workspace-news-countdown").hidden,
        alerts: workspaceNotices.news.filter((item) => item.title === "USD · Inflação").length,
        lowAlerts: workspaceNotices.news.filter((item) => item.title.includes("secundário")).length,
      };
      workspaceNotices.events = [];
      return data;
    });
    assert.deepEqual(countdown, { marks: ["15:00", "05:00", "01:00"], hidden: true, alerts: 3, lowAlerts: 0 });
    await p.getByRole("button", { name: "Minhas Publicações" }).click();
    const post = p.locator(".community-post").filter({ hasText: sample.title });
    await post.getByText("Aguardando configuração", { exact: true }).waitFor();
    const id = await post.getAttribute("data-id");
    assert.equal((await analyst.write({ action: "presence" })).status(), 200);
    const initialFeed = await (await reader.get()).json();
    const publicAnalyst = await (await reader.get("?action=public_profile&id=" + fixture.a.id)).json();
    assert.equal(publicAnalyst.official, true);
    assert.equal(publicAnalyst.analyses[0].id, id);
    assert.equal(initialFeed.analysts.find((person) => person.id === fixture.a.id).online, true);
    await db.query("update public.elitex_community_presence set seen_at=now()-interval '6 minutes' where user_id=$1", [fixture.a.id]);
    const expiredFeed = await (await reader.get()).json();
    assert.equal(expiredFeed.analysts.find((person) => person.id === fixture.a.id).online, false);
    assert.equal(initialFeed.posts[0].id, id);
    assert.equal(initialFeed.posts[0].chart, undefined);
    assert.equal(initialFeed.posts[0].hasChart, true);
    assert.equal((await fetch(origin + "/api/community?action=chart&id=" + id)).status, 401);
    assert.equal((await reader.write({ action: "status", id, status: "active" })).status(), 403);
    assert.equal((await analyst.write({ action: "status", id, status: "finalized", outcome: "target" })).status(), 409);
    const second = { ...sample, id: randomUUID(), symbol: "XAUUSD", market: "Metais", timeframe: "M15",
      side: "short", title: "XAUUSD · Rejeição da oferta", entry: 2671.4, stop: 2677.8, target: 2653,
      chart: "data:image/png;base64," + chart };
    const published = await analyst.write(second);
    assert.equal(published.status(), 200);
    assert.equal((await analyst.write(second)).status(), 200);

    await post.locator("summary").click();
    await post.getByRole("button", { name: "Atualizar sinal" }).click();
    await p.getByLabel("Observação (opcional)").fill("Entrada confirmada na região do plano.");
    await p.getByRole("button", { name: "Salvar atualização" }).click();
    await post.getByText("Em andamento", { exact: true }).waitFor();

    const r = reader.page;
    const profilePhoto = "data:image/png;base64," + chart;
    const profile = await (await reader.write({
      action: "save_profile", name: "Perfil do leitor", bio: "Meu perfil na comunidade", portrait: profilePhoto
    })).json();
    assert.equal(profile.id, fixture.b.id);
    assert.equal(profile.name, "Perfil do leitor");
    assert.equal(profile.bio, "Meu perfil na comunidade");
    assert.ok(profile.portrait);
    assert.deepEqual(await (await reader.get("?action=my_profile")).json(), profile);
    const cleared = await (await reader.write({ action: "save_profile", name: "", bio: "", portrait: null })).json();
    assert.equal(cleared.portrait, null);

    assert.equal((await reader.write({ action: "set_portrait", portrait: "data:image/png;base64," + chart })).status(), 403);
    await p.getByRole("button", { name: "Editar minha foto" }).click();
    const pictureDialog = p.getByRole("dialog", { name: "Minha foto na Comunidade" });
    await pictureDialog.getByLabel("Foto de perfil", { exact: true }).setInputFiles({
      name: "foto-teste.png", mimeType: "image/png", buffer: Buffer.from(chart, "base64"),
    });
    const preview = pictureDialog.getByRole("img", { name: "Prévia redonda da foto de perfil" });
    await preview.waitFor();
    const initialCrop = await preview.evaluate((canvas) => canvas.toDataURL());
    await pictureDialog.getByLabel("Zoom").press("End");
    await pictureDialog.getByLabel("Posição horizontal").press("Home");
    assert.notEqual(await preview.evaluate((canvas) => canvas.toDataURL()), initialCrop);
    await pictureDialog.getByRole("button", { name: "Salvar foto" }).click();
    const ownPortrait = p.locator(".community-analysts button").filter({ hasText: "alice" }).locator("img");
    await ownPortrait.waitFor();
    await r.getByRole("button", { name: "Comunidade", exact: true }).click();
    const followedPost = r.locator(".community-post").filter({ hasText: sample.title });
    await r.evaluate(() => communityLoad());
    const portrait = followedPost.locator(".community-avatar img");
    assert(await portrait.evaluate(async (img) => { await img.decode(); return img.naturalWidth === 144; }));
    await p.getByRole("button", { name: "Editar minha foto" }).click();
    await pictureDialog.getByRole("button", { name: "Remover foto" }).click();
    await ownPortrait.waitFor({ state: "detached" });
    await followedPost.getByRole("button", { name: /Seguir$/ }).click();
    await followedPost.getByRole("button", { name: /Seguindo$/ }).waitFor();
    await followedPost.getByRole("button", { name: "Curtir" }).click();
    await followedPost.getByRole("button", { name: "Retirar curtida" }).waitFor();
    await followedPost.getByRole("button", { name: "Salvar", exact: true }).click();
    await followedPost.getByRole("button", { name: "Salva", exact: true }).waitFor();
    await followedPost.getByRole("button", { name: /Dúvidas/ }).click();
    const comments = r.getByRole("dialog", { name: "Dúvidas" });
    await comments.getByLabel("Sua pergunta sobre a análise").fill("O que confirmaria esse cenário?");
    await comments.getByRole("button", { name: "Enviar pergunta" }).click();
    await comments.getByText("O que confirmaria esse cenário?").waitFor();
    await comments.getByRole("button", { name: "Fechar", exact: true }).click();
    const previewComments = followedPost.getByRole("region", { name: "Prévia das dúvidas com rolagem" });
    await previewComments.getByText("O que confirmaria esse cenário?", { exact: true }).waitFor();
    await followedPost.getByRole("button", { name: "Ver todas (1)", exact: true }).click();
    await comments.getByRole("region", { name: "Lista de dúvidas" }).getByText("O que confirmaria esse cenário?", { exact: true }).waitFor();
    const thread = await (await reader.get("?action=comments&id=" + id)).json();
    assert.equal(thread[0].canDelete, true);
    const otherThread = await (await analyst.get("?action=comments&id=" + id)).json();
    assert.equal(otherThread[0].canDelete, false);
    assert.equal((await analyst.write({ action: "delete_comment", id, commentId: thread[0].id })).status(), 403);
    r.once("dialog", (confirmation) => confirmation.accept());
    await comments.getByRole("button", { name: "Apagar pergunta", exact: true }).click();
    await comments.getByText("Ainda não há dúvidas sobre esta análise.", { exact: true }).waitFor();
    await followedPost.getByRole("button", { name: "Dúvidas (0)", exact: true }).waitFor({ state: "attached" });
    assert.equal(await previewComments.count(), 0);
    await comments.getByRole("button", { name: "Fechar", exact: true }).click();
    await followedPost.getByRole("button", { name: "Ampliar gráfico de GBPJPY" }).click();
    const chartViewer = r.getByRole("dialog", { name: "Gráfico · GBPJPY" });
    const image = chartViewer.locator("img");
    assert(await image.evaluate(async (img) => { await img.decode(); return img.naturalWidth > 0; }));
    const wide = await chartViewer.boundingBox();
    await chartViewer.locator("[data-chart-size]").selectOption("compact");
    assert((await chartViewer.boundingBox()).width < wide.width);
    await chartViewer.locator("[data-chart-size]").selectOption("full");
    const viewport = chartViewer.getByRole("region", { name: "Gráfico com rolagem" });
    const full = await chartViewer.evaluate((dialog) => ({
      width: dialog.offsetWidth, height: dialog.offsetHeight,
      viewportWidth: innerWidth, viewportHeight: innerHeight,
    }));
    assert(full.width >= full.viewportWidth - 1 && full.height >= full.viewportHeight - 1, JSON.stringify(full));
    await chartViewer.locator("[data-chart-zoom]").selectOption("3");
    assert(await viewport.evaluate((region) => region.scrollWidth > region.clientWidth));
    await chartViewer.locator("[data-chart-zoom]").selectOption("1");
    assert(await viewport.evaluate((region) => region.scrollWidth <= region.clientWidth + 1));
    const desktop = r.viewportSize();
    await r.setViewportSize({ width: 390, height: 844 });
    assert((await chartViewer.boundingBox()).width >= 389);
    const closeChart = await chartViewer.getByRole("button", { name: "Fechar", exact: true }).boundingBox();
    assert(closeChart && closeChart.x + closeChart.width <= 390);
    await r.setViewportSize(desktop);

    await r.getByRole("button", { name: "Fechar", exact: true }).click();
    await r.getByLabel("Mercado", { exact: true }).selectOption("Metais");
    await r.getByRole("heading", { name: second.title }).waitFor();
    await followedPost.waitFor({ state: "detached" });
    await r.getByRole("button", { name: "Limpar Filtros" }).click();
    await followedPost.waitFor();
    await r.getByRole("button", { name: "Em grade" }).click();
    assert(await r.locator(".community-posts-grid").count());
    await r.getByRole("button", { name: "Em lista" }).click();

    await admin.page.getByRole("button", { name: "Comunidade", exact: true }).click();
    await admin.page.getByRole("heading", { name: sample.title, exact: true }).waitFor();
    const roster = admin.page.locator(".community-analysts");
    assert.equal(await roster.locator("button").count(), 8);
    assert(await roster.getByRole("button", { name: "Lourran", exact: true }).isVisible());
    assert.equal(await roster.getByRole("button", { name: "Admin SMC", exact: true }).count(), 0);
    assert(await roster.getByRole("button", { name: "Ramon Teste", exact: true }).isVisible());
    assert.equal(await admin.page.getByRole("button", { name: "Resumo e filtros" }).isVisible(), false);
    assert(await roster.evaluate((row) => row.scrollWidth <= row.clientWidth + 1));
    assert.equal(await roster.getByRole("button", { name: "Vinícius Teste" }).locator("strong").innerText(), "Vinícius");
    for (const width of [320, 390, 768, 1024, 1280, 1920]) {
      await admin.page.setViewportSize({ width, height: 900 });
      const layout = await admin.page.locator(".community-workspace").evaluate((root) => {
        const centered = [...root.querySelectorAll(
          ".community-edit-photo, .community-display > button, .community-tabs > [title='Salvas'], [aria-label='Compartilhar análise']",
        )].every((button) => {
          const bounds = button.getBoundingClientRect();
          const icon = button.querySelector("svg").getBoundingClientRect();
          return Math.abs(bounds.x + bounds.width / 2 - icon.x - icon.width / 2) < 1 &&
            Math.abs(bounds.y + bounds.height / 2 - icon.y - icon.height / 2) < 1;
        });
        const clear = [...root.querySelectorAll(".community-heading-actions, .community-toolbar, .community-actions")]
          .every((group) => {
            const rects = [...group.querySelectorAll("button")].map((button) => button.getBoundingClientRect());
            return rects.every((a, index) => rects.slice(index + 1).every((b) =>
              a.right <= b.left + 1 || b.right <= a.left + 1 ||
              a.bottom <= b.top + 1 || b.bottom <= a.top + 1));
          });
        return { centered, clear, fits: document.documentElement.scrollWidth <= innerWidth + 1 };
      });
      assert.deepEqual(layout, { centered: true, clear: true, fits: true }, `Controles em ${width}px`);
      const oversized = await admin.page.locator(".community-workspace").evaluate((root) => {
        const tab = root.querySelector(".community-tabs > button");
        return [...root.querySelectorAll(".community-post-labels .community-pill")].filter((badge) =>
          badge.offsetHeight > tab.offsetHeight ||
          parseFloat(getComputedStyle(badge).fontSize) > parseFloat(getComputedStyle(tab).fontSize))
          .map((badge) => ({ badge: badge.textContent.trim(), height: badge.offsetHeight, tabHeight: tab.offsetHeight,
            font: getComputedStyle(badge).fontSize, tabFont: getComputedStyle(tab).fontSize }));
      });
      assert.deepEqual(oversized, [], `Selos maiores que as abas em ${width}px`);
      if (width === 390) {
        const name = roster.getByRole("button", { name: "Lourran", exact: true }).locator("strong");
        assert(await name.evaluate((node) => node.scrollWidth <= node.clientWidth));
        await admin.page.screenshot({ path: "/tmp/smc-community-controls-mobile.png", fullPage: true });
      }
    }
    const menu = admin.page.locator(".community-menu").first();
    const menuSpacing = await menu.evaluate((details) => {
      details.open = true;
      const spacing = details.closest("article").querySelector("h2").getBoundingClientRect().top -
        details.querySelector("div").getBoundingClientRect().bottom;
      details.open = false;
      return spacing;
    });
    assert(menuSpacing >= -1, `Menu e título se cruzam em ${menuSpacing}px`);
    await admin.page.locator(".community-post img").evaluateAll((images) => Promise.all(images.map((img) => img.decode())));
    await admin.page.evaluate(() => window.scrollTo(0, 0));
    await admin.page.screenshot({ path: "/tmp/smc-community-desktop.png", fullPage: true });
    await r.setViewportSize({ width: 390, height: 844 });
    await r.evaluate(() => window.scrollTo(0, 0));
    assert(await r.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const mobileFilters = r.getByRole("button", { name: "Resumo e filtros" });
    assert.equal(await r.getByLabel("Mercado", { exact: true }).isVisible(), false);
    await mobileFilters.click();
    assert(await r.getByLabel("Mercado", { exact: true }).isVisible());
    await mobileFilters.click();
    await r.screenshot({ path: "/tmp/smc-community-mobile.png", fullPage: true });

    const zoomUrl = "https://us02web.zoom.us/j/12345678901?pwd=fixture";
    const nextZoomUrl = "https://zoom.us/j/10987654321";
    const expiresAt = new Date(Date.now() + 3600000).toISOString();
    const liveLink = r.getByRole("link", { name: "Assista agora ao vivo", exact: true });
    assert.equal(await liveLink.count(), 0);
    assert.equal((await analyst.write({ action: "start_live", zoomUrl, expiresAt })).status(), 403);
    assert.equal((await reader.get("?action=live_settings")).status(), 403);
    assert.equal((await admin.write({ action: "start_live", zoomUrl: "https://zoom.us.exemplo.com/j/123456", expiresAt })).status(), 400);
    assert.equal((await admin.write({ action: "start_live", zoomUrl, expiresAt: "2020-01-01T00:00:00Z" })).status(), 400);
    await admin.page.getByRole("button", { name: "Administração", exact: true }).click();
    await admin.page.getByRole("button", { name: "Gerenciar ao vivo" }).click();
    const liveDialog = admin.page.getByRole("dialog", { name: "Zoom ao vivo" });
    await liveDialog.getByLabel("Link de participação no Zoom").fill(zoomUrl);
    await liveDialog.getByRole("button", { name: "Iniciar transmissão" }).click();
    await liveDialog.getByText("Transmissão ativa").waitFor();
    await r.evaluate(() => communityRefreshLive(true));
    await liveLink.waitFor();
    assert.equal(await liveLink.getAttribute("href"), zoomUrl);
    assert.equal(await liveLink.getAttribute("target"), "_blank");
    for (const width of [320, 390, 1280]) {
      await r.setViewportSize({ width, height: 844 });
      assert(await r.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      assert(await liveLink.evaluate((link) => {
        const button = link.getBoundingClientRect();
        const dot = link.querySelector(".community-live-dot").getBoundingClientRect();
        return Math.abs(button.y + button.height / 2 - dot.y - dot.height / 2) < 1;
      }));
      if (width === 390) await r.screenshot({ path: "/tmp/smc-community-live-mobile.png" });
      if (width === 1280) await r.screenshot({ path: "/tmp/smc-community-live-desktop.png" });
    }
    await r.emulateMedia({ reducedMotion: "reduce" });
    assert.equal(await liveLink.locator(".community-live-dot").evaluate((dot) => getComputedStyle(dot).animationName), "none");
    await liveDialog.getByLabel("Link de participação no Zoom").fill(nextZoomUrl);
    await liveDialog.getByRole("button", { name: "Atualizar transmissão" }).click();
    await liveDialog.getByText("Aviso ao vivo publicado.").waitFor();
    await r.evaluate(() => communityRefreshLive(true));
    assert.equal(await liveLink.getAttribute("href"), nextZoomUrl);
    await db.exec("update public.elitex_community_live set started_at=now()-interval '4 hours',expires_at=now()-interval '1 minute'");
    assert.deepEqual(await (await reader.get("?action=live")).json(), { active: false });
    await r.evaluate(() => communityRefreshLive(true));
    await liveLink.waitFor({ state: "detached" });
    await liveDialog.getByRole("button", { name: "Encerrar transmissão" }).click();
    await liveDialog.getByText("Fora do ar", { exact: true }).waitFor();
    await liveDialog.getByRole("button", { name: "Fechar", exact: true }).click();
    assert.deepEqual(await (await reader.get("?action=live")).json(), { active: false });

    const closed = await analyst.write({ action: "status", id, status: "finalized", outcome: "target" });
    assert.equal(closed.status(), 200);
    assert.equal((await analyst.write({ action: "status", id: second.id, status: "not_triggered" })).status(), 200);
    const history = await (await reader.get("?view=closed")).json();
    assert.equal(history.posts.find((item) => item.id === id).result_r, 3);
    assert.equal(history.posts.find((item) => item.id === id).activation_note, "Entrada confirmada na região do plano.");
    assert.equal(history.posts.find((item) => item.id === second.id).result_r, null);
    assert.equal(history.summary.winRate, 100);
    assert.equal((await (await reader.get()).json()).posts.length, 0);
    assert.equal((await (await reader.get("?view=following")).json()).posts.length, 2);
    assert.equal((await (await reader.get("?view=saved")).json()).posts.length, 1);
    await r.getByRole("button", { name: "Dashboard", exact: true }).click();
    await r.goto(origin + "/?signal=" + id);
    await r.getByRole("heading", { name: sample.title, exact: true }).waitFor();
    assert.match(await r.locator(".community-result").innerText(), /\+3,00R/);
    await r.getByRole("button", { name: "Dashboard", exact: true }).click();
    assert.equal(new URL(r.url()).searchParams.has("signal"), false);
    await r.reload();
    await r.locator('#nav [aria-current="page"][aria-label="Dashboard"]').waitFor();

    await p.getByRole("button", { name: "Publicar Análise", exact: true }).click();
    const publish = p.getByRole("dialog", { name: "Publicar Análise" });
    const analysisTitle = "Cenários para a próxima sessão";
    await publish.getByLabel("Título", { exact: true }).fill(analysisTitle);
    await publish.getByLabel("Análise", { exact: true }).fill("Vou observar a reação do preço na abertura.");
    await publish.getByLabel("Direção", { exact: true }).selectOption("short");
    await publish.getByLabel("R/R mínimo (opcional)").fill("2");
    await publish.getByLabel("Alvo em R (opcional)").fill("3,5");
    assert.equal(await publish.locator('[name="entry"], [name="stop"], [name="target"]').count(), 0);
    await publish.getByRole("button", { name: "Publicar análise", exact: true }).click();
    const analysis = p.locator(".community-post").filter({ hasText: analysisTitle });
    await analysis.getByText("Em andamento", { exact: true }).waitFor();
    assert.equal(await analysis.locator(".community-prices").count(), 0);
    const plan = analysis.locator(".community-analysis-plan");
    const state = analysis.locator(".community-post-state");
    await state.getByText("Venda", { exact: true }).waitFor();
    assert.equal(await state.getByText("Em andamento", { exact: true }).count(), 1);
    assert.equal(await plan.getByText("Venda", { exact: true }).count(), 0);
    assert.equal(await plan.getByText("2R", { exact: true }).count(), 1);
    assert.equal(await plan.getByText("3,5R", { exact: true }).count(), 1);
    await analysis.getByLabel("Opções da análise").click();
    await analysis.getByRole("button", { name: "Finalizar análise", exact: true }).click();
    const outcome = p.locator('dialog select[name="scenarioResult"]');
    assert.equal(await outcome.evaluate(el => el.checkValidity()), false);
    await outcome.selectOption("not_triggered");
    await p.getByLabel("Observação (opcional)").fill("Sem confirmação na abertura.");
    await p.getByRole("dialog", { name: "Finalizar análise" }).getByRole("button", { name: "Salvar atualização" }).click();
    await analysis.getByText("Finalizada", { exact: true }).waitFor();
    await analysis.locator(".community-result").getByText("Não configurou").waitFor();
    const withAnalysis = await (await reader.get("?view=closed")).json();
    assert.equal(withAnalysis.posts.find((item) => item.title === analysisTitle).result_r, null);
    const archived = withAnalysis.posts.find(item => item.title === analysisTitle);
    assert.equal(archived.scenarioResult, "not_triggered");
    assert.equal(archived.update_note, "Sem confirmação na abertura.");
    assert.equal(withAnalysis.summary.winRate, 100);
    assert.match(await analysis.locator(".community-author time").textContent(), /Publicada em \d{2}\/\d{2}\/\d{2,4}.*\d{2}:\d{2}/);
    assert.equal(await analysis.getByText("Encerrada em", { exact: true }).count(), 1);
    const analysisId = await analysis.getAttribute("data-id");
    assert.equal((await reader.write({ action: "delete", id: analysisId })).status(), 403);
    await analysis.getByLabel("Opções da análise").click();
    await analysis.getByRole("button", { name: "Apagar análise", exact: true }).click();
    await p.getByRole("dialog", { name: "Apagar análise" }).getByRole("button", { name: "Apagar definitivamente" }).click();
    await analysis.waitFor({ state: "detached" });
    const afterDelete = await (await reader.get("?view=closed")).json();
    assert.equal(afterDelete.posts.some((item) => item.id === analysisId), false);
    assert.equal(afterDelete.summary.winRate, 100);
    for (const scenarioResult of ["target", "stop"]) {
      const id = randomUUID();
      const original = { action: "publish", id, title: "Plano " + scenarioResult, description: "Contexto original" };
      assert.equal((await analyst.write(original)).status(), 200);
      const finish = { action: "status", id, status: "finalized", scenarioResult };
      assert.equal((await reader.write(finish)).status(), 403);
      assert.equal((await analyst.write({ ...finish, scenarioResult: "invalid" })).status(), 400);
      assert.equal((await analyst.write(finish)).status(), 200);
      for (const [user, view] of [[reader, "closed"], [analyst, "mine"]]) {
        const archive = await (await user.get("?view=" + view)).json();
        const saved = archive.posts.find(post => post.id === id);
        assert.equal(saved.scenarioResult, scenarioResult);
        assert.equal(saved.description, original.description);
        assert.equal(saved.result_r, null);
        assert.ok(saved.closed_at);
      }
      assert.equal((await analyst.write({ action: "delete", id })).status(), 200);
    }

    await admin.page.getByRole("button", { name: "Administração", exact: true }).click();
    await account.getByRole("button", { name: "Revogar acesso de analista" }).click();
    await account.getByRole("button", { name: "Autorizar analista" }).waitFor();
    assert.equal((await analyst.write({ ...sample, id: randomUUID() })).status(), 403);
    assert.equal((await (await reader.get("?view=closed")).json()).posts.length, 2);
    await r.setViewportSize({ width: 1280, height: 900 });
    await r.getByRole("button", { name: "Perfil e preferências" }).click();
    await r.getByRole("button", { name: "Editar Perfil", exact: true }).click();
    const editor = r.getByRole("dialog", { name: "Editar Perfil", exact: true });
    await editor.getByLabel("Nome de exibição").fill("Trader B");
    await editor.getByLabel("Nome de usuário").fill("Trader_B");
    await editor.getByLabel("Biografia (opcional)").fill("Perfil de teste");
    await editor.getByLabel("País (opcional)").fill("Brasil");
    await editor.getByLabel("Cidade (opcional)").fill("Cidade privada");
    await editor.getByLabel("Data de nascimento (opcional)").fill("1990-04-07");
    await editor.getByLabel("Nível de experiência").selectOption("Intermediário");
    await editor.getByRole("checkbox", { name: "Forex", exact: true }).check();
    await editor.getByRole("checkbox", { name: "Índices", exact: true }).check();
    await editor.getByRole("checkbox", { name: "País", exact: true }).check();
    await editor.getByRole("checkbox", { name: "Experiência no trading", exact: true }).check();
    await editor.getByRole("button", { name: "Salvar alterações", exact: true }).click();
    await editor.getByText("Perfil salvo.", { exact: true }).waitFor();
    const own = await (await reader.get("?action=my_profile")).json();
    assert.equal(own.username, "trader_b");
    assert.equal(own.details.birthDate, "1990-04-07");
    const publicReader = await (await analyst.get("?action=public_profile&username=TRADER_B")).json();
    assert.equal(publicReader.country, "Brasil");
    assert.equal(publicReader.city, null);
    assert.equal(publicReader.birthday, null);
    assert.deepEqual(publicReader.trading.markets, ["Forex", "Índices"]);
    assert.equal(publicReader.details, undefined);
    assert.equal((await (await analyst.get("?action=my_profile&id=" + fixture.b.id)).json()).id, fixture.a.id);
    assert.equal((await analyst.write({ action: "save_profile", name: "Outro", username: "TRADER_B", bio: "", details: {} })).status(), 409);
    assert.equal((await reader.write({ action: "grant_profile_role", analyst: fixture.b.id, role: "mentor", enabled: true })).status(), 403);
    assert.equal((await admin.write({ action: "grant_profile_role", analyst: fixture.b.id, role: "mentor", enabled: true })).status(), 200);
    const certificateId = "SMC-" + randomUUID().toUpperCase();
    await db.query("insert into public.elitex_workspaces(user_id,data) values($1,$2::jsonb) on conflict(user_id) do update set data=excluded.data", [
      fixture.b.id, JSON.stringify({ trades: [], strats: [], reviews: {}, growth: { certificates: [
        { id: certificateId, status: "valid", description: "Certificado público", issuedAt: "2026-12-01", holderName: "Nome privado" },
      ] } }),
    ]);
    assert.equal((await reader.write({ action: "save_profile", name: own.name, username: own.username, bio: own.bio,
      details: { ...own.details, privacy: { ...own.details.privacy, birthday: true, portrait: false }, certificates: [certificateId] },
      portrait: profilePhoto })).status(), 200);
    assert.equal((await analyst.get("?action=portrait&id=" + fixture.b.id)).status(), 404);
    const shared = await (await analyst.get("?action=public_profile&username=trader_b")).json();
    assert.equal(shared.birthday, "04-07");
    assert.equal(shared.portrait, null);
    assert.equal(shared.activity, false);
    assert.equal(shared.mentor, true);
    assert.deepEqual(shared.achievements, [{ title: "Certificado público", issuedAt: "2026-12-01" }]);
    assert.equal(JSON.stringify(shared).includes("1990"), false);
    await p.setViewportSize({ width: 390, height: 844 });
    await p.goto(origin + "/?profile=trader_b");
    const profilePage = p.getByRole("region", { name: "Perfil na Comunidade" });
    await profilePage.getByRole("heading", { name: "Trader B", exact: true }).waitFor();
    await profilePage.getByRole("button", { name: "Seguir", exact: true }).click();
    await profilePage.getByRole("button", { name: "Seguindo", exact: true }).waitFor();
    await p.reload();
    await profilePage.getByRole("button", { name: "Seguindo", exact: true }).waitFor();
    await profilePage.getByRole("button", { name: "Conquistas", exact: true }).click();
    await profilePage.getByText("Certificado público", { exact: true }).waitFor();
    for (const width of [320, 390, 768, 1280]) {
      await p.setViewportSize({ width, height: 900 });
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Perfil em ${width}px`);
    }
    assert.deepEqual(errors, []);
    console.log("PASS Comunidade: migração PostgreSQL, contas, permissões, CSRF, publicação, gráfico, filtros, layouts, seguidores, reações, comentários, link e resultados.");
  } finally {
    if (browser) await browser.close();
    if (server) await new Promise((resolve) => server.close(resolve));
    await db.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
