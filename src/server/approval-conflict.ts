/**
 * Approval lifecycle validation failures are operation conflicts, not request
 * shape errors: the exact approved object state (wrong or locked code, payload
 * drift, expiry, prior consumption) is what blocks the business action. The
 * spec error taxonomy requires these categories to stay distinguishable, so
 * each maps to its own code while the precise service message passes through —
 * none of them carry secret material.
 */
export function approvalConflictCode(message: string): string | null {
  if (message === 'approval already consumed') return 'approval_consumed';
  if (message === 'approval expired') return 'approval_expired';
  if (message === 'approval code locked') return 'approval_locked';
  if (message === 'approval payload mismatch') return 'approval_mismatch';
  if (
    message === 'invalid approval code'
    || message === 'approval not found'
    || message === 'approval action type mismatch'
    || message === 'approval consumption validation missing'
    || message === 'approval consumption validation conflict'
    || message === 'consume idempotency key conflict'
    || message === 'approval payload version is unsupported'
    || /^approval cannot be consumed while (pending|rejected|cancelled|revoked)$/.test(message)
  ) return 'approval_invalid';
  return null;
}
