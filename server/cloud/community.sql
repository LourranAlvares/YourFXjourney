BEGIN;
alter table public.elitex_profiles
  add column if not exists community_name text check(length(community_name)<=80),
  add column if not exists community_bio text not null default '' check(length(community_bio)<=500);
-- Apply after schema.sql. Community data is separate from private workspaces.
alter table public.elitex_profiles add column if not exists community_portrait text
  check (length(community_portrait) <= 44000);
alter table public.elitex_profiles
  add column if not exists community_username text check(community_username ~ '^[a-z0-9_]{3,40}$'),
  add column if not exists community_details jsonb not null default '{}',
  add column if not exists community_mentor boolean not null default false,
  add column if not exists community_student boolean not null default false;
create unique index if not exists elitex_community_username_unique
  on public.elitex_profiles(community_username);
create table if not exists public.elitex_community_analysts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_at timestamptz not null default now()
);
create table if not exists public.elitex_community_signals (
  id uuid primary key default gen_random_uuid(),
  author_id uuid references auth.users(id) on delete set null,
  author_name text not null,
  symbol text not null,
  market text not null,
  timeframe text not null,
  side text not null check (side in ('long','short')),
  title text not null check (length(title) between 1 and 120),
  description text not null check (length(description) between 1 and 3000),
  entry numeric not null check (entry > 0),
  stop numeric not null check (stop > 0),
  target numeric not null check (target > 0),
  chart text check (length(chart) <= 500000),
  status text not null default 'pending' check (status in ('pending','active','finalized','not_triggered','cancelled')),
  outcome text check (outcome in ('target','stop','breakeven','manual')),
  exit_price numeric,
  result_r numeric,
  update_note text not null default '',
  created_at timestamptz not null default now(),
  activated_at timestamptz,
  closed_at timestamptz,
  check ((side='long' and stop<entry and entry<target) or (side='short' and target<entry and entry<stop)),
  check ((status='finalized')=(outcome is not null and exit_price is not null and result_r is not null))
);
alter table public.elitex_community_signals add column if not exists activation_note text not null default '';
alter table public.elitex_community_signals
  alter column symbol drop not null, alter column market drop not null,
  alter column timeframe drop not null, alter column side drop not null,
  alter column entry drop not null, alter column stop drop not null, alter column target drop not null,
  drop constraint if exists elitex_community_signals_check1,
  drop constraint if exists community_signal_result;
alter table public.elitex_community_signals add constraint community_signal_result check (
  (entry is null and stop is null and target is null and outcome is null and exit_price is null and result_r is null)
  or (entry is not null and stop is not null and target is not null and side is not null
      and ((status='finalized')=(outcome is not null and exit_price is not null and result_r is not null)))
);
alter table public.elitex_community_signals
  add column if not exists minimum_r numeric check (minimum_r between 0.01 and 1000),
  add column if not exists target_r numeric check (target_r between 0.01 and 1000);
