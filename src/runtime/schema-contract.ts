import type { DatabaseSync } from 'node:sqlite';
import { SCHEMA_VERSION } from '../db/schema.ts';
import { EXACT_MONEY_EM6_SCHEMA_VERSION } from '../db/exact-money-em6-migration.ts';
import { EXACT_MONEY_EM7_SCHEMA_VERSION } from '../db/exact-money-em7-migration.ts';
import { EXACT_MONEY_EM8_SCHEMA_VERSION } from '../db/exact-money-credit-policy-migration.ts';
import { EXACT_MONEY_EM9_SCHEMA_VERSION, EXACT_MONEY_EM9_AUTHORITY_KEY } from '../db/exact-money-em9-cutover.ts';
import { EXACT_MONEY_EM10_SCHEMA_VERSION } from '../db/exact-money-em10-retirement.ts';

export const EXACT_MONEY_LANE_SCHEMA_VERSIONS = Object.freeze([
  EXACT_MONEY_EM6_SCHEMA_VERSION,
  EXACT_MONEY_EM7_SCHEMA_VERSION,
  EXACT_MONEY_EM8_SCHEMA_VERSION,
  EXACT_MONEY_EM9_SCHEMA_VERSION,
  EXACT_MONEY_EM10_SCHEMA_VERSION,
] as const);
export const EXACT_MONEY_FINAL_SCHEMA_VERSION = EXACT_MONEY_EM10_SCHEMA_VERSION;

export type RuntimeSchemaCoherence =
  | { readonly kind: 'base-schema'; readonly schemaVersion: typeof SCHEMA_VERSION }
  | { readonly kind: 'exact-money-em9-dual-write'; readonly schemaVersion: typeof EXACT_MONEY_EM9_SCHEMA_VERSION }
  | { readonly kind: 'exact-money-final'; readonly schemaVersion: typeof EXACT_MONEY_EM10_SCHEMA_VERSION }
  | { readonly kind: 'exact-money-incomplete'; readonly schemaVersion: number; readonly detail: string }
  | { readonly kind: 'unsupported-schema'; readonly schemaVersion: number; readonly detail: string }
  | { readonly kind: 'incoherent-schema'; readonly schemaVersion: number; readonly detail: string };

export function databaseSchemaVersion(db: DatabaseSync): number {
  const row = db.prepare('PRAGMA user_version').get() as { user_version: unknown } | undefined;
  return Number(row?.user_version ?? -1);
}

export function isExactMoneyLaneSchemaVersion(version: number): boolean {
  return (EXACT_MONEY_LANE_SCHEMA_VERSIONS as readonly number[]).includes(version);
}

export function isBackupAwareSchemaVersion(version: number): boolean {
  return version === SCHEMA_VERSION || isExactMoneyLaneSchemaVersion(version);
}

function tableExists(db: DatabaseSync, table: string): boolean {
  return db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name=?").get(table) !== undefined;
}

