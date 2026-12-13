-- D48: when the AI customer fails partway through a practice and the rep has given at least two answers,
-- the practice ends normally and gets feedback on what was said; its time is still refunded.
-- Fewer than two answers: unchanged (failed, refunded, no feedback). Replaces close_session only.
create or replace function app_private.close_session(p_session uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.sessions; v_end timestamptz; v_used int; v_status text; v_reason text; v_has_rep boolean; v_refund boolean;
  v_credit interval; v_deadline timestamptz; v_paused int; v_rep_turns int;
begin
  select * into s from public.sessions where id = p_session for update;
  if not found or s.status not in ('created', 'active', 'ending') then return; end if;
  -- A pause still in progress (the AI was working when the session closed) also counts.
  v_credit := app_private.pause_credit(s);
  v_deadline := s.deadline_at + v_credit;
  v_paused := s.paused_seconds + floor(extract(epoch from v_credit))::int;
  v_end := least(now(), coalesce(v_deadline, now()));
  v_rep_turns := (select count(*)::int from public.turns t where t.session_id = s.id and t.speaker = 'rep');
  v_has_rep := v_rep_turns > 0;
  v_reason := case when v_deadline is not null and now() >= v_deadline and p_reason in ('rep_ended', 'resident_ended', 'turn_limit') then 'time_limit' else p_reason end;
  v_refund := v_reason = 'provider_failure' or (v_reason = 'abandoned' and not v_has_rep) or s.started_at is null;
  -- AI failure mid-practice (D48): with 2+ rep answers it still ends normally and gets feedback; time is not charged.
  v_status := case when v_reason = 'provider_failure' and (s.started_at is null or v_rep_turns < 2) then 'failed'
                   when s.started_at is null then 'abandoned' -- never activated: nothing to charge or evaluate
                   when v_reason = 'abandoned' and not v_has_rep then 'abandoned'
                   else 'ended' end;
  v_used := case when v_refund or s.started_at is null then 0
                 else least(s.max_seconds, greatest(0, ceil(extract(epoch from (v_end - s.started_at))) - v_paused))::int end;

  update public.usage_periods set reserved_seconds = reserved_seconds - s.max_seconds, consumed_seconds = consumed_seconds + v_used
   where id = s.usage_period_id;
  insert into public.usage_ledger(agency_id, period_id, session_id, operation_id, kind, seconds) values
    (s.agency_id, s.usage_period_id, s.id, 'settle:' || s.id, 'settlement', v_used),
    (s.agency_id, s.usage_period_id, s.id, case when v_refund then 'refund:' else 'release:' end || s.id, case when v_refund then 'refund' else 'release' end, s.max_seconds - v_used);

  update public.sessions set
    status = v_status, end_reason = v_reason, ended_at = case when s.started_at is null then now() else v_end end,
    used_seconds = v_used, turn_lock = null, turn_lock_at = null, paused_seconds = v_paused,
    deadline_at = coalesce(v_deadline, deadline_at),
    evaluation_status = case when v_status = 'ended' then 'pending' else 'none' end
  where id = s.id;

  if v_status = 'ended' then
    insert into public.evaluation_jobs(agency_id, session_id, transcript_revision) values (s.agency_id, s.id, s.transcript_revision)
    on conflict do nothing;
  end if;
end $$;

