# Independent review round-6 — WS-03 cross-design artifact registry — 2026-12

Tanggal: 2026-12
Lane: `x/review-ws03-r6-independent`
Status: **independent adversarial review docs-only; read-only terhadap kontrak; bukan owner decision, bukan implementation authorization, bukan ratification, dan bukan production GO**

## 0. Verdict exact

**Verdict exact: NEEDS-CHANGES — bukan READY-INTEGRATE.**

Round-6 adalah perbaikan besar dan nyata. Row/family machine model sekarang dapat dikonsumsi mechanically untuk tujuan sempit row→family→normalizationState; dependency manifest `blobSha256` terhadap pin recomputes 57/57; revalidation positive digest RV-P1 dan zero-row deviation digest DV-P0 recomputes exact; trust/custody transitive boundary XG-22 sekarang dinyatakan eksplisit sebagai opaque digest references; WS-04 tidak lagi fake-normalized.

Tetapi machine consumption end-to-end yang diminta review R5 masih gagal pada hal-hal material:

1. XV-P1 dan DV-P1 bukan golden vector recomputable: exact payload/row bytes tidak ada, hanya length+digest.
2. Phase discrimination `firstWriteProofRef` untuk XG-22 internally contradictory/ambiguous antara section 2.5 dan 2.5A.
3. XG-25 `family`/`role` masih prose-only di matrix/row model, dan `native-domain-evidence` memakai non-family sentinel; controlled vocabulary tidak dapat machine-validate artifact object byte-exact.
4. Deviation-log wire schema internally contradictory, tidak pin-faithful, dan belum type/nullability-complete walaupun rows WS-04 benar-benar blocked.
5. Digest document object tidak mempunyai closed shape atau precedence rule yang menyatakan `blobSha256` sebagai pinned digest authoritative, sehingga `entries[].pinnedSha256` revalidation tidak dapat diisi tanpa judgement.
6. CAS round-3/round-4 state false at the candidate's own pin; ini bukan acceptable post-pin staleness, walaupun safety impact-nya rendah karena family CAS tetap deferred/fail-closed.

## 1. Evidence base exact

Saya tidak memakai main worktree sebagai semantic evidence. Evidence candidate dibaca dari git objects pada range wajib:

```text
2740b7a9e9a8d445e7d5df1993bea95955b8bbd8..4cca7ade6e11da703a4c8d26b85eed39e7b7e3ff
branch x/plan-ws03-reconciliation-r5
```

Tip candidate adalah commit `4cca7ade6e11da703a4c8d26b85eed39e7b7e3ff` (`docs(reviews): koreksi registry artifact R4 round-6`). Pin yang dievaluasi adalah `9a3e8f66714801810086db7852b0834e8e47f348`; keeper movement after that commit is treated as expected post-pin movement, not as a defect.

Evidence blob/object hashes utama:

| artifact | git blob object | bytes | sha256 over blob bytes |
|---|---:|---:|---:|
| R6 registry `docs/ops/cross-design-artifact-registry-v1-2026-12.md` | `d6d52b2e23900148798338a9023f6fbe3179d0fa` | 145148 | `8563925bd20a37e4a9e05cafa2f77a99ad82b8766265627e2d8e68aa00fa479f` |
| R6 reconciliation addendum | `a801bddb4a8e1f018b889d49d81abdda69583661` | 58739 | `bc2c98507de22f9d982959ae1d31f65d99ce87b6a42f7e40a5d31d573783daea` |
| R6 amendment self-review | `08eb959cbe7bf4e5d8ce1baf5be2d518f43fb66d` | 28682 | `cb5ef3bd7fd91b4c77adbf74c69d6e57cea3f445fcc9704dbfb7c7e0d16a2007` |
| R6 Lane 28 prompt | `d755415bb6ff82eaf70d5398d03d49532420efe4` | 19851 | `73a29243665105e26e0d00d4f8127fe35d539c8c3ee43f552143cba0f9a4301b` |
| canonical R5 independent review | `c5d1b6c6a177919103936f2d9223cb36080fd2be` | 29693 | `f762c29add20905cf2bb2283406e088361be92f2dd706ce06361f371cf989bda` |
| canonical R4 independent review | `91d34d3cc373f1a7447042cac81bdaa30ce8eef3` | 28652 | `0ef71d3826f0596b24ff36fb7d02b73eb05c4964d4bb2566bdef6b75d95cdf52` |

