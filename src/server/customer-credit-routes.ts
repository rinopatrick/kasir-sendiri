import type { DatabaseSync } from 'node:sqlite';
import { CUSTOMER_CREDIT_MONEY_CONTRACT } from '../customer-credit/money.ts';
import { getCustomerAdminSummary, type CustomerExposureProvider } from '../customer-credit/read-models.ts';
import { commitCustomerMerge, previewCustomerMerge } from '../customer-credit/merge.ts';
import { createCustomer, evaluateCustomerCredit, getCustomerDetail, getEffectiveCreditPolicy, getGlobalCreditPolicy, listCustomerTiers, listCustomerTypes, listCustomers, saveContactPerson, saveCustomerTier, saveCustomerType, updateCustomerType, ManualHoldApprovalRequiredError, setManualHold, updateCreditPolicy, updateCustomer, updateGlobalCreditPolicy, updateTierCreditPolicy } from '../customer-credit/service.ts';
import { openReceivablesForPolicy } from '../receivables/exposure.ts';
import { getCustomerReceivableExposure } from '../receivables/read-models.ts';
import { ApiError, type RouteContext, type RouteDefinition } from './router.ts';

function actor(context: RouteContext) {
  if (context.actor === null) throw new ApiError(401, 'unauthenticated', 'authentication required');
  return context.actor;
}
function body(context: RouteContext): Record<string, unknown> {
  if (typeof context.body !== 'object' || context.body === null || Array.isArray(context.body)) throw new ApiError(400, 'validation', 'request body must be object');
  return context.body as Record<string, unknown>;
}
function query(context: RouteContext): Record<string, unknown> {
  const url = new URL(context.request.url ?? '/', 'http://localhost');
  return Object.fromEntries(url.searchParams.entries());
}
function handle<T>(work: () => T): T {
  try { return work(); } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof ManualHoldApprovalRequiredError) {
      throw new ApiError(409, 'approval_required', 'approval required', {
        approvalRequest: { actionType: 'customer.credit_hold.write', reason: error.approvalPayload.reason, payload: error.approvalPayload },
      });
    }
    if (error instanceof Error) {
      if (error.message === 'manual hold policy denied') throw new ApiError(403, 'policy_denied', 'manual hold policy denied');
      if (error.message === 'approval payload mismatch') throw new ApiError(409, 'approval_payload_mismatch', 'approval payload mismatch');
      if (error.message.startsWith('approval') || error.message.includes('approval ')) throw new ApiError(409, 'approval_invalid', error.message);
      if (error.message === 'access denied') throw new ApiError(403, 'forbidden', 'access denied');
      if (error.message === 'customer not found') throw new ApiError(404, 'not_found', 'customer not found');
      if (/unique|already exists|terminal|conflict/i.test(error.message)) throw new ApiError(409, 'conflict', 'resource conflict');
      throw new ApiError(400, 'validation', error.message.length <= 160 && !/sqlite|constraint failed/i.test(error.message) ? error.message : 'invalid request');
    }
    throw new ApiError(400, 'validation', 'invalid request');
  }
}
function route(method: RouteDefinition['method'], path: string, permission: string, csrf: boolean, handler: RouteDefinition['handler'], inlineAlternative = false): RouteDefinition {
  return { method, path, permission, alternativePermissions: inlineAlternative ? ['customer.write'] : undefined, auth: 'required', csrf, handler };
}
export function receivablesCustomerExposureProvider(db: DatabaseSync): CustomerExposureProvider {
  return Object.freeze({
    readModel(customerId: string) {
      const asOfBusinessDate = new Date().toISOString().slice(0, 10);
      const exposure = getCustomerReceivableExposure(db, customerId, asOfBusinessDate);
      return Object.freeze({
        status: 'exact' as const,
        outstandingAmountMinor: exposure.outstandingAmountMinor,
        openDocumentCount: exposure.openDocumentCount,
        maxOverdueDays: exposure.maxOverdueDays,
        asOfBusinessDate,
        source: 'receivables-open-items' as const,
        reason: null,
      });
    },
    openDocuments(customerId: string) {
      return openReceivablesForPolicy(db, customerId);
    },
  });
}

