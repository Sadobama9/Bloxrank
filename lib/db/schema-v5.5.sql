begin;
create table if not exists public.br55_journals(owner_key text primary key check(owner_key ~ '^[a-f0-9]{64}$'),revision bigint not null default 1,data jsonb not null check(jsonb_typeof(data)='object' and octet_length(data::text)<=64000),updated_at timestamptz not null default now());
create table if not exists public.br55_daily(kind text not null check(kind in ('brief','avatar')),day date not null,value jsonb not null check(jsonb_typeof(value)='object' and octet_length(value::text)<=64000),primary key(kind,day));
create table if not exists public.br55_attempt(kind text primary key check(kind in ('brief','avatar')),attempted_at timestamptz not null);
alter table public.br55_attempt enable row level security;
alter table public.br55_journals enable row level security;
alter table public.br55_daily enable row level security;
revoke all on public.br55_journals,public.br55_daily,public.br55_attempt from public,anon,authenticated;
grant select,insert,update,delete on public.br55_journals,public.br55_daily,public.br55_attempt to service_role;
create or replace function public.br55_journal(p_owner text,p_op text,p_data jsonb default null,p_revision bigint default null)
returns jsonb language plpgsql security invoker set search_path='' as $br55$
declare w public.br55_journals%rowtype;
begin
 if p_owner is null or p_owner !~ '^[a-f0-9]{64}$' then raise exception 'Invalid owner'; end if;
 if p_op='load' then select * into w from public.br55_journals where owner_key=p_owner; return jsonb_build_object('exists',found,'data',w.data,'revision',coalesce(w.revision,0),'updatedAt',w.updated_at); end if;
 if p_op not in ('save','delete') or p_revision is null or p_revision<0 then raise exception 'Invalid journal operation'; end if;
 perform pg_advisory_xact_lock(5055001);
 select * into w from public.br55_journals where owner_key=p_owner for update;
 if coalesce(w.revision,0)<>p_revision then return '{"conflict":true}'::jsonb; end if;
 if p_op='delete' then delete from public.br55_journals where owner_key=p_owner; return '{"deleted":true,"revision":0}'::jsonb; end if;
 if p_data is null or jsonb_typeof(p_data)<>'object' or octet_length(p_data::text)>64000 or jsonb_typeof(p_data->'projects') is distinct from 'array' or jsonb_typeof(p_data->'tasks') is distinct from 'array' or jsonb_typeof(p_data->'avatarWatch') is distinct from 'array' then raise exception 'Invalid journal data'; end if;
 if jsonb_array_length(p_data->'projects')>12 or jsonb_array_length(p_data->'tasks')>50 or jsonb_array_length(p_data->'avatarWatch')>30 then raise exception 'Journal too large'; end if;
 if p_revision=0 and (select count(*) from public.br55_journals)>=1000 then return '{"capacity":true}'::jsonb; end if;
 insert into public.br55_journals(owner_key,revision,data) values(p_owner,1,p_data) on conflict(owner_key) do update set revision=public.br55_journals.revision+1,data=excluded.data,updated_at=now() returning * into w;
 return jsonb_build_object('exists',true,'revision',w.revision,'updatedAt',w.updated_at,'data',w.data);
