import type {
  CreateReturnLineInput,
  CreateSalesReturnInput,
  ReturnableSaleLine,
  ReturnableSaleReadModel,
  ReturnCondition,
  ReturnReasonCategory,
  RefundSettlementKind,
} from '../sales-return-api.ts';

export type SalesReturnWorkflowStatus = 'idle' | 'loadingSale' | 'saleReady' | 'posting' | 'approvalRequired' | 'success' | 'error';
export interface SalesReturnWorkflowState { status: SalesReturnWorkflowStatus }
export type SalesReturnWorkflowEvent = { type: 'lookup' | 'saleLoaded' | 'submit' | 'approvalRequired' | 'approvalFailed' | 'succeeded' | 'failed' | 'reset' };

export interface ReturnLineDraft {
  qty: string;
  condition: ReturnCondition;
  inspectionNote: string;
  selected: boolean;
}

export interface ReturnSettlementOption {
  key: string;
  originalPaymentAllocationId: number;
  channelCode: string;
  bankId: number | null;
  amountMinor: string;
  settlementKind: RefundSettlementKind;
}

const QTY_INPUT_PATTERN = /^(\d+)(?:[.,](\d{1,6}))?$/u;

export function normalizeReturnQtyInput(input: string): string | null {
  const match = QTY_INPUT_PATTERN.exec(input.trim());
  if (match === null) return null;
  const integer = match[1].replace(/^0+(?=\d)/u, '');
  const fraction = (match[2] ?? '').padEnd(6, '0');
  if (/^0+$/u.test(`${integer}${fraction}`)) return null;
  return `${integer}.${fraction}`;
}

function scaledQty(value: string): bigint | null {
  const normalized = normalizeReturnQtyInput(value);
  return normalized === null ? null : BigInt(normalized.replace('.', ''));
}

export function compareExactQty(left: string, right: string): -1 | 0 | 1 {
  const leftScaled = scaledQty(left);
  const rightScaled = scaledQty(right);
  if (leftScaled === null || rightScaled === null) throw new Error('quantity comparison requires exact positive decimal strings');
  if (leftScaled === rightScaled) return 0;
  return leftScaled > rightScaled ? 1 : -1;
}

function draftSelected(draft: ReturnLineDraft | undefined): boolean {
  return draft?.selected === true;
}

export function returnLineErrors(lines: readonly ReturnableSaleLine[], drafts: Readonly<Record<number, ReturnLineDraft>>): Partial<Record<number | 'form', string>> {
  const errors: Partial<Record<number | 'form', string>> = {};
  let selectedCount = 0;
  for (const line of lines) {
    const draft = drafts[line.originalMovementId];
    if (!draftSelected(draft) || draft === undefined) continue;
    selectedCount += 1;
    const normalized = normalizeReturnQtyInput(draft.qty);
    if (normalized === null) {
      errors[line.originalMovementId] = 'Qty retur harus berupa desimal exact lebih dari nol, maksimal 6 digit desimal.';
      continue;
    }
    if (line.eligibility.status !== 'eligible') {
      errors[line.originalMovementId] = 'Item ini tidak eligible untuk retur.';
      continue;
    }
    if (compareExactQty(normalized, line.remainingQty) > 0) {
      errors[line.originalMovementId] = 'Qty melebihi sisa yang dapat diretur.';
    }
  }
  if (selectedCount === 0) errors.form = 'Pilih minimal satu item retur.';
  return errors;
}

export function selectedReturnLines(lines: readonly ReturnableSaleLine[], drafts: Readonly<Record<number, ReturnLineDraft>>): CreateReturnLineInput[] {
  const errors = returnLineErrors(lines, drafts);
  const selected: CreateReturnLineInput[] = [];
  for (const line of lines) {
    const draft = drafts[line.originalMovementId];
    if (!draftSelected(draft) || draft === undefined || errors[line.originalMovementId] !== undefined) continue;
    const qty = normalizeReturnQtyInput(draft.qty);
    if (qty === null) continue;
    const inspectionNote = draft.inspectionNote.trim();
    selected.push({
      originalMovementId: line.originalMovementId,
      qty,
      condition: draft.condition,
      ...(inspectionNote === '' ? {} : { inspectionNote }),
    });
  }
  return selected;
}

