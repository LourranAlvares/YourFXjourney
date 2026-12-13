"use strict";

const { createHash } = require("node:crypto");

function createNotificationEmail({ env, cloud, providers, fetchFn = fetch, now = Date.now }) {
  const enabled = Boolean(cloud && env.SMC_RESEND_API_KEY && env.SMC_NOTIFICATION_FROM && env.TRADE_ALLOWED_ORIGIN);
  let timer, calendarTimer, busy = false, scheduling = false, nextCalendar = 0, nextClaim = 0, lastError = 0;

  function logFailure(kind) {
    if (now() - lastError < 60000) return;
    lastError = now();
    console.warn("Notificações por e-mail: " + kind);
  }
  async function scheduleNews() {
    const current = now();
    if (current < nextCalendar || (!env.TRADE_ECONOMIC_KEY &&
        !["forexfactory", "showmytrades"].includes(env.TRADE_ECONOMIC_PROVIDER))) return;
    nextCalendar = current + 30000;
    const day = (instant) => new Date(instant).toISOString().slice(0, 10);
    const calendar = await providers.economic(new URLSearchParams({
      from: day(current), to: day(current + 86400000), timezone: "UTC",
    }));
    for (const event of calendar.events || []) {
      const time = Date.parse(event.time);
      if (event.impact !== "high" || !Number.isFinite(time) || time <= current || time > current + 15 * 60000 ||
          ["cancelled", "canceled", "postponed"].includes(String(event.status || "").toLowerCase())) continue;
      const key = createHash("sha256").update(JSON.stringify([event.id || event.name, event.currency, time])).digest("hex");
      await cloud.emailNotifications("news", {
        key, time: new Date(time).toISOString(),
        label: [event.currency, event.name, new Date(time).toISOString().replace("T", " ").slice(0, 16) + " UTC"].filter(Boolean).join(" · "),
      });
    }
  }
  async function deliver(job) {
    let sent = false;
    try {
      const link = job.signal_id
        ? new URL("/?signal=" + encodeURIComponent(job.signal_id), env.TRADE_ALLOWED_ORIGIN).href
        : new URL("/", env.TRADE_ALLOWED_ORIGIN).href;
      const response = await fetchFn("https://api.resend.com/emails", {
        method: "POST",
        signal: AbortSignal.timeout(12000),
        headers: {
          authorization: "Bearer " + env.SMC_RESEND_API_KEY,
          "content-type": "application/json",
          "idempotency-key": "smc-notice-" + job.id,
        },
        body: JSON.stringify({
          from: env.SMC_NOTIFICATION_FROM, to: [job.email], subject: job.subject,
          text: job.message + "\n\n" + (job.signal_id ? "Abrir análise: " : "Abrir SMC Elite: ") + link,
        }),
      });
      sent = response.ok;
      if (!sent) logFailure("provedor recusou o envio (HTTP " + response.status + ").");
    } catch {
      logFailure("não foi possível acessar o provedor de envio.");
    }
    await cloud.emailNotifications("finish", { id: job.id, lease: job.lease, sent });
  }
  async function tick(urgent = false) {
    if (!enabled || busy || (!urgent && now() < nextClaim)) return;
    busy = true;
    try {
      const jobs = await cloud.emailNotifications("claim", {});
      nextClaim = jobs.length ? 0 : now() + 12000;
      await Promise.all(jobs.map(deliver));
    } catch {
      nextClaim = now() + 30000;
      logFailure("fila indisponível. Confira a migração no Supabase.");
    } finally {
      busy = false;
    }
  }
  return {
    enabled, tick,
    start() {
      if (!enabled || timer) return;
      timer = setInterval(tick, 1200);
      timer.unref();
      const pollCalendar = async () => {
        if (scheduling) return;
        scheduling = true;
        try { await scheduleNews(); }
        catch { logFailure("calendário temporariamente indisponível."); }
        finally { scheduling = false; }
      };
      calendarTimer = setInterval(pollCalendar, 30000);
      calendarTimer.unref();
      void pollCalendar();
      void tick();
    },
    stop() { clearInterval(timer); clearInterval(calendarTimer); timer = undefined; },
  };
}
module.exports = { createNotificationEmail };
