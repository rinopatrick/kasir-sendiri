import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { gunzipSync } from 'node:zlib';
import {
  ExactMoneyEm6MigrationError,
  runExactMoneyEm6Migration,
  type ExactMoneyEm6Report,
} from '../../src/db/exact-money-em6-migration.ts';
import type { ExactMoneyCleansingColumnReport } from '../../src/db/exact-money-conversion.ts';
import { seedEm6CanonicalExecutionEvidence } from '../../tests/helpers/exact-money-em7-execution-evidence.ts';

export const EM6_CHARACTERIZATION_CLOCK_ISO = '2026-12-17T12:00:00.000Z';
const EM6_CHARACTERIZATION_CLOCK_MS = Date.parse(EM6_CHARACTERIZATION_CLOCK_ISO);
const INSTALLATION_ID = 'em6-canonical-characterization-install';
const ACTOR = 'em6-characterization-owner';
const PROCESS = 'em6-canonical-characterization';
const BACKUP_ID = 'em6-canonical-characterization-backup';
const RESTORE_DRILL_VERIFICATION_ID = 4242;

export interface Em6ColumnDigestBaseline {
  readonly table: string;
  readonly column: string;
  readonly rowIdColumn: string;
  readonly targetColumn: string;
  readonly mutable: boolean;
  readonly scannedCount: number;
  readonly convertedCount: number;
  readonly alreadyExactCount: number;
  readonly nullPreservedCount: number;
  readonly rejectedCount: number;
  readonly exactOutputHash: string;
}

export interface Em6RejectedRowSummary {
  readonly table: string;
  readonly column: string;
  readonly rowId: string;
  readonly outcome: string;
  readonly sourceValue: string | null;
  readonly exactOutput: string | null;
  readonly rejectionReason: string | null;
  readonly proposedOwnerAction: string;
}

export interface Em6ReportDigestBaseline {
  readonly fixture: string;
  readonly fixtureUncompressedSha256: string;
  readonly fixtureUncompressedBytes: number;
  readonly status: 'pass' | 'failed_closed';
  readonly checksum: string;
  readonly schemaVersionBefore: number;
  readonly schemaVersionAfter: number;
  readonly foreignKeyCheckPassed: boolean;
  readonly rejectedRows: number;
  readonly topLevelRowCount: number;
  readonly columnCount: number;
  readonly preconditionEvidenceHash: string;
  readonly stagingCounts: unknown;
  readonly columns: readonly Em6ColumnDigestBaseline[];
  readonly rejectedRowSummaries: readonly Em6RejectedRowSummary[];
}

export interface Em6SmallFixtureBaseline {
  readonly deterministicClockIso: string;
  readonly success: Em6ReportDigestBaseline;
  readonly conversionFailure: Em6ReportDigestBaseline;
}

function stringOrNull(value: unknown, label: string): string | null {
  if (typeof value === 'string' || value === null) return value;
  throw new Error(`unexpected ${label} type in EM-6 report: ${typeof value}`);
}

function stringValue(value: unknown, label: string): string {
  if (typeof value === 'string') return value;
  throw new Error(`unexpected ${label} type in EM-6 report: ${typeof value}`);
}

interface PinnedFixture {
  readonly label: 'buildExactMoneyPreMigrationFixture' | 'buildExactMoneyDirtyFloatNoiseFixture';
  readonly artifactFile: string;
  readonly bytes: Uint8Array;
  readonly uncompressedSha256: string;
  readonly uncompressedBytes: number;
}

function loadPinnedFixture(
  label: PinnedFixture['label'],
  artifactFile: string,
): PinnedFixture {
  const compressed = readFileSync(new URL(`./fixtures/${artifactFile}`, import.meta.url));
  const bytes = gunzipSync(compressed);
  return {
    label,
    artifactFile,
    bytes,
    uncompressedSha256: createHash('sha256').update(bytes).digest('hex'),
    uncompressedBytes: bytes.length,
  };
}

function openPinnedFixture(fixture: PinnedFixture): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.deserialize(fixture.bytes);
  return db;
}

