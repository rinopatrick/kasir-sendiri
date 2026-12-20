/**
 * Deterministic moving-average replay repair — scan/plan core untuk
 * movement_cost_owner_corrections (WS-01 design section 8, kontrak r1 4.2).
 *
 * Tool ini TIDAK PERNAH menulis ke database. Output-nya draft classification
 * dan correction plan deterministik untuk owner review; artifact final hanya
 * lahir lewat seal di dalam evidence window EM-6.
 *
 * Semua arithmetic quantity/cost memakai bigint exact. Dilarang Number/float
 * pada path int64 (movementId/itemId/unitCostMinor/qty).
 */
import type { DatabaseSync } from 'node:sqlite';
import { evaluateMovementBaselineColumn, sha256Canonical } from '../src/db/exact-money-conversion.ts';
import { roundHalfUpToMinorUnits } from '../src/lib/exact-number.ts';
import { assertSqliteInt64Range } from '../src/lib/sqlite-bigint.ts';

export interface MovementRowEvidence {
  readonly id: bigint;
  readonly type: string;
  readonly itemId: bigint;
  readonly qtyLegacy: number | bigint | null;
  readonly fromLoc: bigint | null;
  readonly toLoc: bigint | null;
  readonly unitCostLegacy: number | bigint | null;
  readonly qtyScaled: bigint | null;
  readonly unitCostMinor: bigint | null;
  readonly reversalOf: bigint | null;
  readonly refId: string | null;
}

export type MovementCostClass =
  | 'exact_existing_evidence_present'
  | 'migration_convertible'
  | 'null_preserved'
  | 'scale_or_conflict_repair_candidate'
  | 'manual_owner_required'
  | 'blocked_by_manual_input_cost';

export type QuantityEvidenceState =
  | 'quantity_exact_existing'
  | 'quantity_legacy_convertible'
  | 'quantity_missing_or_unconvertible';

export interface MovementRowClassification {
  readonly movementId: string;
  readonly itemId: string;
  readonly type: string;
  readonly costClass: MovementCostClass;
  readonly baselineCostOutcome: string;
  readonly quantityState: QuantityEvidenceState;
  readonly quantityUsable: boolean;
  readonly effectiveQtyUnits: bigint | null;
  readonly repairEligible: boolean;
  readonly ineligibilityReason: string | null;
}

const SQLITE_INT64_MIN = -(2n ** 63n);
const SQLITE_INT64_MAX = 2n ** 63n - 1n;

function validNonzeroInt64(value: bigint | null): value is bigint {
  return value !== null && value !== 0n && value >= SQLITE_INT64_MIN && value <= SQLITE_INT64_MAX;
}

interface QuantityEvaluation {
  readonly state: QuantityEvidenceState;
  readonly usable: boolean;
  readonly effectiveQtyUnits: bigint | null;
}

function evaluateQuantity(row: MovementRowEvidence): QuantityEvaluation {
  const baseline = evaluateMovementBaselineColumn('qty', row.qtyLegacy, row.qtyScaled);
  if (row.qtyScaled !== null) {
    if (!validNonzeroInt64(row.qtyScaled)) {
      return { state: 'quantity_missing_or_unconvertible', usable: false, effectiveQtyUnits: null };
    }
    // exact-existing quantity: usable hanya bila full baseline (dual evidence) already_exact.
    return {
      state: 'quantity_exact_existing',
      usable: baseline.outcome === 'already_exact',
      effectiveQtyUnits: row.qtyScaled,
    };
  }
  if (baseline.outcome === 'converted' && baseline.exactUnits !== null && baseline.exactUnits !== 0n) {
    return { state: 'quantity_legacy_convertible', usable: true, effectiveQtyUnits: baseline.exactUnits };
  }
  return { state: 'quantity_missing_or_unconvertible', usable: false, effectiveQtyUnits: null };
}

function isInputCostFactType(type: string, effectiveQtyUnits: bigint | null): boolean {
  if (type === 'purchase') return true;
  if (type === 'adjust' && effectiveQtyUnits !== null && effectiveQtyUnits > 0n) return true;
  return false;
}

function isSystemDerivedShape(type: string, effectiveQtyUnits: bigint | null): boolean {
  if (effectiveQtyUnits === null) return false;
  if (type === 'sale' || type === 'bundle_out') return effectiveQtyUnits < 0n;
  if (type === 'adjust') return effectiveQtyUnits < 0n;
  if (type === 'transfer') return true;
  if (type === 'reversal') return true;
  return false;
}

/**
 * Klasifikasi per-row mengikuti precedence kontrak r1 section 4.2:
 * exact-presence guard dulu, lalu baseline cost conversion, lalu quantity gate,
 * lalu business eligibility structural. Resolusi inheritance reversal dan
 * pairing transfer terjadi di scan level (butuh konteks antar-row).
 */
