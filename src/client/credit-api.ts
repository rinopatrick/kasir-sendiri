import { apiGet, apiPost } from './api.ts';
import type { ApprovalRecord, CustomerCreditEvaluation, CustomerListRow, CustomerReceivableExposure, EffectiveCreditPolicy } from './types.ts';

export function fetchCustomers(query = ''): Promise<CustomerListRow[]> {
  const suffix = query.trim() === '' ? '' : `?q=${encodeURIComponent(query.trim())}`;
  return apiGet<CustomerListRow[]>(`/api/customers${suffix}`);
}

export function fetchEffectiveCreditPolicy(customerId: string): Promise<EffectiveCreditPolicy> {
  return apiGet<EffectiveCreditPolicy>(`/api/customers/${encodeURIComponent(customerId)}/effective-policy`);
}

export function postCreditEvaluation(customerId: string, input: {
  proposedFinancedAmountMinor: string;
  transactionDate: string;
  dueDate: string;
  sourceDocumentHash: string;
  openDocuments: Array<{ documentId: string; dueDate: string; outstandingAmountMinor: string }>;
}, csrfToken: string): Promise<CustomerCreditEvaluation> {
  return apiPost<CustomerCreditEvaluation>(`/api/customers/${encodeURIComponent(customerId)}/credit-evaluation`, input, { csrfToken });
}

export function fetchCustomerReceivableExposure(customerId: string): Promise<CustomerReceivableExposure> {
  return apiGet<CustomerReceivableExposure>(`/api/piutang/customers/${encodeURIComponent(customerId)}/exposure`);
}

export function postApprovalRequest(input: {
  actionType: 'sale.credit_create';
  reason: string;
  payload: Record<string, unknown>;
}, csrfToken: string): Promise<{ approval: ApprovalRecord }> {
  return apiPost<{ approval: ApprovalRecord }>('/api/approvals', input, { csrfToken });
}
