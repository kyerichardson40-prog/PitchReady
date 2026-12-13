-- The owner suite polls this smaller window separately from 30-day reporting.
create or replace function app_api.owner_ai_alerts(p jsonb default '{}'::jsonb)
returns jsonb language sql stable security definer set search_path='' as $$
with calls as (
 select operation,state,units,created_at,finished_at,error_code
 from public.provider_attempts where created_at >= now()-interval '1 hour'
)
select jsonb_build_object(
 'failed', count(*) filter (where state in ('failed','uncertain') or
   (state='in_flight' and created_at < now()-interval '3 minutes')),
 'truncated', count(*) filter (where error_code='anthropic_max_tokens' or units->>'recovered'='true'),
 'slow', count(*) filter (where state='succeeded' and finished_at-created_at >
   case when operation='evaluate' then interval '20 seconds' else interval '5 seconds' end),
 'unavailable', (select count(*) from public.sessions where evaluation_status='unavailable' and ended_at >= now()-interval '1 hour')
) from calls
$$;
revoke all on function app_api.owner_ai_alerts(jsonb) from public,anon,authenticated;
grant execute on function app_api.owner_ai_alerts(jsonb) to service_role;