Base blobs pada `2740b7a` adalah registry `cff599f8e4149bc529e11d05ab824f02b25a5b94`, reconciliation `e2f9812cdd97a5b7f14f6d518b797303858bb150`, amendment review `d65149525c46a43fa05a9bb41fa8537626e52d1e`, lane prompt `1f90bf3a14f6143e403ed3e4fa9cc5eca570b8b6`.

Line notation di bawah: `R6REG:L<n>` berarti line pada blob registry R6 `d6d52b2e...`; `KEEPER-PIN:L<n>` berarti `conveyor-status.md` blob `0a8d1abb16d3d3b102cf693fa4e18a4759af3cbe` pada pin `9a3e8f6`; `WS04PIN:L<n>` berarti `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` blob `d4c21d7ca182ac381c5bd5bb3b5d1d758fb3d2ab` pada pin yang sama.

## 2. Scope check, diffcheck, dan independent narrow verification

Exact scope output untuk candidate range:

```text
M	docs/ops/cross-design-artifact-registry-v1-2026-12.md
M	docs/reviews/ws03-cross-design-reconciliation-r4-2026-12.md
M	docs/reviews/ws03-r4-amendment-review-2026-12.md
M	lane-prompts/post-migration/28-artifact-registry-implementation.md
```

`git diff --check 2740b7a9e9a8d445e7d5df1993bea95955b8bbd8..4cca7ade6e11da703a4c8d26b85eed39e7b7e3ff` exit `0`.

Saya tidak menjalankan full `npm run verify`, sesuai batas review. Verifikasi narrow independen:

1. JSON currency block section 0A parse-valid; machine vocabulary JSON section 2.6 parse-valid.
2. `artifactRowModel.rowCount=72`; actual rows 72; unique `artifactSchema` 72; schema set persis sama dengan 72 matrix artifact rows pada sections 2.1–2.7.
3. Semua 72 row mempunyai `normalizationState` byte-copy exact dari family state; undefined `affectedFamilies` refs = 0; pseudo-family `lane-dispatch-context`/`test-contract-context` tidak lagi muncul dalam `affectedFamilies`.
4. Mechanical sample resolution:
   - `exact-federation-activation.v1` → `xg22-exact-federation` → `contract-exact-candidate` → hanya contract candidate; authoritative use tetap blocked absent ratification/revalidation.
   - `movement_cost_owner_corrections` → `ws01-owner-correction-wire` → `contract-exact-candidate` → same non-authoritative boundary.
   - `kasir-sendiri.artifact-custody-event.v1` → `xg25-signing-trust-custody` → `conditional-deferred-upstream-moving` → trigger exact `CONDITIONAL_OR_DEFERRED_FAMILY_REQUESTED` / fail closed.
   - `ws04-rehearsal-deviation-log.v1` → `ws04-rehearsal-exact-artifacts` → `conditional-deferred-upstream-moving` → same trigger/fail-closed outcome.
   - owner/CAS artifact schema examples absent dari row model → no registered row; unknown-schema handling fail-closed (test outcome, bukan literal failure-code registry).
