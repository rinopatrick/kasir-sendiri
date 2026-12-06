import type { ApprovalDecisionResponse, ApprovalRecord, ApprovalStatus } from '../../types.ts';

const freshApprovalDecisionResponses = new WeakSet<object>();

/**
 * Marks the exact object received in the immediate decision POST response as
 * the only object allowed to disclose a plaintext approval code. The mark is
 * object identity in a WeakSet, not a field copied with the data: cloning,
 * serialization, detail refetching, or rehydrating the same JSON produces a
 * different object that cannot disclose the code. Nothing is written to web
 * storage.
 */
export function captureFreshApprovalDecisionResponse<T extends ApprovalDecisionResponse>(response: T): T {
  if (response.approval.status === 'approved' && typeof response.code === 'string' && response.code.length > 0) {
    freshApprovalDecisionResponses.add(response);
  }
  return response;
}

export function retireFreshApprovalDecisionResponse(response: ApprovalDecisionResponse): void {
  freshApprovalDecisionResponses.delete(response);
}

export function visibleApprovalCode(
  candidate: ApprovalDecisionResponse | null | undefined,
  approvalId: string | null | undefined,
): string | null {
  if (candidate === null || candidate === undefined || approvalId === null || approvalId === undefined) return null;
  if (candidate.approval.id !== approvalId) return null;
  if (candidate.approval.status !== 'approved') return null;
  if (typeof candidate.code !== 'string' || candidate.code.length === 0) return null;
  return freshApprovalDecisionResponses.has(candidate) ? candidate.code : null;
}

export interface ApprovalDetailViewModel {
  approvalId: string;
  status: ApprovalStatus;
  statusLabel: string;
  actionLabel: string;
  codeVisible: boolean;
  visibleCode: string | null;
  codeExplanation: string;
}

export function approvalStatusLabel(status: ApprovalStatus): string {
  switch (status) {
    case 'pending': return 'menunggu';
    case 'approved': return 'disetujui';
    case 'rejected': return 'ditolak';
    case 'expired': return 'kedaluwarsa';
    case 'cancelled': return 'dibatalkan peminta';
    case 'revoked': return 'dicabut';
    case 'consumed': return 'sudah dipakai';
  }
}

export function approvalActionLabel(actionType: string): string {
  return actionType === 'sale.price_override' ? 'Override harga penjualan' : actionType;
}

export function approvalDetailViewModel(
  approval: ApprovalRecord,
  options: { freshDecision?: ApprovalDecisionResponse | null } = {},
): ApprovalDetailViewModel {
  const visibleCode = approval.status === 'approved'
    ? visibleApprovalCode(options.freshDecision ?? null, approval.id)
    : null;
  return {
    approvalId: approval.id,
    status: approval.status,
    statusLabel: approvalStatusLabel(approval.status),
    actionLabel: approvalActionLabel(approval.actionType),
    codeVisible: visibleCode !== null,
    visibleCode,
    codeExplanation: visibleCode !== null
      ? 'Kode plaintext hanya ada pada respons keputusan ini. Berikan ke kasir segera; server tidak pernah mengembalikannya lagi.'
      : 'Kode plaintext tidak disimpan dan tidak dapat dibaca ulang dari detail approval.',
  };
}

export type ApprovalDecisionSubmission =
  | { ok: true; body: { decision: 'approve' | 'reject'; reason: string; password: string } }
  | { ok: false; error: string };

/** Client input hygiene only; reauthentication, lifecycle, authorization, and audit remain server-owned. */
export function approvalDecisionSubmission(input: { decision: string; reason: string; password: string }): ApprovalDecisionSubmission {
  if (input.decision !== 'approve' && input.decision !== 'reject') {
    return { ok: false, error: 'Pilih keputusan setujui atau tolak.' };
  }
  const reason = input.reason.trim();
  if (reason.length === 0) return { ok: false, error: 'Alasan keputusan wajib diisi.' };
  if (input.password.length === 0) return { ok: false, error: 'Password konfirmasi wajib diisi.' };
  return { ok: true, body: { decision: input.decision, reason, password: input.password } };
}

export interface ApprovalDecisionPersistedState {
  decision: 'approve' | 'reject';
  reason: string;
  busy: boolean;
  error: string | null;
}

/**
 * Explicit shape for state that may survive a render/update cycle. It is built
 * field-by-field rather than by spreading the form draft so password material
 * cannot accidentally become part of a persisted or reusable state model.
 */
export function approvalDecisionPersistedState(input: {
  decision: 'approve' | 'reject';
  reason: string;
  password: string;
  busy: boolean;
  error: string | null;
}): ApprovalDecisionPersistedState {
  return {
    decision: input.decision,
    reason: input.reason,
    busy: input.busy,
    error: input.error,
  };
}

// ---------------------------------------------------------------------------
// Exact decimal presentation helpers
// ---------------------------------------------------------------------------

const DECIMAL_TEXT_PATTERN = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/u;

