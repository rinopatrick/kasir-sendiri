export type AccountingCurrency = 'IDR';
export type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'contra_revenue' | 'expense' | 'income';
export type NormalBalance = 'debit' | 'credit';
export type TaxMode = 'none' | 'inclusive' | 'exclusive';
export type ChannelCustody = 'cash_drawer' | 'bank_direct' | 'provider_custody';

export interface AccountingActorContext {
  userId: string;
  sessionId: string;
  deviceId: string;
  locationId: number | null;
  isRemote: boolean;
  approvalId?: string;
}

export interface JournalDimensions {
  counterpartyType?: string;
  counterpartyId?: string;
  locationId?: number;
  originLocationId?: number;
  itemId?: number;
  paymentChannelCode?: string;
  bankId?: number;
  cashSessionId?: number;
  sourceLineId?: string;
  transferReference?: string;
  taxRateBasisPoints?: number;
  taxRule?: string;
}

export interface JournalLineInput {
  accountSlot: string;
  debitMinor?: bigint;
  creditMinor?: bigint;
  dimensions?: JournalDimensions;
  memo?: string;
}

export interface BusinessDocumentPostingInput<TPayload> {
  sourceType: string;
  sourceId: string;
  sourceEventVersion: number;
  documentDate: string;
  idempotencyKey: string;
  actor: AccountingActorContext;
  payload: TPayload;
  reason?: string;
}

export interface PostedJournalResult {
  journalId: string;
  journalNo: string;
  lineCount: number;
  totalDebitMinor: bigint;
  totalCreditMinor: bigint;
  replay: boolean;
}

export interface PostedJournalApiResult {
  journalId: string;
  journalNo: string;
  lineCount: number;
  totalDebitMinor: string;
  totalCreditMinor: string;
  replay: boolean;
}

export interface ReverseJournalInput {
  reason: string;
  idempotencyKey: string;
  approval?: { approvalId: string; code: string };
}

export interface CorrectJournalInput {
  reason: string;
  idempotencyKey: string;
  correctionLines: JournalLineInput[];
  approval?: { approvalId: string; code: string };
}

export type PurchaseSettlement =
  | { kind: 'paid_now'; channelCode: string; bankId?: number }
  | { kind: 'on_account'; counterpartyType: string; counterpartyId: string };