5. Dependency manifest: 22 groups, 57 documents, 57 unique paths, no duplicates, no missing paths at pin. Independent recompute sha256 over git blob bytes terhadap `9a3e8f6` memberi **57/57 `blobSha256` byte-exact**.
6. Manifest document key shapes tidak uniform: 49 entries `{path,sha256,blobSha256}`, 8 entries `{path,blobSha256,role}`; tepat 3 WS-01/EM6-related entries mempunyai legacy old-pin `sha256 != blobSha256`. Saya memverifikasi tiga `sha256` itu memang digest pada old pin `bf9a3f62`, sedangkan tiga `blobSha256` adalah digest aktual pada pin `9a3e8f6`. Dual-digest fact ini **tidak** saya hitung sebagai byte corruption; defect-nya adalah absence of written precedence/closed schema, lihat R6-05.
7. RV-P1 independent recompute: entry[0] canonical length 246; preimage length 548; digest `sha256:065c097db5aaecaf05b092aeecda925e2ca47a49e1f969e14e8e94ef0229d349` — exact match (`R6REG:L1361-L1376`).
8. DV-P0 zero-row independent recompute: `sha256(ascii("ws04-rehearsal-deviation-log-rows/v1") || 0x00)` = `f23c06057f12b1030245e490cea8312d5e1183af951c01c4bfb34f912572d080` — exact match.
9. `git grep` pada target tree menemukan digest XV-P1/DV-P1 hanya dalam registry prose itu sendiri; tidak ada exact payload/row bytes yang dapat direcompute. Untuk XV-P1 saya juga grep `exact-federation-first-write-proof.v1` di seluruh changed-file set; satu-satunya occurrences adalah prose/row references, bukan canonical payload candidate.
10. Custody-family referential check: 11/12 values `custodyToCurrencyFamilyMap.map` adalah familyId valid. Exception: `native-domain-evidence` maps ke literal `resolved-per-row-via-artifactRowModel-familyId-else-fail-closed`, yang **bukan** familyId di `familyNormalizationStates` meskipun `direction` menyatakan setiap value maps exactly one registry currency familyId.

Positive checks di atas nyata. Mereka tidak menutup defect machine-exactness di bawah.

## 3. Disposition of the R5 blockers

### R5-01 — row/family machine model and namespace consistency — **PARTIALLY CLOSED**

Closure sempitnya real: `artifactRowModel` menyediakan stable row ids, unique `artifactSchema` keys, exact `familyId`, `normalizationState`, dan section references (`R6REG:L749-L755` ff). Saya mereconcile 72/72 rows terhadap matrix schema set tanpa missing/extra. Conditional/deferred rows resolve mechanically dan fail closed. `lane-dispatch-context` dan `test-contract-context` tidak lagi menjadi pseudo-families dalam `affectedFamilies`; groups terkait sekarang informational-only dengan empty family effect. `independent-negative-drill-report` setidaknya terhubung ke dependency edges XG-25/CAS, meskipun belum ada artifact row — ini aman karena absence menghasilkan unknown-schema fail-closed.

Closure penuh namespace belum berlaku. `custodyToCurrencyFamilyMap` mempunyai satu non-family sentinel untuk `native-domain-evidence` meskipun direction menjanjikan exactly-one registry familyId; dan row model tidak memuat custody-family per artifact, sehingga family assignment XG-25 masih gagal machine-exact untuk campuran rows section 2.4. Detailnya saya nilai sebagai bagian R4-5/R6-03 karena controlled vocabulary adalah permukaan yang paling terkena.

Catatan non-blocking: top-level `contextScopes` tidak direferensikan by id dari dependency groups; groups hanya memakai `groupRole:"context-scope-no-artifact-family-effect"`. Karena `affectedFamilies` memang kosong, ini tidak fail-open. A future amendment should still link scope ids explicitly.

### R5-02 — revalidation oracle undefined — **PARTIALLY CLOSED**

Section 0B sekarang substantially machine-complete: canonicalization, closed root/entry/familyEffect shapes, cardinality/sorting, digest formulas, decision tiers, owner/witness requirements, validation order, dan RV positive/negative cases (`R6REG:L1291-L1376`). Saya independently recomputed RV-P1 exact.

Closure tetap partial karena manifest digest field semantics are not machine-closed. `entries[].pinnedSha256` harus diisi dari dependency manifest, tetapi manifest mempunyai dua digest fields pada 49 entries, hanya `blobSha256` pada 8 entries, dan tiga dual-digest entries where `sha256` is deliberately the old-pin value. Neither section 0A nor 0B states that `blobSha256` is the sole authoritative pinned digest nor whether legacy `sha256` must be ignored. This is exactly the sort of prose judgement R5-02 was supposed to eliminate; see R6-05.

Saya tidak menghitung absence of an actual revalidation artifact sebagai defect baru: R6 honestly says currency closure remains forbidden until a valid artifact exists, and the registry remains non-authoritative.

### R5-03 — moving-upstream reconciliation — **PARTIALLY CLOSED**

Correct closure:

