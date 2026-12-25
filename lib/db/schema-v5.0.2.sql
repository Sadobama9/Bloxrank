-- Additive Cloudflare AI quota and public preset cache. Run once after V5; safe to rerun.
begin;
create table if not exists public.br51_ai_requests (
 id uuid primary key, day date not null, owner_key text not null,
 model text not null check(model in ('fast','deep')), units integer not null check(units between 1 and 10000),
 created_at timestamptz not null default now(), settled boolean not null default false
);
create index if not exists br51_ai_day_owner on public.br51_ai_requests(day,owner_key);
create table if not exists public.br51_ai_cache (
 cache_key text primary key, expires_at timestamptz not null, value jsonb not null
);
alter table public.br51_ai_requests enable row level security;
alter table public.br51_ai_cache enable row level security;
revoke all on public.br51_ai_requests,public.br51_ai_cache from public,anon,authenticated;
grant select,insert,update,delete on public.br51_ai_requests,public.br51_ai_cache to service_role;
create or replace function public.br51_ai(p_op text,p_owner text default null,p_id uuid default null,p_model text default null,p_units integer default null,p_budget integer default 9000,p_key text default null,p_value jsonb default null)
returns jsonb language plpgsql security invoker set search_path='' as $br51$
declare
 d date := (now() at time zone 'UTC')::date;
 used int; deep_used int; calls int; mine int; deep_mine int; recent int; v jsonb;
begin
 if p_budget is null or p_budget not between 100 and 9000 then raise exception 'Invalid AI budget'; end if;
 if p_op='lookup' then
  if p_key is null or p_key !~ '^[a-f0-9]{64}$' then raise exception 'Invalid cache key'; end if;
  select value into v from public.br51_ai_cache where cache_key=p_key and expires_at>now();
  return jsonb_build_object('value',v);
 end if;
 if p_op='store' then
  if p_key is null or p_key !~ '^[a-f0-9]{64}$' or p_value is null or jsonb_typeof(p_value)<>'object' or octet_length(p_value::text)>32000 then raise exception 'Invalid cache value'; end if;
  perform pg_advisory_xact_lock(5046103);
  delete from public.br51_ai_cache where expires_at<=now();
  if (select count(*) from public.br51_ai_cache)<1000 then
   insert into public.br51_ai_cache(cache_key,expires_at,value) values(p_key,now()+interval '5 minutes',p_value)
   on conflict(cache_key) do update set expires_at=excluded.expires_at,value=excluded.value;
  end if;
  return jsonb_build_object('ok',true);
 end if;
 if p_owner is null or p_owner !~ '^[a-f0-9]{64}$' then raise exception 'Invalid AI owner'; end if;
 if p_op='settle' then
  if p_id is null or p_units is null or p_units not between 1 and 10000 then raise exception 'Invalid settlement'; end if;
  perform pg_advisory_xact_lock(5046102);
  update public.br51_ai_requests set units=p_units,settled=true where id=p_id and owner_key=p_owner and not settled;
  return jsonb_build_object('ok',found);
 end if;
 if p_op not in ('status','claim') then raise exception 'Invalid AI operation'; end if;
 -- Every claim is serialized across Vercel instances. No prompts or credentials in usage records.
 if p_op='claim' then
  if p_id is null or p_model is null or p_model not in ('fast','deep') or p_units is null or p_units not between 1 and 10000 then raise exception 'Invalid AI reservation'; end if;
  perform pg_advisory_xact_lock(5046102);
  delete from public.br51_ai_requests where day<d-7;
 end if;
 select coalesce(sum(units),0)::int,coalesce(sum(units) filter(where model='deep'),0)::int,count(*)::int,
 count(*) filter(where owner_key=p_owner)::int,count(*) filter(where owner_key=p_owner and model='deep')::int,
 count(*) filter(where owner_key=p_owner and created_at>now()-interval '1 minute')::int
 into used,deep_used,calls,mine,deep_mine,recent from public.br51_ai_requests where day=d;
 if p_op='status' then
  return jsonb_build_object('budget',p_budget,'used',used,'remainingUnits',greatest(0,p_budget-used),'remaining',greatest(0,20-mine),'deepRemaining',greatest(0,5-deep_mine),'calls',calls);
 end if;
 if mine>=20 or calls>=1200 or used+p_units>p_budget then
  return jsonb_build_object('allowed',false,'reason','daily','remaining',greatest(0,20-mine),'remainingUnits',greatest(0,p_budget-used));
 end if;
 if recent>=4 then return jsonb_build_object('allowed',false,'reason','minute','remaining',20-mine); end if;
 if p_model='deep' and (deep_mine>=5 or deep_used+p_units>least(4500,p_budget)) then
  return jsonb_build_object('allowed',false,'reason','deep','remaining',20-mine,'deepRemaining',greatest(0,5-deep_mine));
 end if;
 insert into public.br51_ai_requests(id,day,owner_key,model,units) values(p_id,d,p_owner,p_model,p_units);
 return jsonb_build_object('allowed',true,'remaining',19-mine,'deepRemaining',greatest(0,5-deep_mine-(case when p_model='deep' then 1 else 0 end)),'remainingUnits',greatest(0,p_budget-used-p_units));
end;
$br51$;
revoke all on function public.br51_ai(text,text,uuid,text,integer,integer,text,jsonb) from public,anon,authenticated;
grant execute on function public.br51_ai(text,text,uuid,text,integer,integer,text,jsonb) to service_role;
commit;
notify pgrst,'reload schema';
select to_regprocedure('public.br51_ai(text,text,uuid,text,integer,integer,text,jsonb)') is not null as cloudflare_ai_ready;
