/** How a practice ended, in plain words. */
const TEXT: Record<string, string> = {
  rep_ended: 'ended by the rep', resident_ended: 'the customer ended it', time_limit: 'time ran out', turn_limit: 'reply limit reached',
  provider_failure: 'the AI customer stopped responding', abandoned: 'left unfinished', membership_revoked: 'access removed',
};
export function endReasonText(reason: string | null | undefined, you = false): string {
  if (you && reason === 'rep_ended') return 'you ended it';
  return reason ? TEXT[reason] ?? reason.replace(/_/g, ' ') : '—';
}
