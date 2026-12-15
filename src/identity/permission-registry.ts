import type { InternalSurfacePermission, PermissionDefinition, PublicRoute, RoutePermission } from './types.ts';

function freezeEntries<T extends object>(entries: readonly T[]): readonly T[] {
  const copy = [...entries];
  for (const entry of copy) Object.freeze(entry);
  return Object.freeze(copy);
}

export const PERMISSION_DEFINITIONS: readonly PermissionDefinition[] = freezeEntries([
  { key: 'bootstrap.read', description: 'Read operational bootstrap data visible to the actor.', status: 'active', remoteRestricted: false },
  { key: 'inventory.stock.read', description: 'Read inventory stock quantities.', status: 'active', remoteRestricted: false },
  { key: 'inventory.movement.read', description: 'Read inventory movement history.', status: 'active', remoteRestricted: false },
  { key: 'inventory.cost.read', description: 'Read inventory cost/HPP fields.', status: 'active', remoteRestricted: false },
  { key: 'inventory.transfer.read', description: 'Read inventory transfer history.', status: 'active', remoteRestricted: false },
  { key: 'inventory.transfer.create', description: 'Create inventory transfers.', status: 'active', remoteRestricted: false },
  { key: 'inventory.purchase.create', description: 'Create inventory purchase movements.', status: 'active', remoteRestricted: false },
  { key: 'inventory.adjust.create', description: 'Create inventory adjustment movements.', status: 'active', remoteRestricted: true },
  { key: 'inventory.reversal.create', description: 'Create inventory reversal movements.', status: 'active', remoteRestricted: true },
  { key: 'inventory.opname.read', description: 'Read stock opname sessions and count metadata within location scope.', status: 'active', remoteRestricted: false },
  { key: 'inventory.opname.create', description: 'Create and activate stock opname sessions.', status: 'active', remoteRestricted: true },
  { key: 'inventory.opname.count', description: 'Submit stock opname count observations.', status: 'active', remoteRestricted: true },
  { key: 'inventory.opname.review', description: 'Review, accept, exclude, and approve stock opname count results.', status: 'active', remoteRestricted: true },
  { key: 'inventory.opname.cancel', description: 'Cancel a non-terminal stock opname session.', status: 'active', remoteRestricted: true },
  { key: 'inventory.opname.post', description: 'Post an approved stock opname session to inventory adjustments.', status: 'active', remoteRestricted: true },
  { key: 'inventory.adjustment.read', description: 'Read first-class inventory adjustment documents.', status: 'active', remoteRestricted: false },
  { key: 'inventory.negative_stock.override', description: 'Override a negative-stock block for a specific posting.', status: 'active', remoteRestricted: false },
  { key: 'payment.bank.read', description: 'Read settlement banks and e-money accounts.', status: 'active', remoteRestricted: false },
  { key: 'payment.bank.manage', description: 'Manage settlement banks and e-money accounts.', status: 'active', remoteRestricted: true },
  { key: 'attachment.create', description: 'Create and link payment or transaction attachments.', status: 'active', remoteRestricted: false },
  { key: 'attachment.read_own', description: 'Read attachments uploaded by or linked to the actor own sales.', status: 'active', remoteRestricted: false },
  { key: 'attachment.read', description: 'Read attachment metadata and sensitive evidence bytes.', status: 'active', remoteRestricted: true },
  { key: 'attachment.review', description: 'Review attachment evidence state.', status: 'active', remoteRestricted: true },
  { key: 'attachment.tombstone', description: 'Tombstone attachment evidence.', status: 'active', remoteRestricted: true },
  { key: 'attachment.quarantine', description: 'Quarantine attachment evidence.', status: 'active', remoteRestricted: true },
  { key: 'attachment.purge', description: 'Purge attachment bytes under a future retention spec.', status: 'reserved-future', remoteRestricted: true },
  { key: 'drawer.read', description: 'Read cash drawer session state.', status: 'active', remoteRestricted: false },
  { key: 'drawer.open', description: 'Open a cash drawer session.', status: 'active', remoteRestricted: false },
  { key: 'drawer.close', description: 'Close an own cash drawer session.', status: 'active', remoteRestricted: false },
  { key: 'drawer.close_other', description: 'Close another user\'s cash drawer session.', status: 'active', remoteRestricted: false },
  { key: 'sale.create', description: 'Create a sale document.', status: 'active', remoteRestricted: false },
  { key: 'sale.price_override', description: 'Override sale price or discount outside list price.', status: 'active', remoteRestricted: false },
  { key: 'sale.credit_create', description: 'Create a sale with customer-credit financing.', status: 'active', remoteRestricted: false },
  { key: 'sale.credit_due_date.override', description: 'Override the resolved due date on a credit sale.', status: 'active', remoteRestricted: false },
  { key: 'sales_return.read', description: 'Read returnable sales and return documents within scope.', status: 'active', remoteRestricted: false },
  { key: 'sales_return.create', description: 'Create anchored sales returns without sensitive settlement authority.', status: 'active', remoteRestricted: false },
  { key: 'sales_return.refund.cash', description: 'Create cash drawer refund allocations.', status: 'active', remoteRestricted: false },
  { key: 'sales_return.refund.external', description: 'Create non-cash external repayment claims.', status: 'active', remoteRestricted: false },
  { key: 'sales_return.reverse', description: 'Reverse whole posted sales returns.', status: 'active', remoteRestricted: true },
  { key: 'sales_return.claim.read', description: 'Read sensitive refund repayment claim review evidence within scope.', status: 'active', remoteRestricted: true },
  { key: 'sales_return.claim.verify', description: 'Verify external refund repayment claims.', status: 'active', remoteRestricted: true },
  { key: 'sales_return.unanchored.create', description: 'Create unanchored no-receipt returns.', status: 'reserved-future', remoteRestricted: true },
  { key: 'approval.decide.sales_return.create', description: 'Approve or reject sales return creation exceptions.', status: 'active', remoteRestricted: true },
  { key: 'approval.decide.sales_return.reverse', description: 'Approve or reject sales return reversal exceptions.', status: 'active', remoteRestricted: true },
  { key: 'approval.decide.sales_return.claim.verify', description: 'Approve or reject refund claim verification exceptions.', status: 'active', remoteRestricted: true },
  { key: 'approval.request', description: 'Request an approval exception.', status: 'active', remoteRestricted: false },
  { key: 'approval.read', description: 'Read approval queue and approval details.', status: 'active', remoteRestricted: false },
  { key: 'approval.decide.sale.price_override', description: 'Approve or reject sale price override requests.', status: 'active', remoteRestricted: true },
  { key: 'approval.decide.sale.credit_create', description: 'Approve or reject customer-credit sale exception requests.', status: 'active', remoteRestricted: true },
  { key: 'approval.decide.inventory.opname.post', description: 'Approve or reject stock opname posting requests.', status: 'active', remoteRestricted: true },
  { key: 'approval.decide.inventory.adjustment.create', description: 'Approve or reject inventory adjustment posting requests.', status: 'active', remoteRestricted: true },
  { key: 'approval.decide.inventory.adjustment.reverse', description: 'Approve or reject inventory adjustment reversal requests.', status: 'active', remoteRestricted: true },
  { key: 'auth.user.read', description: 'Read identity users.', status: 'active', remoteRestricted: false },
  { key: 'auth.user.manage', description: 'Manage identity users.', status: 'active', remoteRestricted: true },
  { key: 'auth.role.read', description: 'Read identity roles.', status: 'active', remoteRestricted: false },
  { key: 'auth.role.manage', description: 'Manage identity roles.', status: 'active', remoteRestricted: true },
  { key: 'auth.permission.manage', description: 'Manage role and user permission assignments.', status: 'active', remoteRestricted: true },
  { key: 'auth.session.read_self', description: 'Read the current session identity.', status: 'active', remoteRestricted: false },
  { key: 'auth.session.logout_self', description: 'Logout the current session.', status: 'active', remoteRestricted: false },
  { key: 'auth.secret.change_self', description: 'Change the current user\'s own credential.', status: 'active', remoteRestricted: false },
  { key: 'auth.device.read', description: 'Read enrolled devices.', status: 'active', remoteRestricted: false },
  { key: 'auth.device.manage', description: 'Enroll and revoke devices.', status: 'active', remoteRestricted: true },
  { key: 'auth.session.revoke_other', description: 'Revoke sessions belonging to other users.', status: 'active', remoteRestricted: true },
  { key: 'auth.config.manage', description: 'Manage identity and session configuration.', status: 'active', remoteRestricted: true },
  { key: 'auth.policy.read', description: 'Read authorization policy rules.', status: 'active', remoteRestricted: false },
  { key: 'auth.policy.manage', description: 'Manage authorization policy rules.', status: 'active', remoteRestricted: true },
  { key: 'audit.read', description: 'Read audit events.', status: 'active', remoteRestricted: true },
  { key: 'audit.export', description: 'Export audit events.', status: 'active', remoteRestricted: true },
  { key: 'remote.admin', description: 'Use remote-restricted administrative capabilities from a non-loopback session.', status: 'active', remoteRestricted: false },
  { key: 'piutang.reminder.view', description: 'Read receivable reminder digests and open reminder state.', status: 'active', remoteRestricted: false },
  { key: 'piutang.reminder.configure', description: 'Configure receivable reminder schedule, buckets, and privacy mode.', status: 'active', remoteRestricted: true },
  { key: 'piutang.reminder.manage_recipients', description: 'Pair, edit, and revoke receivable reminder recipients.', status: 'active', remoteRestricted: true },
  { key: 'piutang.followup.create', description: 'Record receivable follow-up or promise-to-pay facts.', status: 'active', remoteRestricted: false },
  { key: 'piutang.read', description: 'Read receivable open items, customer exposure, and invoice/payment detail.', status: 'active', remoteRestricted: false },
  { key: 'piutang.payment.create', description: 'Record receivable payments from reminder follow-up.', status: 'active', remoteRestricted: false },
  { key: 'piutang.payment.reverse', description: 'Reverse a whole receivable payment through linked immutable facts.', status: 'active', remoteRestricted: true },
  { key: 'piutang.opening.import', description: 'Import opening receivable documents linked to approved cutover evidence.', status: 'active', remoteRestricted: true },
  { key: 'approval.decide.piutang.payment.backdate', description: 'Approve or reject backdated receivable payment requests.', status: 'active', remoteRestricted: true },
  { key: 'approval.decide.piutang.payment.reverse', description: 'Approve or reject receivable payment reversal requests.', status: 'active', remoteRestricted: true },
  { key: 'customer.read', description: 'Read non-secret customer master and credit summary data.', status: 'active', remoteRestricted: false },
  { key: 'customer.write', description: 'Create and maintain customer master data, contacts, types, and tiers.', status: 'active', remoteRestricted: true },
  { key: 'customer.inline_create', description: 'Create a minimal customer inline from cashier flow.', status: 'active', remoteRestricted: false },
  { key: 'customer.credit_policy.write', description: 'Configure customer or tier credit policy and enforcement matrix values.', status: 'active', remoteRestricted: true },
  { key: 'customer.credit_global_policy.write', description: 'Configure global customer credit policy and default credit enablement.', status: 'active', remoteRestricted: true },
  { key: 'customer.credit_hold.write', description: 'Hold or unhold customer credit.', status: 'active', remoteRestricted: true },
  { key: 'approval.decide.customer.credit_hold.write', description: 'Approve or reject customer credit hold mutation requests.', status: 'active', remoteRestricted: true },
  { key: 'customer.credit_evaluation.create', description: 'Evaluate projected customer credit exposure.', status: 'active', remoteRestricted: false },
  { key: 'customer.merge.write', description: 'Preview and commit manual customer duplicate merges.', status: 'active', remoteRestricted: true },
  { key: 'accounting.coa.read', description: 'Read chart of accounts and posting rule configuration.', status: 'active', remoteRestricted: false },
  { key: 'accounting.coa.manage', description: 'Manage chart of accounts, posting rules, and custody configuration.', status: 'active', remoteRestricted: true },
  { key: 'accounting.journal.read', description: 'Read accounting journals and ledger reports.', status: 'active', remoteRestricted: false },
  { key: 'accounting.journal.reverse', description: 'Reverse an accounting journal through a corrective chain.', status: 'active', remoteRestricted: true },
  { key: 'accounting.journal.correct', description: 'Post a balanced correction linked to an accounting journal.', status: 'active', remoteRestricted: true },
  { key: 'accounting.company.read', description: 'Read accounting reports across all locations.', status: 'active', remoteRestricted: false },
  { key: 'accounting.reconciliation.read', description: 'Read accounting reconciliation exceptions.', status: 'active', remoteRestricted: false },
  { key: 'accounting.reconciliation.decide', description: 'Decide accounting reconciliation exceptions.', status: 'active', remoteRestricted: true },
  { key: 'accounting.cutover.read', description: 'Read opening balance and cutover batches.', status: 'active', remoteRestricted: false },
  { key: 'accounting.cutover.post', description: 'Post opening balance and cutover batches.', status: 'active', remoteRestricted: true },
  { key: 'accounting.settlement.import', description: 'Import or enter settlement evidence.', status: 'active', remoteRestricted: true },
  { key: 'approval.decide.accounting.journal.reverse', description: 'Approve or reject accounting journal reversal requests.', status: 'active', remoteRestricted: true },
  { key: 'approval.decide.accounting.journal.correct', description: 'Approve or reject accounting journal correction requests.', status: 'active', remoteRestricted: true },
  { key: 'approval.decide.accounting.drawer_variance_decision', description: 'Approve or reject drawer variance decision requests.', status: 'active', remoteRestricted: true },
  { key: 'approval.decide.accounting.cutover.post', description: 'Approve or reject opening balance cutover posting requests.', status: 'active', remoteRestricted: true },
  { key: 'fraud.read', description: 'Read anti-fraud findings and scan health.', status: 'active', remoteRestricted: false },
  { key: 'fraud.scan', description: 'Run authenticated manual anti-fraud scans.', status: 'active', remoteRestricted: true },
  { key: 'fraud.review', description: 'Review anti-fraud findings without altering source documents.', status: 'active', remoteRestricted: true },
  { key: 'fraud.policy.manage', description: 'Create and activate anti-fraud detection policy versions.', status: 'active', remoteRestricted: true },
  { key: 'backup.create', description: 'Create an installation backup.', status: 'active', remoteRestricted: true },
  { key: 'backup.read', description: 'Read backup inventory metadata.', status: 'active', remoteRestricted: true },
  { key: 'backup.verify', description: 'Verify backup snapshot integrity metadata.', status: 'active', remoteRestricted: true },
  { key: 'backup.copy', description: 'Create tracked local working copies of a backup.', status: 'active', remoteRestricted: true },
  { key: 'backup.drill', description: 'Run non-production restore-file drills.', status: 'active', remoteRestricted: true },
  { key: 'backup.restore', description: 'Prepare restore incarnations and continuity controls.', status: 'active', remoteRestricted: true },
  { key: 'backup.retire', description: 'Retire backup packages after explicit owner review.', status: 'active', remoteRestricted: true },
  { key: 'backup.retention_hold', description: 'Apply or release owner-controlled backup retention and investigation holds.', status: 'reserved-future', remoteRestricted: true },
  { key: 'backup.export', description: 'Export backup bytes off-device.', status: 'reserved-future', remoteRestricted: true },
]);