- WS-01 round-4 is correctly treated as integrated at pin. The pinned design/review indeed contain `effectiveQtyUnits`, three-state quantity, exact-existing precedence `movement_already_exact`, and READY-INTEGRATE review verdict.
- At pin, trust correction round-4, WS-04 correction round-4, and owner round-3 correction were indeed still unintegrated/in flight. Their later post-pin movement is expected staleness and is not counted as a defect.
- WS-04 R2/R3 integrated reviews are correctly represented as NEEDS-CHANGES rather than the false R5 “review still in flight” formulation.

Remaining defect: CAS state is false at the candidate's own pin; see R6-06. Therefore R5-03 cannot be fully closed.

Minor non-blocking exactness note: the WS-01 evidence prose says `missing-unconvertible` (`R6REG:L76`), while the upstream exact label is `quantity_missing_or_unconvertible`. This is prose evidence rather than wire schema, but should be corrected in the next amendment.

### R5-04 — XG-22 transitive dependency boundary — **CLOSED**

The opaque-digest decision is now explicit: trust/custody references inside `exact-federation-migration-input.v1` are validated only for presence/well-formed opaque digest reference shape, not schema-validated as XG-25 artifacts; XG-25 schema validation is an orthogonal custody-lane gate (`R6REG:L1588`). The text also preserves runtime cryptographic trust-chain verification as an upstream XG-22 requirement. This is a coherent boundary and closes the specific R5-04 concern. It does not close the separate XG-22 wire/vector defects in R4-4/R6-01/R6-02.

## 4. Disposition of remaining R4 blockers 4/5/6

### R4-4 — XG-22 envelope and first-write lifecycle — **NOT CLOSED**

Correct progress: `snapshotOrIncarnationRef` is now byte-exact and `productionIncarnationRef` is withdrawn without alias (`R6REG:L1584`); `proofPhase` placement/type/criticality is stated (`R6REG:L1585`); generic `evidenceClass` is removed from XG-22 (`R6REG:L1587`); detached envelope and decimal-string `payloadBytes` direction remain correct.

Closure fails for two independent reasons:

1. XV-P1 is not a golden vector. The text says “payload exact ASCII berikut” but no payload bytes follow; only length 226 and digest `1b6d0d...` are given (`R6REG:L1589`). Without the payload bytes no independent consumer can recompute the digest or construct exact negative mutations XV-N1..N8.
2. Phase discrimination is contradictory/ambiguous. Section 2.5 says activation evidence may hash-bind only `activation-rehearsal-proof`, while production closure requires `production-first-write` (`R6REG:L1576`). Section 2.5A then says “Production closure/activation binding” to an `activation-rehearsal-proof` fail-closed (`R6REG:L1586`). If “activation binding” is read literally, this rejects exactly the activation behavior upstream requires; if only production closure was intended, the slash wording still requires prose judgement. See R6-02.

### R4-5 — XG-25 `family/kind/role` dead-end — **PARTIALLY CLOSED / still not machine-complete**

Correct progress: the 12-family enum exists; two namespace forms (dotted schema names vs path signature domains) are exact; kind byte-equality is machine-actionable through `artifactRowModel`; native schemaRef inventory is explicit and conservative.

The dead-end is nevertheless not closed for either `family` or `role`:

1. **Family assignment is not machine-complete.** `artifactRowModel` carries the currency-family `familyId` (mostly `pre-existing-r4-cross-design-rows`), not the custody-vocabulary family (`archive-boundary`, `copyforward`, `em6-em10`, `bridge-report`, ...). Section 2.6 prose says section 2.4 rows are split between `em6-em10` and `bridge-report` “sesuai schema prefix/role” (`R6REG:L1608`), but that is not a byte rule. Section 2.4 mixes `em6-*`, `em7-*`, `em10-*`, `copyforward-partition-verifier.v1`, `bridge-*`, `report-constraint-proof.v1`, `federated-*`, and `xg-closure-*`; a machine cannot decide the intended custody family for the non-prefix-aligned rows without prose judgement.
2. **Role remains prose-only.** `roleRule` still says role must byte-match “artifactRole kolom role matrix row registry” (`R6REG:L1623`), but there is no machine-readable artifactRole column or vocabulary. `artifactRowModel` contains only rowId/artifactSchema/familyId/normalizationState/registrySection, and `rowTableRef` itself claims authority only for family/kind/normalizationState mapping (`R6REG:L1625`). Every matrix row does have one ` / ` delimiter before filename/media, but the pre-slash text still mixes role with HIN/HOUT and evidence annotations; `R6REG:L1440` defines HIN/HOUT as labels, not role components. Examples: `trust-bundle external input` (`R6REG:L1461`), `baseline-artifact HOUT` (`R6REG:L1467`), `conditional boundary-aware input inventory` (`R6REG:L1536`), and `key-custody-catalog external evidence` (`R6REG:L1639`).
3. **The family map has an invalid sentinel.** `native-domain-evidence` maps to `resolved-per-row-via-artifactRowModel-familyId-else-fail-closed`, which is not a `familyNormalizationStates.familyId`, despite the map direction saying every custody family maps to exactly one registry currency familyId. For true native evidence there is by definition no registry row to resolve through `artifactRowModel`, so the rule is circular/fail-closed rather than a mapping.

Thus custody `family`/`role` validation still cannot be implemented end-to-end without prose judgement, even though `kind` is now exact.

### R4-6 — WS-04 taxonomy and deviation-log representation — **PARTIALLY CLOSED as fail-closed deferral, NOT CLOSED as wire-exact contract**

Correct progress is important and must not regress: the rejected transitional enum is withdrawn; the registry does not choose a taxonomy while upstream is unsettled; the three rows are explicitly blocked/fail-closed (`R6REG:L1658-L1662`); rehearsal evidence is not production evidence; absent log never means zero deviations.

However the R5 correction order still required a complete, pin-faithful deviation-log wire schema and real golden vectors even if rows remain blocked. That is not present:

1. The closed row object omits `schemaVersion` even though the immediately preceding sentence declares `schemaVersion=ws04-rehearsal-deviation-log-row/v1` part of the row canonical object and DV-N4 tests a schemaVersion mismatch (`R6REG:L1666-L1668`). Under the same paragraph's missing/unknown-key rule, the declared positive row is impossible: including schemaVersion is an unknown key; omitting it is a missing key.
2. The candidate row shape is not pin-faithful to the upstream WS-04 design minimum. Upstream requires logical row fields including `contractRef`, `reason`, `occurredAtUtc`, `recordedAtUtc`, `impactOnEvidence` enum `none|partial|invalidating`, and `disposition` enum `owner-pending|owner-accepted|owner-rejected` (`WS04PIN:L221-L235`). The R6 row object omits/renames those fields to `impact` and `ownerDisposition` values `none|partial|invalidating` / `pending|accepted|rejected` without a byte-exact mapping rule (`R6REG:L1666`). Root inheritance can account for `runId`, `candidateId`, `migrationMode`, environment/dataClass/artifactPurpose, but it cannot manufacture the omitted row-local contract/reason/timestamp semantics. Registry matrix line `R6REG:L1660` itself still says row taxonomy/disposition/impact dan contractRef/timestamps are required binding surfaces.
3. Even apart from fidelity, the root and row field list do not define complete types/nullability/cardinality for every field. In particular `phaseId`, `descriptionRedacted`, `impact`, array cardinality/nullability of `witnessRefs`, `affectedArtifactRefs`, and `affectedMeasurementRefs`, and the exact closed enum source for `deviationClass` are not machine-complete (`R6REG:L1666`).
4. DV-P1 gives only “one-row synthetic” length 519 plus digest `b52fdae8...`; the row object/bytes are absent (`R6REG:L1668`). This is not independently recomputable and cannot anchor DV-N1..N9 as exact mutations.
5. Therefore R6 is safe because it is blocked, but it is neither machine-complete nor pin-faithful as claimed.

R4-3/ADV-06 remains closed as an honesty/fail-closed correction: no retention/lifecycle/dependency-order closure is claimed, and `R4-REG-RETENTION-DEPENDENCY-ORDER-GATE` remains explicit.

## 5. New blockers introduced or exposed by round-6

### R6-01 — XG-22 positive golden vector is non-recomputable — **high**