interface DecimalParts {
  negative: boolean;
  integer: string;
  fraction: string;
}

function parseDecimalTextExact(text: string): DecimalParts | null {
  const match = DECIMAL_TEXT_PATTERN.exec(text);
  if (match === null) return null;
  const [, sign, integerPart, fractionPart = '', exponentPart] = match;
  const exponent = exponentPart === undefined ? 0 : Number.parseInt(exponentPart, 10);
  if (!Number.isSafeInteger(exponent)) return null;
  const digits = `${integerPart}${fractionPart}`.replace(/^0+(?=\d)/u, '');
  const scale = fractionPart.length - exponent;
  let integer: string;
  let fraction: string;
  if (scale <= 0) {
    integer = `${digits}${'0'.repeat(-scale)}`;
    fraction = '';
  } else {
    const point = digits.length - scale;
    if (point > 0) {
      integer = digits.slice(0, point);
      fraction = digits.slice(point);
    } else {
      integer = '0';
      fraction = `${'0'.repeat(-point)}${digits}`;
    }
  }
  integer = integer.replace(/^0+(?=\d)/u, '');
  const zero = /^0+$/u.test(`${integer}${fraction}`);
  return { negative: sign === '-' && !zero, integer, fraction };
}

function groupIntegerExact(integer: string): string {
  return integer.replace(/\B(?=(\d{3})+(?!\d))/gu, '.');
}

function formatExactDecimalParts(parts: DecimalParts, currency: string): string {
  const amount = parts.fraction.length === 0
    ? groupIntegerExact(parts.integer)
    : `${groupIntegerExact(parts.integer)},${parts.fraction}`;
  const signed = `${parts.negative ? '-' : ''}${amount}`;
  return currency === 'IDR' ? `${parts.negative ? '-' : ''}Rp${amount}` : `${signed} ${currency}`;
}

/**
 * Formats decimal text exactly as decimal text. Exponent expansion, grouping,
 * and the Indonesian decimal comma are string operations only; the function
 * never passes through binary floating point or performs business arithmetic.
 */
export function formatDecimalAmountText(text: string, currency = 'IDR'): string | null {
  const parts = parseDecimalTextExact(text);
  if (parts === null) return null;
  return formatExactDecimalParts(parts, currency);
}

/** Formats an already server-computed integer minor-unit amount without adding, rounding, or deriving it client-side. */
export function formatIntegerMinorAmount(value: number, currency = 'IDR'): string | null {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) return null;
  const negative = value < 0;
  const digits = negative ? String(-value) : String(value);
  const amount = groupIntegerExact(digits);
  return currency === 'IDR' ? `${negative ? '-' : ''}Rp${amount}` : `${negative ? '-' : ''}${amount} ${currency}`;
}

function exactNumberDecimalText(value: unknown): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return JSON.stringify(value) as string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function positiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function safeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

function decimalText(value: unknown): string | null {
  if (typeof value !== 'string' || parseDecimalTextExact(value) === null) return null;
  return value;
}

export interface SaleOverrideLineDiffView {
  itemId: number;
  qtyText: string;
  listUnitPriceText: string;
  requestedUnitPriceText: string;
  discountPercentText: string;
  discountMinor: number;
  discountMinorText: string;
  effectLabel: 'diskon' | 'kenaikan harga' | 'tanpa selisih';
}

export interface SaleOverridePaymentView {
  channelCode: string;
  bankId: number | null;
  amountText: string;
}

export interface SaleOverrideDiffView {
  lines: SaleOverrideLineDiffView[];
  payments: SaleOverridePaymentView[];
  totalDiscountMinor: number;
  totalDiscountMinorText: string;
  currency: string;
}

export type SaleOverrideDiffResult =
  | { ok: true; view: SaleOverrideDiffView }
  | { ok: false; error: string };