export const PERMISSION_KEYS: readonly string[] = Object.freeze(PERMISSION_DEFINITIONS.map((definition) => definition.key));

export const PIN_SESSION_ALLOWED_KEYS: readonly string[] = Object.freeze([
  'auth.session.read_self',
  'auth.session.logout_self',
  'auth.secret.change_self',
  'bootstrap.read',
  'inventory.stock.read',
  'inventory.movement.read',
  'payment.bank.read',
  'drawer.read',
  'drawer.open',
  'drawer.close',
  'sale.create',
  'attachment.create',
  'attachment.read_own',
  'approval.request',
  'customer.read',
  'customer.inline_create',
  'customer.credit_evaluation.create',
]);

export const LOCATION_REQUIRED_PERMISSION_KEYS: readonly string[] = Object.freeze([
  'inventory.stock.read',
  'inventory.movement.read',
  'inventory.cost.read',
  'inventory.transfer.read',
  'inventory.transfer.create',
  'inventory.purchase.create',
  'inventory.adjust.create',
  'inventory.reversal.create',
  'inventory.opname.read',
  'inventory.opname.create',
  'inventory.opname.count',
  'inventory.opname.review',
  'inventory.opname.cancel',
  'inventory.opname.post',
  'inventory.adjustment.read',
  'inventory.negative_stock.override',
  'drawer.read',
  'drawer.open',
  'drawer.close',
  'drawer.close_other',
  'sale.create',
  'sale.price_override',
  'sale.credit_create',
  'sale.credit_due_date.override',
  'sales_return.read',
  'sales_return.create',
  'sales_return.refund.cash',
  'sales_return.refund.external',
  'sales_return.reverse',
  'sales_return.claim.read',
  'sales_return.claim.verify',
  'attachment.create',
  'attachment.read_own',
  'attachment.read',
  'attachment.review',
  'attachment.tombstone',
  'attachment.quarantine',
  'piutang.reminder.view',
  'piutang.read',
  'piutang.followup.create',
  'piutang.payment.create',
  'piutang.payment.reverse',
  'piutang.opening.import',
  'accounting.journal.read',
  'accounting.journal.reverse',
  'accounting.journal.correct',
  'accounting.reconciliation.read',
  'accounting.reconciliation.decide',
  'accounting.cutover.read',
  'accounting.cutover.post',
  'accounting.settlement.import',
  'fraud.read',
  'fraud.review',
]);

