# Exact-money static debt burn-down — type-safe slice

Status: completed as a pure type-safety/static-debt refactor slice. This document records which baselined entries were removed and why the remaining entries were intentionally skipped rather than rewritten.

## Result

Starting baseline: 38 owner-provenanced entries in `scripts/exact-money-static-baseline.json` (41 scan hits because repeated legacy DDL snippets can share one fingerprint).

Ending baseline: 32 entries (35 scan hits).

Removed entries:

| Path | Rule | Entries | Replacement pattern |
|---|---:|---:|---|
| `src/lib/exact-values.ts` | `no-implicit-factor-100` | 2 | scale-derived `pow10(MONEY_MINOR_SCALE)` conversion factor inside the existing versioned legacy scale-0 conversion authority |
| `src/fraud/policy.ts` | `no-implicit-factor-100` | 1 | `convertLegacyScale0MoneyV1ToMinor(legacyScale0MoneyV1(value))` |
| `src/client/format.ts` | `no-implicit-factor-100` | 1 | `formatMoneyMinorString(convertLegacyScale0MoneyV1ToMinor(legacyScale0MoneyV1(value)))` |
| `src/server/refund-routes.ts` | `no-unsafe-number-conversion` | 2 | explicit SQLite bigint read mode plus `exactSqliteBigInt` |

## Remaining entries intentionally skipped

The remaining entries are not pure type-safety refactors. Changing them would alter schema compatibility, legacy floating-point edge behavior, or owner-approved migration evidence. They therefore stay baselined with their existing owner provenance.

| Cluster | Baseline entries | Why skipped |
|---|---:|---|
| `src/db/schema.ts` legacy `REAL` columns | 12 | These are historical migration DDL artifacts and the authoritative legacy representation inventoried for EM-6/EM-7/EM-10. Editing column affinity or removing them is a schema/data behavior change, not a type-safety refactor. |
| `src/db/exact-money-em7-migration.ts` preserved legacy `REAL` evidence columns | 12 | Explicitly out of scope for this lane. EM-7 intentionally clones pre-existing legacy compatibility evidence under the owner-approved scope patch; retirement belongs to EM-10. |
| `src/payments.ts` factor-100 percent math | 2 | These expressions are live legacy floating-point business math. Exact arithmetic can change rounding and error-boundary behavior; the behavior-changing cutover is owned by EM-3. |
| `src/posting.ts` factor-100 and epsilon comparisons | 3 | These are live legacy float authority and epsilon comparison behavior. Replacing them with exact comparisons changes acceptance/rejection at boundary values; the cutover is owned by EM-3/EM-7. |
| `src/db/receivables-migration.ts` exact-minor to legacy-REAL view casts | 2 | The compatibility view intentionally produces legacy REAL values. Alternative exact integer arithmetic would not preserve the legacy projection contract bit-for-bit; retirement belongs to EM-10. |
| `src/attachments/reporting.ts` legacy fallback `ROUND(amount * 100)` | 1 | This fallback converts pre-exact legacy REAL evidence for a compatibility projection. Exact conversion would change dirty-legacy rounding behavior and must not become migration authority; retirement belongs to EM-10. |
| **Total skipped** | **32** | |

## Why the 50% target was not reachable under the lane constraints

24 of the original 38 baseline entries are immutable legacy schema/migration DDL entries. Of those, 12 are explicitly protected by the lane instruction not to touch `src/db/exact-money-em*` migration files, and the other 12 are historical schema migrations whose modification would be a schema behavior change. Consequently, at most 14 original entries were candidates before analysis. Six were pure type-safety fixes and were removed; the remaining eight are legacy arithmetic or compatibility projections whose exact replacement would change behavior.

The lane therefore removed every entry identified as a pure type-safety refactor candidate: 6/38 baseline entries (15.8%). The 50% target conflicts with the simultaneous constraints to avoid behavior changes and avoid `src/db/exact-money-em*` files.

## Verification evidence

Per-cluster verification run during the slice:

- `npm run typecheck`
- `node --test tests/exact-values.test.ts`
- `node --test tests/anti-fraud-policy.test.ts`
- `node --test tests/format.test.ts tests/client-api.test.ts`
- `node --test tests/sales-return-routes.test.ts tests/sales-return-create.test.ts`
- `npm run check:exact-money-static`

Final whole-repo verification is recorded in the lane result: `npm run verify` and `npm run check:exact-money-static` must pass with the reduced baseline.