export function classifyMovementRowEvidence(row: MovementRowEvidence): MovementRowClassification {
  const quantity = evaluateQuantity(row);
  const base = {
    movementId: row.id.toString(10),
    itemId: row.itemId.toString(10),
    type: row.type,
    quantityState: quantity.state,
    quantityUsable: quantity.usable,
    effectiveQtyUnits: quantity.effectiveQtyUnits,
  };
  // Precedence 2: physical exact-presence guard menang atas segalanya.
  if (row.unitCostMinor !== null) {
    return { ...base, costClass: 'exact_existing_evidence_present', baselineCostOutcome: 'already_exact', repairEligible: false, ineligibilityReason: 'exact evidence already present' };
  }
  const baselineCost = evaluateMovementBaselineColumn('unit_cost', row.unitCostLegacy, null);
  if (baselineCost.outcome === 'converted') {
    return { ...base, costClass: 'migration_convertible', baselineCostOutcome: 'converted', repairEligible: false, ineligibilityReason: 'ordinary conversion covers this row' };
  }
  if (baselineCost.outcome === 'null_preserved') {
    return { ...base, costClass: 'null_preserved', baselineCostOutcome: 'null_preserved', repairEligible: false, ineligibilityReason: 'row is not costed' };
  }
  // baseline cost rejected — lanjut ke quantity gate dan business eligibility.
  if (isInputCostFactType(row.type, quantity.effectiveQtyUnits)) {
    return { ...base, costClass: 'manual_owner_required', baselineCostOutcome: 'rejected', repairEligible: false, ineligibilityReason: 'cost is a caller input fact; automatic replay must not invent it' };
  }
  if (!quantity.usable) {
    return { ...base, costClass: 'scale_or_conflict_repair_candidate', baselineCostOutcome: 'rejected', repairEligible: false, ineligibilityReason: 'quantity evidence missing, unconvertible, or conflicted' };
  }
  if (row.type === 'bundle_out') {
    return { ...base, costClass: 'scale_or_conflict_repair_candidate', baselineCostOutcome: 'rejected', repairEligible: false, ineligibilityReason: 'bundle_out transformation cost is outside moving_average_replay v1' };
  }
  if (!isSystemDerivedShape(row.type, quantity.effectiveQtyUnits)) {
    return { ...base, costClass: 'scale_or_conflict_repair_candidate', baselineCostOutcome: 'rejected', repairEligible: false, ineligibilityReason: 'type/sign/shape is not system-derived cost' };
  }
  return { ...base, costClass: 'scale_or_conflict_repair_candidate', baselineCostOutcome: 'rejected', repairEligible: true, ineligibilityReason: null };
}

export interface MovementCostRepairScanReport {
  readonly rows: readonly MovementRowClassification[];
  readonly scanHash: string;
}

function readEvidenceRows(db: DatabaseSync): MovementRowEvidence[] {
  const statement = db.prepare(`
    SELECT id, type, item_id, qty, from_loc, to_loc, unit_cost, qty_scaled, unit_cost_minor, reversal_of, ref_id
    FROM movements
    WHERE unit_cost_minor IS NOT NULL
       OR unit_cost IS NOT NULL
    ORDER BY id
  `);
  statement.setReadBigInts(true);
  const rows = statement.all() as unknown as Array<Record<string, unknown>>;
  return rows.map((raw) => ({
    id: BigInt(raw.id as bigint),
    type: raw.type as string,
    itemId: BigInt(raw.item_id as bigint),
    qtyLegacy: raw.qty as number | bigint | null,
    fromLoc: raw.from_loc === null || raw.from_loc === undefined ? null : BigInt(raw.from_loc as bigint),
    toLoc: raw.to_loc === null || raw.to_loc === undefined ? null : BigInt(raw.to_loc as bigint),
    unitCostLegacy: raw.unit_cost as number | bigint | null,
    qtyScaled: raw.qty_scaled === null || raw.qty_scaled === undefined ? null : BigInt(raw.qty_scaled as bigint),
    unitCostMinor: raw.unit_cost_minor === null || raw.unit_cost_minor === undefined ? null : BigInt(raw.unit_cost_minor as bigint),
    reversalOf: raw.reversal_of === null || raw.reversal_of === undefined ? null : BigInt(raw.reversal_of as bigint),
    refId: raw.ref_id as string | null,
  }));
}

/**
 * Scan discovery + classification seluruh rows costed/exact. Row-level
 * classification dulu; lalu inheritance reversal: row reversal eligible hanya
 * bila sumbernya sendiri bertipe system-derived eligible.
 */