export const ROUTE_PERMISSIONS: readonly RoutePermission[] = freezeEntries([
  { method: 'GET', path: '/api/bootstrap', permission: 'bootstrap.read' },
  { method: 'GET', path: '/api/stock/summary', permission: 'inventory.stock.read' },
  { method: 'GET', path: '/api/items/:id/movements', permission: 'inventory.movement.read' },
  { method: 'GET', path: '/api/items/:id/movements/export', permission: 'inventory.movement.read' },
  { method: 'GET', path: '/api/transfers', permission: 'inventory.transfer.read' },
  { method: 'POST', path: '/api/transfers', permission: 'inventory.transfer.create' },
  { method: 'GET', path: '/api/banks', permission: 'payment.bank.read' },
  { method: 'POST', path: '/api/banks', permission: 'payment.bank.manage' },
  { method: 'POST', path: '/api/drawer/open', permission: 'drawer.open' },
  { method: 'POST', path: '/api/drawer/close', permission: 'drawer.close' },
  { method: 'POST', path: '/api/sales', permission: 'sale.create' },
  { method: 'GET', path: '/api/sales/returnable', permission: 'sales_return.read' },
  { method: 'POST', path: '/api/sales-returns', permission: 'sales_return.create' },
  { method: 'GET', path: '/api/sales-returns', permission: 'sales_return.read' },
  { method: 'GET', path: '/api/sales-returns/:id', permission: 'sales_return.read' },
  { method: 'POST', path: '/api/sales-returns/:id/reversal', permission: 'sales_return.reverse' },
  { method: 'GET', path: '/api/refund-repayment-claims', permission: 'sales_return.claim.read' },
  { method: 'POST', path: '/api/refund-repayment-claims/:id/verify', permission: 'sales_return.claim.verify' },
  { method: 'POST', path: '/api/attachments', permission: 'attachment.create' },
  { method: 'GET', path: '/api/attachments', permission: 'attachment.read_own' },
  { method: 'GET', path: '/api/attachments/:id', permission: 'attachment.read_own' },
  { method: 'GET', path: '/api/attachments/:id/bytes', permission: 'attachment.read_own' },
  { method: 'POST', path: '/api/attachments/:id/review', permission: 'attachment.review' },
  { method: 'POST', path: '/api/attachments/:id/tombstone', permission: 'attachment.tombstone' },
  { method: 'POST', path: '/api/attachments/:id/quarantine', permission: 'attachment.quarantine' },
  { method: 'GET', path: '/api/attachment-reports/payment-evidence', permission: 'attachment.read' },
  { method: 'GET', path: '/api/backups', permission: 'backup.read' },
  { method: 'POST', path: '/api/backups', permission: 'backup.create' },
  { method: 'POST', path: '/api/backups/:id/verify', permission: 'backup.verify' },
  { method: 'POST', path: '/api/backups/:id/copies', permission: 'backup.copy' },
  { method: 'POST', path: '/api/backups/:id/copies/:copyId/verify', permission: 'backup.verify' },
  { method: 'POST', path: '/api/backups/:id/drill', permission: 'backup.drill' },
  { method: 'GET', path: '/api/customers', permission: 'customer.read' },
  { method: 'POST', path: '/api/customers', permission: 'customer.write' },
  { method: 'POST', path: '/api/customers/inline', permission: 'customer.inline_create' },
  { method: 'GET', path: '/api/customers/:id', permission: 'customer.read' },
  { method: 'GET', path: '/api/customers/:id/effective-policy', permission: 'customer.read' },
  { method: 'GET', path: '/api/customers/:id/admin-summary', permission: 'customer.read' },
  { method: 'PATCH', path: '/api/customers/:id', permission: 'customer.write' },
  { method: 'POST', path: '/api/customers/:id/contacts', permission: 'customer.write' },
  { method: 'PATCH', path: '/api/customers/:id/credit-policy', permission: 'customer.credit_policy.write' },
  { method: 'POST', path: '/api/customers/:id/hold', permission: 'customer.credit_hold.write' },
  { method: 'POST', path: '/api/customers/:id/credit-evaluation', permission: 'customer.credit_evaluation.create' },
  { method: 'GET', path: '/api/customer-credit-money-contract', permission: 'customer.read' },
  { method: 'GET', path: '/api/customer-credit-global-policy', permission: 'customer.read' },
  { method: 'PATCH', path: '/api/customer-credit-global-policy', permission: 'customer.credit_global_policy.write' },
  { method: 'GET', path: '/api/customer-tiers', permission: 'customer.read' },
  { method: 'GET', path: '/api/customer-types', permission: 'customer.read' },
  { method: 'POST', path: '/api/customer-types', permission: 'customer.write' },
  { method: 'PATCH', path: '/api/customer-types/:id', permission: 'customer.write' },
  { method: 'POST', path: '/api/customer-tiers', permission: 'customer.write' },
  { method: 'PATCH', path: '/api/customer-tiers/:id/credit-policy', permission: 'customer.credit_policy.write' },
  { method: 'POST', path: '/api/customer-merges/preview', permission: 'customer.merge.write' },
  { method: 'POST', path: '/api/customer-merges', permission: 'customer.merge.write' },
  { method: 'POST', path: '/api/opname/sessions', permission: 'inventory.opname.create' },
  { method: 'GET', path: '/api/opname/sessions', permission: 'inventory.opname.read' },
  { method: 'GET', path: '/api/opname/sessions/:id', permission: 'inventory.opname.read' },
  { method: 'POST', path: '/api/opname/sessions/:id/lines', permission: 'inventory.opname.create' },
  { method: 'POST', path: '/api/opname/sessions/:id/activate', permission: 'inventory.opname.create' },
  { method: 'POST', path: '/api/opname/sessions/:id/counts', permission: 'inventory.opname.count' },
  { method: 'POST', path: '/api/opname/sessions/:id/submit-review', permission: 'inventory.opname.count' },
  { method: 'POST', path: '/api/opname/sessions/:id/lines/:lineId/recount', permission: 'inventory.opname.review' },
  { method: 'POST', path: '/api/opname/sessions/:id/lines/:lineId/decision', permission: 'inventory.opname.review' },
  { method: 'POST', path: '/api/opname/sessions/:id/approve-review', permission: 'inventory.opname.review' },
  { method: 'POST', path: '/api/opname/sessions/:id/post', permission: 'inventory.opname.post' },
  { method: 'POST', path: '/api/opname/sessions/:id/cancel', permission: 'inventory.opname.cancel' },
  { method: 'GET', path: '/api/piutang/open-items', permission: 'piutang.read' },
  { method: 'GET', path: '/api/piutang/open-items/export', permission: 'piutang.read' },
  { method: 'GET', path: '/api/piutang/customers/:customerId/exposure', permission: 'piutang.read' },
  { method: 'GET', path: '/api/piutang/documents/:id', permission: 'piutang.read' },
  { method: 'POST', path: '/api/piutang/payments', permission: 'piutang.payment.create' },
  { method: 'POST', path: '/api/piutang/payments/:id/reverse', permission: 'piutang.payment.reverse' },
  { method: 'GET', path: '/api/piutang/payments/:id', permission: 'piutang.read' },
  { method: 'GET', path: '/api/piutang/reminders/digest', permission: 'piutang.reminder.view' },
  { method: 'GET', path: '/api/piutang/reminders/config', permission: 'piutang.reminder.configure' },
  { method: 'PATCH', path: '/api/piutang/reminders/config', permission: 'piutang.reminder.configure' },
  { method: 'GET', path: '/api/piutang/reminders/recipients', permission: 'piutang.reminder.manage_recipients' },
  { method: 'POST', path: '/api/piutang/reminders/recipients', permission: 'piutang.reminder.manage_recipients' },
  { method: 'POST', path: '/api/piutang/reminders/recipients/:id/revoke', permission: 'piutang.reminder.manage_recipients' },
  { method: 'POST', path: '/api/piutang/reminders/run', permission: 'piutang.reminder.configure' },
  { method: 'POST', path: '/api/piutang/reminders/snoozes', permission: 'piutang.reminder.view' },
  { method: 'POST', path: '/api/piutang/followups', permission: 'piutang.followup.create' },
  { method: 'GET', path: '/api/fraud/health', permission: 'fraud.read' },
  { method: 'GET', path: '/api/fraud/findings', permission: 'fraud.read' },
  { method: 'POST', path: '/api/fraud/findings/:id/reviews', permission: 'fraud.review' },
  { method: 'POST', path: '/api/fraud/scans', permission: 'fraud.scan' },
  { method: 'GET', path: '/api/accounting/journal', permission: 'accounting.journal.read' },
  { method: 'GET', path: '/api/accounting/journal/:id', permission: 'accounting.journal.read' },
  { method: 'POST', path: '/api/accounting/journal/:id/reverse', permission: 'accounting.journal.reverse' },
  { method: 'POST', path: '/api/accounting/journal/:id/correct', permission: 'accounting.journal.correct' },
  { method: 'POST', path: '/api/accounting/settlement-evidence', permission: 'accounting.settlement.import' },
  { method: 'GET', path: '/api/accounting/trial-balance', permission: 'accounting.journal.read' },
  { method: 'GET', path: '/api/accounting/trial-balance/export', permission: 'accounting.journal.read' },
  { method: 'GET', path: '/api/accounting/gl', permission: 'accounting.journal.read' },
  { method: 'GET', path: '/api/accounting/income-statement', permission: 'accounting.journal.read' },
  { method: 'GET', path: '/api/accounting/income-statement/export', permission: 'accounting.journal.read' },
  { method: 'GET', path: '/api/accounting/balance-sheet', permission: 'accounting.journal.read' },
  { method: 'GET', path: '/api/accounting/cash-flow', permission: 'accounting.journal.read' },
  { method: 'GET', path: '/api/accounting/drawer-exceptions', permission: 'accounting.reconciliation.read' },
  { method: 'POST', path: '/api/accounting/drawer-exceptions/decision', permission: 'accounting.reconciliation.decide' },
  { method: 'GET', path: '/api/accounting/reconciliation/inventory', permission: 'accounting.reconciliation.read' },
  { method: 'GET', path: '/api/accounting/reconciliation/clearing', permission: 'accounting.reconciliation.read' },
  { method: 'GET', path: '/api/accounting/reconciliation/cash-bank', permission: 'accounting.reconciliation.read' },
  { method: 'GET', path: '/api/accounting/cutover-batches/:id', permission: 'accounting.cutover.read' },
  { method: 'GET', path: '/api/accounting/accounts', permission: 'accounting.coa.read' },
  { method: 'POST', path: '/api/accounting/accounts', permission: 'accounting.coa.manage' },
  { method: 'PATCH', path: '/api/accounting/accounts/:id/active', permission: 'accounting.coa.manage' },
  { method: 'GET', path: '/api/accounting/posting-rules/:sourceType', permission: 'accounting.coa.read' },
  { method: 'POST', path: '/api/accounting/posting-rules', permission: 'accounting.coa.manage' },
  { method: 'GET', path: '/api/accounting/channel-custody/:channelCode', permission: 'accounting.coa.read' },
  { method: 'POST', path: '/api/accounting/channel-custody', permission: 'accounting.coa.manage' },
]);