function summarizeReport(fixture: PinnedFixture, report: ExactMoneyEm6Report): Em6ReportDigestBaseline {
  const columns = report.columns as readonly ExactMoneyCleansingColumnReport[];
  const rows = report.rows as readonly Record<string, unknown>[];
  return {
    fixture: fixture.label,
    fixtureUncompressedSha256: fixture.uncompressedSha256,
    fixtureUncompressedBytes: fixture.uncompressedBytes,
    status: report.status,
    checksum: report.checksum,
    schemaVersionBefore: report.schemaVersionBefore,
    schemaVersionAfter: report.schemaVersionAfter,
    foreignKeyCheckPassed: report.foreignKeyCheckPassed,
    rejectedRows: report.rejectedRows,
    topLevelRowCount: report.rows.length,
    columnCount: report.columns.length,
    preconditionEvidenceHash: report.preconditionEvidenceHash,
    stagingCounts: report.stagingCounts,
    columns: columns.map((column) => ({
      table: column.table,
      column: column.column,
      rowIdColumn: column.rowIdColumn,
      targetColumn: column.targetColumn,
      mutable: column.mutable,
      scannedCount: column.scannedCount,
      convertedCount: column.convertedCount,
      alreadyExactCount: column.alreadyExactCount,
      nullPreservedCount: column.nullPreservedCount,
      rejectedCount: column.rejectedCount,
      exactOutputHash: column.exactOutputHash,
    })),
    rejectedRowSummaries: rows
      .filter((row) => row.outcome === 'rejected')
      .map((row) => ({
        table: stringValue(row.table, 'rejected row table'),
        column: stringValue(row.column, 'rejected row column'),
        rowId: stringValue(row.rowId, 'rejected row rowId'),
        outcome: stringValue(row.outcome, 'rejected row outcome'),
        sourceValue: stringOrNull(row.sourceValue ?? null, 'rejected row sourceValue'),
        exactOutput: stringOrNull(row.exactOutput ?? null, 'rejected row exactOutput'),
        rejectionReason: stringOrNull(row.rejectionReason ?? null, 'rejected row rejectionReason'),
        proposedOwnerAction: stringValue(row.proposedOwnerAction, 'rejected row proposedOwnerAction'),
      })),
  };
}

function captureScenario(
  label: PinnedFixture['label'],
  artifactFile: string,
): Em6ReportDigestBaseline {
  const fixture = loadPinnedFixture(label, artifactFile);
  const db = openPinnedFixture(fixture);
  let seeded: ReturnType<typeof seedEm6CanonicalExecutionEvidence> | undefined;
  try {
    seeded = seedEm6CanonicalExecutionEvidence(
      db,
      INSTALLATION_ID,
      ACTOR,
      PROCESS,
      BACKUP_ID,
      RESTORE_DRILL_VERIFICATION_ID,
    );
    try {
      const report = runExactMoneyEm6Migration(db, {
        actor: ACTOR,
        process: PROCESS,
        preconditions: seeded.evidence,
      });
      return summarizeReport(fixture, report);
    } catch (error) {
      if (error instanceof ExactMoneyEm6MigrationError) return summarizeReport(fixture, error.report);
      throw error;
    }
  } finally {
    seeded?.cleanup();
    db.close();
  }
}

export function captureEm6SmallFixtureBaseline(): Em6SmallFixtureBaseline {
  const realDateNow = Date.now;
  Date.now = () => EM6_CHARACTERIZATION_CLOCK_MS;
  try {
    return {
      deterministicClockIso: EM6_CHARACTERIZATION_CLOCK_ISO,
      success: captureScenario('buildExactMoneyPreMigrationFixture', 'em6-pre-migration-clean.sqlite.gz'),
      conversionFailure: captureScenario('buildExactMoneyDirtyFloatNoiseFixture', 'em6-pre-migration-dirty-float-noise.sqlite.gz'),
    };
  } finally {
    Date.now = realDateNow;
  }
}