export function scanMovementCostRepair(db: DatabaseSync): MovementCostRepairScanReport {
  const evidence = readEvidenceRows(db);
  const classified = evidence.map((row) => classifyMovementRowEvidence(row));
  const byId = new Map(evidence.map((row, index) => [row.id.toString(10), { row, classification: classified[index] }]));
  const resolved = classified.map((classification) => {
    if (classification.type !== 'reversal' || classification.costClass !== 'scale_or_conflict_repair_candidate') return classification;
    const sourceId = evidence.find((row) => row.id.toString(10) === classification.movementId)?.reversalOf;
    if (sourceId === null || sourceId === undefined) {
      return { ...classification, repairEligible: false, ineligibilityReason: 'reversal without valid reversal_of source' };
    }
    const source = byId.get(sourceId.toString(10));
    if (source === undefined) {
      return { ...classification, repairEligible: false, ineligibilityReason: 'reversal source movement not costed or missing' };
    }
    if (!isSystemDerivedShape(source.row.type, source.classification.effectiveQtyUnits) || isInputCostFactType(source.row.type, source.classification.effectiveQtyUnits)) {
      return { ...classification, repairEligible: false, ineligibilityReason: 'reversal of manual-input-cost or non-derived movement' };
    }
    return classification;
  });
  return {
    rows: resolved,
    scanHash: sha256Canonical(resolved.map((row) => ({
      movementId: row.movementId,
      costClass: row.costClass,
      baselineCostOutcome: row.baselineCostOutcome,
      quantityState: row.quantityState,
      quantityUsable: row.quantityUsable,
      repairEligible: row.repairEligible,
    }))),
  };
}

export interface PlannedOwnerCorrection {
  readonly movementId: string;
  readonly itemId: string;
  readonly unitCostMinor: string;
  readonly reconstructionMethod: 'moving_average_replay';
  readonly reconstructionEvidenceHash: string;
  readonly reason: string;
  readonly approvedBy: string;
}

export interface OwnerCorrectionPlan {
  readonly corrections: readonly PlannedOwnerCorrection[];
  readonly manualRequired: readonly string[];
  readonly blocked: readonly string[];
  readonly planHash: string;
}

interface ReplayRow {
  readonly evidence: MovementRowEvidence;
  readonly classification: MovementRowClassification;
}

function rowInputEvidenceHash(row: ReplayRow, effectiveCostMinor: bigint | null): string {
  return sha256Canonical({
    movementId: row.evidence.id.toString(10),
    type: row.evidence.type,
    effectiveQtyUnits: row.classification.effectiveQtyUnits?.toString(10) ?? null,
    effectiveCostMinor: effectiveCostMinor?.toString(10) ?? null,
  });
}

/**
 * Deterministic replay per item dalam ORDER BY id atas semua rows costed.
 * State adalah (costedQtyUnits, costSumMinor) exact integer; kandidat untuk
 * repair target adalah moving average canonical rounded half-up dari state
 * SEBELUM row itu sendiri. Manual input invalid menghentikan chain item dan
 * menandai downstream blocked.
 */
