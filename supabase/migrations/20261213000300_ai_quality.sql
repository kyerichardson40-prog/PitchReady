create or replace function app_api.owner_ai_quality(p jsonb default '{}'::jsonb)
returns jsonb language sql stable security definer set search_path='' as $$
with recent as (
 select a.*, case when operation_id like '%:verify' then 'verification' else operation end as stage,
 units->>'prompt_version' as version
 from public.provider_attempts a where created_at >= now()-interval '30 days'
), stats as (
 select stage,model,version,count(*) as calls,
 count(*) filter(where state='succeeded') as successes,
 count(*) filter(where state in ('failed','uncertain')) as failures,
 count(*) filter(where error_code='anthropic_max_tokens' or units->>'recovered'='true') as truncated,
 count(*) filter(where operation_id like '%:repair' or operation_id like '%:compact') as retries,
 count(*) filter(where units->>'review_required'='true') as flagged,
 round((percentile_cont(0.95) within group(order by extract(epoch from finished_at-created_at))
 filter(where state='succeeded'))::numeric,2) as p95
 from recent group by stage,model,version
), costs as (
 select a.name,r.currency,count(distinct r.session_id) as sessions,
 sum(r.actual_cost_minor) as known,count(*) filter(where r.actual_cost_minor is null) as missing
 from recent r join public.agencies a on a.id=r.agency_id group by a.id,a.name,r.currency
)
select jsonb_build_object(
 'stats',coalesce((select jsonb_agg(s order by stage,model) from stats s),'[]'::jsonb),
 'costs',coalesce((select jsonb_agg(c order by name) from costs c),'[]'::jsonb),
 'reports',(select count(*) from public.feedback_reports where created_at>=now()-interval '30 days' and reason='feedback_incorrect'),
 'unavailable',(select count(*) from public.sessions where ended_at>=now()-interval '30 days' and evaluation_status='unavailable')
)
$$;
revoke all on function app_api.owner_ai_quality(jsonb) from public,anon,authenticated;
grant execute on function app_api.owner_ai_quality(jsonb) to service_role;
