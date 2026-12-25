-- V5 additive migration for existing V4.6 database. No archive rows are changed.
begin;
create table if not exists public.br50_workspaces(
 owner_key text primary key check(owner_key ~ '^[a-f0-9]{64}$'),
 data jsonb not null default '{"watch":[],"rules":[],"predictions":[]}'::jsonb check(jsonb_typeof(data)='object' and octet_length(data::text)<=32000),
 revision bigint not null default 0,
 updated_at timestamptz not null default now(),
 checked_at timestamptz,
 events jsonb not null default '[]'::jsonb,
 baseline jsonb not null default '{}'::jsonb
);
create table if not exists public.br50_ai_usage(
 day date not null, owner_key text not null, calls integer not null default 0 check(calls>=0),
 primary key(day,owner_key)
);
create index if not exists br50_workspace_due on public.br50_workspaces(checked_at nulls first);
alter table public.br50_workspaces enable row level security;
alter table public.br50_ai_usage enable row level security;
revoke all on public.br50_workspaces,public.br50_ai_usage from public,anon,authenticated;
grant select,insert,update,delete on public.br50_workspaces,public.br50_ai_usage to service_role;
-- Bounded archive cohort: 30 popular and 30 smaller, or at most 12 selected universes.
-- Return only daily observations from retained history, explicitly grouped by source.
create or replace function public.br50_market(p_ids bigint[] default null)
returns jsonb language sql stable security invoker set search_path='' as $$
 with pool as (
  (select g.* from public.br43_games g where g.available and p_ids is null and g.last_sample_at>=now()-interval '7 days' order by playing desc nulls last,universe_id limit 30)
  union
  (select g.* from public.br43_games g where g.available and p_ids is null and g.last_sample_at>=now()-interval '7 days' and playing between 50 and 15000 order by last_sample_at desc,universe_id limit 30)
  union
  (select g.* from public.br43_games g where p_ids is not null and cardinality(p_ids)<=12 and g.universe_id=any(p_ids) and g.available)
 )
 select jsonb_build_object('games',coalesce(jsonb_agg(jsonb_build_object('id',g.universe_id,'placeId',g.place_id,'name',g.name,'genre',g.genre,'playing',g.playing,'rating',g.rating,'visits',g.visits,'observedAt',g.last_sample_at,'source',g.source,'points',coalesce(s.points,'[]'::jsonb)) order by g.playing desc nulls last,g.universe_id),'[]'::jsonb),
 'coverage',(select count(*) from public.br43_games where available),'source','BloxRank archive','retrievedAt',now())
 from pool g left join lateral (
  select jsonb_agg(jsonb_build_object('t',(extract(epoch from observed_at)*1000)::bigint,'players',playing,'source',source) order by observed_at) as points
  from (select distinct on ((observed_at at time zone 'UTC')::date,source) observed_at,playing,source from public.br43_samples
   where universe_id=g.universe_id and bucket>=now()-interval '35 days' and observed_at<=now()
   order by (observed_at at time zone 'UTC')::date,source,observed_at desc limit 100) p
 ) s on true;