export const PUBLIC_ROUTES: readonly PublicRoute[] = freezeEntries([
  { method: 'GET', path: '/api/auth/status' },
  { method: 'POST', path: '/api/auth/bootstrap-owner' },
  { method: 'POST', path: '/api/auth/enroll-device' },
  { method: 'POST', path: '/api/auth/login' },
  { method: 'POST', path: '/api/auth/login-pin' },
]);

export const AUTH_ROUTE_PERMISSIONS: readonly RoutePermission[] = freezeEntries([
  { method: 'GET', path: '/api/auth/me', permission: 'auth.session.read_self' },
  { method: 'POST', path: '/api/auth/logout', permission: 'auth.session.logout_self' },
  { method: 'POST', path: '/api/auth/change-secret', permission: 'auth.secret.change_self' },
  { method: 'GET', path: '/api/auth/users', permission: 'auth.user.read' },
  { method: 'POST', path: '/api/auth/users', permission: 'auth.user.manage' },
  { method: 'PATCH', path: '/api/auth/users/:id', permission: 'auth.user.manage' },
  { method: 'POST', path: '/api/auth/users/:id/disable', permission: 'auth.user.manage' },
  { method: 'POST', path: '/api/auth/users/:id/enable', permission: 'auth.user.manage' },
  { method: 'POST', path: '/api/auth/users/:id/unlock', permission: 'auth.user.manage' },
  { method: 'POST', path: '/api/auth/users/:id/reset-secret', permission: 'auth.user.manage' },
  { method: 'GET', path: '/api/auth/roles', permission: 'auth.role.read' },
  { method: 'POST', path: '/api/auth/roles', permission: 'auth.role.manage' },
  { method: 'PATCH', path: '/api/auth/roles/:id', permission: 'auth.permission.manage' },
  { method: 'GET', path: '/api/auth/effective-access', permission: 'auth.user.read' },
  { method: 'GET', path: '/api/auth/devices', permission: 'auth.device.read' },
  { method: 'POST', path: '/api/auth/devices/enrollments', permission: 'auth.device.manage' },
  { method: 'POST', path: '/api/auth/devices/:id/revoke', permission: 'auth.device.manage' },
  { method: 'GET', path: '/api/auth/config', permission: 'auth.config.manage' },
  { method: 'PATCH', path: '/api/auth/config', permission: 'auth.config.manage' },
  { method: 'GET', path: '/api/auth/policies', permission: 'auth.policy.read' },
  { method: 'POST', path: '/api/auth/policies', permission: 'auth.policy.manage' },
  { method: 'PATCH', path: '/api/auth/policies/:id', permission: 'auth.policy.manage' },
]);

