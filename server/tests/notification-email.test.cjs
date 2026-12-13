"use strict";
const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { randomUUID } = require("node:crypto");
const { test } = require("node:test");
const { PGlite } = require("@electric-sql/pglite");
const { createNotificationEmail } = require("../cloud/notification-email.cjs");

test("verified members get email jobs per publication and economic reminder", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;`);
  for (const file of ["schema.sql", "community.sql", "notification-email.sql", "notification-email.sql"])
    await db.exec(await readFile("server/cloud/" + file, "utf8"));
  async function addUser(email, status, confirmed) {
    const id = randomUUID();
    await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,$2,case when $3 then now() end)", [id, email, confirmed]);
    await db.query("update public.elitex_profiles set status=$1 where id=$2", [status, id]);
    return id;
  }
  const author = await addUser("analyst@example.test", "active", true);
  await addUser("reader@example.test", "active", true);
  await addUser("pending@example.test", "pending", true);
  await addUser("unconfirmed@example.test", "active", false);
  const signal = randomUUID();
  await db.query(`insert into public.elitex_community_signals(id,author_id,author_name,title,description,status)
    values($1,$2,'Analista','Análise de teste','Texto de teste','active')`, [signal, author]);
  const calls = [];
  const cloud = {
    async emailNotifications(action, payload) {
      return (await db.query("select public.elitex_email_notifications($1,$2::jsonb) as result",
        [action, JSON.stringify(payload)])).rows[0].result;
    },
  };
  const worker = createNotificationEmail({
    env: { SMC_RESEND_API_KEY: "mock", SMC_NOTIFICATION_FROM: "Equipe <avisos@example.test>", TRADE_ALLOWED_ORIGIN: "https://example.test" },
    cloud,
    fetchFn: async (_url, options) => {
      calls.push({ ...JSON.parse(options.body), key: options.headers["idempotency-key"] });
      return new Response("{}", { status: calls.length === 1 ? 429 : 200 });
    },
  });
  await worker.tick();
  assert.equal(calls.length, 1);
  await db.query("update public.elitex_notification_email set available_at=now() where signal_id=$1", [signal]);
  await worker.tick();
  await worker.tick();
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].to, ["reader@example.test"]);
  assert.equal(calls[0].key, calls[1].key);
  assert.match(calls[0].text, new RegExp(signal));

  const news = { key: "usd-cpi", time: new Date(Date.now() + 14 * 60000).toISOString(), label: "USD · CPI" };
  await cloud.emailNotifications("news", news);
  await cloud.emailNotifications("news", news);
  const stages = (await db.query(`select event_key,count(*)::int as total from public.elitex_notification_email
    where signal_id is null group by event_key order by event_key`)).rows;
  assert.deepEqual(stages.map((row) => row.event_key.split(":").at(-1)), ["1", "15", "5"]);
  assert(stages.every((row) => row.total === 3));
  const ready = await cloud.emailNotifications("claim", {});
  assert.equal(ready.length, 2);
  assert(ready.every((row) => row.subject.includes("15 min") && !row.email.startsWith("unconfirmed")));
  assert.equal(await db.query("select has_function_privilege('authenticated','public.elitex_email_notifications(text,jsonb)','execute') as allowed")
    .then(({ rows }) => rows[0].allowed), false);
});
