/**
 * Deterministic repair-candidate classification — precedence exact kontrak r1
 * section 4.2. Dipakai bersama oleh scan/plan tooling (scripts/) dan validator
 * artifact owner-correction (src/db/) supaya semantics tidak pernah drift.
 *
 * Semua arithmetic quantity/cost memakai bigint exact. Dilarang Number/float
 * pada path int64 (movementId/itemId/unitCostMinor/qty).
 */
import { evaluateMovementBaselineColumn } from './exact-money-conversion.ts';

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

export function isInputCostFactType(type: string, effectiveQtyUnits: bigint | null): boolean {
  if (type === 'purchase') return true;
  if (type === 'adjust' && effectiveQtyUnits !== null && effectiveQtyUnits > 0n) return true;
  return false;
}

export function isSystemDerivedShape(type: string, effectiveQtyUnits: bigint | null): boolean {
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