/**
 * Administration routes registered in the canonical permission contract even
 * when the current thin HTTP slice has not exposed their handlers yet. They
 * are deliberately separate from the implemented `/api/auth/*` route matrix so
 * route coverage never has to use a broad auth-prefix exemption.
 */
export const EXTENDED_ADMIN_ROUTE_PERMISSIONS: readonly RoutePermission[] = freezeEntries([
  { method: 'POST', path: '/api/approvals', permission: 'approval.request' },
  { method: 'GET', path: '/api/approvals', permission: 'approval.read' },
  { method: 'GET', path: '/api/approvals/:id', permission: 'approval.read' },
  { method: 'POST', path: '/api/approvals/:id/decision', permission: 'approval.decide.sale.price_override', dynamicByActionType: true },
  { method: 'POST', path: '/api/approvals/:id/cancel', permission: 'approval.request' },
  { method: 'GET', path: '/api/audit', permission: 'audit.read' },
  { method: 'GET', path: '/api/audit/export', permission: 'audit.export' },
]);

export const IDENTITY_ROUTE_PERMISSIONS: readonly RoutePermission[] = Object.freeze([
  ...AUTH_ROUTE_PERMISSIONS,
  ...EXTENDED_ADMIN_ROUTE_PERMISSIONS,
]);

export const ALL_ROUTE_PERMISSIONS: readonly RoutePermission[] = Object.freeze([
  ...ROUTE_PERMISSIONS,
  ...IDENTITY_ROUTE_PERMISSIONS,
]);

