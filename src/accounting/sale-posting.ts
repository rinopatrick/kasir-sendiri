import type { DatabaseSync } from 'node:sqlite';
import type { ActorContext } from '../identity/types.ts';
import {
  divideExactDecimal,
  multiplyExactDecimal,
  parseExactDecimal,
  roundHalfUpToMinorUnits,
} from '../lib/exact-number.ts';
import { formatMoneyMajorDecimalString, moneyMinorFromUnits, multiplyMoneyMinorByQuantity, parseMoneyMinorString, parseQuantityString } from '../lib/exact-values.ts';
import { postBusinessDocument } from './journal-service.ts';
import type { PostedJournalResult } from './types.ts';
import { legacyQtyCostMinor } from './inventory-posting.ts';
import { buildSaleJournalLines } from './posting-rules.ts';
import type { ChannelCustody } from './types.ts';
import { isExactMoneyEm10RetirementComplete } from '../db/exact-money-em10-retirement.ts';

export interface ExactSaleLineInput {
  itemId: number;
  qty: number;
  unitPrice: number;
  discountPercent?: number;
  exactQty?: string;
  exactUnitPriceMinor?: string;
  exactDiscountPercent?: string;
}

export interface ExactSalePaymentInput {
  channelCode: string;
  amount: number;
  bankId?: number;
  exactAmountMinor?: string;
}

export interface ExactSaleInputEvidence {
  lines?: readonly { qty: string; unitPriceMinor: string; discountPercent?: string }[];
  payments?: readonly { amountMinor: string }[];
}

export function exactSaleTotalsInput(
  lines: readonly ExactSaleLineInput[],
  payments: readonly ExactSalePaymentInput[],
  exactInput?: ExactSaleInputEvidence,
): { lines: ExactSaleLineInput[]; payments: ExactSalePaymentInput[] } {
  if (exactInput === undefined) return { lines: [...lines], payments: [...payments] };
  return {
    lines: lines.map((line, index) => {
      const exact = exactInput.lines?.[index];
      if (exact === undefined) throw new Error('legacy and exact sale inputs conflict');
      return {
        ...line,
        exactQty: exact.qty,
        exactUnitPriceMinor: exact.unitPriceMinor,
        ...(exact.discountPercent === undefined ? {} : { exactDiscountPercent: exact.discountPercent }),
      };
    }),
    payments: payments.map((payment, index) => {
      const exact = exactInput.payments?.[index];
      if (exact === undefined) throw new Error('legacy and exact sale inputs conflict');
      return { ...payment, exactAmountMinor: exact.amountMinor };
    }),
  };
}

function minorUnits(value: number): bigint {
  return roundHalfUpToMinorUnits(parseExactDecimal(value), 2);
}

function discountMinor(grossExact: ReturnType<typeof parseExactDecimal>, discountPercent: number | string): bigint {
  if (discountPercent === 0 || discountPercent === '0') return 0n;
  const percent = parseExactDecimal(discountPercent);
  const scaled = multiplyExactDecimal(grossExact, percent);
  return roundHalfUpToMinorUnits(divideExactDecimal(scaled, parseExactDecimal(100)), 2);
}

export interface ExactSaleTotals {
  collectibleMinor: bigint;
  totalPaidMinor: bigint;
  changeMinor: bigint;
  lines: Array<{
    itemId: number;
    qty: number;
    amountMinor: bigint;
    discountMinor: bigint;
  }>;
  payments: Array<ExactSalePaymentInput & { amountMinor: bigint }>;
}

