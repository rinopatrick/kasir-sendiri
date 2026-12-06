import { workingLocationId } from '../locations.ts';
import type { AuthMe, LocationRow } from '../types.ts';

export type ReminderBucketKey = 'h7' | 'h1' | 'due_today' | 'overdue';
export type ReminderPrivacyMode = 'ringkas' | 'detail';

export interface ReminderDigestItem {
  invoiceId: string;
  customerId: string;
  customerName: string;
  locationId: number;
  documentDate: string;
  dueDate: string;
  originalAmount: number;
  outstandingAmount: number;
  status: string;
  bucket: ReminderBucketKey;
  daysUntilDue: number;
  daysOverdue: number;
}

export interface ReminderDigest {
  sourceStatus: 'available' | 'unavailable';
  businessDate: string;
  generatedAt: string;
  timezone: string;
  buckets: Record<ReminderBucketKey, { count: number; amount: number }>;
  totalCount: number;
  totalAmount: number;
  items: ReminderDigestItem[];
  priorityCustomers: Array<{
    customerId: string;
    customerName: string;
    documentCount: number;
    amount: number;
    oldestOverdueDays: number;
  }>;
}

export interface ReminderConfig {
  timezone: string;
  sendTime: string;
  h7Enabled: boolean;
  h1Enabled: boolean;
  dueTodayEnabled: boolean;
  overdueEnabled: boolean;
  privacyMode: ReminderPrivacyMode;
}

export interface ReminderRecipient {
  id: string;
  userId: string | null;
  channel: 'in_app' | 'telegram';
  displayName: string;
  privacyMode: 'inherit' | ReminderPrivacyMode;
  scopeMode: 'all' | 'selected';
  status: 'active' | 'revoked';
  telegramChatId: string | null;
  telegramUsername: string | null;
  locationIds: number[];
}

export interface ReminderRunResult {
  businessDate: string;
  status: 'success' | 'failed' | 'no_source' | 'skipped';
  documentsCount: number;
  candidatesCount: number;
  deliveriesCreated: number;
  sentCount: number;
  error: string | null;
  runId: string;
}

export interface FollowupDraft {
  invoiceId: string;
  outcome: 'contacted' | 'promise_to_pay' | 'invoice_requested' | 'dispute' | 'no_response' | 'other';
  promiseDate: string;
  note: string;
}

export function reminderCapabilities(me: AuthMe): {
  canView: boolean;
  canConfigure: boolean;
  canManageRecipients: boolean;
  canFollowUp: boolean;
} {
  return {
    canView: me.permissions.includes('piutang.reminder.view'),
    canConfigure: me.permissions.includes('piutang.reminder.configure'),
    canManageRecipients: me.permissions.includes('piutang.reminder.manage_recipients'),
    canFollowUp: me.permissions.includes('piutang.followup.create'),
  };
}

export function reminderLocationId(
  preferred: number | null,
  session: { locationId: number | null },
  locations: readonly LocationRow[],
  accessibleLocationIds: readonly number[],
): number | null {
  return workingLocationId(preferred, session, locations, accessibleLocationIds);
}

export function reminderDigestState(digest: ReminderDigest): 'source-unavailable' | 'empty' | 'data' {
  if (digest.sourceStatus === 'unavailable') return 'source-unavailable';
  if (digest.totalCount === 0) return 'empty';
  return 'data';
}

export function bucketSummaryRows(digest: ReminderDigest): Array<{ key: ReminderBucketKey; label: string; count: number; amount: number }> {
  return [
    { key: 'h7', label: 'H-7', count: digest.buckets.h7.count, amount: digest.buckets.h7.amount },
    { key: 'h1', label: 'H-1', count: digest.buckets.h1.count, amount: digest.buckets.h1.amount },
    { key: 'due_today', label: 'Jatuh tempo hari ini', count: digest.buckets.due_today.count, amount: digest.buckets.due_today.amount },
    { key: 'overdue', label: 'Overdue', count: digest.buckets.overdue.count, amount: digest.buckets.overdue.amount },
  ];
}

export function followupDraftError(draft: FollowupDraft): string | null {
  if (draft.invoiceId.trim() === '') return 'Pilih invoice piutang dulu.';
  if (draft.outcome === 'promise_to_pay' && draft.promiseDate.trim() === '') return 'Tanggal janji bayar wajib diisi.';
  return null;
}

export function bucketLabel(bucket: ReminderBucketKey): string {
  return bucketSummaryRows({
    sourceStatus: 'available', businessDate: '', generatedAt: '', timezone: '',
    buckets: {
      h7: { count: 0, amount: 0 }, h1: { count: 0, amount: 0 },
      due_today: { count: 0, amount: 0 }, overdue: { count: 0, amount: 0 },
    },
    totalCount: 0, totalAmount: 0, items: [], priorityCustomers: [],
  }).find((row) => row.key === bucket)?.label ?? bucket;
}