export const INTERNAL_SURFACE_PERMISSIONS: readonly InternalSurfacePermission[] = freezeEntries([
  {
    category: 'read-model',
    surface: 'read-model:inventory-cost-visibility',
    permission: 'inventory.cost.read',
    justification: 'Server-side visibility filter for cost/HPP fields inside otherwise authorized read models.',
  },
  {
    category: 'read-model',
    surface: 'read-model:fraud.source-redaction',
    permission: 'fraud.read',
    justification: 'Backend anti-fraud findings are read through permission-checked service read models before any HTTP slice exists.',
  },
  {
    category: 'domain',
    surface: 'domain:fraud.review',
    permission: 'fraud.review',
    justification: 'Finding review lifecycle is a backend domain service independent of route shape.',
  },
  {
    category: 'domain',
    surface: 'domain:fraud.policy.manage',
    permission: 'fraud.policy.manage',
    justification: 'Policy version creation and activation are backend domain services independent of route shape.',
  },
  {
    category: 'domain',
    surface: 'domain:attachment.sensitive-read',
    permission: 'attachment.read',
    justification: 'Sensitive attachment metadata and byte access require exact owner-level authorization independent of route aliases.',
  },
  {
    category: 'domain',
    surface: 'domain:inventory.purchase.create',
    permission: 'inventory.purchase.create',
    justification: 'Posting domain function must require this exact capability when invoked by a future route or command.',
  },
  {
    category: 'domain',
    surface: 'domain:inventory.adjust.create',
    permission: 'inventory.adjust.create',
    justification: 'Adjustment domain function requires the exact adjustment capability independent of route shape.',
  },
  {
    category: 'domain',
    surface: 'domain:inventory.reversal.create',
    permission: 'inventory.reversal.create',
    justification: 'Reversal domain function requires the exact reversal capability independent of route shape.',
  },
  {
    category: 'read-model',
    surface: 'read-model:stock-opname-session',
    permission: 'inventory.opname.read',
    justification: 'Stock opname detail and review evidence reads require explicit location-scoped authorization.',
  },
  {
    category: 'domain',
    surface: 'domain:inventory.opname.create',
    permission: 'inventory.opname.create',
    justification: 'Stock opname session creation and activation require the exact write capability independent of route shape.',
  },
  {
    category: 'domain',
    surface: 'domain:inventory.opname.count',
    permission: 'inventory.opname.count',
    justification: 'Count observation submission requires the exact counting capability independent of route shape.',
  },
  {
    category: 'domain',
    surface: 'domain:inventory.opname.review',
    permission: 'inventory.opname.review',
    justification: 'Review submission and operational approval require the exact review capability independent of route shape.',
  },
  {
    category: 'domain',
    surface: 'domain:inventory.opname.cancel',
    permission: 'inventory.opname.cancel',
    justification: 'Session cancellation requires the exact cancellation capability independent of route shape.',
  },
  {
    category: 'domain',
    surface: 'domain:inventory.opname.post',
    permission: 'inventory.opname.post',
    justification: 'Stock opname posting is a privileged atomic write requiring exact authorization independent of route shape.',
  },
  {
    category: 'read-model',
    surface: 'read-model:inventory-adjustment-document',
    permission: 'inventory.adjustment.read',
    justification: 'Inventory adjustment document reads require explicit location-scoped authorization.',
  },
  {
    category: 'domain',
    surface: 'domain:inventory.negative-stock-override',
    permission: 'inventory.negative_stock.override',
    justification: 'Negative-stock override is a conditional posting capability inside stock mutations.',
  },
  {
    category: 'read-model',
    surface: 'read-model:drawer-session-visibility',
    permission: 'drawer.read',
    justification: 'Drawer state visibility is filtered server-side inside operational read models.',
  },
  {
    category: 'domain',
    surface: 'domain:drawer.close-other',
    permission: 'drawer.close_other',
    justification: 'Closing another user\'s drawer is a conditional capability inside the drawer close workflow.',
  },
  {
    category: 'domain',
    surface: 'domain:sale.price-override',
    permission: 'sale.price_override',
    justification: 'Price override is a conditional capability inside sale posting when price or discount differs from list price.',
  },
  {
    category: 'domain',
    surface: 'domain:sale.credit-create',
    permission: 'sale.credit_create',
    justification: 'Customer-credit financing is a conditional capability inside sale posting and has no public credit-sale route in the backend service slice.',
  },
  {
    category: 'domain',
    surface: 'domain:sale.credit-due-date-override',
    permission: 'sale.credit_due_date.override',
    justification: 'Transaction due-date override is a conditional capability inside credit sale posting.',
  },
  { category: 'read-model', surface: 'read-model:sales-return-returnable', permission: 'sales_return.read', justification: 'Returnable-sale and return document read models are server-side domain reads in this backend-only lane.' },
  { category: 'read-model', surface: 'read-model:sales-return-claims', permission: 'sales_return.claim.read', justification: 'Sensitive refund claim review read models require backoffice claim-read authority beyond cashier return context.' },
  { category: 'domain', surface: 'domain:sales_return.create', permission: 'sales_return.create', justification: 'Anchored sales return creation service requires exact creation authority independent of any future route.' },
  { category: 'domain', surface: 'domain:sales_return.refund.cash', permission: 'sales_return.refund.cash', justification: 'Cash refund settlement is a conditional authority inside the return creation workflow.' },
  { category: 'domain', surface: 'domain:sales_return.refund.external', permission: 'sales_return.refund.external', justification: 'External refund claim creation is a conditional authority inside the return creation workflow.' },
  { category: 'domain', surface: 'domain:sales_return.reverse', permission: 'sales_return.reverse', justification: 'Whole-document sales return reversal is a domain workflow with no HTTP activation in this lane.' },
  { category: 'domain', surface: 'domain:sales_return.claim.verify', permission: 'sales_return.claim.verify', justification: 'Refund repayment claim verification is a domain workflow with no HTTP activation in this lane.' },
  {
    category: 'domain',
    surface: 'domain:auth.session.revoke-other',
    permission: 'auth.session.revoke_other',
    justification: 'Session administration service requires this capability when revoking another user\'s session.',
  },
  {
    category: 'domain',
    surface: 'domain:accounting.coa.read',
    permission: 'accounting.coa.read',
    justification: 'Accounting configuration reads are server-side permissioned independent of route shape.',
  },
  {
    category: 'domain',
    surface: 'domain:accounting.coa.manage',
    permission: 'accounting.coa.manage',
    justification: 'COA, posting-rule, and custody mutations are audited privileged accounting configuration writes.',
  },
  {
    category: 'read-model',
    surface: 'read-model:accounting.journal',
    permission: 'accounting.journal.read',
    justification: 'Journal, ledger, and accounting report reads may expose financial and valuation metadata.',
  },
  {
    category: 'domain',
    surface: 'domain:accounting.journal.reverse',
    permission: 'accounting.journal.reverse',
    justification: 'Journal reversal is a conditional accounting mutation enforced in the journal service.',
  },
  {
    category: 'domain',
    surface: 'domain:accounting.journal.correct',
    permission: 'accounting.journal.correct',
    justification: 'Journal correction is a conditional accounting mutation enforced in the journal service.',
  },
  {
    category: 'read-model',
    surface: 'read-model:accounting.company-scope',
    permission: 'accounting.company.read',
    justification: 'Cross-location accounting aggregates require the explicit company read capability.',
  },
  {
    category: 'read-model',
    surface: 'read-model:accounting.reconciliation',
    permission: 'accounting.reconciliation.read',
    justification: 'Reconciliation exceptions may expose valuation, variance, and custody metadata.',
  },
  {
    category: 'domain',
    surface: 'domain:accounting.reconciliation.decide',
    permission: 'accounting.reconciliation.decide',
    justification: 'Drawer variance decisions convert operational variance into financial accounting.',
  },
  {
    category: 'domain',
    surface: 'domain:accounting.cutover.post',
    permission: 'accounting.cutover.post',
    justification: 'Opening balance posting is a privileged cutover mutation.',
  },
  {
    category: 'read-model',
    surface: 'read-model:accounting.cutover',
    permission: 'accounting.cutover.read',
    justification: 'Cutover batch evidence and balances require explicit read capability.',
  },
  {
    category: 'domain',
    surface: 'domain:accounting.settlement.import',
    permission: 'accounting.settlement.import',
    justification: 'Settlement evidence automatically clears custody to bank and is restricted to privileged backoffice actors.',
  },
  {
    category: 'authorization-modifier',
    surface: 'session:remote-restriction',
    permission: 'remote.admin',
    justification: 'Remote-admin is an authorization modifier for non-loopback administrative and sensitive capabilities.',
  },
  {
    category: 'domain',
    surface: 'domain:piutang.reminder.digest-read',
    permission: 'piutang.reminder.view',
    justification: 'Reminder digest service requires exact scoped read capability independent of route shape.',
  },
  {
    category: 'domain',
    surface: 'domain:piutang.reminder.configure',
    permission: 'piutang.reminder.configure',
    justification: 'Reminder configuration mutation requires exact configure capability independent of route shape.',
  },
  {
    category: 'domain',
    surface: 'domain:piutang.reminder.manage-recipients',
    permission: 'piutang.reminder.manage_recipients',
    justification: 'Recipient pairing and revocation require exact recipient administration capability independent of route shape.',
  },
  {
    category: 'domain',
    surface: 'domain:piutang.payment.reverse',
    permission: 'piutang.payment.reverse',
    justification: 'Whole-payment reversal requires the exact reversal capability inside the domain service independent of route shape.',
  },
  {
    category: 'domain',
    surface: 'domain:piutang.opening.import',
    permission: 'piutang.opening.import',
    justification: 'Opening receivable import creates financial subledger facts from cutover evidence; its commit orchestration also enters the separately enforced accounting.cutover.post posting surface and consumes a one-time approval.',
  },
  {
    category: 'domain',
    surface: 'domain:piutang.opening.import.approval-consume',
    permission: 'approval.request',
    justification: 'Opening receivable commit consumes a payload-bound one-time approval inside the atomic posting transaction; this makes the approval.request enforcement surface explicit in the migration composite.',
  },
  {
    category: 'domain',
    surface: 'domain:piutang.followup.create',
    permission: 'piutang.followup.create',
    justification: 'Follow-up facts require exact create capability independent of route shape.',
  },
  {
    category: 'domain',
    surface: 'domain:piutang.reminder.manual-run',
    permission: 'piutang.reminder.configure',
    justification: 'Actor-triggered reminder delivery is a privileged manual operational run and requires the same configure capability inside the domain service.',
  },
  {
    category: 'system-process',
    surface: 'process:piutang.reminder.scheduler-cli',
    permission: null,
    justification: 'The local scheduler CLI runs as the installation system process without a user session; actor-triggered runs still require piutang.reminder.configure.',
  },
  {
    category: 'read-model',
    surface: 'read-model:customer-master',
    permission: 'customer.read',
    justification: 'Customer identity, contact, verification, and credit-summary reads are personal commercial data and require exact authorization.',
  },
  {
    category: 'domain',
    surface: 'domain:customer.write',
    permission: 'customer.write',
    justification: 'Customer master, contact, type, and tier maintenance mutates commercial master data independently of route shape.',
  },
  {
    category: 'domain',
    surface: 'domain:customer.inline-create',
    permission: 'customer.inline_create',
    justification: 'Cashier inline customer creation is deliberately narrower than full master-data administration.',
  },
  {
    category: 'domain',
    surface: 'domain:customer.credit-policy.write',
    permission: 'customer.credit_policy.write',
    justification: 'Credit policy and enforcement matrix mutation changes financial risk controls and requires exact authorization.',
  },
  {
    category: 'domain',
    surface: 'domain:customer.credit-hold.write',
    permission: 'customer.credit_hold.write',
    justification: 'Manual credit hold mutation blocks future credit exposure and requires exact authorization.',
  },
  {
    category: 'domain',
    surface: 'domain:customer.credit-evaluation.create',
    permission: 'customer.credit_evaluation.create',
    justification: 'Projected credit evaluation writes immutable risk evidence and must stay explicitly authorized.',
  },
  {
    category: 'domain',
    surface: 'domain:customer.merge.write',
    permission: 'customer.merge.write',
    justification: 'Manual merge is destructive identity resolution even when conservative and requires exact authorization.',
  },
  {
    category: 'domain',
    surface: 'domain:backup.create',
    permission: 'backup.create',
    justification: 'Local backup creation is a sensitive domain capability independent of route shape.',
  },
  {
    category: 'domain',
    surface: 'domain:backup.verify',
    permission: 'backup.verify',
    justification: 'Backup verification writes immutable evidence and must stay explicitly authorized.',
  },
  {
    category: 'domain',
    surface: 'domain:backup.copy',
    permission: 'backup.copy',
    justification: 'Copy replication is a sensitive lifecycle operation even when confined to local working media.',
  },
  {
    category: 'domain',
    surface: 'domain:backup.drill',
    permission: 'backup.drill',
    justification: 'Restore-file drill opens backup bytes on scratch media and must stay explicitly authorized.',
  },
  {
    category: 'domain',
    surface: 'domain:backup.restore-prepare',
    permission: 'backup.restore',
    justification: 'Restore incarnation preparation is owner-controlled even though production activation is not implemented.',
  },
  {
    category: 'domain',
    surface: 'domain:backup.retire',
    permission: 'backup.retire',
    justification: 'Backup package retirement destroys lifecycle media after evidence commit and requires exact owner-controlled authorization.',
  },
  {
    category: 'read-model',
    surface: 'read-model:backup-inventory',
    permission: 'backup.read',
    justification: 'Backup inventory metadata can expose storage paths and recovery posture and requires exact authorization.',
  },
  {
    category: 'system-process',
    surface: 'process:backup.scheduler',
    permission: null,
    justification: 'Fixed non-login service:backup.scheduler principal; the implemented backup capability matrix currently permits only automatic creation. Approved encrypted package copy writes remain reserved until copy orchestration exists.',
  },
  {
    category: 'system-process',
    surface: 'process:backup.verifier',
    permission: null,
    justification: 'Fixed non-login service:backup.verifier principal; the backup capability matrix permits only metadata reads, verification evidence, and drill evidence.',
  },
  {
    category: 'system-process',
    surface: 'process:fraud.scanner',
    permission: null,
    justification: 'Background anti-fraud scanner runs as fixed system:fraud-detector principal and writes only fraud scan/checkpoint/finding rows plus scanner audit events.',
  },
  {
    category: 'system-process',
    surface: 'process:startup-migration-seed',
    permission: null,
    justification: 'Startup migration/seed is a local system process and does not mutate business documents on behalf of a user.',
  },
  {
    category: 'development-harness',
    surface: 'scripts/posting-gate.ts',
    permission: null,
    justification: 'Development/verification harness confined to artifacts/posting-gate.db; hard-coded legacy actors are fixtures rather than production authority.',
  },
  {
    category: 'public-local-break-glass',
    surface: 'scripts/recover-owner.ts',
    permission: null,
    justification: 'Sole future public-local break-glass recovery command: interactive TTY on the physical machine only, no static credential, forensic audit required.',
  },
]);