export function customerCreditRoutes(exposureProvider?: CustomerExposureProvider): RouteDefinition[] {
  return [
    route('GET', '/api/customers', 'customer.read', false, (c) => handle(() => listCustomers(c.db, actor(c), query(c)))),
    route('POST', '/api/customers', 'customer.write', true, (c) => handle(() => createCustomer(c.db, actor(c), body(c)))),
    route('POST', '/api/customers/inline', 'customer.inline_create', true, (c) => handle(() => createCustomer(c.db, actor(c), { ...body(c), inline: true })), true),
    route('GET', '/api/customers/:id', 'customer.read', false, (c) => handle(() => getCustomerDetail(c.db, actor(c), c.params.id!))),
    route('GET', '/api/customers/:id/effective-policy', 'customer.read', false, (c) => handle(() => getEffectiveCreditPolicy(c.db, actor(c), c.params.id!))),
    route('GET', '/api/customers/:id/admin-summary', 'customer.read', false, (c) => handle(() => getCustomerAdminSummary(c.db, actor(c), c.params.id!, exposureProvider))),
    route('PATCH', '/api/customers/:id', 'customer.write', true, (c) => handle(() => updateCustomer(c.db, actor(c), c.params.id!, body(c)))),
    route('POST', '/api/customers/:id/contacts', 'customer.write', true, (c) => handle(() => saveContactPerson(c.db, actor(c), c.params.id!, body(c)))),
    route('PATCH', '/api/customers/:id/credit-policy', 'customer.credit_policy.write', true, (c) => handle(() => updateCreditPolicy(c.db, actor(c), c.params.id!, body(c)))),
    route('POST', '/api/customers/:id/hold', 'customer.credit_hold.write', true, (c) => handle(() => setManualHold(c.db, actor(c), c.params.id!, body(c)))),
    route('POST', '/api/customers/:id/credit-evaluation', 'customer.credit_evaluation.create', true, (c) => handle(() => {
      const input = body(c);
      if ('openDocuments' in input) throw new ApiError(400, 'validation', 'openDocuments must be supplied by server-side exposure adapter');
      return evaluateCustomerCredit(c.db, actor(c), c.params.id!, input as never, exposureProvider === undefined ? undefined : () => exposureProvider.openDocuments(c.params.id!));
    })),
    route('GET', '/api/customer-credit-money-contract', 'customer.read', false, () => CUSTOMER_CREDIT_MONEY_CONTRACT),
    route('GET', '/api/customer-credit-global-policy', 'customer.read', false, (c) => handle(() => getGlobalCreditPolicy(c.db, actor(c)))),
    route('PATCH', '/api/customer-credit-global-policy', 'customer.credit_global_policy.write', true, (c) => handle(() => updateGlobalCreditPolicy(c.db, actor(c), body(c)))),
    route('GET', '/api/customer-tiers', 'customer.read', false, (c) => handle(() => listCustomerTiers(c.db, actor(c)))),
    route('GET', '/api/customer-types', 'customer.read', false, (c) => handle(() => listCustomerTypes(c.db, actor(c)))),
    route('POST', '/api/customer-types', 'customer.write', true, (c) => handle(() => saveCustomerType(c.db, actor(c), body(c)))),
    route('PATCH', '/api/customer-types/:id', 'customer.write', true, (c) => handle(() => updateCustomerType(c.db, actor(c), c.params.id!, body(c)))),
    route('POST', '/api/customer-tiers', 'customer.write', true, (c) => handle(() => saveCustomerTier(c.db, actor(c), body(c)))),
    route('PATCH', '/api/customer-tiers/:id/credit-policy', 'customer.credit_policy.write', true, (c) => handle(() => updateTierCreditPolicy(c.db, actor(c), c.params.id!, body(c)))),
    route('POST', '/api/customer-merges/preview', 'customer.merge.write', true, (c) => handle(() => previewCustomerMerge(c.db, actor(c), body(c)))),
    route('POST', '/api/customer-merges', 'customer.merge.write', true, (c) => handle(() => commitCustomerMerge(c.db, actor(c), body(c)))),
  ];
}
