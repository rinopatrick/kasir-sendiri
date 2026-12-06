import { apiGet, apiPatch, apiPost } from './api.ts';
import type { FollowupDraft, ReminderConfig, ReminderDigest, ReminderRecipient, ReminderRunResult } from './screens/piutang-model.ts';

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
  channel: 'in_app' | 'telegram';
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