$$;
revoke all on function public.br50_market(bigint[]) from public,anon,authenticated;
grant execute on function public.br50_market(bigint[]) to service_role;
commit;
-- PART TWO: account-scoped workspace and alert inbox.
begin;
create or replace function public.br50_workspace(p_owner text,p_op text,p_data jsonb default null,p_revision bigint default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare w public.br50_workspaces%rowtype;
begin
 if p_owner is null or p_owner !~ '^[a-f0-9]{64}$' then raise exception 'Invalid owner'; end if;
 if p_op='delete' then delete from public.br50_workspaces where owner_key=p_owner; return '{"deleted":true}'::jsonb; end if;
 if p_op='load' then
  select * into w from public.br50_workspaces where owner_key=p_owner;
  return jsonb_build_object('exists',found,'data',w.data,'revision',coalesce(w.revision,0),'updatedAt',w.updated_at,'checkedAt',w.checked_at,'events',coalesce(w.events,'[]'::jsonb));
 end if;
 if p_op<>'save' or p_revision is null or p_revision<0 or p_data is null or jsonb_typeof(p_data)<>'object' or octet_length(p_data::text)>32000 or jsonb_typeof(p_data->'watch') is distinct from 'array' or jsonb_typeof(p_data->'rules') is distinct from 'array' or jsonb_typeof(p_data->'predictions') is distinct from 'array' then raise exception 'Invalid workspace'; end if;
 if jsonb_array_length(p_data->'watch')>12 or jsonb_array_length(p_data->'rules')>20 or jsonb_array_length(p_data->'predictions')>30 then raise exception 'Workspace too large'; end if;
 perform pg_advisory_xact_lock(5046001);
 select * into w from public.br50_workspaces where owner_key=p_owner for update;
 if not found then
  if p_revision<>0 then return '{"conflict":true}'::jsonb; end if;
  if (select count(*) from public.br50_workspaces)>=1000 then return '{"capacity":true}'::jsonb; end if;
  insert into public.br50_workspaces(owner_key,data,revision) values(p_owner,p_data,1) returning * into w;
 else
  if w.revision<>p_revision then return '{"conflict":true}'::jsonb; end if;
  update public.br50_workspaces set data=p_data,revision=revision+1,updated_at=now(),baseline=case when data->'rules'=p_data->'rules' then baseline else '{}'::jsonb end where owner_key=p_owner returning * into w;
 end if;
 return jsonb_build_object('exists',true,'data',w.data,'revision',w.revision,'updatedAt',w.updated_at,'events',w.events,'checkedAt',w.checked_at);
end $$;
create or replace function public.br50_alerts()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare w public.br50_workspaces%rowtype; rule jsonb; g public.br43_games%rowtype; old jsonb; seen jsonb; inbox jsonb; v numeric; threshold numeric; past bigint; hit boolean; k text; n integer:=0; checked integer:=0;
begin
 for w in select * from public.br50_workspaces where checked_at is null or checked_at<now()-interval '12 hours' order by checked_at nulls first limit 30 for update skip locked loop
  seen:=w.baseline;inbox:=w.events;
  for rule in select value from jsonb_array_elements(w.data->'rules') limit 20 loop
   k:=rule->>'key';
   if k is null or k !~ '^[A-Za-z0-9_-]{1,80}$' or coalesce(rule->>'id','') !~ '^[0-9]{1,16}$' or jsonb_typeof(rule->'threshold') is distinct from 'number' or rule->>'type' not in ('players','rise','fall') then continue; end if;
   threshold:=(rule->>'threshold')::numeric;
   if threshold<0 or threshold>1000000000 then continue; end if;
   select * into g from public.br43_games where universe_id=(rule->>'id')::bigint and available and playing is not null and last_sample_at>=now()-interval '2 days';
   if not found then continue; end if;
   old:=seen->k;
   if old->>'at'=g.last_sample_at::text then continue; end if;
   v:=g.playing;
   if rule->>'type' in ('rise','fall') then
    select playing into past from public.br43_samples where universe_id=g.universe_id and source=g.source and bucket between g.last_sample_at-interval '30 hours' and g.last_sample_at-interval '18 hours' and observed_at between g.last_sample_at-interval '28 hours' and g.last_sample_at-interval '20 hours' order by abs(extract(epoch from (observed_at-(g.last_sample_at-interval '24 hours')))) limit 1;
    if past is null or past<=0 then continue; end if;
    v:=100.0*(g.playing-past)/past; if rule->>'type'='fall' then v:=-v; end if;
   end if;
   hit:=v>=threshold;
   if hit and coalesce(old->>'hit','false')<>'true' then
    inbox:=jsonb_build_array(jsonb_build_object('key',k,'id',g.universe_id,'name',g.name,'type',rule->>'type','value',round(v,1),'threshold',threshold,'source',g.source,'at',g.last_sample_at))||inbox;n:=n+1;
   end if;
   seen:=jsonb_set(seen,array[k],jsonb_build_object('at',g.last_sample_at::text,'hit',hit),true);
  end loop;
  select coalesce(jsonb_agg(x.value order by x.ordinality),'[]'::jsonb) into inbox from jsonb_array_elements(inbox) with ordinality x(value,ordinality) where x.ordinality<=50;
  update public.br50_workspaces set checked_at=now(),events=inbox,baseline=seen where owner_key=w.owner_key;
  checked:=checked+1;
 end loop;
 return jsonb_build_object('checked',checked,'events',n);
end $$;
revoke all on function public.br50_workspace(text,text,jsonb,bigint),public.br50_alerts() from public,anon,authenticated;
grant execute on function public.br50_workspace(text,text,jsonb,bigint),public.br50_alerts() to service_role;
commit;
-- PART THREE: atomic, shared AI usage limits. No prompts, chat content or credentials are stored.
begin;
create or replace function public.br50_ai_claim(p_owner text,p_daily integer default 30)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare d date:=(now() at time zone 'UTC')::date; n integer; total bigint;
begin
 if p_owner is null or p_owner !~ '^[a-f0-9]{64}$' or p_daily is null or p_daily not between 1 and 500 then raise exception 'Invalid AI quota'; end if;
 perform pg_advisory_xact_lock(5046002);
 delete from public.br50_ai_usage where day<d-7;
 select coalesce(sum(calls),0) into total from public.br50_ai_usage where day=d;
 select calls into n from public.br50_ai_usage where day=d and owner_key=p_owner;
 if total>=p_daily or coalesce(n,0)>=5 then return jsonb_build_object('allowed',false,'remaining',0); end if;
 insert into public.br50_ai_usage(day,owner_key,calls) values(d,p_owner,1) on conflict(day,owner_key) do update set calls=public.br50_ai_usage.calls+1;
 return jsonb_build_object('allowed',true,'remaining',least(p_daily-total-1,4-coalesce(n,0)));
end $$;
revoke all on function public.br50_ai_claim(text,integer) from public,anon,authenticated;
grant execute on function public.br50_ai_claim(text,integer) to service_role;
commit;
notify pgrst,'reload schema';
select to_regclass('public.br50_workspaces') is not null and to_regprocedure('public.br50_market(bigint[])') is not null and to_regprocedure('public.br50_ai_claim(text,integer)') is not null and to_regprocedure('public.br50_alerts()') is not null as v5_ready;