create index if not exists elitex_community_signal_feed on public.elitex_community_signals(created_at desc,id desc);
create index if not exists elitex_community_signal_author on public.elitex_community_signals(author_id,created_at desc);
create index if not exists elitex_community_signal_closed on public.elitex_community_signals(closed_at) where status='finalized';
create table if not exists public.elitex_community_follows (
  follower_id uuid references auth.users(id) on delete cascade,
  analyst_id uuid references auth.users(id) on delete cascade,
  primary key (follower_id,analyst_id),
  check (follower_id<>analyst_id)
);
create table if not exists public.elitex_community_reactions (
  signal_id uuid references public.elitex_community_signals(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  kind text check (kind in ('like','save')),
  primary key (signal_id,user_id,kind)
);
create table if not exists public.elitex_community_comments (
  id uuid primary key,
  signal_id uuid not null references public.elitex_community_signals(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null,
  message text not null check (length(message) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists elitex_community_comment_feed on public.elitex_community_comments(signal_id,created_at,id);
create table if not exists public.elitex_community_presence (
  user_id uuid primary key references auth.users(id) on delete cascade,
  seen_at timestamptz not null default now()
);
create index if not exists elitex_community_recent_presence on public.elitex_community_presence(seen_at);
create table if not exists public.elitex_community_live (
  singleton boolean primary key default true check (singleton),
  zoom_url text not null check (length(zoom_url) <= 2048),
  active boolean not null default false,
  started_at timestamptz not null,
  expires_at timestamptz not null check (expires_at>started_at),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.elitex_community_analysts enable row level security;
alter table public.elitex_community_signals enable row level security;
alter table public.elitex_community_follows enable row level security;
alter table public.elitex_community_reactions enable row level security;
alter table public.elitex_community_comments enable row level security;
alter table public.elitex_community_presence enable row level security;
alter table public.elitex_community_live enable row level security;
revoke all on public.elitex_community_analysts,public.elitex_community_signals,
  public.elitex_community_follows,public.elitex_community_reactions,public.elitex_community_comments,
  public.elitex_community_presence,public.elitex_community_live from public,anon,authenticated;

create or replace function public.elitex_community_actor_active(account uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(
    select 1 from public.elitex_profiles p
    left join public.elitex_account_access a on a.user_id=p.id
    where p.id=account and p.status='active'
      and (p.role='admin' or a.expires_at is null or a.expires_at>now())
  );
$$;
revoke all on function public.elitex_community_actor_active(uuid) from public,anon,authenticated;

create or replace function public.elitex_community(viewer uuid, operation text, payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  is_admin boolean;
  can_publish boolean;
  display_name text;
  signal_id uuid := (payload->>'id')::uuid;
  analyst uuid := (payload->>'analyst')::uuid;
  signal public.elitex_community_signals;
  next_status text := payload->>'status';
  result_kind text := payload->>'outcome';
  close_price numeric;
  realized numeric;
  response jsonb;
  total_closed integer;
  total_won integer;
  feed_view text := coalesce(payload->>'view','feed');
  page_offset integer := coalesce((payload->>'offset')::integer,0);
  live_expiry timestamptz;
  live_url text;
begin
  if not public.elitex_community_actor_active(viewer) then
    raise sqlstate 'PT403' using message='A conta precisa estar ativa.';
  end if;
  select role='admin', coalesce(community_name,nullif(btrim(name),''),'Membro SMC Elite') into is_admin,display_name
    from public.elitex_profiles where id=viewer;
  can_publish := is_admin or exists(select 1 from public.elitex_community_analysts where user_id=viewer);

  if operation in ('live','live_settings','start_live','end_live') then
    if operation<>'live' and not is_admin then
      raise sqlstate 'PT403' using message='Apenas a administração gerencia a transmissão.';
    end if;
    if operation='start_live' then
      live_url := payload->>'zoomUrl';
      live_expiry := (payload->>'expiresAt')::timestamptz;
      if live_expiry is null or live_expiry<=now() or live_expiry>now()+interval '24 hours' then
        raise sqlstate 'PT400' using message='Escolha um encerramento nas próximas 24 horas.';
      end if;
      if live_url is null or live_url !~ '^https://([a-z0-9-]+\.)*(zoom\.us|zoomgov\.com|zoom\.com)/' then
        raise sqlstate 'PT400' using message='Informe um link de participação do Zoom.';
      end if;
      insert into public.elitex_community_live(singleton,zoom_url,active,started_at,expires_at,updated_by)
        values(true,live_url,true,now(),live_expiry,viewer)
      on conflict(singleton) do update set zoom_url=excluded.zoom_url,active=true,
        started_at=excluded.started_at,expires_at=excluded.expires_at,updated_by=viewer,updated_at=now();
    elsif operation='end_live' then
      update public.elitex_community_live set active=false,updated_by=viewer,updated_at=now() where singleton;
    end if;
    select jsonb_build_object('zoomUrl',zoom_url,'expiresAt',expires_at,
      'active',active and expires_at>now())
      into response from public.elitex_community_live
      where singleton and (operation<>'live' or (active and expires_at>now()));
    return coalesce(response,'{"active":false}'::jsonb);
  end if;

  if operation='roles' or operation='grant' then
    if not is_admin then raise sqlstate 'PT403' using message='Apenas administradores gerenciam analistas.'; end if;
    if operation='roles' then
      return coalesce((select jsonb_agg(user_id) from public.elitex_community_analysts),'[]');
    end if;
    if analyst is null or not exists(
      select 1 from public.elitex_profiles p where p.id=analyst and p.role='member'
    ) then raise sqlstate 'PT400' using message='Selecione uma conta de membro.'; end if;
    if (payload->>'enabled')::boolean then
      if not public.elitex_community_actor_active(analyst) then
        raise sqlstate 'PT400' using message='Libere primeiro o acesso da conta.';
      end if;
      insert into public.elitex_community_analysts(user_id) values(analyst) on conflict do nothing;
      if found then
        insert into public.elitex_admin_audit(actor_id,user_id,action) values(viewer,analyst,'community_analyst_granted');
      end if;
    else
      delete from public.elitex_community_analysts where user_id=analyst;
      if found then
        insert into public.elitex_admin_audit(actor_id,user_id,action) values(viewer,analyst,'community_analyst_revoked');
      end if;
    end if;
    return jsonb_build_object('ok',true);
  end if;

  if operation='presence' then
    insert into public.elitex_community_presence(user_id) values(viewer)
      on conflict(user_id) do update set seen_at=now();
    return jsonb_build_object('ok',true);
  end if;

  if operation='profile_roles' then
    if not is_admin then raise sqlstate 'PT403' using message='Apenas administradores gerenciam papéis.'; end if;
    return coalesce((select jsonb_agg(jsonb_build_object('id',id,'mentor',community_mentor,'student',community_student))
      from public.elitex_profiles where community_mentor or community_student),'[]');
  end if;
  if operation='grant_profile_role' then
    if not is_admin then raise sqlstate 'PT403' using message='Apenas administradores gerenciam papéis.'; end if;
    if payload->>'role' not in ('mentor','student') or analyst is null then
      raise sqlstate 'PT400' using message='Selecione um papel e uma conta.';
    end if;
    update public.elitex_profiles set
      community_mentor=case when payload->>'role'='mentor' then (payload->>'enabled')::boolean else community_mentor end,
      community_student=case when payload->>'role'='student' then (payload->>'enabled')::boolean else community_student end
      where id=analyst and role='member';
    if not found then raise sqlstate 'PT400' using message='Selecione uma conta de membro.'; end if;
    insert into public.elitex_admin_audit(actor_id,user_id,action)
      values(viewer,analyst,'community_' || (payload->>'role') || case when (payload->>'enabled')::boolean then '_granted' else '_revoked' end);
    return '{"ok":true}'::jsonb;
  end if;

  if operation='public_profile' then
    select p.id into signal_id from public.elitex_profiles p
      where (p.id=signal_id or p.community_username=payload->>'username')
        and public.elitex_community_actor_active(p.id);
    if signal_id is null then raise sqlstate 'PT404' using message='Perfil indisponível.'; end if;
    select jsonb_build_object(
      'id',p.id,'name',coalesce(p.community_name,nullif(btrim(p.name),''),'Trader SMC Elite'),
      'username',p.community_username,'admin',p.role='admin',
      'official',exists(select 1 from public.elitex_community_analysts a where a.user_id=p.id),
      'mentor',p.community_mentor,'student',p.community_student,
      'bio',case when p.community_details#>>'{privacy,bio}' is distinct from 'false' then p.community_bio end,
      'portrait',case when p.community_details#>>'{privacy,portrait}' is distinct from 'false' then md5(p.community_portrait) end,
      'country',case when p.community_details#>>'{privacy,country}'='true' then p.community_details->>'country' end,
      'city',case when p.community_details#>>'{privacy,city}'='true' then p.community_details->>'city' end,
      'profession',case when p.community_details#>>'{privacy,profession}'='true' then p.community_details->>'profession' end,
      'birthday',case when p.community_details#>>'{privacy,birthday}'='true' then substring(p.community_details->>'birthDate',6,5) end,
      'goal',case when p.community_details#>>'{privacy,goal}'='true' then p.community_details->>'goal' end,
      'trading',case when p.community_details#>>'{privacy,trading}'='true' then
        jsonb_build_object('level',p.community_details->>'level','duration',p.community_details->>'duration',
          'markets',p.community_details->'markets','styles',p.community_details->'styles','strategies',p.community_details->'strategies') end,
      'following',exists(select 1 from public.elitex_community_follows f where f.follower_id=viewer and f.analyst_id=p.id),
      'analyses',coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc,a.id desc) from (
        select s.id,s.title,s.status,s.created_at,s.closed_at from public.elitex_community_signals s
          where s.author_id=p.id order by s.created_at desc,s.id desc limit 100
      ) a),'[]'),
      'activity',coalesce(p.community_details#>>'{privacy,activity}'='true',false),
      'questions',coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id desc) from (
        select c.id,c.created_at,s.id as signal_id,s.title from public.elitex_community_comments c
        join public.elitex_community_signals s on s.id=c.signal_id
        where c.user_id=p.id and p.community_details#>>'{privacy,activity}'='true' order by c.created_at desc,c.id desc limit 50
      ) q),'[]'),
      'achievements',coalesce((select jsonb_agg(distinct jsonb_build_object('title',c->>'description','issuedAt',c->>'issuedAt'))
        from public.elitex_workspaces w
        cross join lateral jsonb_array_elements(
          jsonb_build_array(w.data) || coalesce((select jsonb_agg(a->'data')
            from jsonb_array_elements(case when jsonb_typeof(w.data#>'{tradingAccounts,additional}')='array'
              then w.data#>'{tradingAccounts,additional}' else '[]'::jsonb end) a),'[]'::jsonb)
        ) account
        cross join lateral jsonb_array_elements(case when jsonb_typeof(account#>'{growth,certificates}')='array'
          then account#>'{growth,certificates}' else '[]'::jsonb end) c
        where w.user_id=p.id and c->>'status'='valid' and (p.community_details->'certificates') ? (c->>'id')),'[]')
    ) into response from public.elitex_profiles p where p.id=signal_id;
    return response;
  end if;

  if operation='save_profile' then
    begin
    update public.elitex_profiles p set community_name=payload->>'name', community_bio=payload->>'bio',
      community_username=coalesce(payload->>'username',p.community_username),
      community_details=coalesce(payload->'details',p.community_details),
      community_portrait=case when payload ? 'portrait' then payload->>'portrait' else p.community_portrait end
      where p.id=viewer;
    exception when unique_violation then
      raise sqlstate 'PT409' using message='Esse nome de usuário já está em uso.';
    end;
  end if;
  if operation in ('save_profile','my_profile') then
    return (select jsonb_build_object('id',p.id,'name',p.community_name,'bio',p.community_bio,
      'portrait',md5(p.community_portrait),'username',p.community_username,'details',p.community_details) from public.elitex_profiles p where p.id=viewer);
  end if;
  if operation='set_portrait' then
    if not can_publish then raise sqlstate 'PT403' using message='A foto da Comunidade é exclusiva dos analistas autorizados.'; end if;
    update public.elitex_profiles set community_portrait=payload->>'portrait' where id=viewer;
    return jsonb_build_object('ok',true);
  end if;
  if operation='portrait' then
    select jsonb_build_object('image',p.community_portrait) into response
      from public.elitex_profiles p
      where p.id=signal_id and p.community_portrait is not null
        and public.elitex_community_actor_active(p.id)
        and (p.id=viewer or p.community_details#>>'{privacy,portrait}' is distinct from 'false');
    if response is null then raise sqlstate 'PT404' using message='Foto indisponível.'; end if;
    return response;
  end if;

  if operation='notifications' then
    return coalesce((select jsonb_agg(to_jsonb(recent) order by recent.created_at desc,recent.id desc) from (
      select s.id,s.title,s.created_at,coalesce(p.community_name,nullif(btrim(p.name),''),s.author_name) as author_name,
        coalesce(p.role='admin',false) as admin
      from public.elitex_community_signals s
      left join public.elitex_profiles p on p.id=s.author_id
      where s.author_id is distinct from viewer and s.created_at > now()-interval '24 hours'
      order by s.created_at desc,s.id desc limit 40
    ) recent),'[]');
  end if;

  if operation='feed' then
    select count(*), count(*) filter (where result_r>0) into total_closed,total_won
      from public.elitex_community_signals where status='finalized' and result_r is not null and closed_at>=now()-interval '7 days';
    with directory as (
      select p.id,coalesce(p.community_name,nullif(btrim(p.name),''),'Analista SMC Elite') as name,p.community_username as username,
        case when p.community_details#>>'{privacy,bio}' is distinct from 'false' then p.community_bio end as bio,p.role='admin' as admin,
        exists(select 1 from public.elitex_community_analysts a where a.user_id=p.id) as official,
        case when p.community_details#>>'{privacy,portrait}' is distinct from 'false' then md5(p.community_portrait) end as portrait,
        exists(select 1 from public.elitex_community_presence presence
          where presence.user_id=p.id and presence.seen_at>now()-interval '5 minutes') as online,
        exists(select 1 from public.elitex_community_follows f where f.follower_id=viewer and f.analyst_id=p.id) as following
      from public.elitex_profiles p
      where public.elitex_community_actor_active(p.id)
        and (p.role='admin' or exists(select 1 from public.elitex_community_analysts a where a.user_id=p.id))
    ), page as (
      select s.id,s.author_id,s.author_name,s.symbol,s.market,s.timeframe,s.side,
        s.title,s.description,s.entry,s.stop,s.target,s.minimum_r,s.target_r,s.status,s.outcome,s.exit_price,s.result_r,
        s.update_note,s.activation_note,s.created_at,s.activated_at,s.closed_at,s.chart is not null as "hasChart"
      from public.elitex_community_signals s
      where case when signal_id is not null then s.id=signal_id else
        (analyst is null or s.author_id=analyst)
        and (payload->>'market' is null or s.market=payload->>'market')
        and (payload->>'timeframe' is null or s.timeframe=payload->>'timeframe')
        and (next_status is null or s.status=next_status)
        and case feed_view
          when 'following' then exists(select 1 from public.elitex_community_follows f where f.follower_id=viewer and f.analyst_id=s.author_id)
          when 'saved' then exists(select 1 from public.elitex_community_reactions r where r.user_id=viewer and r.signal_id=s.id and r.kind='save')
          when 'mine' then s.author_id=viewer
          when 'closed' then s.status in ('finalized','not_triggered','cancelled')
          else s.status in ('pending','active')
        end end
      order by case when feed_view='closed' then s.closed_at else s.created_at end desc nulls last,s.id desc
      limit 13 offset page_offset
    ), rows as (
      select to_jsonb(s) || jsonb_build_object(
        'author_name',coalesce(d.name,s.author_name),
        'authorAdmin',coalesce(d.admin,false),'username',d.username,'official',coalesce(d.official,false),
        'portrait',d.portrait,
        'verified',d.id is not null,
        'canManage',is_admin or (can_publish and s.author_id=viewer),
        'following',exists(select 1 from public.elitex_community_follows f where f.follower_id=viewer and f.analyst_id=s.author_id),
        'likes',(select count(*) from public.elitex_community_reactions r where r.signal_id=s.id and r.kind='like'),
        'liked',exists(select 1 from public.elitex_community_reactions r where r.signal_id=s.id and r.kind='like' and r.user_id=viewer),
        'saved',exists(select 1 from public.elitex_community_reactions r where r.signal_id=s.id and r.kind='save' and r.user_id=viewer),
        'comments',(select count(*) from public.elitex_community_comments c where c.signal_id=s.id),
        'commentPreview',coalesce((select jsonb_agg(to_jsonb(recent) order by recent.created_at desc,recent.id desc) from (
          select c.id,coalesce(cp.community_name,nullif(btrim(cp.name),''),c.author_name) as author_name,
          cp.id as author_id,cp.community_username as username,
          case when cp.community_details#>>'{privacy,portrait}' is distinct from 'false' then md5(cp.community_portrait) end as portrait,
          exists(select 1 from public.elitex_community_analysts ca where ca.user_id=cp.id) as official,left(c.message,240) || case when length(c.message)>240 then '…' else '' end as message,c.created_at
          from public.elitex_community_comments c left join public.elitex_profiles cp on cp.id=c.user_id and public.elitex_community_actor_active(cp.id)
          where c.signal_id=s.id order by c.created_at desc,c.id desc limit 5
        ) recent),'[]')
      ) as item, case when feed_view='closed' then s.closed_at else s.created_at end as sorted_at, s.id
      from page s left join directory d on d.id=s.author_id
      order by sorted_at desc nulls last,s.id desc limit 12
    )
    select jsonb_build_object(
      'canPublish',can_publish,'viewer',viewer,'portraits',true,
      'analysts',coalesce((select jsonb_agg(to_jsonb(d) order by d.admin desc,d.name,d.id) from directory d),'[]'),
      'posts',coalesce((select jsonb_agg(item order by sorted_at desc nulls last,id desc) from rows),'[]'),
      'hasMore',(select count(*)>12 from page),
      'summary',jsonb_build_object(
        'online',(select count(*) from public.elitex_community_presence p where p.seen_at>now()-interval '5 minutes' and public.elitex_community_actor_active(p.user_id)),
        'today',(select count(*) from public.elitex_community_signals s where s.created_at>=date_trunc('day',now(),'UTC')),
        'analysts',(select count(*) from directory),
        'winRate',round(100.0*total_won/nullif(total_closed,0),1),
        'following',(select count(*) from public.elitex_community_signals s join public.elitex_community_follows f
          on f.analyst_id=s.author_id where f.follower_id=viewer and s.status in ('pending','active'))
      )
    ) into response;
    return response;
  end if;

  if operation='publish' then
    if not can_publish then raise sqlstate 'PT403' using message='Somente analistas autorizados podem publicar.'; end if;
    insert into public.elitex_community_signals
      (id,author_id,author_name,symbol,market,timeframe,side,title,description,entry,stop,target,chart,status,activated_at,minimum_r,target_r)
    values (signal_id,viewer,display_name,payload->>'symbol',payload->>'market',payload->>'timeframe',payload->>'side',
      payload->>'title',payload->>'description',(payload->>'entry')::numeric,(payload->>'stop')::numeric,
      (payload->>'target')::numeric,payload->>'chart',
      case when payload->>'entry' is null then 'active' else 'pending' end,
      case when payload->>'entry' is null then now() end,
      (payload->>'minimumR')::numeric,(payload->>'targetR')::numeric)
    on conflict(id) do nothing;
    if not found and not exists(select 1 from public.elitex_community_signals s where s.id=signal_id and s.author_id=viewer)
      then raise sqlstate 'PT409' using message='A publicação já existe.'; end if;
    return jsonb_build_object('ok',true,'id',signal_id);
  end if;

  if operation='follow' then
    if (payload->>'enabled')::boolean then
      if analyst is not distinct from viewer or not public.elitex_community_actor_active(analyst) then raise sqlstate 'PT400' using message='Este perfil não está disponível para acompanhar.'; end if;
      insert into public.elitex_community_follows values(viewer,analyst) on conflict do nothing;
    else
      delete from public.elitex_community_follows where follower_id=viewer and analyst_id=analyst;
    end if;
    return jsonb_build_object('ok',true);
  end if;

  if operation='delete' then
    delete from public.elitex_community_signals s where s.id=signal_id and s.author_id=viewer;
    if not found and exists(select 1 from public.elitex_community_signals s where s.id=signal_id) then
      raise sqlstate 'PT403' using message='Somente o autor pode apagar esta análise.';
    end if;
    return jsonb_build_object('ok',true);
  end if;

  if operation='status' then
    select * into signal from public.elitex_community_signals s where s.id=signal_id for update;
  else
    select * into signal from public.elitex_community_signals s where s.id=signal_id;
  end if;
  if signal.id is null then raise sqlstate 'PT404' using message='Publicação não encontrada.'; end if;
  if operation='chart' then
    if signal.chart is null then raise sqlstate 'PT404' using message='Análise sem gráfico.'; end if;
    return jsonb_build_object('chart',signal.chart);
  end if;
  if operation='comments' then
    return coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at,c.id) from (
      select c.id,coalesce(cp.community_name,nullif(btrim(cp.name),''),c.author_name) as author_name,
          cp.id as author_id,cp.community_username as username,
          case when cp.community_details#>>'{privacy,portrait}' is distinct from 'false' then md5(cp.community_portrait) end as portrait,
          exists(select 1 from public.elitex_community_analysts ca where ca.user_id=cp.id) as official,c.message,c.created_at,coalesce(c.user_id=viewer,false) as "canDelete"
      from public.elitex_community_comments c left join public.elitex_profiles cp on cp.id=c.user_id and public.elitex_community_actor_active(cp.id)
      where c.signal_id=signal.id order by created_at desc,id desc limit 100
    ) c),'[]');
  end if;
  if operation='comment' then
    insert into public.elitex_community_comments(id,signal_id,user_id,author_name,message)
      values((payload->>'commentId')::uuid,signal.id,viewer,display_name,payload->>'message')
      on conflict(id) do nothing;
  elsif operation='delete_comment' then
    delete from public.elitex_community_comments c
      where c.id=(payload->>'commentId')::uuid and c.signal_id=signal.id and c.user_id=viewer;
    if not found and exists(select 1 from public.elitex_community_comments c
      where c.id=(payload->>'commentId')::uuid and c.signal_id=signal.id) then
      raise sqlstate 'PT403' using message='Somente o autor pode apagar este comentário.';
    end if;
  elsif operation='react' then
    if (payload->>'enabled')::boolean then
      insert into public.elitex_community_reactions values(signal.id,viewer,payload->>'kind') on conflict do nothing;
    else
      delete from public.elitex_community_reactions r
        where r.signal_id=signal.id and r.user_id=viewer and r.kind=payload->>'kind';
    end if;
  elsif operation='status' then
    if not (is_admin or (can_publish and signal.author_id is not distinct from viewer)) then
      raise sqlstate 'PT403' using message='Você não tem permissão para atualizar esta análise.';
    end if;
    if signal.status=next_status then return jsonb_build_object('ok',true); end if;
    if not ((signal.status='pending' and next_status in ('active','not_triggered','cancelled')) or
        (signal.status='active' and next_status='finalized')) then
      raise sqlstate 'PT409' using message='O status mudou. Atualize o feed antes de continuar.';
    end if;
    if next_status='finalized' and signal.entry is not null then
      close_price := case result_kind when 'target' then signal.target when 'stop' then signal.stop
        when 'breakeven' then signal.entry when 'manual' then (payload->>'exit')::numeric end;
      if close_price is null or close_price<=0 then raise sqlstate 'PT400' using message='Informe um resultado válido.'; end if;
      realized := round((close_price-signal.entry)/(abs(signal.entry-signal.stop))*
        case when signal.side='long' then 1 else -1 end,4);
    else
      result_kind := null;
    end if;
    update public.elitex_community_signals s set
      status=next_status,outcome=result_kind,exit_price=close_price,result_r=realized,
      activation_note=case when next_status='active' then coalesce(payload->>'note','') else s.activation_note end,
      update_note=case when next_status='active' then s.update_note else coalesce(payload->>'note','') end,
      activated_at=case when next_status='active' then now() else s.activated_at end,
      closed_at=case when next_status='active' then null else now() end
      where s.id=signal.id;
  else
    raise sqlstate 'PT400' using message='Ação da comunidade inválida.';
  end if;
  return jsonb_build_object('ok',true);
end $$;
revoke all on function public.elitex_community(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.elitex_community(uuid,text,jsonb) to service_role;
COMMIT;
