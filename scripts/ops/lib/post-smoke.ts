import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { OpsCheckItem, OpsCheckStatus } from './preflight.ts';

export interface PostMigrationSmokeReport {
  readonly overallStatus: OpsCheckStatus;
  readonly items: readonly OpsCheckItem[];
  readonly generatedAt: string;
}

function item(id: string, label: string, pass: boolean, detail: string, action?: string): OpsCheckItem {
  return { id, label, status: pass ? 'PASS' : 'FAIL', detail, ...(action ? { action } : {}) };
}
function sha256(bytes: Uint8Array): string { return createHash('sha256').update(bytes).digest('hex'); }
function tableExists(db: DatabaseSync, table: string): boolean {
  return db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table) !== undefined;
}
function columns(db: DatabaseSync, table: string): Set<string> {
  if (!tableExists(db, table)) return new Set();
  return new Set((db.prepare(`SELECT name FROM pragma_table_info(?)`).all(table) as Array<{name:string}>).map((row) => row.name));
}
function objectExists(db: DatabaseSync, type: string, name: string): boolean {
  return db.prepare('SELECT 1 FROM sqlite_master WHERE type=? AND name=?').get(type, name) !== undefined;
}
function count(db: DatabaseSync, sql: string): number {
  return Number((db.prepare(sql).get() as { c: number }).c);
}
function hash(value: unknown): boolean { return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value); }

