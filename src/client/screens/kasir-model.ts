import type { ItemRow } from '../types';
import { ApiError } from '../types.ts';

export interface SaleLine { item: ItemRow; qty: number; qtyText?: string; unitPrice: number; discountPercent: number }
export function lineSubtotal(line: SaleLine): number {
  return line.qty * line.unitPrice * (1 - line.discountPercent / 100);
}
export function saleTotal(lines: SaleLine[]): number {
  return lines.reduce((sum, line) => sum + lineSubtotal(line), 0);
}
export interface PaymentAllocationInput { channelCode: string; amount: number; bankId?: number }
export function paymentTotal(payments: PaymentAllocationInput[]): number {
  return payments.reduce((sum, payment) => sum + payment.amount, 0);
}
export function paymentSettlement(total: number, payments: PaymentAllocationInput[]): { totalPaid: number; shortage: number; change: number } {
  const totalPaid = paymentTotal(payments);
  return { totalPaid, shortage: Math.max(0, total - totalPaid), change: Math.max(0, totalPaid - total) };
}

/**
 * Drawer panel render decision. A null working location means the actor has
 * no operable location at all, and it dominates every other input: no
 * permission or open-session coincidence may re-arm drawer actions, because
 * every drawer payload would target a fabricated location — the honest
 * answer is the empty state. Only with a real working location do open and
 * close permissions decide between the operative form and the read-only
 * explanation.
 */
export type DrawerPanelState =
  | { kind: 'no-operable-location' }
  | { kind: 'close-form' }
  | { kind: 'session-readonly' }
  | { kind: 'open-form' }
  | { kind: 'open-forbidden' };

export function drawerPanelState(input: {
  activeLocationId: number | null;
  hasOpenSession: boolean;
  canOpenDrawer: boolean;
  canCloseDrawer: boolean;
}): DrawerPanelState {
  if (input.activeLocationId === null) return { kind: 'no-operable-location' };
  if (input.hasOpenSession) return input.canCloseDrawer ? { kind: 'close-form' } : { kind: 'session-readonly' };
  return input.canOpenDrawer ? { kind: 'open-form' } : { kind: 'open-forbidden' };
}

// ---------------------------------------------------------------------------
// Exact credit-sale client model
// ---------------------------------------------------------------------------

export const CREDIT_CHANNEL_CODE = 'customer_credit' as const;

export interface ExactSaleLineDraft {
  itemId: number;
  qty: string;
  unitPriceMinor: string;
  discountPercent?: string;
}

export interface ExactPaymentDraft {
  channelCode: string;
  amountMinor: string;
  bankId?: number;
}

/**
 * Advisory evaluation input derived from the global customer exposure read
 * model. Exposure is customer-wide credit risk across every origin location;
 * location metadata is deliberately not a filter or part of the evaluation
 * document shape. Exact minor strings pass through unchanged.
 */
export function creditEvaluationOpenDocuments(exposure: {
  openDocuments: readonly { invoiceId: string; dueDate: string; outstandingAmountMinor: string }[];
}): Array<{ documentId: string; dueDate: string; outstandingAmountMinor: string }> {
  return exposure.openDocuments.map((item) => ({
    documentId: item.invoiceId,
    dueDate: item.dueDate,
    outstandingAmountMinor: item.outstandingAmountMinor,
  }));
}

export interface ExactSaleTotalsDraft {
  ok: boolean;
  totalMinor: string;
  totalTenderedMinor: string;
  financedMinor: string;
  shortageMinor: string;
  changeMinor: string;
  error?: string;
}

function parseMinor(text: string): bigint {
  if (typeof text !== 'string' || !/^(0|[1-9]\d*)$/.test(text)) throw new Error('nilai minor harus string integer canonical');
  return BigInt(text);
}

/** Canonical decimal quantity text matching the server's exact wire
 * normalization: scale is capped at six places and insignificant fractional
 * zeros are removed before the value participates in cart/document hashes. */
export function canonicalQuantityText(text: string): string {
  if (typeof text !== 'string') throw new Error('qty harus decimal string');
  const match = /^(0|[1-9]\d*)(?:\.(\d+))?$/.exec(text);
  if (!match) throw new Error('qty harus decimal string canonical');
  const fraction = match[2] ?? '';
  if (fraction.length > 6) throw new Error('qty melebihi skala 6 digit');
  const significantFraction = fraction.replace(/0+$/, '');
  return `${match[1]}${significantFraction === '' ? '' : `.${significantFraction}`}`;
}