export function settlementOptionsForSale(sale: ReturnableSaleReadModel['sale']): ReturnSettlementOption[] {
  return sale.payments.map((payment) => ({
    key: `allocation-${payment.allocationId}`,
    originalPaymentAllocationId: payment.allocationId,
    channelCode: payment.channelCode,
    bankId: payment.bankId,
    amountMinor: payment.amountMinor,
    settlementKind: payment.channelCode === 'cash' ? 'drawer_cash_out' : 'external_repayment_claim',
  }));
}

export function settlementSubmitBlockReason(input: { settlement: ReturnSettlementOption | null; hasOpenCashSession: boolean }): string | null {
  if (input.settlement === null) return 'Pilih kanal settlement refund.';
  if (input.settlement.settlementKind === 'drawer_cash_out' && !input.hasOpenCashSession) {
    return 'Refund tunai membutuhkan sesi laci terbuka. Server tetap memvalidasi saldo kas exact saat menyimpan.';
  }
  return null;
}

export function createReturnWorkflow(state: SalesReturnWorkflowState, event: SalesReturnWorkflowEvent): SalesReturnWorkflowState {
  if (state.status === 'success' && event.type !== 'reset') return state;
  switch (event.type) {
    case 'reset': return { status: 'idle' };
    case 'lookup': return state.status === 'idle' || state.status === 'saleReady' || state.status === 'error' ? { status: 'loadingSale' } : state;
    case 'saleLoaded': return state.status === 'loadingSale' ? { status: 'saleReady' } : state;
    case 'submit': return state.status === 'saleReady' || state.status === 'approvalRequired' || state.status === 'error' ? { status: 'posting' } : state;
    case 'approvalRequired': return state.status === 'posting' ? { status: 'approvalRequired' } : state;
    case 'approvalFailed': return state.status === 'posting' ? { status: 'approvalRequired' } : state;
    case 'succeeded': return state.status === 'posting' ? { status: 'success' } : state;
    case 'failed': return state.status === 'posting' || state.status === 'loadingSale' ? { status: 'error' } : state;
  }
}

export function buildCreateSalesReturnBody(input: {
  idempotencyKey: string;
  sale: ReturnableSaleReadModel;
  cashSessionId?: number;
  reasonCategory: ReturnReasonCategory;
  reasonNote: string;
  lines: readonly CreateReturnLineInput[];
  settlement: ReturnSettlementOption;
  approval?: { approvalId: string; code: string };
}): CreateSalesReturnInput {
  return {
    idempotencyKey: input.idempotencyKey,
    receiptMode: 'anchored',
    referenceSaleRef: input.sale.sale.refId,
    locationId: input.sale.sale.locationId,
    ...(input.settlement.settlementKind === 'drawer_cash_out' && input.cashSessionId !== undefined ? { cashSessionId: input.cashSessionId } : {}),
    reasonCategory: input.reasonCategory,
    reasonNote: input.reasonNote,
    lines: input.lines.map((line) => ({ ...line })),
    refund: {
      channelCode: input.settlement.channelCode,
      ...(input.settlement.bankId !== undefined ? { bankId: input.settlement.bankId } : {}),
      originalPaymentAllocationId: input.settlement.originalPaymentAllocationId,
    },
    ...(input.approval !== undefined ? { approval: input.approval } : {}),
  };
}

export function reasonCategoryLabel(reason: ReturnReasonCategory): string {
  switch (reason) {
    case 'customer_changed_mind': return 'Pelanggan berubah pikiran';
    case 'defective': return 'Barang rusak/cacat';
    case 'wrong_item': return 'Item salah';
    case 'pricing_error': return 'Kesalahan harga';
    case 'expired': return 'Kedaluwarsa';
    case 'other': return 'Lainnya';
  }
}