const PERMISSION_DEFINITION_MAP = new Map(PERMISSION_DEFINITIONS.map((definition) => [definition.key, definition]));

export function getPermissionDefinition(key: string): PermissionDefinition | undefined {
  return PERMISSION_DEFINITION_MAP.get(key);
}

const ROUTE_METHODS = ['GET', 'POST', 'PATCH', 'DELETE'] as const;
const CANONICAL_APPROVAL_DECISION_METHOD = 'POST';
const CANONICAL_APPROVAL_DECISION_PATH = '/api/approvals/:id/decision';
const APPROVAL_DECISION_PREFIX = 'approval.decide.';
const PERMISSIONED_SURFACE_CATEGORIES = ['read-model', 'domain', 'authorization-modifier'] as const;
const NON_PERMISSIONED_SURFACE_CATEGORIES = ['system-process', 'development-harness', 'public-local-break-glass'] as const;

interface RegistryValidationInput {
  keys?: readonly string[];
  routes?: readonly RoutePermission[];
  publicRoutes?: readonly PublicRoute[];
  surfaces?: readonly InternalSurfacePermission[];
}

function assertValidKeyShape(key: unknown): asserts key is string {
  if (typeof key !== 'string' || key.trim().length === 0) throw new Error('invalid permission key: key must be a non-empty string');
  if (key !== key.trim()) throw new Error(`invalid permission key: ${key}`);
}