function invalidSaleDiff(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

function lineEffectLabel(discountMinor: number): SaleOverrideLineDiffView['effectLabel'] {
  if (discountMinor > 0) return 'diskon';
  if (discountMinor < 0) return 'kenaikan harga';
  return 'tanpa selisih';
}

/**
 * Converts the server-committed canonical payload plus server-computed summary
 * into display rows. The client cross-checks that the two server artifacts
 * agree and formats their exact decimal/minor representations, but it never
 * recalculates discounts, effective prices, totals, or approval authority.
 * Malformed or inconsistent shapes fail closed rather than rendering invented
 * business facts.
 */
export function salePriceOverrideDiffView(
  approval: Pick<ApprovalRecord, 'payloadSnapshot' | 'payloadSummary'>,
): SaleOverrideDiffResult {
  const snapshot = approval.payloadSnapshot;
  const summary = approval.payloadSummary;
  const malformed = 'Ringkasan payload approval tidak valid atau tidak konsisten; detail bisnis tidak ditampilkan.';
  if (!isRecord(snapshot) || !isRecord(summary)) return invalidSaleDiff(malformed);
  if (!Array.isArray(snapshot.lines) || snapshot.lines.length === 0) return invalidSaleDiff(malformed);
  if (!Array.isArray(snapshot.payments) || snapshot.payments.length === 0) return invalidSaleDiff(malformed);
  if (!Array.isArray(snapshot.listPrices) || snapshot.listPrices.length === 0) return invalidSaleDiff(malformed);
  if (!Array.isArray(summary.lines) || summary.lines.length !== snapshot.lines.length) return invalidSaleDiff(malformed);
  if (typeof summary.currency !== 'string' || summary.currency.trim().length === 0) return invalidSaleDiff(malformed);
  const currency = summary.currency;

  const listPriceByItem = new Map<number, string>();
  for (const rawListPrice of snapshot.listPrices) {
    if (!isRecord(rawListPrice) || !positiveInteger(rawListPrice.itemId)) return invalidSaleDiff(malformed);
    const unitPrice = decimalText(rawListPrice.unitPrice);
    if (unitPrice === null || listPriceByItem.has(rawListPrice.itemId)) return invalidSaleDiff(malformed);
    listPriceByItem.set(rawListPrice.itemId, unitPrice);
  }

  const lines: SaleOverrideLineDiffView[] = [];
  for (let index = 0; index < snapshot.lines.length; index += 1) {
    const rawLine = snapshot.lines[index];
    const rawSummaryLine = summary.lines[index];
    if (!isRecord(rawLine) || !isRecord(rawSummaryLine)) return invalidSaleDiff(malformed);
    if (!positiveInteger(rawLine.itemId) || rawSummaryLine.itemId !== rawLine.itemId) return invalidSaleDiff(malformed);
    const qty = decimalText(rawLine.qty);
    const requestedUnitPrice = decimalText(rawLine.unitPrice);
    const discountPercent = decimalText(rawLine.discountPercent);
    const listUnitPrice = listPriceByItem.get(rawLine.itemId) ?? null;
    if (qty === null || requestedUnitPrice === null || discountPercent === null || listUnitPrice === null) return invalidSaleDiff(malformed);

    // Cross-check server artifacts byte-for-byte in their canonical decimal
    // representation. This is consistency validation, not recomputation.
    if (exactNumberDecimalText(rawSummaryLine.qty) !== qty) return invalidSaleDiff(malformed);
    if (exactNumberDecimalText(rawSummaryLine.requestedUnitPrice) !== requestedUnitPrice) return invalidSaleDiff(malformed);
    if (exactNumberDecimalText(rawSummaryLine.listUnitPrice) !== listUnitPrice) return invalidSaleDiff(malformed);
    if (exactNumberDecimalText(rawSummaryLine.discountPercent) !== discountPercent) return invalidSaleDiff(malformed);
    if (!safeInteger(rawSummaryLine.discountMinor)) return invalidSaleDiff(malformed);

    const listUnitPriceText = formatDecimalAmountText(listUnitPrice, currency);
    const requestedUnitPriceText = formatDecimalAmountText(requestedUnitPrice, currency);
    const discountMinorText = formatIntegerMinorAmount(rawSummaryLine.discountMinor, currency);
    if (listUnitPriceText === null || requestedUnitPriceText === null || discountMinorText === null) return invalidSaleDiff(malformed);
    lines.push({
      itemId: rawLine.itemId,
      qtyText: qty,
      listUnitPriceText,
      requestedUnitPriceText,
      discountPercentText: discountPercent,
      discountMinor: rawSummaryLine.discountMinor,
      discountMinorText,
      effectLabel: lineEffectLabel(rawSummaryLine.discountMinor),
    });
  }

  const payments: SaleOverridePaymentView[] = [];
  for (const rawPayment of snapshot.payments) {
    if (!isRecord(rawPayment) || typeof rawPayment.channelCode !== 'string' || rawPayment.channelCode.trim().length === 0) {
      return invalidSaleDiff(malformed);
    }
    if (rawPayment.bankId !== null && !positiveInteger(rawPayment.bankId)) return invalidSaleDiff(malformed);
    const amount = decimalText(rawPayment.amount);
    if (amount === null) return invalidSaleDiff(malformed);
    const amountText = formatDecimalAmountText(amount, currency);
    if (amountText === null) return invalidSaleDiff(malformed);
    payments.push({ channelCode: rawPayment.channelCode, bankId: rawPayment.bankId, amountText });
  }

  if (!safeInteger(summary.totalDiscountMinor) || typeof summary.currency !== 'string' || summary.currency.trim().length === 0) {
    return invalidSaleDiff(malformed);
  }
  const totalDiscountMinorText = formatIntegerMinorAmount(summary.totalDiscountMinor, summary.currency);
  if (totalDiscountMinorText === null) return invalidSaleDiff(malformed);
  return {
    ok: true,
    view: {
      lines,
      payments,
      totalDiscountMinor: summary.totalDiscountMinor,
      totalDiscountMinorText,
      currency: summary.currency,
    },
  };
}
