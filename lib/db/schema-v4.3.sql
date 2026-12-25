-- Run once in a dedicated Supabase project's SQL Editor. Safe to rerun.
-- No user identities, cookies, private profiles or keys belong in this database.
begin;
create table if not exists public.br43_games (
  universe_id bigint primary key check (universe_id between 1 and 9007199254740991),
  place_id bigint unique not null check (place_id between 1 and 9007199254740991),
  name text not null check (length(name) between 1 and 250),
  playing bigint check (playing >= 0),
  visits bigint check (visits >= 0),
  favorites bigint check (favorites >= 0),
  rating double precision check (rating between 0 and 100),
  genre text,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  next_due timestamptz not null default now(),
  last_sample_at timestamptz,
  available boolean not null default true
);
create index if not exists br43_games_due on public.br43_games(next_due, universe_id);
create index if not exists br43_games_playing on public.br43_games(playing desc nulls last, universe_id);
create table if not exists public.br43_candidates (
  place_id bigint primary key check (place_id between 1 and 9007199254740991),
  first_seen timestamptz not null default now(),
  next_due timestamptz not null default now()
);
create index if not exists br43_candidates_due on public.br43_candidates(next_due, place_id);
create table if not exists public.br43_samples (
  universe_id bigint not null references public.br43_games(universe_id) on delete cascade,
  bucket timestamptz not null,
  observed_at timestamptz not null,
  playing bigint not null check (playing >= 0),
  visits bigint check (visits >= 0),
  favorites bigint check (favorites >= 0),
  rating double precision check (rating between 0 and 100),
  primary key(universe_id, bucket)
);
create index if not exists br43_samples_bucket on public.br43_samples(bucket, universe_id);
create table if not exists public.br43_state (
  singleton boolean primary key default true check (singleton),
  token text, lease_until timestamptz,
  run_number bigint not null default 0,
  last_started timestamptz, last_finished timestamptz, last_success timestamptz,
  last_seed timestamptz, pause_until timestamptz, last_result text,
  last_saved integer not null default 0, last_requests integer not null default 0
);
insert into public.br43_state(singleton) values(true) on conflict do nothing;
alter table public.br43_games enable row level security;
alter table public.br43_candidates enable row level security;
alter table public.br43_samples enable row level security;
alter table public.br43_state enable row level security;
revoke all on public.br43_games,public.br43_candidates,public.br43_samples,public.br43_state from public,anon,authenticated;
grant select,insert,update,delete on public.br43_games,public.br43_candidates,public.br43_samples,public.br43_state to service_role;

