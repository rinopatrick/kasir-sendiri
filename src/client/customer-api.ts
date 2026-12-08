import { apiGet, apiPatch, apiPost } from './api.ts';

export interface CustomerType {
  id: string;
  key: string;
  name: string;
  description: string | null;
  active: boolean;
  sortOrder: number;
  system: boolean;
}

export interface CustomerTier {
  id: string;
  code: string;
  name: string;
  description: string | null;
  active: boolean;
  sortOrder: number;
  isDefault: boolean;
  system: boolean;
}

export interface CustomerMaster {
  id: string;
  code: string;
  displayName: string;
  legalName: string | null;
  typeKey: string;
  typeName?: string;
  tierCode: string | null;
  tierName?: string | null;
  status: 'active' | 'inactive' | 'archived' | 'merged';
  verificationStatus: 'unverified' | 'verified';
  phone: string | null;
  email: string | null;
}

export interface CustomerListItem extends CustomerMaster {
  creditEnabled: boolean;
  holdActive: boolean;
}

export interface CustomerContact {
  id: string;
  customerId: string;
  name: string;
  roleTitle: string | null;
  phone: string | null;
  email: string | null;
  isPrimary: boolean;
  active: boolean;
  notes: string | null;
}

export interface CustomerDuplicateWarning {
  customerId: string;
  code: string;
  displayName: string;
  reasons: string[];
}

export interface CustomerCreditPolicyView {
  creditEnabled: boolean;
  defaultDueDays: number | null;
  creditNotes: string | null;
  holdActive: boolean;
  holdReason: string | null;
  holdValidUntil: string | null;
  dimensions?: unknown;
  holdMode?: unknown;
  version?: number;
}

export interface CustomerWriteResult extends CustomerMaster {
  address: string | null;
  city: string | null;
  region: string | null;
  notes: string | null;
  source: string;
  externalReference: string | null;
  creditPolicy: CustomerCreditPolicyView;
  createdAt: unknown;
  updatedAt: unknown;
  duplicateWarnings?: CustomerDuplicateWarning[];
}

export interface CustomerManualHoldEvent {
  id: string;
  eventType: string;
  mode: string;
  activeBefore: boolean;
  activeAfter: boolean;
  reasonBefore: string | null;
  reasonAfter: string | null;
  validUntilBefore: string | null;
  validUntilAfter: string | null;
  actorUserId: string;
  actorSessionId: string | null;
  actorDeviceId: string | null;
  actorLocationId: number | null;
  occurredAt: string;
}

export interface CustomerAdminSummary extends CustomerWriteResult {
  contacts: CustomerContact[];
  effectivePolicy: Record<string, unknown>;
  duplicateWarnings: CustomerDuplicateWarning[];
  exposure: {
    status: 'exact' | 'unavailable';
    outstandingAmountMinor: string | null;
    openDocumentCount: number | null;
    maxOverdueDays: number | null;
    asOfBusinessDate: string | null;
    source: 'receivables-open-items' | 'unavailable';
    reason: string | null;
  };
  holdMetadata: {
    setByUserId: string | null;
    setAt: string | null;
    updatedByUserId: string | null;
    updatedAt: string | null;
  };
  manualHoldEvents: CustomerManualHoldEvent[];
  redaction: {
    customerNotes: boolean;
    contactNotes: boolean;
    creditNotes: boolean;
    holdReason: boolean;
    manualHoldEventReasons: boolean;
  };
}

export interface CustomerFilters {
  q?: string;
  tier?: string;
  status?: 'active' | 'inactive' | 'archived' | 'merged';
  hold?: 'active' | 'inactive';
  credit?: 'enabled' | 'disabled';
  verification?: 'unverified' | 'verified';
}

function suffix(filters: CustomerFilters): string {
  const query = new URLSearchParams();
  for (const key of ['q', 'tier', 'status', 'hold', 'credit', 'verification'] as const) {
    const value = filters[key];
    if (value !== undefined && value !== '') query.set(key, value);
  }
  const text = query.toString();
  return text === '' ? '' : `?${text}`;
}

export function fetchCustomers(filters: CustomerFilters): Promise<CustomerListItem[]> {
  return apiGet<CustomerListItem[]>(`/api/customers${suffix(filters)}`);
}
export function fetchCustomerTypes(): Promise<CustomerType[]> { return apiGet<CustomerType[]>('/api/customer-types'); }
export function fetchCustomerTiers(): Promise<CustomerTier[]> { return apiGet<CustomerTier[]>('/api/customer-tiers'); }
export function fetchCustomerAdminSummary(customerId: string): Promise<CustomerAdminSummary> {
  return apiGet<CustomerAdminSummary>(`/api/customers/${encodeURIComponent(customerId)}/admin-summary`);
}
export function createCustomer(input: Record<string, unknown>, csrfToken: string): Promise<CustomerWriteResult> {
  return apiPost<CustomerWriteResult>('/api/customers', input, { csrfToken });
}
export function updateCustomer(customerId: string, input: Record<string, unknown>, csrfToken: string): Promise<CustomerWriteResult> {
  return apiPatch<CustomerWriteResult>(`/api/customers/${encodeURIComponent(customerId)}`, input, { csrfToken });
}
export function saveCustomerContact(customerId: string, input: Record<string, unknown>, csrfToken: string): Promise<CustomerContact> {
  return apiPost<CustomerContact>(`/api/customers/${encodeURIComponent(customerId)}/contacts`, input, { csrfToken });
}
export function createCustomerType(input: Record<string, unknown>, csrfToken: string): Promise<CustomerType> {
  return apiPost<CustomerType>('/api/customer-types', input, { csrfToken });
}
export function updateCustomerType(typeId: string, input: Record<string, unknown>, csrfToken: string): Promise<CustomerType> {
  return apiPatch<CustomerType>(`/api/customer-types/${encodeURIComponent(typeId)}`, input, { csrfToken });
}
export function saveCustomerTier(input: Record<string, unknown>, csrfToken: string): Promise<unknown> {
  return apiPost<unknown>('/api/customer-tiers', input, { csrfToken });
}
