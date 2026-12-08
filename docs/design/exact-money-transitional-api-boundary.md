# Exact-money transitional API boundary — foundation slice

Status: foundation contract implemented in `src/lib/exact-values.ts`. This document does **not** authorize endpoint cutover, schema migration, backfill, or removal of legacy behavior. Owner authority for scale comes from ADR `docs/decisions/0014-exact-money-and-control-floor-owner-decisions.md`.

## Scope and non-goals

This foundation supplies pure parsing, formatting, semantic typing, exact arithmetic, explicit legacy conversion, conflict detection, and test vectors. It intentionally does not mutate production endpoints, SQLite schema, immutable ledger rows, approval behavior, posting idempotency, client UI, receivables, refund, or stock opname.

## Canonical exact representations

| Semantic type | Internal exact representation | Canonical exact wire representation | Notes |
|---|---|---|---|
| `MoneyMinor` | versioned object carrying a bigint count of IDR minor units, scale 2 (`sen`) | integer decimal string in `*Minor` fields; example Rp12.000,00 is `"1200000"` | New exact API fields must not use raw JSON numbers or fractional minor units. |
| `Quantity` | versioned object carrying a bigint count of 10^-6 base quantity units, scale 6 | decimal string with at most 6 fractional digits before canonicalization | Quantity is not money and not a count. |
| `PercentRate` | versioned object carrying a bigint count of 10^-6 percent units, scale 6 | decimal string with at most 6 fractional digits before canonicalization | This is percent/rate semantics; it is not interchangeable with existing basis-points fields. |

Major-unit rupiah decimal parsing exists only as an explicit conversion helper for transitional input surfaces. It is not a second canonical exact-money wire representation; new exact money API fields use minor integer decimal strings.

## Decimal-string validation grammar

Accepted decimal strings use ASCII digits only:

```text
-?(0|[1-9][0-9]*)(\.[0-9]+)?
```

Rules:

1. reject empty, whitespace-padded, plus-signed, exponent, thousands-separator, non-finite, non-string, leading-zero, bare-fraction, trailing-decimal-point, and negative-zero input;
2. reject fractional digit counts beyond the semantic scale, even when the excess digits are zero;
3. trailing zero digits within scale are lossless non-canonical spellings and are canonicalized (`"1.230000"` quantity becomes `"1.23"`); any digit beyond scale is rejected rather than rounded;
4. canonical serialization removes trailing fractional zeros and omits the decimal point for integral values;
5. raw JSON `number`, `NaN`, infinity, bigint literals, and objects are never valid exact API scalar values;
6. lexical validation does not replace existing transport, body-size, or canonical-payload byte/node budgets; endpoint integration must keep those outer budgets fail-closed.

## Construction, arithmetic, and semantic separation

`moneyMinorFromUnits`, `quantityFromUnits`, and `percentFromUnits` reconstitute semantic values only from bigint scaled units (for example future bigint-safe persistence reads). They reject number, string, null, and non-finite input rather than silently converting. `exactDecimalFromExactValue` and the matching `*FromExactDecimal` helpers are explicit adapters to the older arbitrary-scale exact decimal utility; they normalize exact coefficients and reject values not representable at the target scale. They are not a persistence format, not a parallel wire truth, and not a repair path for precision already lost through floats.

`PercentRate` stores percentage points: `"20"` means 20%, not ratio `0.20`. Conversion to a ratio happens only inside exact arithmetic such as `applyPercentToMoneyMinor`. A future field that is natively a ratio rather than a percent must name and convert that semantics explicitly.

`addExactValues`, `subtractExactValues`, `compareExactValues`, and `exactValuesEqual` operate only on the same semantic kind and scale. They reject money/quantity/percent kind mismatch and scale mismatch at runtime, including malformed versioned representations.

Money multiplication and percent application never use floats. `multiplyMoneyMinorByQuantity` and `applyPercentToMoneyMinor` require the rounding authority explicitly; the only currently implemented mode is `'half-up'`. A caller that omits or improvises rounding fails closed. Half-up rounding is symmetric away from zero for negative half fractions, matching the existing exact-number helper behavior.

## Serialization and canonical JSON

Exact values are versioned runtime objects containing bigint units. They must not be inserted directly into canonical JSON, audit payloads, idempotency payloads, or result JSON. Use `serializeExactValue` first:

- `MoneyMinor` serializes as canonical minor integer text;
- `Quantity` serializes as canonical decimal text;
- `PercentRate` serializes as canonical decimal text.

Canonical-equivalent spellings therefore produce one stable payload hash, while materially different values produce different hashes. `tests/fixtures/exact-values-v1.json` is the fixture authority for parser, arithmetic, comparison, serialization/hash, scale-mismatch, and conflict vectors in this slice.

## Explicit legacy scale-0 conversion

Legacy approval/policy values that behave as whole-rupiah scale-0 amounts are handled only through the versioned `legacyScale0MoneyV1` representation. `convertLegacyScale0MoneyV1ToMinor` makes the factor-100 conversion explicit; `moneyMinorToLegacyScale0MoneyV1` is non-lossy and rejects minor values that are not exactly whole rupiah.

Safe-integer JS numbers are accepted only because legacy artifacts already exist as numbers. This does not recover precision lost before conversion and must not be used as a new exact input path. Unsupported or missing legacy representation versions fail closed.

`resolveTransitionalExactField` is the boundary helper for dual-shape transition payloads:

1. exact input is parsed as the exact semantic type;
2. legacy input is converted only through an explicit versioned converter supplied by the caller;
3. if both are present, they must agree exactly or the field is rejected as conflicting;
4. if only legacy is present, the resolution preserves provenance as `legacy` and must be treated as transitional, not canonical evidence;
5. if neither is present, callers either receive `undefined` or fail closed when `required: true`.

## Transitional response provenance (`exactStatus`)

Exact response fields are meaningful only together with their per-field `exactStatus` metadata. `exactStatus` is provenance metadata, not a new exact scalar representation and not an expansion of the frozen exact wire-value field matrix:

- `exact`: the value is read from exact storage/evidence, including exact input that was accepted at the boundary and preserved in exact storage/evidence;
- `legacy_only`: no exact authority exists for the stored row; any exact-shaped value beside it is a lossless transitional compatibility projection from legacy data and must not drive exact financial decisions;
- `dirty_legacy`: no exact authority exists and the legacy value cannot even be represented at the frozen target scale, so the exact-shaped projection is omitted while the legacy row remains readable;
- `unavailable`: the value itself is absent/not applicable.

When exact storage/evidence exists, response projection must prefer it over the legacy REAL companion. Legacy REAL remains compatibility-only. Silent omission of exact availability is not permitted: clients that make exact decisions must require `exactStatus[field] === 'exact'` rather than testing only whether the exact-shaped field is present.

## Remaining owner/orchestrator gates

This slice deliberately leaves these decisions and integrations open:

- Exact wire-field names (`qtyExact`, `discountPercentExact`, `*Minor`, or another approved contract) before endpoint expansion;
- API compatibility window and removal date for legacy numeric fields;
- posting-idempotency compatibility/versioning when wire shapes change;
- outstanding approval/policy artifact migration or operational versioning;
- user-facing IDR display policy, including trailing-zero presentation;
- SQLite integer width/bounds and the eventual exact schema representation;
- legacy REAL cleansing/rounding policy, migration execution mode, and rollback acceptance before any schema/backfill lane;
- endpoint, client, receivables, refund, stock-opname, schema rebuild, and backfill implementation.

No schema migration was added in this foundation lane.
