import type { DatabaseSync } from 'node:sqlite';
import { decideApproval, requestApproval } from '../../src/identity/approvals.ts';
import type { ActorContext } from '../../src/identity/types.ts';
import { setManualHold } from '../../src/customer-credit/service.ts';
import { seedIdentityActor } from './identity-actor-context.ts';

let approverSequence = 0;

/** Uses the public approval lifecycle to put a customer on manual hold in tests. */
export function setManualHoldWithApproval(db: DatabaseSync, actor: ActorContext, customerId: string, input: { active: boolean; reason: string; validUntil?: string | null }) {
  const row = db.prepare('SELECT version FROM customer_credit_policies WHERE customer_id = ?').get(customerId) as { version: number };
  const payload = {
    actionType: 'customer.credit_hold.write',
    version: 'customer-credit-hold-v1',
    customerId,
    policyVersion: row.version,
    locationId: actor.locationId,
    active: input.active,
    reason: input.reason,
    validUntil: input.active ? input.validUntil ?? null : null,
  };
  const requested = requestApproval(db, actor, { actionType: payload.actionType, payload, reason: input.reason });
  approverSequence += 1;
  const approver = seedIdentityActor(db, { userId: `manual-hold-approver-${approverSequence}`, roleKey: 'owner', locationId: actor.locationId });
  const decided = decideApproval(db, approver, requested.id, 'approve', 'test manual hold approval');
  if (decided.code === undefined) throw new Error('approval code missing');
  return setManualHold(db, actor, customerId, { ...input, approval: { approvalId: requested.id, code: decided.code } });
}
