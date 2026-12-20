/**
 * CLI read-only untuk scan/plan owner corrections (WS-01 design section 8.1).
 *
 *   npx tsx scripts/movement-cost-repair-plan.ts scan <db-path>
 *   npx tsx scripts/movement-cost-repair-plan.ts plan <db-path> [--out <draft.json>]
 *
 * Tool ini TIDAK PERNAH menulis ke database sumber maupun artifact final.
 * Draft output bukan artifact sah — ia bahan owner review; artifact final
 * hanya lahir lewat seal di dalam evidence window EM-6 dengan envelope
 * installation/schema/app/backup/window binding lengkap.
 */
import { DatabaseSync } from 'node:sqlite';
import { writeFileSync } from 'node:fs';
import { planOwnerCorrections, scanMovementCostRepair } from './movement-cost-repair-lib.ts';

function usage(): never {
  console.error('usage: tsx scripts/movement-cost-repair-plan.ts <scan|plan> <db-path> [--out draft.json]');
  process.exit(2);
}

const [, , command, dbPath, ...rest] = process.argv;
if ((command !== 'scan' && command !== 'plan') || dbPath === undefined) usage();

const db = new DatabaseSync(dbPath, { readOnly: true });
try {
  const scan = scanMovementCostRepair(db);
  if (command === 'scan') {
    const summary = new Map<string, number>();
    for (const row of scan.rows) {
      summary.set(row.costClass, (summary.get(row.costClass) ?? 0) + 1);
    }
    console.log(JSON.stringify({
      rowCount: scan.rows.length,
      scanHash: scan.scanHash,
      classCounts: Object.fromEntries([...summary.entries()].sort()),
      rows: scan.rows.map((row) => ({
        movementId: row.movementId,
        itemId: row.itemId,
        type: row.type,
        costClass: row.costClass,
        quantityState: row.quantityState,
        repairEligible: row.repairEligible,
        ineligibilityReason: row.ineligibilityReason,
      })),
    }, null, 2));
  } else {
    const plan = planOwnerCorrections(db);
    const draft = {
      draftKind: 'movement_cost_owner_corrections_draft',
      note: 'DRAFT untuk owner review — bukan artifact sah. Artifact final hanya via seal dalam evidence window EM-6.',
      scanHash: scan.scanHash,
      planHash: plan.planHash,
      correctionCount: plan.corrections.length,
      corrections: plan.corrections,
      manualRequired: plan.manualRequired,
      blocked: plan.blocked,
    };
    const outIndex = rest.indexOf('--out');
    if (outIndex !== -1 && rest[outIndex + 1] !== undefined) {
      writeFileSync(rest[outIndex + 1], JSON.stringify(draft, null, 2), 'utf8');
      console.log(`draft written: ${rest[outIndex + 1]}`);
    }
    console.log(JSON.stringify({
      planHash: plan.planHash,
      scanHash: scan.scanHash,
      correctionCount: plan.corrections.length,
      manualRequiredCount: plan.manualRequired.length,
      blockedCount: plan.blocked.length,
      corrections: plan.corrections.map((correction) => ({
        movementId: correction.movementId,
        unitCostMinor: correction.unitCostMinor,
        reconstructionEvidenceHash: correction.reconstructionEvidenceHash,
      })),
    }, null, 2));
  }
} finally {
  db.close();
}
