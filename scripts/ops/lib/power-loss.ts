import { DatabaseSync } from 'node:sqlite';
import type { OpsCheckItem, OpsCheckStatus } from './preflight.ts';

export interface PhysicalPowerLossEvidence {
  readonly machineLabel: string;
  readonly upsModel: string;
  readonly batteryAgeMonths: number;
  readonly witness: string;
  readonly powerPulledAt: string;
  readonly powerRestoredAt: string;
  readonly smokeTestPassed: boolean;
}

export interface PowerLossRecoveryReport {
  readonly overallStatus: OpsCheckStatus;
  readonly items: readonly OpsCheckItem[];
  readonly generatedAt: string;
}

function item(id: string, label: string, pass: boolean, detail: string, action?: string): OpsCheckItem {
  return { id, label, status: pass ? 'PASS' : 'FAIL', detail, ...(action ? { action } : {}) };
}
function rows(db: DatabaseSync, sql: string): Array<Record<string, unknown>> { return db.prepare(sql).all() as Array<Record<string, unknown>>; }
function count(db: DatabaseSync, sql: string): number { return Number((db.prepare(sql).get() as { c: number }).c); }
function validIso(value: string): boolean { return value.length > 0 && Number.isFinite(Date.parse(value)); }

function sqliteRecovery(db: DatabaseSync): OpsCheckItem {
  const integrity = String((db.prepare('PRAGMA integrity_check').get() as {integrity_check:string}).integrity_check);
  const fk = db.prepare('PRAGMA foreign_key_check').all().length;
  const journal = String((db.prepare('PRAGMA journal_mode').get() as {journal_mode:string}).journal_mode);
  const synchronous = Number((db.prepare('PRAGMA synchronous').get() as {synchronous:number}).synchronous);
  const pass = integrity === 'ok' && fk === 0;
  return item('sqlite-recovery','Recovery SQLite setelah power-loss',pass,`integrity_check=${integrity}; foreign_key_violations=${fk}; journal=${journal}; synchronous=${synchronous}`,pass?undefined:'Database drill rusak; jangan klaim drill pass.');
}

function committedBatches(db: DatabaseSync): OpsCheckItem {
  const groups = rows(db,'SELECT batch_id,COUNT(*) AS rows_in_batch,SUM(exact_minor) AS exact_minor_sum FROM drill_power_loss_batches WHERE batch_id BETWEEN 1 AND 24 GROUP BY batch_id ORDER BY batch_id');
  const pass = groups.length === 24 && groups.every((row) => {
    const batch = Number(row.batch_id);
    return Number(row.rows_in_batch) === 5 && Number(row.exact_minor_sum) === [1,2,3,4,5].reduce((sum,rowNo) => sum + batch*1000+rowNo,0);
  });
  return item('committed-batch-atomicity','Batch committed tetap utuh',pass,pass?'24 batch committed lengkap 5 rows dan exact_minor cocok':`hanya ${groups.length}/24 batch valid atau isi batch tidak lengkap`,pass?undefined:'Committed data berubah/hilang; investigasi durability hardware.');
}

function partialRollback(db: DatabaseSync): OpsCheckItem {
  const partial = count(db,'SELECT COUNT(*) AS c FROM drill_power_loss_batches WHERE batch_id=25');
  const partialMovements = count(db,"SELECT COUNT(*) AS c FROM movements WHERE ref_id='power-loss-batch-25'");
  const pass = partial === 0 && partialMovements === 0;
  return item('partial-batch-rollback','Batch in-flight rollback atomic',pass,`partial_rows=${partial}; partial_movements=${partialMovements}`,pass?undefined:'Transaksi partial terlihat setelah crash; ini kegagalan atomicity serius.');
}

function physicalEvidence(evidence: PhysicalPowerLossEvidence): OpsCheckItem {
  const problems: string[] = [];
  if (!evidence.machineLabel.trim()) problems.push('machine label kosong');
  if (!evidence.upsModel.trim()) problems.push('model UPS kosong');
  if (!Number.isInteger(evidence.batteryAgeMonths) || evidence.batteryAgeMonths < 0) problems.push('umur baterai UPS tidak valid');
  if (!evidence.witness.trim()) problems.push('nama saksi kosong');
  if (!validIso(evidence.powerPulledAt)) problems.push('waktu cabut listrik tidak valid');
  if (!validIso(evidence.powerRestoredAt)) problems.push('waktu listrik pulih tidak valid');
  if (validIso(evidence.powerPulledAt) && validIso(evidence.powerRestoredAt) && Date.parse(evidence.powerRestoredAt) <= Date.parse(evidence.powerPulledAt)) problems.push('waktu pulih harus setelah waktu cabut');
  if (evidence.smokeTestPassed !== true) problems.push('smoke test aplikasi belum dinyatakan pass oleh owner');
  const pass = problems.length === 0;
  return item('physical-evidence','Evidence fisik owner/UPS',pass,pass?'attestation fisik lengkap; ini bukti owner, bukan simulasi software':problems.join('; '),pass?undefined:'Lengkapi evidence fisik bertanda tangan owner sebelum klaim readiness.');
}

export function evaluatePowerLossRecovery(input: { readonly dbPath: string; readonly ownerEvidence: PhysicalPowerLossEvidence; readonly now?: Date }): PowerLossRecoveryReport {
  let db: DatabaseSync | undefined;
  try {
    db = new DatabaseSync(input.dbPath, { readOnly: true });
    const items = [sqliteRecovery(db), committedBatches(db), partialRollback(db), physicalEvidence(input.ownerEvidence)];
    return { overallStatus: items.every((entry) => entry.status === 'PASS') ? 'PASS' : 'FAIL', items, generatedAt: (input.now ?? new Date()).toISOString() };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const items = [item('sqlite-recovery','Recovery SQLite setelah power-loss',false,`database drill gagal dibuka: ${detail}`,'Periksa path drill; jangan edit database.')];
    return { overallStatus:'FAIL', items, generatedAt:(input.now ?? new Date()).toISOString() };
  } finally { db?.close(); }
}

export function buildPowerLossInstructions(state: { readonly workDir: string; readonly dbPath: string; readonly writerPid?: number }): string {
  return [
    'DRILL POWER-LOSS HARDWARE NYATA',
    `Workdir: ${state.workDir}`,
    `Database drill: ${state.dbPath}`,
    `Writer burst PID: ${state.writerPid ?? 'belum dimulai'}`,
    '',
    'Langkah owner:',
    '1. Pastikan ini mesin POS nyata pada maintenance window dan bukan database produksi.',
    '2. Writer burst sudah dikonfirmasi berada di batch in-flight sebelum prepare PASS; tidak ada output tambahan yang perlu ditunggu.',
    '3. Cabut listrik di input UPS secara fisik. Jangan shutdown rapi.',
    '4. Pulihkan listrik, boot mesin, dan catat jam cabut/pulih, model UPS, umur baterai, dan saksi.',
    '5. Jalankan script ini dengan subcommand verify pada workdir yang sama.',
    '',
    'Batas bukti: process kill/software simulation bukan bukti otomatis kesiapan hardware. PASS hanya attestation owner setelah integrity, atomicity, dan smoke test pass.',
  ].join('\n');
}
