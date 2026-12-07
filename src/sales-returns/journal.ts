import type { JournalDimensions, JournalLineInput } from '../accounting/types.ts';

function line(slot: string, amount: bigint, debit: boolean, dimensions: JournalDimensions): JournalLineInput {
  if (amount <= 0n) throw new Error('journal line amount must be positive');
  return { accountSlot: slot, ...(debit ? { debitMinor: amount } : { creditMinor: amount }), dimensions };
}

export function buildSalesReturnJournalLines(input: {
  locationId: number;
  cashSessionId?: number;
  channelCode: string;
  bankId?: number | null;
  cashAmountMinor: bigint;
  externalAmountMinor: bigint;
  lines: Array<{ lineId: string; itemId: number; grossReversalMinor: bigint; discountReversalMinor: bigint; costReversalMinor: bigint }>;
  inverse?: boolean;
}): JournalLineInput[] {
  const gross = input.lines.reduce((sum, row) => sum + row.grossReversalMinor, 0n);
  const discount = input.lines.reduce((sum, row) => sum + row.discountReversalMinor, 0n);
  const cost = input.lines.reduce((sum, row) => sum + row.costReversalMinor, 0n);
  const inv = input.inverse === true;
  const out: JournalLineInput[] = [];
  const base = { locationId: input.locationId };
  if (gross > 0n) out.push(line('sale.revenue', gross, !inv, base));
  if (discount > 0n) out.push(line('sale.discount', discount, inv, base));
  if (input.cashAmountMinor > 0n) {
    if (input.cashSessionId === undefined) throw new Error('cash session required');
    out.push(line('sale.asset.cash', input.cashAmountMinor, inv, { locationId: input.locationId, cashSessionId: input.cashSessionId }));
  }
  if (input.externalAmountMinor > 0n) {
    const dimensions: JournalDimensions = { locationId: input.locationId, paymentChannelCode: input.channelCode, ...(input.bankId == null ? {} : { bankId: input.bankId }) };
    out.push(line('refund.payable', input.externalAmountMinor, inv, dimensions));
  }
  for (const row of input.lines) {
    if (row.costReversalMinor <= 0n) continue;
    const dimensions = { itemId: row.itemId, locationId: input.locationId, sourceLineId: row.lineId };
    out.push(line('inventory.asset', row.costReversalMinor, !inv, dimensions));
    out.push(line('sale.cogs', row.costReversalMinor, inv, dimensions));
  }
  if (cost === 0n && input.lines.every((row) => row.costReversalMinor === 0n)) {
    // damaged-only returns are valid; inventory/COGS are intentionally absent.
  }
  return out;
}

export function buildRefundClaimVerificationJournalLines(input: {
  locationId: number;
  channelCode: string;
  bankId?: number | null;
  custody: 'bank_direct' | 'provider_custody';
  amountMinor: bigint;
  transferReference: string;
}): JournalLineInput[] {
  const dimensions: JournalDimensions = {
    locationId: input.locationId,
    paymentChannelCode: input.channelCode,
    transferReference: input.transferReference,
    ...(input.bankId == null ? {} : { bankId: input.bankId }),
  };
  return [
    line('refund.payable', input.amountMinor, true, dimensions),
    line(input.custody === 'bank_direct' ? 'sale.asset.bank' : 'sale.asset.clearing', input.amountMinor, false, dimensions),
  ];
}