-- All write operations are serialized against a single durable lease row.
-- Only the server-side service role may execute this function.
create or replace function public.br43_write(p_op text,p_token text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  s public.br43_state%rowtype;
  r record;
  n integer := 0;
  added integer := 0;
  room integer;
  day_limit integer;
  excess integer;
begin
  select * into s from public.br43_state where singleton for update;
  if p_op='claim' then
    if p_token is null or length(p_token)<32 then raise exception 'Invalid lease'; end if;
    if s.lease_until>now() or s.pause_until>now() or s.last_started>now()-interval '10 minutes' then
      return jsonb_build_object('claimed',false);
    end if;
    update public.br43_state set token=p_token,lease_until=now()+interval '95 seconds',
      last_started=now(),run_number=run_number+1,last_result='running',last_saved=0,last_requests=0
      where singleton;
    return jsonb_build_object('claimed',true,'runNumber',s.run_number+1,
      'seedDue',s.last_seed is null or s.last_seed<now()-interval '7 days');
  end if;
  if s.token is distinct from p_token or p_token is null or s.lease_until is null or s.lease_until<=now() then
    raise exception 'Lease expired';
  end if;
  if p_op='seed' then
    if jsonb_typeof(p_data->'places')<>'array' or jsonb_array_length(p_data->'places')>20000 then raise exception 'Seed limit'; end if;
    select greatest(0,20000-count(*)) into room from public.br43_candidates;
    insert into public.br43_candidates(place_id)
      select distinct v::bigint from jsonb_array_elements_text(p_data->'places') as x(v)
      where v ~ '^[0-9]{1,16}$' and v::numeric between 1 and 9007199254740991
      and not exists(select 1 from public.br43_games g where g.place_id=v::bigint)
      and not exists(select 1 from public.br43_candidates c where c.place_id=v::bigint)
      order by 1 limit room on conflict do nothing;
    get diagnostics n=row_count;
    update public.br43_state set last_seed=now() where singleton;
    return jsonb_build_object('added',n);
  elsif p_op='pick' then
    return jsonb_build_object(
      'games',coalesce((select jsonb_agg(to_jsonb(g)) from (select universe_id,place_id,name from public.br43_games
        where next_due<=now() order by next_due,universe_id limit 400) g),'[]'::jsonb),
      'places',coalesce((select jsonb_agg(c.place_id) from (select place_id from public.br43_candidates
        where next_due<=now() order by next_due,place_id limit 4) c),'[]'::jsonb));
  elsif p_op='ingest' then
    if jsonb_typeof(p_data->'rows')<>'array' or jsonb_array_length(p_data->'rows')>100 then raise exception 'Ingest limit'; end if;
    select greatest(0,20000-count(*)) into room from public.br43_games;
    for r in select * from jsonb_to_recordset(p_data->'rows') as g(
      id bigint,"placeId" bigint,name text,playing bigint,visits bigint,favorites bigint,rating double precision,genre text)
    loop
      -- Never accept conflicting root-place/universe mappings.
      if r.id is null or r."placeId" is null or r.name is null or length(r.name) not between 1 and 250 then continue; end if;
      if exists(select 1 from public.br43_games g where (g.universe_id=r.id and g.place_id<>r."placeId")
        or (g.place_id=r."placeId" and g.universe_id<>r.id)) then continue; end if;
      if not exists(select 1 from public.br43_games where universe_id=r.id) then
        if room=0 then continue; end if; room:=room-1;
      end if;
      insert into public.br43_games(universe_id,place_id,name,playing,visits,favorites,rating,genre,last_seen,next_due,last_sample_at)
      values(r.id,r."placeId",r.name,r.playing,r.visits,r.favorites,r.rating,r.genre,now(),now()+interval '1 hour',
        case when r.playing is not null then now() end)
      on conflict(universe_id) do update set name=excluded.name,playing=excluded.playing,
        visits=excluded.visits,favorites=excluded.favorites,rating=excluded.rating,genre=coalesce(excluded.genre,br43_games.genre),
        last_seen=now(),next_due=now()+interval '1 hour',available=true;
      delete from public.br43_candidates where place_id=r."placeId";
      added:=added+1;
      if r.playing is not null then
        -- One actual retrieval per UTC hour; duplicate invocations never fabricate observations.
        insert into public.br43_samples(universe_id,bucket,observed_at,playing,visits,favorites,rating)
        values(r.id,date_trunc('hour',now(),'UTC'),now(),r.playing,r.visits,r.favorites,r.rating)
        on conflict do nothing;
        if found then
          n:=n+1;
          update public.br43_games set last_sample_at=now() where universe_id=r.id;
        end if;
      end if;
    end loop;
    update public.br43_state set last_saved=last_saved+n where singleton;
    return jsonb_build_object('games',added,'saved',n);
  elsif p_op='defer' then
    if jsonb_array_length(coalesce(p_data->'places','[]'::jsonb))>4
       or jsonb_array_length(coalesce(p_data->'ids','[]'::jsonb))>50 then raise exception 'Defer limit'; end if;
    update public.br43_candidates set next_due=now()+interval '30 days'
      where place_id in(select value::bigint from jsonb_array_elements_text(coalesce(p_data->'places','[]'::jsonb)));
    update public.br43_games set next_due=now()+interval '7 days',available=false
      where universe_id in(select value::bigint from jsonb_array_elements_text(coalesce(p_data->'ids','[]'::jsonb)));
    return '{}'::jsonb;
  elsif p_op='prune' then
    day_limit:=greatest(7,least(90,coalesce((p_data->>'days')::integer,90)));
    delete from public.br43_samples where bucket<now()-make_interval(days=>day_limit);
    get diagnostics n=row_count;
    select greatest(0,count(*)-300000) into excess from public.br43_samples;
    if excess>0 then
      delete from public.br43_samples where (bucket,universe_id) in
        (select bucket,universe_id from public.br43_samples order by bucket,universe_id limit excess);
      get diagnostics added=row_count;
    end if;
    return jsonb_build_object('removed',n+added);
  elsif p_op='finish' then
    update public.br43_state set token=null,lease_until=null,last_finished=now(),
      last_success=case when p_data->>'result'='ok' then now() else last_success end,
      last_result=left(coalesce(p_data->>'result','unknown'),80),
      last_requests=greatest(0,least(20,coalesce((p_data->>'requests')::integer,0))),
      pause_until=case when coalesce((p_data->>'pauseSeconds')::integer,0)>0
        then now()+make_interval(secs=>least(604800,(p_data->>'pauseSeconds')::integer)) else null end
      where singleton;
    return '{}'::jsonb;
  end if;
  raise exception 'Invalid archive operation';
end $$;

create or replace function public.br43_read(p_mode text,p_id bigint default null,p_search text default '',
  p_sort text default 'playing',p_page integer default 1,p_days integer default 30)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  n bigint;
  total bigint;
  rows jsonb;
  item jsonb;
begin
  if p_mode='status' then
    return jsonb_build_object('games',(select count(*) from public.br43_games),
      'pending',(select count(*) from public.br43_candidates),
      'available',(select count(*) from public.br43_games where available),
      'sampled24h',(select count(*) from public.br43_games where last_sample_at>=now()-interval '24 hours'),
      'sampled7d',(select count(*) from public.br43_games where last_sample_at>=now()-interval '7 days'),
      'historyGames',(select count(distinct universe_id) from public.br43_samples),
      'samples',(select count(*) from public.br43_samples),
      'lastSample',(select max(observed_at) from public.br43_samples),
      'job',(select jsonb_build_object('lastStarted',last_started,'lastFinished',last_finished,'lastSuccess',last_success,
        'lastResult',last_result,'lastSaved',last_saved,'lastRequests',last_requests,'pausedUntil',pause_until,'lastSeed',last_seed)
        from public.br43_state where singleton));
  elsif p_mode='catalog' then
    select count(*) into total from public.br43_games where available;
    select count(*) into n from public.br43_games where available and
      (coalesce(p_search,'')='' or strpos(lower(name),lower(left(p_search,80)))>0 or universe_id::text=p_search or place_id::text=p_search);
    select coalesce(jsonb_agg(to_jsonb(g)),'[]'::jsonb) into rows from (
      select universe_id as id,place_id as "placeId",name,playing,visits,favorites,rating,genre,last_seen as "observedAt",last_sample_at as "lastSampleAt"
      from public.br43_games where available and
      (coalesce(p_search,'')='' or strpos(lower(name),lower(left(p_search,80)))>0 or universe_id::text=p_search or place_id::text=p_search)
      order by case when p_sort='name' then lower(name) end asc,
        case when p_sort='recent' then last_seen end desc nulls last,
        case when p_sort not in ('name','recent') then playing end desc nulls last,universe_id
      limit 30 offset (greatest(1,least(667,p_page))-1)*30
    ) g;
    return jsonb_build_object('games',rows,'matched',n,'coverage',total,'done',greatest(1,least(667,p_page))*30>=n);
  elsif p_mode='history' then
    select to_jsonb(g) into item from (select universe_id as id,place_id as "placeId",name,last_seen as "observedAt",available from public.br43_games where universe_id=p_id) g;
    select coalesce(jsonb_agg(to_jsonb(x) order by x.t),'[]'::jsonb) into rows from (
      select (extract(epoch from observed_at)*1000)::bigint as t,playing as players,visits,favorites,rating
      from public.br43_samples where universe_id=p_id and bucket>=now()-make_interval(days=>greatest(1,least(90,p_days)))
      order by bucket limit 2160
    ) x;
    return jsonb_build_object('game',item,'points',rows);
  end if;
  raise exception 'Invalid archive read';
end $$;
revoke all on function public.br43_write(text,text,jsonb),public.br43_read(text,bigint,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.br43_write(text,text,jsonb),public.br43_read(text,bigint,text,text,integer,integer) to service_role;
commit;
notify pgrst, 'reload schema';