export function planOwnerCorrections(db: DatabaseSync): OwnerCorrectionPlan {
  const scan = scanMovementCostRepair(db);
  const evidence = readEvidenceRows(db);
  const rows: ReplayRow[] = evidence.map((row) => ({
    evidence: row,
    classification: scan.rows.find((classification) => classification.movementId === row.id.toString(10)) as MovementRowClassification,
  }));
  const itemIds = [...new Set(rows.map((row) => row.evidence.itemId.toString(10)))].sort((a, b) => (a.length - b.length) || a.localeCompare(b));
  const corrections: PlannedOwnerCorrection[] = [];
  const manualRequired: string[] = [];
  const blocked: string[] = [];
  const correctionByMovementId = new Map<string, bigint>();
  const effectiveCostByMovementId = new Map<string, bigint>();

  for (const itemId of itemIds) {
    const itemRows = rows.filter((row) => row.evidence.itemId.toString(10) === itemId);
    let costedQtyUnits = 0n;
    let costSumMinor = 0n;
    let chainStopped = false;
    const stateInputs: Array<{ movementId: string; evidenceHash: string }> = [];
    for (const row of itemRows) {
      const movementId = row.evidence.id.toString(10);
      if (chainStopped) {
        if (row.classification.repairEligible) blocked.push(movementId);
        continue;
      }
      const qtyUnits = row.classification.effectiveQtyUnits;
      if (qtyUnits === null) {
        // quantity evidence failure menghentikan automatic chain item ini.
        chainStopped = true;
        if (row.classification.repairEligible) {
          manualRequired.push(movementId);
        }
        continue;
      }
      let effectiveCostMinor: bigint | null = null;
      const isRepairTarget = row.classification.repairEligible && row.classification.costClass === 'scale_or_conflict_repair_candidate';
      if (row.evidence.unitCostMinor !== null) {
        effectiveCostMinor = row.evidence.unitCostMinor;
      } else if (isRepairTarget) {
        // cost reversal diwarisi dari sumber bila sumber sudah punya effective cost.
        if (row.evidence.type === 'reversal' && row.evidence.reversalOf !== null) {
          const sourceCost = effectiveCostByMovementId.get(row.evidence.reversalOf.toString(10));
          if (sourceCost !== undefined) {
            effectiveCostMinor = sourceCost;
          }
        }
        if (effectiveCostMinor === null) {
          if (costedQtyUnits <= 0n) {
            manualRequired.push(movementId);
            chainStopped = true;
            continue;
          }
          const candidate = roundHalfUpToMinorUnits({ numerator: costSumMinor, denominator: costedQtyUnits }, 0);
          try {
            assertSqliteInt64Range(candidate, 'reconstruction candidate unit cost');
          } catch {
            manualRequired.push(movementId);
            chainStopped = true;
            continue;
          }
          if (candidate < 0n) {
            manualRequired.push(movementId);
            chainStopped = true;
            continue;
          }
          effectiveCostMinor = candidate;
        }
        const proofInputs = stateInputs.map((input) => input);
        const proof = {
          movementId,
          itemId,
          orderedInputMovements: proofInputs,
          numerator: costSumMinor.toString(10),
          denominator: costedQtyUnits.toString(10),
          unitCostMinor: effectiveCostMinor.toString(10),
        };
        corrections.push({
          movementId,
          itemId,
          unitCostMinor: effectiveCostMinor.toString(10),
          reconstructionMethod: 'moving_average_replay',
          reconstructionEvidenceHash: sha256Canonical(proof),
          reason: 'draft: system-derived cost reconstructed by deterministic moving-average replay',
          approvedBy: 'draft',
        });
        correctionByMovementId.set(movementId, effectiveCostMinor);
      } else {
        const baseline = evaluateMovementBaselineColumn('unit_cost', row.evidence.unitCostLegacy, null);
        if (baseline.outcome === 'converted' && baseline.exactUnits !== null) {
          effectiveCostMinor = baseline.exactUnits;
        } else if (baseline.outcome === 'null_preserved') {
          effectiveCostMinor = null; // uncosted row — tidak masuk cost state
        } else {
          // manual input invalid atau rejection non-kandidat: chain berhenti.
          manualRequired.push(movementId);
          chainStopped = true;
          continue;
        }
      }
      if (effectiveCostMinor !== null) {
        costedQtyUnits += qtyUnits;
        costSumMinor += qtyUnits * effectiveCostMinor;
        effectiveCostByMovementId.set(movementId, effectiveCostMinor);
        stateInputs.push({ movementId, evidenceHash: rowInputEvidenceHash(row, effectiveCostMinor) });
      }
    }
  }

  // Transfer pair consistency: out/in pair pada (itemId, refId) wajib berbiaya
  // sama; divergen → manual_owner_required dan correction pair ditarik.
  const transferRows = rows.filter((row) => row.evidence.type === 'transfer' && row.evidence.refId !== null);
  const pairGroups = new Map<string, ReplayRow[]>();
  for (const row of transferRows) {
    const key = `${row.evidence.itemId.toString(10)}|${row.evidence.refId as string}`;
    pairGroups.set(key, [...(pairGroups.get(key) ?? []), row]);
  }
  for (const group of pairGroups.values()) {
    const costs = new Set(group.map((row) => effectiveCostByMovementId.get(row.evidence.id.toString(10))?.toString(10) ?? 'none'));
    if (costs.size > 1) {
      for (const row of group) {
        const movementId = row.evidence.id.toString(10);
        if (correctionByMovementId.has(movementId)) {
          manualRequired.push(movementId);
          correctionByMovementId.delete(movementId);
          const index = corrections.findIndex((correction) => correction.movementId === movementId);
          if (index !== -1) corrections.splice(index, 1);
        }
      }
    }
  }

  corrections.sort((a, b) => (BigInt(a.movementId) < BigInt(b.movementId) ? -1 : 1));
  manualRequired.sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1));
  blocked.sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1));
  return {
    corrections,
    manualRequired,
    blocked,
    planHash: sha256Canonical({
      corrections: corrections.map((correction) => ({
        movementId: correction.movementId,
        unitCostMinor: correction.unitCostMinor,
        reconstructionEvidenceHash: correction.reconstructionEvidenceHash,
      })),
      manualRequired,
      blocked,
    }),
  };
}