function parseQuantityUnits(text: string): bigint {
  if (typeof text !== 'string') throw new Error('qty harus decimal string');
  const match = /^(0|[1-9]\d*)(?:\.(\d+))?$/.exec(text);
  if (!match) throw new Error('qty harus decimal string canonical');
  const fraction = match[2] ?? '';
  if (fraction.length > 6) throw new Error('qty melebihi skala 6 digit');
  const units = BigInt(match[1]) * 1_000_000n + BigInt(fraction.padEnd(6, '0') || '0');
  if (units <= 0n) throw new Error('qty harus positif');
  return units;
}

function roundHalfUpPositive(numerator: bigint, denominator: bigint): bigint {
  return (numerator * 2n + denominator) / (denominator * 2n);
}

function emptyExactTotals(error: string): ExactSaleTotalsDraft {
  return { ok: false, totalMinor: '0', totalTenderedMinor: '0', financedMinor: '0', shortageMinor: '0', changeMinor: '0', error };
}

/**
 * Exact cashier arithmetic for the credit-sale contract. The returned minor
 * values are canonical strings end-to-end; BigInt is used only as a local exact
 * integer calculation tool and no money/quantity is ever coerced through a JS
 * Number. Financing covers sale due but is not money received, so change can
 * never exceed the monetary tender total.
 */
export function moneyMajorInputToMinor(text: string): { ok: true; minor: string } | { ok: false; error: string } {
  const trimmed = text.trim();
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(trimmed);
  if (!match) return { ok: false, error: 'Nominal harus decimal rupiah dengan maksimal dua digit sen.' };
  const whole = BigInt(match[1]);
  const fraction = BigInt((match[2] ?? '').padEnd(2, '0') || '0');
  return { ok: true, minor: (whole * 100n + fraction).toString(10) };
}

/** Whether the credit amount field represents an actual financing attempt.
 * Malformed non-empty input counts as an attempt so it remains a visible
 * credit-flow validation error instead of being silently dropped into a
 * cash-only sale interpretation. Canonical zero input is only filler. */
export function creditAmountInputInvolved(text: string): boolean {
  if (text.trim() === '') return false;
  const converted = moneyMajorInputToMinor(text);
  return !converted.ok || converted.minor !== '0';
}

/** Transitional adapter for legacy scale-0 integer item prices. It rejects
 * unsafe or fractional Numbers instead of letting them become money truth. */
export function legacyScale0PriceToMinor(price: number): string {
  if (!Number.isSafeInteger(price) || price < 0) throw new Error('legacy price must be a safe non-negative integer');
  return (BigInt(price) * 100n).toString(10);
}

export function exactSaleTotalsDraft(input: { lines: readonly ExactSaleLineDraft[]; payments: readonly ExactPaymentDraft[] }): ExactSaleTotalsDraft {
  try {
    if (input.lines.length === 0) throw new Error('line penjualan wajib ada');
    let total = 0n;
    for (const line of input.lines) {
      if (!Number.isSafeInteger(line.itemId) || line.itemId <= 0) throw new Error('itemId line tidak valid');
      const qtyUnits = parseQuantityUnits(line.qty);
      const unitPriceMinor = parseMinor(line.unitPriceMinor);
      if (unitPriceMinor <= 0n) throw new Error('unitPriceMinor harus positif');
      const gross = roundHalfUpPositive(qtyUnits * unitPriceMinor, 1_000_000n);
      if (line.discountPercent !== undefined && line.discountPercent !== '0') throw new Error('discountPercent belum didukung di model kasir');
      total += gross;
    }
    let tendered = 0n;
    let financed = 0n;
    for (const payment of input.payments) {
      const amount = parseMinor(payment.amountMinor);
      if (amount <= 0n) throw new Error('nominal pembayaran minor harus positif');
      if (payment.channelCode === CREDIT_CHANNEL_CODE) financed += amount;
      else tendered += amount;
    }
    const covered = tendered + financed;
    if (covered < total) {
      return {
        ok: false,
        totalMinor: total.toString(10),
        totalTenderedMinor: tendered.toString(10),
        financedMinor: financed.toString(10),
        shortageMinor: (total - covered).toString(10),
        changeMinor: '0',
        error: 'pembayaran dan pembiayaan belum menutup total penjualan',
      };
    }
    const change = covered - total;
    if (change > tendered) {
      return {
        ok: false,
        totalMinor: total.toString(10),
        totalTenderedMinor: tendered.toString(10),
        financedMinor: financed.toString(10),
        shortageMinor: '0',
        changeMinor: change.toString(10),
        error: 'nominal kredit melebihi bagian penjualan yang dapat dibiayai',
      };
    }
    return {
      ok: true,
      totalMinor: total.toString(10),
      totalTenderedMinor: tendered.toString(10),
      financedMinor: financed.toString(10),
      shortageMinor: '0',
      changeMinor: change.toString(10),
    };
  } catch (error) {
    return emptyExactTotals(error instanceof Error ? error.message : 'input exact tidak valid');
  }
}