function sqliteIntegrity(db: DatabaseSync): OpsCheckItem {
  const integrity = String((db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check);
  const fk = db.prepare('PRAGMA foreign_key_check').all().length;
  const pass = integrity === 'ok' && fk === 0;
  return item('sqlite-integrity','Integritas SQLite pasca-migrasi',pass,`integrity_check=${integrity}; foreign_key_violations=${fk}`,pass?undefined:'STOP; jangan buka traffic POS.');
}
function finalSchema(db: DatabaseSync): OpsCheckItem {
  const version = Number((db.prepare('PRAGMA user_version').get() as {user_version:number}).user_version);
  const pass = version === 905;
  return item('final-schema','Schema final exact-money',pass,`PRAGMA user_version=${version}; target 905`,pass?undefined:'STOP; schema masih maintenance/bukan final.');
}
function retirement(db: DatabaseSync): OpsCheckItem {
  const problems: string[] = [];
  if (!tableExists(db,'exact_money_em10_retirement_state')) problems.push('tabel retirement state hilang');
  if (!tableExists(db,'exact_money_em10_retirement_reports')) problems.push('tabel retirement report hilang');
  if (problems.length === 0) {
    const rows = db.prepare('SELECT status,retired_at,precondition_evidence_hash,retirement_report_hash FROM exact_money_em10_retirement_state').all() as Array<Record<string,unknown>>;
    const row = rows.find((candidate) => candidate.status === 'retired');
    if (rows.length !== 1 || !row) problems.push('harus tepat satu marker retirement berstatus retired');
    else {
      if (!hash(row.precondition_evidence_hash) || !hash(row.retirement_report_hash) || typeof row.retired_at !== 'string') problems.push('marker retirement retired tidak lengkap/malformed');
      const report = db.prepare('SELECT report_hash,precondition_evidence_hash FROM exact_money_em10_retirement_reports WHERE report_hash=?').get(String(row.retirement_report_hash)) as {report_hash:string;precondition_evidence_hash:string}|undefined;
      if (!report) problems.push('immutable retirement report tidak cocok dengan marker');
      else if (report.precondition_evidence_hash !== row.precondition_evidence_hash) problems.push('precondition hash report/marker tidak cocok');
    }
  }
  const pass = problems.length === 0;
  return item('retirement-marker','Marker retirement EM-10',pass,pass?'legacy compatibility retired dengan immutable report yang cocok':problems.join('; '),pass?undefined:'STOP; jangan buka service.');
}

function exactShape(db: DatabaseSync): OpsCheckItem {
  const required: Array<[string,string[]]> = [
    ['items',['price_minor']],
    ['movements',['qty_scaled','unit_cost_minor','unit_price_minor','discount_percent_scaled']],
    ['sale_documents',['total_minor','total_tendered_minor','total_financed_minor','change_minor']],
    ['payment_allocations',['amount_minor']],
    ['cash_sessions',['opening_float_minor','expected_cash_minor','counted_cash_minor','difference_minor']],
    ['receivable_reminder_outbox_items',['amount_minor']],
  ];
  const forbidden: Array<[string,string[]]> = [
    ['items',['price']],
    ['movements',['qty','unit_cost','unit_price','discount_percent']],
    ['sale_documents',['total','total_paid','change_amount']],
    ['payment_allocations',['amount']],
    ['cash_sessions',['opening_float','expected_cash','counted_cash','difference']],
    ['receivable_reminder_outbox_items',['amount']],
  ];
  const problems: string[] = [];
  for (const [table,names] of required) for (const name of names) if (!columns(db,table).has(name)) problems.push(`${table}.${name} hilang`);
  for (const [table,names] of forbidden) for (const name of names) if (columns(db,table).has(name)) problems.push(`legacy mutable ${table}.${name} masih ada`);
  for (const staging of ['exact_money_em6_movement_staging','exact_money_em6_sale_document_staging','exact_money_em6_payment_allocation_staging','exact_money_em6_cash_session_staging']) if (tableExists(db,staging)) problems.push(`staging ${staging} masih ada`);
  if (!objectExists(db,'view','movement_stock_exact')) problems.push('view movement_stock_exact hilang');
  if (objectExists(db,'view','movement_stock')) problems.push('legacy compatibility view movement_stock masih ada');
  const pass = problems.length === 0;
  return item('exact-only-shape','Bentuk schema exact-only',pass,pass?'semua kolom money exact-only ada; legacy mutable/staging/compatibility view sudah retired':problems.join('; '),pass?undefined:'STOP; ini bukan final exact-only state.');
}
function migrationReports(db: DatabaseSync): OpsCheckItem {
  const problems: string[] = [];
  if (!tableExists(db,'exact_money_migration_reports')) problems.push('tabel exact_money_migration_reports hilang');
  else {
    for (const slice of ['em6','em7','em8','em10']) {
      const row = db.prepare('SELECT rejected_row_count,report_hash FROM exact_money_migration_reports WHERE slice_id=?').get(slice) as {rejected_row_count:number;report_hash:string}|undefined;
      if (!row) problems.push(`report ${slice} hilang`);
      else {
        if (Number(row.rejected_row_count) !== 0) problems.push(`report ${slice} memiliki rejected rows`);
        if (!hash(row.report_hash)) problems.push(`report hash ${slice} malformed`);
      }
    }
  }
  const pass = problems.length === 0;
  return item('migration-reports','Report migration immutable',pass,pass?'report em6/em7/em8/em10 ada, hash valid, rejected rows nol':problems.join('; '),pass?undefined:'STOP; evidence migration tidak lengkap.');
}

function finalBackup(db: DatabaseSync): OpsCheckItem {
  const problems: string[] = [];
  if (!tableExists(db,'backup_inventory') || !tableExists(db,'backup_payload_protection')) {
    problems.push('tabel backup inventory/protection hilang');
  } else {
    const backup = db.prepare('SELECT id,schema_version,manifest_path,manifest_sha256 FROM backup_inventory ORDER BY backup_sequence DESC LIMIT 1').get() as {id:string;schema_version:number;manifest_path:string;manifest_sha256:string}|undefined;
    if (!backup) problems.push('tidak ada backup final tercatat');
    else {
      if (Number(backup.schema_version) !== 905) problems.push(`backup terakhir schema ${backup.schema_version}, bukan 905`);
      const protection = db.prepare('SELECT payload_path,payload_sha256,payload_bytes FROM backup_payload_protection WHERE backup_id=?').get(backup.id) as {payload_path:string;payload_sha256:string;payload_bytes:number}|undefined;
      if (!protection) problems.push('metadata protected payload backup final hilang');
      else {
        for (const [label,path] of [['manifest',backup.manifest_path],['payload',protection.payload_path]] as const) {
          if (!existsSync(path) || !statSync(path).isFile()) problems.push(`file ${label} backup final hilang: ${path}`);
        }
        if (!problems.some((problem) => problem.startsWith('file manifest'))) {
          const bytes = readFileSync(backup.manifest_path);
          if (sha256(bytes) !== backup.manifest_sha256) problems.push('checksum manifest backup final tidak cocok inventory');
        }
        if (!problems.some((problem) => problem.startsWith('file payload'))) {
          const bytes = readFileSync(protection.payload_path);
          if (sha256(bytes) !== protection.payload_sha256 || bytes.length !== Number(protection.payload_bytes)) problems.push('checksum/ukuran payload backup final tidak cocok protection metadata');
        }
      }
    }
  }
  const pass = problems.length === 0;
  return item('final-backup','Backup final pasca-migrasi',pass,pass?'backup final schema 905 ada; manifest/payload checksum cocok':problems.join('; '),pass?undefined:'Jangan release traffic; buat/verifikasi backup protected final melalui lane resmi.');
}

export function evaluatePostMigrationSmoke(input: { readonly dbPath: string; readonly now?: Date }): PostMigrationSmokeReport {
  let db: DatabaseSync | undefined;
  try {
    db = new DatabaseSync(input.dbPath, { readOnly: true });
    const items = [sqliteIntegrity(db), finalSchema(db), retirement(db), exactShape(db), migrationReports(db), finalBackup(db)];
    return { overallStatus: items.every((entry) => entry.status === 'PASS') ? 'PASS' : 'FAIL', items, generatedAt: (input.now ?? new Date()).toISOString() };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const items = [item('sqlite-integrity','Integritas SQLite pasca-migrasi',false,`database gagal dibuka read-only: ${detail}`,'STOP; jangan buka traffic POS.')];
    return { overallStatus: 'FAIL', items, generatedAt: (input.now ?? new Date()).toISOString() };
  } finally {
    db?.close();
  }
}