function columnNames(db: DatabaseSync, table: string): Set<string> {
  return new Set((db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map((row) => row.name));
}

function activationCoherence(db: DatabaseSync): 'missing' | 'dormant' | 'active' | 'incoherent' {
  if (!tableExists(db, 'exact_money_cutover_states')) return 'missing';
  const row = db.prepare('SELECT status,activation_report_hash FROM exact_money_cutover_states WHERE authority_key=?').get(EXACT_MONEY_EM9_AUTHORITY_KEY) as { status: string; activation_report_hash: string | null } | undefined;
  if (!row) return 'missing';
  if (row.status === 'dormant') return 'dormant';
  if (row.status !== 'active' || row.activation_report_hash === null) return 'incoherent';
  if (!tableExists(db, 'exact_money_em9_activation_reports')) return 'incoherent';
  const report = db.prepare('SELECT 1 AS found FROM exact_money_em9_activation_reports WHERE report_hash=?').get(row.activation_report_hash);
  return report === undefined ? 'incoherent' : 'active';
}

function retirementCoherence(db: DatabaseSync): 'missing' | 'dormant' | 'retired' | 'incoherent' {
  if (!tableExists(db, 'exact_money_em10_retirement_state')) return 'missing';
  const row = db.prepare("SELECT status,retirement_report_hash FROM exact_money_em10_retirement_state WHERE authority_key='legacy_numeric_compatibility'").get() as { status: string; retirement_report_hash: string | null } | undefined;
  if (!row) return 'missing';
  if (row.status === 'dormant') return 'dormant';
  if (row.status !== 'retired' || row.retirement_report_hash === null) return 'incoherent';
  if (!tableExists(db, 'exact_money_em10_retirement_reports')) return 'incoherent';
  const report = db.prepare('SELECT 1 AS found FROM exact_money_em10_retirement_reports WHERE report_hash=?').get(row.retirement_report_hash);
  return report === undefined ? 'incoherent' : 'retired';
}

function hasDualWriteItemShape(db: DatabaseSync): boolean {
  const columns = columnNames(db, 'items');
  return columns.has('price') && columns.has('price_minor');
}

function hasExactOnlyItemShape(db: DatabaseSync): boolean {
  const columns = columnNames(db, 'items');
  return !columns.has('price') && columns.has('price_minor');
}

export function classifyRuntimeSchemaCoherence(db: DatabaseSync): RuntimeSchemaCoherence {
  const schemaVersion = databaseSchemaVersion(db);
  if (schemaVersion === SCHEMA_VERSION) {
    if (tableExists(db, 'exact_money_cutover_states') || tableExists(db, 'exact_money_em10_retirement_state')) {
      return { kind: 'incoherent-schema', schemaVersion, detail: 'base schema carries exact-money authority state; manual version rewriting is refused' };
    }
    return { kind: 'base-schema', schemaVersion };
  }
  if (!isExactMoneyLaneSchemaVersion(schemaVersion)) {
    return { kind: 'unsupported-schema', schemaVersion, detail: 'schema version is neither the base production schema nor a recognized exact-money lane schema' };
  }
  if (schemaVersion < EXACT_MONEY_EM9_SCHEMA_VERSION) {
    return { kind: 'exact-money-incomplete', schemaVersion, detail: 'EM-6..EM-8 conversion schemas are quiet-window maintenance states, not operational runtime states' };
  }
  const activation = activationCoherence(db);
  if (activation === 'missing' || activation === 'dormant') {
    return { kind: 'exact-money-incomplete', schemaVersion, detail: 'EM-9 exact authority has not been activated; operational writes remain stopped inside the maintenance window' };
  }
  if (activation === 'incoherent') {
    return { kind: 'incoherent-schema', schemaVersion, detail: 'EM-9 activation marker does not match immutable activation evidence' };
  }
  if (schemaVersion === EXACT_MONEY_EM9_SCHEMA_VERSION) {
    if (!hasDualWriteItemShape(db)) return { kind: 'incoherent-schema', schemaVersion, detail: 'EM-9 dual-write schema is missing the legacy/exact item price pair' };
    return { kind: 'exact-money-em9-dual-write', schemaVersion: EXACT_MONEY_EM9_SCHEMA_VERSION };
  }
  const retirement = retirementCoherence(db);
  if (retirement === 'missing' || retirement === 'dormant') {
    return { kind: 'exact-money-incomplete', schemaVersion, detail: 'EM-10 retirement control is still dormant; operational traffic must wait for the destructive retirement gate or rollback' };
  }
  if (retirement === 'incoherent') {
    return { kind: 'incoherent-schema', schemaVersion, detail: 'EM-10 retirement marker does not match immutable retirement evidence' };
  }
  if (!hasExactOnlyItemShape(db)) {
    return { kind: 'incoherent-schema', schemaVersion, detail: 'EM-10 retired schema does not have the exact-only item price shape' };
  }
  return { kind: 'exact-money-final', schemaVersion: EXACT_MONEY_EM10_SCHEMA_VERSION };
}
