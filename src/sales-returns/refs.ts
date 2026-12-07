import type { DatabaseSync } from 'node:sqlite';

function periodNow(): string {
  const now = new Date();
  return `${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(now.getUTCFullYear()).slice(-2)}`;
}
function locationCode(db: DatabaseSync, locationId: number): string {
  const row = db.prepare('SELECT code FROM locations WHERE id = ?').get(locationId) as { code: string } | undefined;
  if (!row) throw new Error('location not found');
  return row.code;
}

export function nextSalesReturnRef(db: DatabaseSync, type: 'RJ' | 'RV', locationId: number): string {
  const period = periodNow();
  const row = db.prepare(`
    INSERT INTO document_ref_sequences(document_type, location_id, period, next_seq)
    VALUES (?, ?, ?, 1)
    ON CONFLICT(document_type, location_id, period) DO UPDATE SET next_seq = next_seq + 1
    RETURNING next_seq
  `).get(type, locationId, period) as { next_seq: number | bigint };
  return `${Number(row.next_seq)}/${type}/${locationCode(db, locationId)}/${period}`;
}