Evidence: `R6REG:L1589` promises “payload exact ASCII berikut” but supplies no payload. A digest+length pair is a checksum oracle, not a golden vector. Independent recompute is impossible, and XV-N1..N8 have no exact positive base artifact/envelope to mutate. This directly fails the requested adversarial step (4).

Required correction: publish the exact ASCII payload bytes (preferably fenced hex/escaped JSON plus canonical interpretation), the exact envelope object, and exact mutated negative artifacts or mutation rules tied to that base.

### R6-02 — `firstWriteProofRef` phase discrimination is internally contradictory/ambiguous — **high**

Evidence: `R6REG:L1576` versus `R6REG:L1586`. Upstream XG-22 requires a first-write rehearsal/proof fixture pass on a disposable target before production activation. Therefore activation evidence must be able to bind `activation-rehearsal-proof`; production closure must not accept that phase as production first-write. The current 2.5A sentence can be read to reject activation binding itself.

Required correction: replace the slash sentence with an exact matrix, at minimum:

| consumer/binding | required `proofPhase` | wrong-phase result |
|---|---|---|
| `exact-federation-activation.v1` pre-production activation barrier | `activation-rehearsal-proof` | fail-closed |
| production closure/production-first-write evidence | `production-first-write` | fail-closed |
| any attempt to satisfy production closure with rehearsal proof | never valid | fail-closed |

Then add exact positive/negative vectors for reference/payload phase mismatch.

### R6-03 — XG-25 `family`/`role` validation remains prose-only and the native-family map is not referentially closed — **high**

Evidence: `R6REG:L1608-L1625` plus prose matrix rows such as `R6REG:L1461/L1467/L1536/L1540/L1548/L1639`. Three independent failures prevent machine validation:

1. `artifactRowModel.rows[]` does not carry the custody-vocabulary family or `artifactRole`; it carries only currency-family `familyId` and normalization state. Section 2.4 mixes rows whose intended custody family cannot be byte-derived by the stated “schema prefix/role” prose.
2. Role equality points at a prose matrix cell, not a machine field/vocabulary. HIN/HOUT are defined as labels (`R6REG:L1440`), but appear inside the same pre-slash text as role/evidence descriptors.
3. `custodyToCurrencyFamilyMap.map["native-domain-evidence"]` is the sentinel `resolved-per-row-via-artifactRowModel-familyId-else-fail-closed`, not one of the five registry familyIds promised by the map direction. Native evidence is precisely the case where no registry row may exist, so the resolution rule cannot produce a valid familyId.

Required correction: add machine fields such as `custodyFamily` and `artifactRole` to every applicable `artifactRowModel.rows[]` entry, or add a versioned artifact-object vocabulary keyed byte-exactly by `artifactSchema`; drift-check it against the prose matrix. Replace the native-domain sentinel with either a real family mapping or an explicitly versioned out-of-map rule that does not claim exactly-one familyId. Do not rely on tokenization of human prose.

### R6-04 — WS-04 deviation wire is internally contradictory, not pin-faithful, type-incomplete, and DV-P1 is non-recomputable — **high**

Evidence: `R6REG:L1666-L1668`, matrix requirement `R6REG:L1660`, and upstream pin `WS04PIN:L221-L235`. The row schema contradicts itself on `schemaVersion`; omits or renames upstream-required row semantics (`contractRef`, `reason`, timestamps, `impactOnEvidence`, `owner-*` disposition values) without exact mapping; lacks complete type/nullability/cardinality/enum/reference shapes; and publishes no DV-P1 row bytes.

Required correction: first decide whether the registry is byte-preserving the upstream WS-04 row schema or explicitly declaring a registry-normalized wire candidate. If normalized, provide exact upstream→candidate field mapping and owner-facing semantic-loss notes. Then define the complete root/row schema field-by-field, including `dataClass`/`artifactPurpose` treatment while taxonomy remains blocked; publish exact DV-P1 row object bytes and digest; derive DV-N1..N9 as exact mutations. Keep rows explicitly blocked until upstream taxonomy settles.

### R6-05 — Dependency document digest shape/precedence is not machine-closed; revalidation `pinnedSha256` cannot be populated without judgement — **medium-high**

