import { apiGet, apiPost } from './api.ts';
import type { DrawerVarianceException } from './types.ts';

export interface AccountingAccount {
  id: number;
  code: string;
  name: string;
  type: 'asset' | 'liability' | 'equity' | 'revenue' | 'contra_revenue' | 'expense' | 'income';
  normalBalance: 'debit' | 'credit';
  parentId: number | null;
  allowManualPosting: boolean;
  isSystem: boolean;
  active: boolean;
}

export interface JournalSummary {
  journalId: string;
  journalNo: string;
  sourceType: string;
  sourceId: string;
  sourceEventVersion: number;
  documentDate: string;
  postedAt: string;
  actorUserId: string;
  actorDeviceId: string;
  actorLocationId: number | null;
  reversalOf: string | null;
  correctionOf: string | null;
  reason: string | null;
  memo: string | null;
  totalDebitMinor: string;
  totalCreditMinor: string;
  lineCount: number;
  locationIds: number[];
}

export interface JournalListResponse {
  entries: JournalSummary[];
  limit: number;
  offset: number;
  total: number;
}

export interface JournalLine {
  lineNo: number;
  accountId: number;
  accountSlot: string | null;
  accountCode: string;
  accountName: string;
  normalBalance: string;
  debitMinor: string;
  creditMinor: string;
  dimensions: Record<string, string | number>;
  memo: string | null;
}

export interface JournalDetail extends JournalSummary {
  lines: JournalLine[];
  reversals: Array<Pick<JournalSummary, 'journalId' | 'journalNo' | 'sourceType' | 'sourceId' | 'documentDate' | 'postedAt'>>;
  corrections: Array<Pick<JournalSummary, 'journalId' | 'journalNo' | 'sourceType' | 'sourceId' | 'documentDate' | 'postedAt'>>;
}

export interface TrialBalanceResponse {
  filter: { from: string | null; to: string | null; locationId: number | null };
  locationName: string | null;
  rows: Array<{ accountId: number; accountCode: string; accountName: string; accountType: string; normalBalance: string; debitMinor: string; creditMinor: string; balanceMinor: string }>;
  totals: { debitMinor: string; creditMinor: string };
}

export interface GeneralLedgerResponse {
  filter: { from: string | null; to: string | null; locationId: number | null };
  locationName: string | null;
  account: { accountId: number; code: string; name: string; type: string; normalBalance: string };
  openingBalanceMinor: string;
  rows: Array<{ journalId: string; journalNo: string; sourceType: string; sourceId: string; documentDate: string; postedAt: string; lineNo: number; debitMinor: string; creditMinor: string; movementMinor: string; runningBalanceMinor: string }>;
  closingBalanceMinor: string;
}

type StatementRow = { accountId: number; accountCode: string; accountName: string; amountMinor: string };

export interface IncomeStatementResponse {
  filter: { from: string | null; to: string | null; locationId: number | null };
  locationName: string | null;
  sections: { revenue: StatementRow[]; contraRevenue: StatementRow[]; expense: StatementRow[]; income: StatementRow[] };
  totals: { grossRevenueMinor: string; contraRevenueMinor: string; netRevenueMinor: string; otherIncomeMinor: string; expenseMinor: string; netIncomeMinor: string };
}

export interface BalanceSheetResponse {
  filter: { asOf: string | null; locationId: number | null };
  locationName: string | null;
  sections: { assets: StatementRow[]; liabilities: StatementRow[]; equity: StatementRow[] };
  totals: { assetMinor: string; liabilityMinor: string; equityBeforeEarningsMinor: string; currentEarningsMinor: string; liabilitiesAndEquityMinor: string; balanced: boolean };
}

export interface CashFlowResponse {
  filter: { from: string | null; to: string | null; locationId: number | null };
  locationName: string | null;
  rows: Array<{ sourceType: string; accountCodes: string[]; inflowMinor: string; outflowMinor: string; netMinor: string }>;
  totals: { openingCashMinor: string; netCashMovementMinor: string; closingCashMinor: string };
}

export interface CashBankPositionResponse {
  filter: { asOf: string | null; locationId: number | null };
  locationName: string | null;
  rows: Array<{ accountId: number; accountCode: string; accountName: string; locationId: number | null; locationName: string | null; bankId: number | null; bankName: string | null; channelCode: string | null; cashSessionId: number | null; balanceMinor: string }>;
  totals: { balanceMinor: string };
}

export interface InventoryValuationResponse {
  filter: { locationId: number | null; itemId: number | null };
  rows: Array<{ itemId: number; sku: string; itemName: string; locationId: number; locationName: string | null; quantity: string; companyAverageCostMinor: string | null; movementValuationMinor: string | null; movingAverageValuationMinor: string | null; journalBalanceMinor: string | null; differenceMinor: string | null; status: 'cost_hidden' | 'unvalued' | 'matched' | 'unexplained_difference' }>;
  totals: { movementValuationMinor: string | null; movingAverageValuationMinor: string | null; journalBalanceMinor: string | null; unexplainedRowCount: number };
}

export interface ClearingAgingResponse {
  filter: { asOf: string; locationId: number | null };
  locationName: string | null;
  rows: Array<{ locationId: number | null; locationName: string | null; channelCode: string | null; bankId: number | null; bankName: string | null; balanceMinor: string; oldestDebitDate: string | null; ageDays: number }>;
  totals: { balanceMinor: string; currentMinor: string; eightToThirtyMinor: string; overThirtyMinor: string };
}

export type AccountingReportResponse =
  | TrialBalanceResponse
  | GeneralLedgerResponse
  | IncomeStatementResponse
  | BalanceSheetResponse
  | CashFlowResponse
  | CashBankPositionResponse
  | InventoryValuationResponse
  | ClearingAgingResponse;

export interface PostedJournalApiResult {
  journalId: string;
  journalNo: string;
  lineCount: number;
  totalDebitMinor: string;
  totalCreditMinor: string;
  replay: boolean;
}

function withQuery(path: string, query: string): string {
  return query === '' ? path : `${path}?${query}`;
}

export async function listAccountingAccounts(): Promise<{ accounts: AccountingAccount[] }> {
  return apiGet('/api/accounting/accounts');
}

export async function listAccountingJournals(query: string): Promise<JournalListResponse> {
  return apiGet(withQuery('/api/accounting/journal', query));
}

export async function getAccountingJournal(journalId: string): Promise<JournalDetail> {
  return apiGet(`/api/accounting/journal/${encodeURIComponent(journalId)}`);
}

export async function reverseAccountingJournal(journalId: string, input: { reason: string; idempotencyKey: string }, csrfToken: string): Promise<PostedJournalApiResult> {
  return apiPost(`/api/accounting/journal/${encodeURIComponent(journalId)}/reverse`, input, { csrfToken });
}

export async function getAccountingReport<T extends AccountingReportResponse>(endpoint: string, query: string): Promise<T> {
  return apiGet(withQuery(endpoint, query));
}

export async function listDrawerVarianceExceptions(query = ''): Promise<{ exceptions: DrawerVarianceException[] }> {
  return apiGet(withQuery('/api/accounting/drawer-exceptions', query));
}

export interface DrawerVarianceDecisionBody {
  cashSessionId: number;
  decision: 'accept_short' | 'accept_over' | 'no_variance';
  reason: string;
  idempotencyKey: string;
  approval?: { approvalId: string; code: string };
}

export async function decideDrawerVarianceException(body: DrawerVarianceDecisionBody, csrfToken: string): Promise<{ decisionId: string; journalId: string | null }> {
  return apiPost('/api/accounting/drawer-exceptions/decision', body, { csrfToken });
}
