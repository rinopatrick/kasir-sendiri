import type { DatabaseSync } from 'node:sqlite';
import { moneyMinorFromUnits, serializeExactValue } from '../lib/exact-values.ts';
import { exactSqliteBigInt } from '../lib/sqlite-bigint.ts';
import { transacted } from '../posting.ts';

export interface OpenReceivableExposure {
  readonly documentId: string;
  readonly dueDate: string;
  readonly outstandingAmountMinor: string;
}

export interface CustomerCounterpartyBridgeResult {
  readonly counterpartyId: string;
  readonly customerId: string;
  readonly created: boolean;
  readonly reactivated: boolean;
}

export interface CustomerCounterpartyBackfillResult {
  readonly customers: number;
  readonly created: number;
  readonly reactivated: number;
  readonly existing: number;
}

function nonEmptyText(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') throw new TypeError(`${field} must be non-empty string`);
  return value;
}

export function openReceivablesForPolicy(db: DatabaseSync, customerId: string): OpenReceivableExposure[] {
  const id = nonEmptyText(customerId, 'customerId');
  const statement = db.prepare(`
    SELECT rd.id AS document_id, rd.due_date, rod.outstanding_minor
    FROM receivable_documents rd
    JOIN receivable_outstanding_projection rod ON rod.receivable_id = rd.id
    WHERE rd.customer_id = ?
      AND rod.outstanding_minor > 0
      AND rod.derived_status IN ('open', 'partial')
    ORDER BY rd.due_date, rd.id
  `);
  statement.setReadBigInts(true);
  return (statement.all(id) as Array<Record<string, unknown>>).map((row) => Object.freeze({
    documentId: nonEmptyText(row.document_id, 'document_id'),
    dueDate: nonEmptyText(row.due_date, 'due_date'),
    outstandingAmountMinor: serializeExactValue(moneyMinorFromUnits(exactSqliteBigInt(row.outstanding_minor, 'receivable exposure outstanding_minor'))),
  }));
}

function customerRow(db: DatabaseSync, customerId: string): { id: string; display_name: string } {
  const row = db.prepare('SELECT id, display_name FROM customers WHERE id = ?').get(customerId) as { id: string; display_name: string } | undefined;
  if (!row) throw new Error('customer not found');
  return row;
}

export function ensureCustomerCounterparty(db: DatabaseSync, customerId: string, createdBy = 'system'): CustomerCounterpartyBridgeResult {
  const id = nonEmptyText(customerId, 'customerId');
  nonEmptyText(createdBy, 'createdBy');
  const customer = customerRow(db, id);
  const existing = db.prepare('SELECT id, type, active FROM accounting_counterparties WHERE id = ?').get(id) as { id: string; type: string; active: number } | undefined;
  if (existing) {
    if (existing.type !== 'customer') throw new Error('customer counterparty id conflicts with non-customer ledger lineage');
    if (Number(existing.active) === 1) return Object.freeze({ counterpartyId: id, customerId: id, created: false, reactivated: false });
    db.prepare('UPDATE accounting_counterparties SET active = 1 WHERE id = ?').run(id);
    return Object.freeze({ counterpartyId: id, customerId: id, created: false, reactivated: true });
  }
  db.prepare(`
    INSERT INTO accounting_counterparties(id, type, display_name, active, created_by)
    VALUES (?, 'customer', ?, 1, ?)
  `).run(id, customer.display_name, createdBy);
  return Object.freeze({ counterpartyId: id, customerId: id, created: true, reactivated: false });
}

export function backfillCustomerCounterparties(db: DatabaseSync, createdBy = 'system'): CustomerCounterpartyBackfillResult {
  nonEmptyText(createdBy, 'createdBy');
  return transacted(db, () => {
    const customers = db.prepare('SELECT id FROM customers ORDER BY id').all() as Array<{ id: string }>;
    let created = 0;
    let reactivated = 0;
    let existing = 0;
    for (const customer of customers) {
      const result = ensureCustomerCounterparty(db, customer.id, createdBy);
      if (result.created) created += 1;
      else if (result.reactivated) reactivated += 1;
      else existing += 1;
    }
    return Object.freeze({ customers: customers.length, created, reactivated, existing });
  });
}
