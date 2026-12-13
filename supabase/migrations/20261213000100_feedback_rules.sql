-- Return the rules used by this session, under the same caller permissions.
create or replace function app_api.get_session(p jsonb) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select case when s.id is null then null else jsonb_build_object(
    'session', app_private.session_json(s.id),
    'mustSay', (select cv.pack -> 'must_say' from public.campaign_versions cv where cv.id = s.campaign_version_id),
    'reports', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'sessionId', r.session_id, 'reporterId', r.reporter_id, 'reason', r.reason,
                         'description', r.description, 'status', r.status, 'createdAt', r.created_at) order by r.created_at)
                         from public.feedback_reports r where r.session_id = s.id), '[]'::jsonb),
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'sessionId', v.session_id, 'managerId', v.manager_id,
                         'managerName', coalesce((select p2.display_name from public.profiles p2 where p2.user_id = v.manager_id), 'Manager'),
                         'note', v.note, 'resolution', v.resolution, 'createdAt', v.created_at) order by v.created_at)
                         from public.manager_reviews v where v.session_id = s.id), '[]'::jsonb)) end
  from (select (p ->> 'session_id')::uuid as want) w
  left join public.sessions s on s.id = w.want
$$;