export interface CreditDraftInput {
  customerId: string;
  dueDate?: string;
  dueDateOverrideReason?: string;
  approvalId?: string;
  approvalCode?: string;
}

export interface CreditSalePayloadInput {
  lines: readonly ExactSaleLineDraft[];
  payments: readonly ExactPaymentDraft[];
  credit: CreditDraftInput;
}

export interface CreditSalePayloadBody {
  lines: ExactSaleLineDraft[];
  payments: ExactPaymentDraft[];
  credit: {
    customerId: string;
    dueDate?: string;
    dueDateOverrideReason?: string;
    approvalId?: string;
    approvalCode?: string;
  };
}

export type CreditSalePayloadResult =
  | { ok: true; body: CreditSalePayloadBody }
  | { ok: false; error: string };

function validBusinessDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [year, month, day] = text.split('-').map((part) => Number.parseInt(part, 10));
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Input hygiene only. Authorization, credit policy, approval binding, exact
 * arithmetic authority, and idempotency remain server-side. */
export function buildCreditSalePayload(input: CreditSalePayloadInput): CreditSalePayloadResult {
  const totals = exactSaleTotalsDraft({ lines: input.lines, payments: input.payments });
  if (!totals.ok) return { ok: false, error: totals.error ?? 'input penjualan tidak valid' };
  const customerId = input.credit.customerId.trim();
  if (customerId === '') return { ok: false, error: 'Pelanggan wajib dipilih untuk pembayaran kredit.' };
  const credit: CreditSalePayloadBody['credit'] = { customerId };
  const dueDate = input.credit.dueDate?.trim() ?? '';
  const overrideReason = input.credit.dueDateOverrideReason?.trim() ?? '';
  if (dueDate !== '') {
    if (!validBusinessDate(dueDate)) return { ok: false, error: 'Tanggal jatuh tempo override tidak valid.' };
    if (overrideReason === '') return { ok: false, error: 'Alasan override jatuh tempo wajib diisi.' };
    credit.dueDate = dueDate;
    credit.dueDateOverrideReason = overrideReason;
  } else if (overrideReason !== '') {
    return { ok: false, error: 'Alasan override hanya boleh diisi bersama tanggal override.' };
  }
  const approvalId = input.credit.approvalId?.trim() ?? '';
  const approvalCode = input.credit.approvalCode ?? '';
  if ((approvalId === '') !== (approvalCode === '')) return { ok: false, error: 'Approval ID dan kode approval harus diisi bersama.' };
  if (approvalId !== '') {
    credit.approvalId = approvalId;
    credit.approvalCode = approvalCode;
  }
  return {
    ok: true,
    body: {
      lines: input.lines.map((line) => ({ ...line, qty: canonicalQuantityText(line.qty) })),
      payments: input.payments.map((payment) => ({ ...payment })),
      credit,
    },
  };
}

