import { CUSTOMER_CREDIT_MONEY_CONTRACT } from '../customer-credit/money.ts';
import { getCustomerAdminSummary } from '../customer-credit/read-models.ts';
import { commitCustomerMerge, previewCustomerMerge } from '../customer-credit/merge.ts';
import { createCustomer, evaluateCustomerCredit, getCustomerDetail, getEffectiveCreditPolicy, getGlobalCreditPolicy, listCustomerTiers, listCustomerTypes, listCustomers, saveContactPerson, saveCustomerTier, saveCustomerType, updateCustomerType, setManualHold, updateCreditPolicy, updateCustomer, updateGlobalCreditPolicy, updateTierCreditPolicy } from '../customer-credit/service.ts';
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
    if (error instanceof Error) {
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
export function customerCreditRoutes(): RouteDefinition[] {
  return [
    route('GET', '/api/customers', 'customer.read', false, (c) => handle(() => listCustomers(c.db, actor(c), query(c)))),
    route('POST', '/api/customers', 'customer.write', true, (c) => handle(() => createCustomer(c.db, actor(c), body(c)))),
    route('POST', '/api/customers/inline', 'customer.inline_create', true, (c) => handle(() => createCustomer(c.db, actor(c), { ...body(c), inline: true })), true),
    route('GET', '/api/customers/:id', 'customer.read', false, (c) => handle(() => getCustomerDetail(c.db, actor(c), c.params.id!))),
    route('GET', '/api/customers/:id/effective-policy', 'customer.read', false, (c) => handle(() => getEffectiveCreditPolicy(c.db, actor(c), c.params.id!))),
    route('GET', '/api/customers/:id/admin-summary', 'customer.read', false, (c) => handle(() => getCustomerAdminSummary(c.db, actor(c), c.params.id!))),
    route('PATCH', '/api/customers/:id', 'customer.write', true, (c) => handle(() => updateCustomer(c.db, actor(c), c.params.id!, body(c)))),
    route('POST', '/api/customers/:id/contacts', 'customer.write', true, (c) => handle(() => saveContactPerson(c.db, actor(c), c.params.id!, body(c)))),
    route('PATCH', '/api/customers/:id/credit-policy', 'customer.credit_policy.write', true, (c) => handle(() => updateCreditPolicy(c.db, actor(c), c.params.id!, body(c)))),
    route('POST', '/api/customers/:id/hold', 'customer.credit_hold.write', true, (c) => handle(() => setManualHold(c.db, actor(c), c.params.id!, body(c)))),
    route('POST', '/api/customers/:id/credit-evaluation', 'customer.credit_evaluation.create', true, (c) => handle(() => evaluateCustomerCredit(c.db, actor(c), c.params.id!, body(c) as never))),
    route('GET', '/api/customer-credit-money-contract', 'customer.read', false, () => CUSTOMER_CREDIT_MONEY_CONTRACT),
    route('GET', '/api/customer-credit-global-policy', 'customer.read', false, (c) => handle(() => getGlobalCreditPolicy(c.db, actor(c)))),
    route('PATCH', '/api/customer-credit-global-policy', 'customer.credit_policy.write', true, (c) => handle(() => updateGlobalCreditPolicy(c.db, actor(c), body(c)))),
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
