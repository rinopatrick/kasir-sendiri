// ORCHESTRATOR LOCK: v23 is assigned to the report-aggregation performance lane.
// v20/v21/v22 are reserved for other lanes; integrate this additive step only after
// those lanes occupy their contiguous production migration slots.
import type { DatabaseSync } from 'node:sqlite';

export const REPORT_AGGREGATION_SCHEMA_VERSION = 23;

export const REPORT_AGGREGATION_MIGRATION_V23_SQL = `
CREATE INDEX accounting_journal_lines_location_account_cover_idx
ON accounting_journal_lines(location_id, account_id, journal_id, debit_minor, credit_minor);
`;

function applyReportAggregationMigration(db: DatabaseSync): void {
  db.exec(REPORT_AGGREGATION_MIGRATION_V23_SQL);
}

export const reportAggregationMigrationV23Step = Object.freeze({
  version: REPORT_AGGREGATION_SCHEMA_VERSION,
  label: 'report aggregation scoped journal-line covering index',
  apply: applyReportAggregationMigration,
});
