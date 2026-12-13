BEGIN;
-- Apply after community.sql. Only the service role can process this queue.
create table if not exists public.elitex_notification_email (
  id uuid primary key default gen_random_uuid(),
  event_key text not null,
  recipient uuid not null references auth.users(id) on delete cascade,
  subject text not null,
  message text not null,
  signal_id uuid references public.elitex_community_signals(id) on delete cascade,
  due_at timestamptz not null default now(),
  expires_at timestamptz not null,
  available_at timestamptz not null default now(),
  lease uuid,
  attempts integer not null default 0,
  sent_at timestamptz,
  unique(event_key, recipient)
);
alter table public.elitex_notification_email enable row level security;
revoke all on public.elitex_notification_email from public, anon, authenticated;
create index if not exists elitex_notification_email_due
  on public.elitex_notification_email (available_at, due_at) where sent_at is null;
create index if not exists elitex_notification_email_expiry
  on public.elitex_notification_email (expires_at);

create or replace function public.elitex_queue_analysis_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.elitex_notification_email(event_key, recipient, subject, message, signal_id, expires_at)
    select 'analysis:' || new.id, p.id, 'Nova análise na Comunidade SMC Elite', new.title, new.id, now() + interval '1 day'
    from public.elitex_profiles p
    where p.id is distinct from new.author_id and public.elitex_community_actor_active(p.id)
    on conflict (event_key, recipient) do nothing;
  return new;
end;
$$;
revoke all on function public.elitex_queue_analysis_email() from public, anon, authenticated;
drop trigger if exists elitex_queue_analysis_email on public.elitex_community_signals;
create trigger elitex_queue_analysis_email after insert on public.elitex_community_signals
  for each row execute function public.elitex_queue_analysis_email();

create or replace function public.elitex_email_notifications(operation text, payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  event_time timestamptz;
  result jsonb;
begin
  if operation = 'news' then
    event_time := (payload->>'time')::timestamptz;
    if event_time <= now() or event_time > now() + interval '16 minutes' then return 'null'::jsonb; end if;
    insert into public.elitex_notification_email(event_key, recipient, subject, message, due_at, expires_at)
      select 'news:' || (payload->>'key') || ':' || stage.minutes, p.id,
        'Notícia de alto impacto em ' || stage.minutes || ' min · SMC Elite',
        payload->>'label',
        event_time - make_interval(mins => stage.minutes),
        case stage.minutes when 15 then event_time - interval '5 minutes'
          when 5 then event_time - interval '1 minute' else event_time end
      from public.elitex_profiles p cross join (values (15), (5), (1)) stage(minutes)
      where public.elitex_community_actor_active(p.id)
      on conflict(event_key,recipient) do nothing;
    return 'null'::jsonb;
  elsif operation = 'claim' then
    -- Keep deduplication keys through the useful life of the notice.
    delete from public.elitex_notification_email where expires_at < now() - interval '2 days';
    with ready as (
      select q.id, u.email
      from public.elitex_notification_email q join auth.users u on u.id=q.recipient
      where q.sent_at is null and q.due_at <= now() and q.available_at <= now() and q.expires_at > now()
        and u.email_confirmed_at is not null and nullif(u.email,'') is not null
        and public.elitex_community_actor_active(q.recipient)
      order by q.expires_at, q.due_at, q.id limit 2 for update of q skip locked
    ), leased as (
      update public.elitex_notification_email q set lease=gen_random_uuid(),
        available_at=now()+interval '90 seconds', attempts=q.attempts+1
      from ready where q.id=ready.id
      returning q.id,q.lease,q.subject,q.message,q.signal_id,q.attempts,ready.email
    )
    select coalesce(jsonb_agg(to_jsonb(leased)), '[]'::jsonb) into result from leased;
    return result;
  elsif operation = 'finish' then
    update public.elitex_notification_email q set
      sent_at=case when (payload->>'sent')::boolean then now() else null end,
      available_at=now()+make_interval(secs => least(900, 5 * power(2, least(q.attempts,8)))),
      lease=null
    where q.id=(payload->>'id')::uuid and q.lease=(payload->>'lease')::uuid;
    return 'null'::jsonb;
  end if;
  raise sqlstate 'PT400' using message='Operação inválida.';
end;
$$;
revoke all on function public.elitex_email_notifications(text,jsonb) from public, anon, authenticated;
grant execute on function public.elitex_email_notifications(text,jsonb) to service_role;
COMMIT;
