-- A same-scenario retry has no built-in drill key. Keep its original scenario type and reserve only one minute.
create or replace function app_api.start_session(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  m public.memberships; s public.sessions; per public.usage_periods; cv public.campaign_versions; sv public.scenario_versions;
  v_req text := p ->> 'request_id'; v_drill text := nullif(p ->> 'drill_key', ''); v_parent uuid := nullif(p ->> 'parent_session_id', '')::uuid;
  v_scenario text := p ->> 'scenario_key'; v_kind text; v_max int; v_turns int; v_opener text; v_minutes int;
begin
  m := app_private.require_member();
  if m.role <> 'rep' then perform app_private.fail('forbidden', 'Only reps can start practice.'); end if;
  if v_req is null or length(v_req) not between 8 and 100 then perform app_private.fail('invalid_input', 'Missing idempotency key.'); end if;

  select * into s from public.sessions where agency_id = m.agency_id and rep_id = m.user_id and start_request_id = v_req;
  if found then return app_private.session_json(s.id); end if;

  if v_drill is not null then
    if app_private.drill_opener(v_drill) is null then perform app_private.fail('invalid_scenario', 'Unknown drill.'); end if;
    v_scenario := app_private.drill_scenario(v_drill);
  elsif not app_private.rep_scenario_allowed(m.agency_id, m.user_id, v_scenario) then
    perform app_private.fail('scenario_not_available', 'This scenario isn''t available to you. Choose one from your practice list.');
  end if;
  v_kind := case when v_drill is null then 'full' else 'drill' end;

  if v_parent is not null and not exists (select 1 from public.sessions x where x.id = v_parent and x.agency_id = m.agency_id and x.rep_id = m.user_id
    and (v_drill is not null or (x.status = 'ended' and exists (
      select 1 from public.scenario_versions v where v.id=x.scenario_version_id and v.scenario_key=v_scenario)))) then
    perform app_private.fail('invalid_parent', 'Drill parent must be one of your sessions.');
  end if;

  perform app_private.close_session(x.id, case when exists (select 1 from public.turns t where t.session_id = x.id and t.speaker = 'rep') then 'time_limit' else 'abandoned' end)
    from public.sessions x where x.rep_id = m.user_id and x.status in ('created', 'active', 'ending')
      and coalesce(x.deadline_at + app_private.pause_credit(x), x.created_at + interval '2 minutes') < now();
  if exists (select 1 from public.sessions x where x.rep_id = m.user_id and x.status in ('created', 'active', 'ending')) then
    perform app_private.fail('session_in_progress', 'Finish or end your current practice first.');
  end if;

  select * into cv from public.campaign_versions where agency_id = m.agency_id and state = 'published' order by version desc limit 1;
  if not found then perform app_private.fail('no_published_campaign', 'Your agency has not published a campaign yet.'); end if;
  -- Session length comes from the published campaign (3, 5 or 10 minutes); drills are always 60 seconds.
  v_minutes := case when cv.pack ->> 'practice_minutes' in ('3', '5', '10') then (cv.pack ->> 'practice_minutes')::int else 3 end;
  v_max := case when v_kind = 'full' and v_parent is null then v_minutes * 60 else 60 end;
  v_turns := case when v_kind = 'drill' or v_parent is not null then 5 when v_minutes = 10 then 40 when v_minutes = 5 then 20 else 12 end;

  -- A retry drill keeps the person from the session it retries (any sales setting); without a
  -- parent it falls back to the built-in scenario the drill is mapped to.
  if v_drill is not null and v_parent is not null then
    select sv2.* into sv from public.sessions x join public.scenario_versions sv2 on sv2.id = x.scenario_version_id
     where x.id = v_parent and x.agency_id = m.agency_id and x.rep_id = m.user_id;
  end if;
  if sv.id is null then
    select * into sv from app_private.latest_scenarios(m.agency_id) x where x.scenario_key = v_scenario;
  end if;
  if sv.id is null then perform app_private.fail('invalid_scenario', 'Unknown scenario.'); end if;
  v_opener := coalesce(app_private.drill_opener(v_drill), sv.opener);

  select * into per from public.usage_periods where agency_id = m.agency_id and starts_at <= now() and ends_at > now()
   order by starts_at desc limit 1 for update;
  if not found then perform app_private.fail('no_usage_period', 'No practice allowance is set up for this period. Ask your manager.'); end if;
  if per.allowance_seconds - per.consumed_seconds - per.reserved_seconds < v_max then
    perform app_private.fail('allowance_exhausted', format('Not enough practice allowance left: a %s needs %s seconds reserved.', case when v_kind = 'full' and v_parent is null then 'session' else 'drill' end, v_max));
  end if;

  begin
    insert into public.sessions(agency_id, rep_id, kind, scenario_version_id, drill_key, campaign_version_id, rubric_version_id, parent_session_id,
                                usage_period_id, max_seconds, max_rep_turns, start_request_id)
    values (m.agency_id, m.user_id, v_kind, sv.id, v_drill, cv.id, cv.rubric_version_id, v_parent, per.id, v_max, v_turns, v_req)
    returning * into s;
  exception when unique_violation then
    select * into s from public.sessions where agency_id = m.agency_id and rep_id = m.user_id and start_request_id = v_req;
    if found then return app_private.session_json(s.id); end if;
    perform app_private.fail('session_in_progress', 'Finish or end your current practice first.');
  end;
  update public.usage_periods set reserved_seconds = reserved_seconds + v_max where id = per.id;
  insert into public.usage_ledger(agency_id, period_id, session_id, operation_id, kind, seconds)
    values (m.agency_id, per.id, s.id, 'reserve:' || s.id, 'reservation', v_max);
  insert into public.turns(agency_id, session_id, sequence, label, speaker, text, source) values (m.agency_id, s.id, 1, 'resident-1', 'resident', v_opener, 'scripted');
  return app_private.session_json(s.id);
end $$;