Evidence: 49 manifest documents have `{path,sha256,blobSha256}`, 8 have `{path,blobSha256,role}`, and 3 have intentionally divergent old-pin `sha256` versus actual-pin `blobSha256` (`R6REG:L338-L378`, `R6REG:L688-L732`). Section 0B requires `entries[].pinnedSha256` but never states which manifest field populates it (`R6REG:L1328-L1332`).

The dual digests themselves are accurate: `blobSha256` recomputes 57/57 at pin `9a3e8f6`, and the three divergent `sha256` values recompute at old pin `bf9a3f62`. This blocker is not about digest corruption. It is about the missing machine rule.

Required correction: define a closed dependency-document object schema. State byte-exactly that `blobSha256` is the sole authoritative pinned content digest; rename/remove legacy `sha256` or rename it `previousPinSha256` with informational-only semantics; make all 57 entries uniform or version the two shapes explicitly; bind `entries[].pinnedSha256` to the authoritative field.

### R6-06 — CAS round-3/round-4 state is false at the candidate pin and round-3 review evidence is omitted — **medium**

Registry says: “artifact-cas correction round-3 completed on branch but re-review open and nothing integrated at pin” (`R6REG:L112`). That is false at `9a3e8f6`, not merely stale after the pin. The pin's parent is `dd5729f7e544a578b6fe7cabed229874ef64ada1`, whose subject is `docs(plan): catat integrasi review CAS round-3 dan dispatch round-4`. The pinned keeper ledger says CAS round-3 review was integrated, verdict NEEDS-CHANGES, and round-4 correction was dispatched (`KEEPER-PIN:L723-L725`). The CAS round-3 independent review blob exists at pin as `367c0011e75e7b9735eb9c5e21120b313ebdfd71` but is absent from `moving-lane-integrated-review-evidence` (`R6REG:L688-L732`).

This is not acceptable post-pin staleness. It is a final-refresh miss inside the pinned ancestry. The safety impact is limited because `artifact-cas-retention` remains `deferred-out-of-scope` and therefore fails closed either way; nevertheless it means R5-03's moving-upstream reconciliation is not exact.

Required correction: update CAS prose to the exact pin state, add the round-3 review evidence digest to the moving evidence group or explain its scoped exclusion machine-exactly, and re-run the final-refresh comparison immediately before commit.

## 6. Answers to the requested adversarial steps

| step | result |
|---|---|
| (1) row→family→normalizationState without prose judgement | **PASS for the narrow registry row model.** 72/72 exact schema-set match and state byte-copy. This does not validate XG-25 custody family/role assignment; see R6-03. |
| (2) fail-closed conditional-deferred trust/WS-04/CAS/owner | **PASS at row/family level.** XG-25 and WS-04 rows resolve conditional and fail closed; owner/CAS artifact schema requests are unknown/deferred and fail closed. |
| (3) recompute RV-P1/RV-N1..N10 independently | **RV-P1 PASS exact.** RV-N1..N10 are precise rejection classes tied to spec rules; positive preimage is reconstructable. End-to-end entry population remains blocked by R6-05. |
| (4) XG-22 XV-P1/N1..N8, phase discrimination, incarnation mapping | **FAIL.** `snapshotOrIncarnationRef` mapping is correct, but XV-P1 bytes are absent (R6-01) and phase text is contradictory/ambiguous (R6-02). |
| (5) deviation-log vectors | **DV-P0 PASS; DV-P1 FAIL.** Zero digest recomputes exact; one-row vector is non-recomputable and schema type/nullability incomplete (R6-04). |
| (6) digest manifest against pin | **PASS for actual bytes with caveat.** Independent recompute 57/57 `blobSha256` byte-exact. Caveat: authoritative field/precedence undocumented (R6-05). |
| (7) closure R5/R4 blockers and naming conflicts | **MIXED.** R5-04 closed; R5-01/R5-02/R5-03 partial; R4-4 not closed; R4-5 partial; R4-6 fail-closed but neither wire-closed nor pin-faithful. Naming reconciliation section 2.3B is directionally exact for row-partition pair and cost-proof central name; control-export remains honestly unresolved. |
| (8) regression checks | **MOSTLY PASS, with one namespace defect.** No lane/test pseudo-families remain in affectedFamilies; no fake-normalize of trust/WS-04/CAS/owner; registry remains non-authoritative; Lane 28 remains hard-blocked; no hidden implementation authorization or production GO found. However the native-domain-evidence sentinel is a non-family value in a familyId map (R6-03). |

