import type { DatabaseSync } from 'node:sqlite';
import { requireCapability } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';

export interface NonCashClaimReportRow {
  saleRef: string;
  allocationId: number;
  locationId: number;
  postedAt: string;
  channelCode: string;
  bankId: number | null;
  bankLabel: string | null;
  amountMinor: string;
  claimState: 'unverified_external_claim';
}

export interface NonCashClaimReport {
  rows: NonCashClaimReportRow[];
  totals: { rowCount: number; amountMinor: string };
}

export function readNonCashClaimReport(db: DatabaseSync, input: {
  actorContext: ActorContext;
  from: string;
  to: string;
  locationId?: number;
}): NonCashClaimReport {
  const fraudAccess = requireCapability(db, input.actorContext, 'fraud.read');
  if (!fraudAccess.allowed) throw new Error('fraud permission denied');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.from) || !/^\d{4}-\d{2}-\d{2}$/.test(input.to) || input.from > input.to) throw new Error('report date range invalid');
  if (input.locationId !== undefined && (!Number.isSafeInteger(input.locationId) || input.locationId <= 0)) throw new TypeError('locationId invalid');
  const canReadBank = requireCapability(db, input.actorContext, 'payment.bank.read').allowed;
  const params: unknown[] = [input.from, input.to];
  let sql = `SELECT e.allocation_id, e.sale_ref, e.channel_code, e.bank_id, e.amount_minor,
      sd.location_id, sd.created_at, b.name AS bank_name
    FROM fraud_sale_payment_evidence e
    JOIN sale_documents sd ON sd.ref_id = e.sale_ref
    LEFT JOIN banks b ON b.id = e.bank_id
    WHERE e.channel_code <> 'cash' AND date(sd.created_at) BETWEEN date(?) AND date(?)`;
  if (input.locationId !== undefined) {
    sql += ' AND sd.location_id = ?';
    params.push(input.locationId);
  }
  sql += ' ORDER BY sd.created_at, e.allocation_id';
  const statement = db.prepare(sql);
  statement.setReadBigInts(true);
  const rows = (statement.all(...params as never[]) as Array<Record<string, unknown>>).map((row) => ({
    saleRef: String(row.sale_ref),
    allocationId: Number(row.allocation_id),
    locationId: Number(row.location_id),
    postedAt: String(row.created_at),
    channelCode: String(row.channel_code),
    bankId: row.bank_id === null ? null : Number(row.bank_id),
    bankLabel: canReadBank && row.bank_name !== null ? String(row.bank_name) : null,
    amountMinor: BigInt(row.amount_minor as bigint).toString(10),
    claimState: 'unverified_external_claim' as const,
  }));
  let total = 0n;
  for (const row of rows) total += BigInt(row.amountMinor);
  return { rows, totals: { rowCount: rows.length, amountMinor: total.toString(10) } };
}