export function exactSaleTotals(lines: ExactSaleLineInput[], payments: ExactSalePaymentInput[], financedMinor = 0n): ExactSaleTotals {
  const exactLines = lines.map((line) => {
    const qtyDecimal = parseExactDecimal(line.exactQty ?? line.qty);
    const unitPriceDecimal = line.exactUnitPriceMinor === undefined
      ? parseExactDecimal(line.unitPrice)
      : parseExactDecimal(formatMoneyMajorDecimalString(parseMoneyMinorString(line.exactUnitPriceMinor)));
    const grossExact = multiplyExactDecimal(qtyDecimal, unitPriceDecimal);
    const amountMinor = roundHalfUpToMinorUnits(grossExact, 2);
    const lineDiscountMinor = discountMinor(grossExact, line.exactDiscountPercent ?? line.discountPercent ?? 0);
    return { itemId: line.itemId, qty: line.qty, amountMinor, discountMinor: lineDiscountMinor };
  });
  const exactPayments = payments.map((payment) => ({
    ...payment,
    amountMinor: payment.exactAmountMinor === undefined
      ? minorUnits(payment.amount)
      : parseMoneyMinorString(payment.exactAmountMinor).units,
  }));
  const collectibleMinor = exactLines.reduce((sum, line) => sum + line.amountMinor - line.discountMinor, 0n);
  const totalPaidMinor = exactPayments.reduce((sum, payment) => sum + payment.amountMinor, 0n);
  if (totalPaidMinor + financedMinor < collectibleMinor) throw new Error('payment total is less than sale total');
  const changeMinor = totalPaidMinor + financedMinor - collectibleMinor;
  if (changeMinor > totalPaidMinor) throw new Error('financed amount exceeds sale due');
  return {
    collectibleMinor,
    totalPaidMinor,
    changeMinor,
    lines: exactLines,
    payments: exactPayments,
  };
}

export function assertStoredMoneyMatchesExact(storedValue: number, exactMinor: bigint, label: string): void {
  if (minorUnits(storedValue) !== exactMinor) {
    throw new Error(`stored money ${label} does not match exact sale total`);
  }
}

function custodyForChannel(db: DatabaseSync, channelCode: string): { custody: ChannelCustody; bankId?: number } {
  const row = db.prepare(`
    SELECT custody, bank_id AS bankId FROM accounting_channel_custody_versions
    WHERE channel_code = ? AND active = 1
  `).get(channelCode) as { custody: ChannelCustody; bankId: number | null } | undefined;
  if (!row) throw new Error(`active channel custody mapping missing for ${channelCode}`);
  return { custody: row.custody, ...(row.bankId === null ? {} : { bankId: row.bankId }) };
}