## 7. Correct parts that must not be regressed

1. Explicit `amendment-candidate-not-authoritative` authority state and strong non-authority rule (`R6REG:L30`, `R6REG:L222`).
2. Provenance pin correctly labelled point-in-time inspection, not currency/freshness proof.
3. `artifactRowModel` exact 72-row machine keying and byte-copy family states.
4. Conditional/deferred rows remain conditional/deferred; no fake-normalization of XG-25, WS-04, CAS, owner packet, EM7+, partition tableBindings, or negative drill evidence.
5. Scoped dependency manifest expansion and independently verified 57/57 `blobSha256` byte equality at pin.
6. Section 0B canonicalization/digest formula is implementable enough that RV-P1 recomputes exact.
7. Honest absence-of-revalidation posture: no currency closure is claimed merely because the spec now exists.
8. XG-22 detached exact envelope direction, decimal-string `payloadBytes`, no embedded/inline rows/payload, and canonicalization-domain separation.
9. `snapshotOrIncarnationRef` correction and explicit withdrawal of invented `productionIncarnationRef`.
10. Trust/custody transitive boundary decision as opaque digest references, while preserving runtime trust-chain verification as orthogonal.
11. XG-25 family enum exists, dotted-vs-path namespace distinction is exact, signing-key exception is correct, and native-evidence inventory is conservative; do not regress these while fixing the incomplete family/role mapping.
12. WS-04 transitional enum withdrawal and explicit blocked/fail-closed posture.
13. Deviation-log object-with-rows direction, canonical ordering, row-count binding, absent-log rejection, and correct zero-row digest.
14. Cross-lane naming reconciliation: central pair for row partition, central `movement-cost-reconstruction-proof.v1`, and honest `UNRESOLVED-ADV14` for control export.
15. Lane 28 remains hard-blocked and docs-only boundaries are preserved.

## 8. Required correction order before a new READY-INTEGRATE review

1. **Fix XG-22 wire proof first.** Publish exact XV-P1 payload/envelope bytes, replace the ambiguous activation/closure sentence with the explicit phase matrix, and provide exact negative mutations XV-N1..N8.
2. **Make XG-25 artifact family/roles machine-readable.** Add exact custody-family and artifact-role mapping to `artifactRowModel` or a versioned schema-keyed vocabulary; fix the native-domain sentinel; drift-check all applicable rows.
3. **Complete WS-04 deviation schema and vectors.** Resolve upstream-preservation versus registry normalization first, then define field-by-field types/nullability/cardinality/enums/reference shapes; exact DV-P1 row bytes; exact negative mutations. Keep rows blocked until upstream taxonomy ratification.
4. **Close dependency digest object semantics.** Define `blobSha256` precedence/uniform shape and bind revalidation `pinnedSha256` exactly; do not leave legacy dual fields undocumented.
5. **Correct CAS pin reconciliation.** Update round-3/round-4 status, include or machine-exactly exclude the round-3 review evidence, and rerun final-refresh against the then-current keeper tip.
6. **Optionally tighten context scopes and minor labels.** Link context scope ids from their groups and correct `missing-unconvertible` to the upstream `quantity_missing_or_unconvertible` label.
7. **Re-run narrow mechanical checks.** JSON parse, row/matrix drift check, full dependency digest recompute at the pin, RV/DV/XV vector recompute, exact scope check, and `git diff --check`.
8. **Only then request a fresh independent review.** The next review should begin with machine consumption of an XG-25 custody role, an XG-22 activation proof reference, a one-row deviation log, and revalidation entries generated mechanically from the manifest.

## 9. Final boundary

This review does not authorize implementation, does not ratify the registry, does not decide owner questions, does not open Lane 28, and is not production GO. Even after the blockers above are corrected, the registry must remain non-authoritative progress evidence until owner ratification and the required revalidation artifact exist.