end $br55$;
create or replace function public.br55_daily_feed(p_op text,p_kind text default 'brief',p_value jsonb default null)
returns jsonb language plpgsql security invoker set search_path='' as $br55$
declare d date:=(now() at time zone 'UTC')::date; b boolean; a boolean;
begin
 if p_op='claim' and p_kind='all' then
  perform pg_advisory_xact_lock(5055002);
  b:=not exists(select 1 from public.br55_daily where day=d and kind='brief') and not exists(select 1 from public.br55_attempt where kind='brief' and attempted_at>now()-interval '15 minutes');
  a:=not exists(select 1 from public.br55_daily where day=d and kind='avatar') and not exists(select 1 from public.br55_attempt where kind='avatar' and attempted_at>now()-interval '15 minutes');
  if b then insert into public.br55_attempt values('brief',now()) on conflict(kind) do update set attempted_at=excluded.attempted_at; end if;
  if a then insert into public.br55_attempt values('avatar',now()) on conflict(kind) do update set attempted_at=excluded.attempted_at; end if;
  return jsonb_build_object('brief',b,'avatar',a);
 end if;
 if p_op='due' and p_kind='all' then return jsonb_build_object('brief',not exists(select 1 from public.br55_daily where day=d and kind='brief'),'avatar',not exists(select 1 from public.br55_daily where day=d and kind='avatar')); end if;
 if p_kind not in ('brief','avatar') then raise exception 'Invalid kind'; end if;
 if p_op='due' then return jsonb_build_object('due',not exists(select 1 from public.br55_daily where day=d and kind=p_kind)); end if;
 if p_op='read' then return jsonb_build_object('snapshots',coalesce((select jsonb_agg(jsonb_build_object('day',day,'value',value) order by day desc) from (select day,value from public.br55_daily where kind=p_kind and day>=d-30 order by day desc limit 30)s),'[]'::jsonb)); end if;
 if p_op<>'record' or p_value is null or jsonb_typeof(p_value)<>'object' or octet_length(p_value::text)>64000 then raise exception 'Invalid snapshot'; end if;
 insert into public.br55_daily(kind,day,value) values(p_kind,d,p_value) on conflict(kind,day) do nothing;
 delete from public.br55_daily where day<d-30;
 return jsonb_build_object('stored',exists(select 1 from public.br55_daily where day=d and kind=p_kind));
end $br55$;
revoke all on function public.br55_journal(text,text,jsonb,bigint),public.br55_daily_feed(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.br55_journal(text,text,jsonb,bigint),public.br55_daily_feed(text,text,jsonb) to service_role;
commit;
begin;
create or replace function public.br55_market(p_query text default '',p_genre text default '')
returns jsonb language sql stable security invoker set search_path='' as $br55$
 with eligible as (
  select g.* from public.br43_games g where g.available and g.last_sample_at>=now()-interval '2 days' and g.playing is not null
  and (coalesce(p_query,'')='' or position(lower(left(p_query,80)) in lower(g.name))>0)
  and (coalesce(p_genre,'')='' or lower(g.genre)=lower(left(p_genre,100)))
 ), pool as (
  (select * from eligible order by playing desc,universe_id limit 40)
  union
  (select * from eligible where playing between 1 and 15000 order by last_sample_at desc,universe_id limit 40)
 )
 select jsonb_build_object('games',coalesce(jsonb_agg(jsonb_build_object('id',g.universe_id,'name',g.name,'genre',g.genre,'playing',g.playing,'rating',g.rating,'observedAt',g.last_sample_at,'source',g.source,'points',coalesce(s.points,'[]'::jsonb)) order by g.playing desc,g.universe_id),'[]'::jsonb),
 'eligible',(select count(*) from eligible),'archiveTotal',(select count(*) from public.br43_games where available),'genreOptions',coalesce((select jsonb_agg(genre order by genre) from (select genre from public.br43_games where available and genre is not null and last_sample_at>=now()-interval '2 days' group by genre order by count(*) desc,genre limit 40)x),'[]'::jsonb))
 from pool g left join lateral (
 select jsonb_agg(jsonb_build_object('t',(extract(epoch from observed_at)*1000)::bigint,'players',playing,'source',source) order by observed_at) as points
 from (select distinct on ((observed_at at time zone 'UTC')::date,source) observed_at,playing,source from public.br43_samples
 where universe_id=g.universe_id and bucket>=now()-interval '35 days' and observed_at<=now()
 order by (observed_at at time zone 'UTC')::date,source,observed_at desc limit 100)p
 )s on true;
$br55$;
revoke all on function public.br55_market(text,text) from public,anon,authenticated;
grant execute on function public.br55_market(text,text) to service_role;
commit;
notify pgrst,'reload schema';
select to_regprocedure('public.br55_market(text,text)') is not null and to_regprocedure('public.br55_journal(text,text,jsonb,bigint)') is not null and to_regprocedure('public.br55_daily_feed(text,text,jsonb)') is not null as research_ready;