export function postSaleAccountingJournal(db: DatabaseSync, input: {
  refId: string;
  locationId: number;
  cashSessionId: number;
  actorContext: ActorContext;
  idempotencyKey: string;
  lines: ExactSaleLineInput[];
  payments: ExactSalePaymentInput[];
  movementIdsByLine: number[];
  note?: string;
  approvalId?: string;
  monetaryPayments?: ExactSalePaymentInput[];
  exactInput?: ExactSaleInputEvidence;
  financing?: { amountMinor: bigint; counterpartyType: string; counterpartyId: string };
  businessWrite?: (journalId: string) => void;
}): PostedJournalResult {
  const monetaryPayments = input.monetaryPayments ?? input.payments;
  const totalsInput = exactSaleTotalsInput(input.lines, monetaryPayments, input.exactInput);
  const totals = exactSaleTotals(totalsInput.lines, totalsInput.payments, input.financing?.amountMinor ?? 0n);
  const retired = isExactMoneyEm10RetirementComplete(db);
  const movementStatement = db.prepare(retired
    ? 'SELECT id, unit_cost_minor AS unitCostMinor FROM movements WHERE id = ?'
    : 'SELECT id, unit_cost AS unitCost FROM movements WHERE id = ?');
  movementStatement.setReadBigInts(true);
  const accountingLines = totals.lines.map((line, index) => {
    const movementId = input.movementIdsByLine[index];
    const movement = movementStatement.get(movementId) as { id: number; unitCost: number | null; unitCostMinor: bigint | number | null } | undefined;
    if (movement === undefined) throw new Error('sale movement cost evidence missing');
    let costMinor: bigint;
    if (retired) {
      if (movement.unitCostMinor === null) throw new Error('sale movement exact cost evidence missing');
      const qtyText = input.exactInput?.lines?.[index]?.qty;
      if (qtyText === undefined) throw new Error('sale movement exact quantity evidence missing');
      const unitCostMinor = typeof movement.unitCostMinor === 'bigint' ? movement.unitCostMinor : BigInt(movement.unitCostMinor);
      costMinor = multiplyMoneyMinorByQuantity(moneyMinorFromUnits(unitCostMinor), parseQuantityString(qtyText), 'half-up').units;
    } else {
      if (movement.unitCost === null) throw new Error('sale movement cost evidence missing');
      costMinor = legacyQtyCostMinor(line.qty, movement.unitCost);
    }
    return {
      itemId: line.itemId,
      sourceLineId: String(movementId),
      amountMinor: line.amountMinor,
      discountMinor: line.discountMinor,
      costMinor,
      taxRateBasisPoints: 0,
    };
  });

  let cashGrossMinor = 0n;
  const nonCashTenders: Array<{ channelCode: string; custody: ChannelCustody; grossMinor: bigint; changeMinor: bigint; bankId?: number }> = [];
  for (const payment of totals.payments) {
    const custody = custodyForChannel(db, payment.channelCode);
    const bankId = payment.bankId ?? custody.bankId;
    if (custody.custody === 'cash_drawer') {
      cashGrossMinor += payment.amountMinor;
    } else {
      nonCashTenders.push({
        channelCode: payment.channelCode,
        custody: custody.custody,
        grossMinor: payment.amountMinor,
        changeMinor: 0n,
        ...(bankId === undefined ? {} : { bankId }),
      });
    }
  }
  const tenders = [
    ...(cashGrossMinor > 0n || totals.changeMinor > 0n
      ? [{ channelCode: 'cash', custody: 'cash_drawer' as const, grossMinor: cashGrossMinor, changeMinor: totals.changeMinor }]
      : []),
    ...nonCashTenders,
  ];

  const journalLines = buildSaleJournalLines({
    locationId: input.locationId,
    cashSessionId: input.cashSessionId,
    taxMode: 'none',
    lines: accountingLines,
    tenders,
    ...(input.financing === undefined ? {} : { financing: input.financing }),
  });
  return postBusinessDocument(db, {
    sourceType: 'sale',
    sourceId: `sale:${input.refId}`,
    sourceEventVersion: 1,
    documentDate: new Date().toISOString().slice(0, 10),
    idempotencyKey: input.idempotencyKey,
    actor: input.actorContext,
    payload: {
      refId: input.refId,
      locationId: input.locationId,
      cashSessionId: input.cashSessionId,
      lines: totals.lines.map((line, index) => ({
        itemId: line.itemId,
        qty: String(line.qty),
        amountMinor: line.amountMinor.toString(10),
        discountMinor: line.discountMinor.toString(10),
        sourceLineId: String(input.movementIdsByLine[index]),
      })),
      payments: totals.payments.map((payment) => ({
        channelCode: payment.channelCode,
        bankId: payment.bankId ?? null,
        amountMinor: payment.amountMinor.toString(10),
      })),
      collectibleMinor: totals.collectibleMinor.toString(10),
      totalPaidMinor: totals.totalPaidMinor.toString(10),
      totalTenderedMinor: totals.totalPaidMinor.toString(10),
      totalFinancedMinor: (input.financing?.amountMinor ?? 0n).toString(10),
      changeMinor: totals.changeMinor.toString(10),
      taxMode: 'none',
    },
    lines: journalLines,
    ...(input.approvalId === undefined ? {} : { approvalId: input.approvalId }),
    reason: input.note ?? 'sale document posting',
    memo: `sale ${input.refId}`,
    ...(input.businessWrite === undefined ? {} : { businessWrite: input.businessWrite }),
  });
}
