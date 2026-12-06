import { apiGet, apiPost } from './api.ts';
import type { AccountingJournalDetail, AccountingJournalSummary, DrawerVarianceException } from './types.ts';

export async function listAccountingJournals(): Promise<AccountingJournalSummary[]> {
  const response = await apiGet<{ entries: AccountingJournalSummary[] }>('/api/accounting/journal');
  return response.entries;
}

export async function readAccountingJournal(journalId: string): Promise<AccountingJournalDetail> {
  return apiGet<AccountingJournalDetail>(`/api/accounting/journal/${encodeURIComponent(journalId)}`);
}

export async function listDrawerVarianceExceptions(): Promise<DrawerVarianceException[]> {
  const response = await apiGet<{ exceptions: DrawerVarianceException[] }>('/api/accounting/drawer-exceptions');
  return response.exceptions;
}

export interface DrawerVarianceDecisionBody {
  cashSessionId: number;
  decision: 'accept_short' | 'accept_over' | 'no_variance';
  reason: string;
  idempotencyKey: string;
  approval?: { approvalId: string; code: string };
}

export async function decideDrawerVarianceException(body: DrawerVarianceDecisionBody, csrfToken: string): Promise<{ decisionId: string; journalId: string | null }> {
  return apiPost<{ decisionId: string; journalId: string | null }>('/api/accounting/drawer-exceptions/decision', body, { csrfToken });
}