function assertValidRouteShape(method: unknown, path: unknown, label: string): void {
  if (typeof method !== 'string' || !(ROUTE_METHODS as readonly string[]).includes(method)) {
    throw new Error(`invalid ${label} method: ${String(method)}`);
  }
  if (typeof path !== 'string' || !path.startsWith('/')) throw new Error(`invalid ${label} path for ${String(method)}: ${String(path)}`);
}

function isCanonicalApprovalDecisionRoute(route: RoutePermission): boolean {
  return route.method === CANONICAL_APPROVAL_DECISION_METHOD && route.path === CANONICAL_APPROVAL_DECISION_PATH;
}

export function validatePermissionRegistry(input?: RegistryValidationInput): void {
  const keys = input?.keys ?? PERMISSION_KEYS;
  const routes = input?.routes ?? ALL_ROUTE_PERMISSIONS;
  const publicRoutes = input?.publicRoutes ?? PUBLIC_ROUTES;
  const surfaces = input?.surfaces ?? INTERNAL_SURFACE_PERMISSIONS;
  const seenKeys = new Set<string>();
  if (keys.length === 0) throw new Error('permission registry must contain at least one permission key');

  for (const key of keys) {
    assertValidKeyShape(key);
    if (seenKeys.has(key)) throw new Error(`duplicate permission key: ${key}`);
    seenKeys.add(key);
  }

  const seenRoutes = new Set<string>();
  const coveredKeys = new Set<string>();
  let hasCanonicalDynamicDecisionRoute = false;
  for (const route of routes) {
    assertValidRouteShape(route.method, route.path, 'route');
    if (typeof route.permission !== 'string' || route.permission.trim().length === 0) {
      throw new Error(`route missing permission: ${route.method} ${route.path}`);
    }
    if (route.dynamicByActionType !== undefined && typeof route.dynamicByActionType !== 'boolean') {
      throw new Error(`invalid dynamic approval metadata type: ${route.method} ${route.path}`);
    }

    const canonicalDecisionRoute = isCanonicalApprovalDecisionRoute(route);
    if (route.dynamicByActionType === true) {
      if (!canonicalDecisionRoute) {
        throw new Error(`dynamic approval decision metadata is only valid on canonical POST ${CANONICAL_APPROVAL_DECISION_PATH}: ${route.method} ${route.path}`);
      }
      if (
        !route.permission.startsWith(APPROVAL_DECISION_PREFIX)
        || route.permission.length === APPROVAL_DECISION_PREFIX.length
        || route.permission.includes('*')
      ) {
        throw new Error(`dynamic approval decision route must use a concrete registered approval.decide.* permission, not a wildcard or empty action: ${route.permission}`);
      }
    }
    if (canonicalDecisionRoute && route.dynamicByActionType !== true) {
      throw new Error(`canonical dynamic approval decision route must carry dynamicByActionType: true: ${route.method} ${route.path}`);
    }
    if (!seenKeys.has(route.permission)) throw new Error(`unknown permission: ${route.permission}`);

    const routeKey = `${route.method} ${route.path}`;
    if (seenRoutes.has(routeKey)) throw new Error(`duplicate route: ${routeKey}`);
    seenRoutes.add(routeKey);

    if (canonicalDecisionRoute) {
      hasCanonicalDynamicDecisionRoute = true;
      coveredKeys.add(route.permission);
    } else if (!route.permission.startsWith(APPROVAL_DECISION_PREFIX)) {
      coveredKeys.add(route.permission);
    }
  }

  if (hasCanonicalDynamicDecisionRoute) {
    for (const key of keys) {
      if (key.startsWith(APPROVAL_DECISION_PREFIX)) coveredKeys.add(key);
    }
  }

  const seenPublicRoutes = new Set<string>();
  for (const route of publicRoutes) {
    assertValidRouteShape(route.method, route.path, 'public route');
    const routeKey = `${route.method} ${route.path}`;
    if (seenPublicRoutes.has(routeKey)) throw new Error(`duplicate public route: ${routeKey}`);
    seenPublicRoutes.add(routeKey);
    if (seenRoutes.has(routeKey)) throw new Error(`public route overlaps protected route: ${routeKey}`);
  }

  const seenInternalSurfaces = new Set<string>();
  for (const surface of surfaces) {
    if (typeof surface.surface !== 'string' || surface.surface.trim().length === 0) {
      throw new Error('internal surface name must be a non-empty string');
    }
    if (seenInternalSurfaces.has(surface.surface)) throw new Error(`duplicate internal surface: ${surface.surface}`);
    seenInternalSurfaces.add(surface.surface);
    if (typeof surface.justification !== 'string' || surface.justification.trim().length === 0) {
      throw new Error(`internal surface justification must be non-empty: ${surface.surface}`);
    }

    if ((PERMISSIONED_SURFACE_CATEGORIES as readonly string[]).includes(surface.category)) {
      if (typeof surface.permission !== 'string' || surface.permission.trim().length === 0) {
        throw new Error(`permissioned internal surface must use a non-null permission key: ${surface.surface}`);
      }
      if (!seenKeys.has(surface.permission)) throw new Error(`unknown internal surface permission: ${surface.permission}`);
      if (!surface.permission.startsWith(APPROVAL_DECISION_PREFIX)) coveredKeys.add(surface.permission);
    } else if ((NON_PERMISSIONED_SURFACE_CATEGORIES as readonly string[]).includes(surface.category)) {
      if (surface.permission !== null) throw new Error(`non-permissioned internal surface must use null permission: ${surface.surface}`);
    } else {
      throw new Error(`unknown internal surface category: ${String(surface.category)}`);
    }
  }

  for (const key of keys) {
    const definition = PERMISSION_DEFINITION_MAP.get(key);
    if (definition?.status === 'reserved-future') continue;
    if (!coveredKeys.has(key)) {
      if (key.startsWith(APPROVAL_DECISION_PREFIX)) {
        throw new Error(`missing dynamic approval coverage for permission key: ${key}`);
      }
      throw new Error(`orphan permission key: ${key}`);
    }
  }
}
