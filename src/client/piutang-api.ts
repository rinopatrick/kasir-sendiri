import { apiGet, apiPatch, apiPost } from './api.ts';
import type { FollowupDraft, ReminderConfig, ReminderDigest, ReminderRecipient, ReminderRunResult } from './screens/piutang-model.ts';

export interface PiutangOpenItem {
  invoiceId: string;
  documentNo: string;
  customerId: string;
  customerName: string;
  documentDate: string;
  dueDate: string;
  originalAmountMinor: string | null;
  originalAmountUnknown: boolean;
  initialOutstandingMinor: string;
  outstandingAmountMinor: string;
  daysOverdue: number;
  originLocationId: number;
  sourceType: 'sale' | 'opening_balance';
  status: 'cancelled' | 'paid' | 'partial' | 'open';
  lastPaymentDate: string | null;
  manualHold: { active: boolean; validUntil: string | null };
}

export interface PiutangOpenItemsPage {
  items: PiutangOpenItem[];
  nextCursor: string | null;
  asOfDate: string;
}

export interface PiutangDocumentAllocation {
  id: string;
  lineNo: number;
  receivableId: string;
  paymentDocumentId: string;
  paymentNo: string;
  paymentDocumentKind: 'payment' | 'reversal';
  allocationType: string;
  amountMinor: string;
  originLocationId: number;
  journalLineNo: number | null;
  receivedAt: string;
  createdAt: string;
}

export interface PiutangDocumentCancellation {
  id: string;
  sourceReversalType: string;
  sourceReversalId: string;
  cancelledAmountMinor: string;
  reason: string;
  approvalId: string | null;
  journalId: string;
  actorUserId: string;
  actorDeviceId: string;
  createdAt: string;
}

export interface PiutangDocumentDetail extends Omit<PiutangOpenItem, 'manualHold'> {
  saleRef: string | null;
  openingBalanceBatchId: string | null;
  openingBalanceLineNo: number | null;
  journalId: string;
  actor: { userId: string; sessionId: string | null; deviceId: string; locationId: number | null };
  dueDateSource: string;
  approvalId: string | null;
  policySnapshot: unknown;
  policySnapshotHash: string | null;
  allocations: readonly PiutangDocumentAllocation[];
  cancellation: PiutangDocumentCancellation | null;
}

export function fetchPiutangOpenItems(input: { originLocationId: number; limit: number; cursor?: string | null }): Promise<PiutangOpenItemsPage> {
  const query = new URLSearchParams({ originLocationId: String(input.originLocationId), limit: String(input.limit) });
  if (input.cursor !== undefined && input.cursor !== null) query.set('cursor', input.cursor);
  return apiGet<PiutangOpenItemsPage>(`/api/piutang/open-items?${query.toString()}`);
}

export function fetchPiutangDocument(invoiceId: string): Promise<PiutangDocumentDetail> {
  return apiGet<PiutangDocumentDetail>(`/api/piutang/documents/${encodeURIComponent(invoiceId)}`);
}

export function fetchReminderDigest(locationId: number): Promise<ReminderDigest> {
  return apiGet<ReminderDigest>(`/api/piutang/reminders/digest?locationId=${encodeURIComponent(String(locationId))}`);
}

export function fetchReminderConfig(): Promise<ReminderConfig> {
  return apiGet<ReminderConfig>('/api/piutang/reminders/config');
}

export function updateReminderConfig(input: ReminderConfig, csrfToken: string): Promise<ReminderConfig> {
  return apiPatch<ReminderConfig>('/api/piutang/reminders/config', input, { csrfToken });
}

export function fetchReminderRecipients(): Promise<ReminderRecipient[]> {
  return apiGet<ReminderRecipient[]>('/api/piutang/reminders/recipients');
}

export function postRecipient(input: {
  displayName: string;
  channel: 'telegram';
  privacyMode: 'inherit' | 'ringkas' | 'detail';
  scopeMode: 'all' | 'selected';
  locationIds: number[];
  telegramChatId?: string | null;
  telegramUsername?: string | null;
}, csrfToken: string): Promise<ReminderRecipient> {
  return apiPost<ReminderRecipient>('/api/piutang/reminders/recipients', input, { csrfToken });
}

export function postRecipientRevoke(recipientId: string, csrfToken: string): Promise<ReminderRecipient> {
  return apiPost<ReminderRecipient>(`/api/piutang/reminders/recipients/${encodeURIComponent(recipientId)}/revoke`, {}, { csrfToken });
}

export function postReminderRun(csrfToken: string): Promise<ReminderRunResult> {
  return apiPost<ReminderRunResult>('/api/piutang/reminders/run', {}, { csrfToken });
}

export function postSnooze(input: {
  targetType: 'invoice' | 'customer';
  targetId: string;
  locationId: number;
  snoozedUntil: string;
  reason: string;
}, csrfToken: string): Promise<{ id: string }> {
  return apiPost<{ id: string }>('/api/piutang/reminders/snoozes', input, { csrfToken });
}

export function postFollowUp(input: Omit<FollowupDraft, 'promiseDate' | 'note'> & {
  locationId: number;
  promiseDate?: string;
  note?: string;
}, csrfToken: string): Promise<{ id: string }> {
  return apiPost<{ id: string }>('/api/piutang/followups', input, { csrfToken });
}