export function addBusinessDaysUtc(startDate: string, days: number): string {
  if (!validBusinessDate(startDate)) throw new Error('business date invalid');
  if (!Number.isSafeInteger(days) || days < 0) throw new Error('due days invalid');
  const date = new Date(`${startDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function canonicalJsonClient(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('numeric payload must be finite');
    return JSON.stringify(value);
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value !== 'object') throw new Error('canonical json value is not serializable');
  if (Array.isArray(value)) return `[${value.map((entry) => entry === undefined ? 'null' : canonicalJsonClient(entry)).join(',')}]`;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) throw new Error('canonical json objects must be plain objects');
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entry]) => entry !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
  return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${canonicalJsonClient(entry)}`).join(',')}}`;
}

/** Browser-side SHA-256 of the same canonical JSON shape used server-side.
 * This is evidence input for pre-posting evaluation only; the server recomputes
 * and remains authoritative for posting and approval consume. */
export async function sha256HexCanonical(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalJsonClient(value));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export interface CreditEvaluationLike {
  decision: 'allowed' | 'warned' | 'blocked' | 'override_required';
  blockingReasons: readonly { code: string; message: string }[];
  warningReasons: readonly { code: string; message: string }[];
  approvalCanOverride: boolean;
  projectedOutstandingAmountMinor: string;
  projectedOpenDocumentCount: number;
  currentMaxOverdueDays: number;
  inputHash?: string;
  policyHash?: string;
}

export interface CreditEvaluationView {
  state: 'ready' | 'warning' | 'blocked';
  blocksPosting: boolean;
  canRequestApproval: boolean;
  summary: string;
  reasons: string[];
  projectedOutstandingAmountMinor: string;
  projectedOpenDocumentCount: number;
  currentMaxOverdueDays: number;
}

export function creditEvaluationView(evaluation: CreditEvaluationLike): CreditEvaluationView {
  const blocked = evaluation.decision === 'blocked' || evaluation.decision === 'override_required';
  const warning = evaluation.decision === 'warned';
  return {
    state: blocked ? 'blocked' : warning ? 'warning' : 'ready',
    blocksPosting: blocked,
    canRequestApproval: evaluation.approvalCanOverride === true,
    summary: blocked
      ? evaluation.approvalCanOverride
        ? 'Kredit melewati kebijakan pelanggan dan membutuhkan approval sebelum diposting.'
        : 'Kredit tidak dapat dipakai untuk pelanggan ini.'
      : warning
        ? 'Kredit dapat diposting, tetapi warning kebijakan akan tercatat.'
        : 'Kredit dapat dipakai untuk transaksi ini.',
    reasons: [...evaluation.blockingReasons, ...evaluation.warningReasons].map((reason) => reason.message),
    projectedOutstandingAmountMinor: evaluation.projectedOutstandingAmountMinor,
    projectedOpenDocumentCount: evaluation.projectedOpenDocumentCount,
    currentMaxOverdueDays: evaluation.currentMaxOverdueDays,
  };
}

export function creditSalePreflight(input: {
  financedMinor: string;
  customerId: string;
  evaluation: CreditEvaluationLike | null;
  creditPermission: boolean;
  evaluationRequired: boolean;
  approvalProvided?: boolean;
}): { errors: string[]; warningRecorded: boolean; canSubmit: boolean } {
  const errors: string[] = [];
  const financed = /^[1-9]\d*$/.test(input.financedMinor);
  if (financed && input.customerId.trim() === '') errors.push('Pelanggan wajib dipilih untuk pembayaran kredit.');
  if (financed && !input.creditPermission) errors.push('Akun ini tidak punya izin membuat penjualan kredit.');
  if (financed && input.evaluationRequired && input.evaluation === null) errors.push('Evaluasi kredit terkini wajib dijalankan sebelum posting.');
  if (financed && input.evaluation !== null) {
    if (input.evaluation.decision === 'blocked') errors.push('Evaluasi kredit memblokir transaksi ini.');
    if (input.evaluation.decision === 'override_required' && input.approvalProvided !== true) errors.push('Transaksi kredit ini membutuhkan approval.');
  }
  return {
    errors,
    warningRecorded: input.evaluation?.decision === 'warned',
    canSubmit: errors.length === 0,
  };
}

export function saleApprovalDraftFromApiError(error: unknown): {
  actionType: 'sale.credit_create';
  payload: Record<string, unknown>;
  blockingReasonCodes: string[];
} | null {
  if (!(error instanceof ApiError) || error.details === undefined) return null;
  const draft = error.details.approvalRequest;
  if (typeof draft !== 'object' || draft === null || Array.isArray(draft)) return null;
  const candidate = draft as Record<string, unknown>;
  if (candidate.actionType !== 'sale.credit_create') return null;
  if (typeof candidate.payload !== 'object' || candidate.payload === null || Array.isArray(candidate.payload)) return null;
  const codes = Array.isArray(candidate.blockingReasonCodes) ? candidate.blockingReasonCodes.filter((code): code is string => typeof code === 'string') : [];
  return {
    actionType: 'sale.credit_create',
    payload: candidate.payload as Record<string, unknown>,
    blockingReasonCodes: codes,
  };
}
