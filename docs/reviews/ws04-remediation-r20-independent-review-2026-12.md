# WS-04 remediation round-20 independent review — 2026-12

## 0. Verdict exact

**NEEDS-CHANGES**

Round-20 membuat kemajuan substantif dan sebagian besar benar-benar machine-exact: matrix sekarang explicitly final-closure shape consistency function, `abortTimestampUtc` diturunkan menjadi signer-declared scalar, evaluation point dipindah ke validator-derived object `ws04-witness-closure-scan`, pipeline pre-matrix N0–N3 total deterministic, multiplicity truth table literal 45 rows mechanically total/exclusive dengan first-error precedence benar, klaim exactly-one dipersempit ke canonical normalized closures, enforcement nullability/byte-equality digest untuk abort rows ada di occurrence-validation spec, dan stale wording lama memang withdrawn (diverifikasi grep). Namun remediation belum machine-exact total pada dua hal substantif residual:

1. derivation `terminalAuthorityTimestampUtcOrNull` tidak machine-total/unambiguous — contemporaneity proof adalah satu-per-attestation, run memuat banyak producer attestation, dan tidak ada selection rule; untuk shape `L01` operand secara struktural null atau ambigu, sehingga `closureFinalBoolean` bukan fungsi machine-decidable exact dari closure bytes; dan
2. multiplicity/cardinality artifact producer-attestation sendiri tidak ditangani sama sekali — tidak ada dedup, uniqueness, maupun rejection rule untuk dua distinct valid producer attestation atas output artifact/window sama, sementara axis evaluation, byte-equality operands, positional signature filtering, dan cross-channel occurrence projection semuanya mengasumsikan attestation tunggal.

Karena itu blocker R19 **belum closed mechanical** — keduanya adalah residual bentuk-modifikasi dari R19-01 (evaluation tidak machine-decidable untuk sebagian input) dan R19-02 (totality gagal untuk multiplicity evidence class yang tidak ditangani). Verdict ini bukan production GO, bukan owner decision, bukan dispatch authorization, bukan merge/integrate decision, dan tidak menyatakan WS-04 executable.

## 1. Evidence base exact git-object

Review ini dilakukan read-only dari git objects, bukan dari klaim lane.

| Item | Exact value |
|---|---|
| reviewed branch | `x/plan-ws04-rehearsal-remediation-r2` |
| branch pin at review | `739ba26c4a855a161c874bfdc4f7ad4230be09af` |
| final tree | `59d3d4ed8a9f9a0acd660c534ddbe7d9d95f25be` |
| evidence range | `fe0d0a86dc35756f7c2b328f28697035a577b610..739ba26c4a855a161c874bfdc4f7ad4230be09af` |
| base tree | `5799a552b2ee138ea51da8986b0fe578cc1eccc9` |
| final design blob | `3c5217da50ea1c09945e421037ea2eb3f5fbe1f2` |
| final closure/contract blob | `b2af618893d4e3ffd9222ee31025231e50e4bd16` |

Commits in range:

| Commit | Tree | Subject |
|---|---|---|
| `2ffb9e30695571787f5d43a49997aa4c87493a39` | `fdd112c555c537cb790bc1514a3cfeac4e905c41` | Make witness lifecycle evaluation closure-exact |
| `85dc5be0cb6dc4b3fcee260120af2f179eb22f75` | `85b2d0748ecf9a00a1440c7b03803e6295f6b078` | Propagate round-20 lifecycle corrections honestly |
| `49aabb064473f0a170cfb23698b4e07e3729b871` | `279169805d01606e2c5c1014144cb22bcc87a915` | Clarify closure-local terminal semantics |
| `278a7b423369b187e1a88a6dc0908875ea7a39d8` | `1b7d929d1018050b1025ba6335536bb1ba0e3abc` | Remove stale abort timestamp proof wording |
| `de7c5cd30cf9b541a6dd7b61f4c78c633c49973c` | `5b176797362a3b9be17b457aba7e19b887d8ff1d` | Expand witness multiplicity truth table |
| `c55062738f9aac3cb570c1a6af056bb136ff06ce` | `f4d553fea76028ec5a92289a590d36a0e11961dd` | Propagate round-20 followup consistency corrections |
| `739ba26c4a855a161c874bfdc4f7ad4230be09af` | `59d3d4ed8a9f9a0acd660c534ddbe7d9d95f25be` | Record round-20 verification evidence |

Exact file scope in range, verified by `git diff --name-only`:

1. `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md`
2. `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md`

No implementation file, manifest, lockfile, script, package file, or non-lane file appears in the range. `git diff --check` over the range exits 0. Diff hunks design terbatas pada lima region: penambahan scan object (sekitar baris 450–476), rewrite semantics matrix (546–625), truth table + matrix rows (572–648), occurrence-validation line 662, dan inventory 17f/17g (975–978) — region lain tidak tersentuh.

Input blockers R19 were re-read from review object on `integrate/keeper` (`docs/reviews/ws04-remediation-r19-independent-review-2026-12.md`, verdict NEEDS-CHANGES): R19-01 lifecycle evaluation points not machine-decidable/provable; R19-02 matrix exactly-one fails under multiplicity.

## 2. Mechanical Cartesian re-execution round-20

I independently reconstructed and parsed both literal tables from final design blob `3c5217da50ea1c09945e421037ea2eb3f5fbe1f2`:

```text
multiplicity truth table rows parsed: 45 (M01–M45)
cardinality universe: {0,1,N} x {0,1,N} x {0,1/A0,1/A1,1/A2,N} = 3*3*5 = 45
cartesian missing: []
cartesian extra: []
duplicate keys: []
first-error precedence errors: [] (observation -> detached-signature -> abort exact in all 29 rejection rows)
pass-normalization rows: exactly 16 (= 2*2*4), each routing to the correct L row per D/CF operands
```

```text
lifecycle matrix rows parsed: 24 (L01–L24)
cartesian universe: {OU,OS} x {AP,AD,AS} x {AA,A0,A1,A2} = 24
missing/extra/duplicates: none
ref derivation mismatches: [] — O1 IFF OS, S1 IFF AS, AB1 IFF AB!=AA holds in all 24 rows
valid rows: L01,L02,L06,L07,L08,L16,L17,L24; incomplete rows L04,L05; invalid rows 14
```

Routing consistency spot-verified exact: `M01` (O0/S0/B0) → `L01`/`L02` by D; `M02` → `L07`/`L08`; `M16` (O1/S0/B0) → `L04`/`L05`; `M21` (O1/S1/B0) → `L06`; `M18` → `L16`/`L17`; `M24` → `L24`. Semua konsisten dengan axis definitions.

Ini positive nyata: defect R19-02 pada multiplicity observation/abort yang diangkat review R19 (closure `M1` duplicate observation, closure `M2` conflicting abort records) sekarang mempunyai exactly-one machine outcome — duplicate observation reject `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`, multiple/conflicting abort reject `ERR-WS04-WITNESS-MULTIPLICITY-ABORT-DISTINCT` tanpa canonical selection. Klaim exactly-one di line 649 dipersempit exact ke canonical normalized closures, dengan tiga outcome universe disjoint. Secara textual scan: `dievaluasi exact pada` = 0 occurrence; `evidenceCutoffUtc` = 0; `temporal contradiction` = 0; tidak ada wording evaluation-at-`abortTimestampUtc` di luar negasi/withdrawal.

## 3. Assessment defect R19-01 — sebagian besar closed, satu residual blocker

### 3.1 Yang benar-benar closed

1. **Semantics downgrade exact dan honest.** Design line 555 explicitly menyatakan matrix adalah final-closure shape consistency function, bukan historical proof; `abortTimestampUtc` signer-declared in-window scalar payload dan BUKAN evaluation point; evaluation point machine exact adalah object `ws04-witness-closure-scan` atas resolved evidence closure; construction-order proof dibatasi positive inclusion. Ini adalah reviewer option 2 dari R19 yang dipilih explicitly, dan withdrawal-nya machine-verifiable.
2. **Scan object inventoried.** `witnessClosureScan` logical minimum ada di design lines 453–476 dengan fields exact: frozen grace integer, derived cutoff, authority timestamp OrNull, closureFinalBoolean, explicit input closure vector, candidate refs per class, deduplicated refs, multiplicity error OrNull. Inventory 17g mencatatnya sebagai validator-derived recompute/evaluation object — bukan signer evidence baru, bukan completeness proof. Object-type inventoried, berbeda dengan r19 di mana absence/timeout evidence tidak mempunyai logical object type.
3. **Terminal cutoff arithmetic exact.** Line 563: `terminalEvidenceCutoffUtc` = `observationWindowEndUtc + witnessTerminalEvidenceGraceSeconds` integer-second arithmetic atas frozen run-manifest field; `closureFinalBoolean` adalah integer-second compare. Honest bahwa ini tidak membuktikan completeness dunia nyata.
4. **Detached signature ordering honesty.** Line 561 explicitly menyatakan signature object tidak mempunyai trusted signing timestamp/sequence operand, tidak ada ordering predicate antara detached signing dan abort, post-abort signature tidak dapat dideteksi sebagai historical fact, dan `A1+AS`/`A0+AS` tetap closure-shape mismatch invalid. Ini persis disclosure yang R19 tuntut ("state exactly which post-abort signatures cannot be detected").
5. **Digest-nullness enforcement machine-exact.** Occurrence-validation spec (line 662) menyatakan aborted outcome WAJIB exactly one valid terminal abort row: `A0` hanya `L07` bila `attestationCanonicalDigestOrNull=null` atau `L08` bila non-null byte-equal; `A1` hanya `L16`/`L17` dengan pola sama; `A2` hanya `L24` non-null byte-equal; dan "Nullability combination lain, branch field lain, matrix-row mismatch ... invalid machine. Selain matrix itu invalid machine". Reviewer memverifikasi ini menutup semua enam kombinasi mismatch (declared-null+closure-AD, declared-non-null+closure-AP, declared-non-null-not-byte-equal, dan mirror-nya) — setiap kombinasi jatuh ke exactly-one outcome invalid machine. Hidden assumption yang saya probe di sini closed.
6. **Scalar consistency rule.** `observationTimestamp > abortTimestampUtc` pada closure dengan abort invalid machine; `observationTimestamp <= abortTimestampUtc` required pada `L24` — byte comparison exact atas signer-declared scalars, konsisten dengan closure-shape semantics.

### 3.2 Blocker R20-01 — terminal authority timestamp derivation tidak machine-total/unambiguous

Line 563 menyatakan:

```text
terminalAuthorityTimestampUtcOrNull diturunkan byte-exact dari validated
contemporaneity proof producer-attestation: untuk trusted-token ia adalah
issuanceTimestampUtc; untuk monotonic-transcript ia adalah final checkpoint
authorityIssuanceTimestampUtc yang wajib byte-equal checkpointTimestampUtc.
```

Namun inventory line 974 menyatakan contemporaneity proof instances adalah "**satu per attestation**". Run WS-04 memuat banyak producer attestation: `producerInstrumentationBindings` (design lines 377–392) mendefinisikan captureBinding dan scanBinding masing-masing dengan `producerAttestationRef` sendiri per output artifact, dan satu run memuat banyak output artifact/track. Design tidak pernah menyatakan attestation mana yang mensupply proof untuk scan object witness-scope tertentu:

- tidak ada selection rule (attestation scope ini? capture binding? scan binding? artifact lain dalam run?);
- tidak ada rule untuk kasus attestation scope absent (`AP`);
- tidak ada byte-equality/single-proof requirement lintas attestations.

Konsekuensi machine-exact:

**(a) `L01` structural vacuity atau divergence.** Pada shape `OU/AP/AA` tidak ada valid producer attestation untuk scope dalam closure. Di bawah strict reading (proof harus dari attestation scope ini), operand struktural null → `closureFinalBoolean` selalu false → `L01` tidak pernah terminal-valid. Ini kontradiksi internal dengan line 649 yang mendaftar `L01` sebagai terminal valid occurrence row dan dengan disposition row `L01` sendiri ("VALID terminal `missing` candidate only when closure-final ... exists"). Di bawah lenient reading (proof boleh dari attestation mana pun dalam run), pemilihan tidak dispesifikasi — dua validator independen dapat memilih proof berbeda dengan timestamp berbeda, menghasilkan `closureFinalBoolean` berbeda atas closure byte-identical, sehingga classification `L01` terminal-missing versus evidence-incomplete divergen. Keduanya violation terhadap machine-decidable exact.

**(b) Bahkan untuk shape `AD`/`AS` ambiguitas tetap ada.** Run minimal sekalipun memuat dua producer attestations per output artifact (capture+scan binding) dengan contemporaneity proof instances terpisah satu-per-attestation; tidak ada requirement keduanya object sama atau timestamp byte-equal. Validator yang memilih proof capture-binding versus scan-binding dapat memperoleh authority timestamps berbeda, sehingga cutoff predicate bukan fungsi exact dari closure bytes.

Ini persis kelas defect yang R19-01 tuntut untuk ditutup: evaluation point/cutoff harus machine-decidable exact. Arithmetic cutoff sudah exact, tetapi operand authority timestamp-nya belum — defect bertahan dalam bentuk termodifikasi.

Required correction (salah satu, machine-exact): (1) pin operand exact — mis. contemporaneity proof dari producer attestation scope ini bila ada, dan declared run-level fallback object exact (schema/authority/selection total) bila absent, dengan acknowledgment honest bahwa `L01` terminal-validity bergantung padanya; atau (2) restructure agar satu contemporaneity proof run-level tunggal byte-shared semua attestations dan scan object mereferensikannya exact; atau (3) jika memang intended bahwa `L01` tidak pernah terminal-valid, hapus/`never-terminal`-kan disposition valid `L01` dan koreksi line 649 supaya kontrak honest bahwa missing-tanpa-attestation selalu evidence-incomplete.

## 4. Assessment defect R19-02 — multiplicity pipeline closed untuk tiga class, tetapi attestation class tidak ditangani

### 4.1 Yang closed

Pipeline N0–N3 (lines 565–570) total deterministic: individual validity fail-closed; canonical dedup full-byte termasuk signature envelope dengan digest-equality explicitly necessary-not-sufficient dan canonical representative lexicographically smallest; multiplicity rejection total dengan precedence exact observation → detached-signature → abort; matrix admission hanya untuk `multiplicityRejectionErrorOrNull=null`. Truth table mechanically total/exclusive (section 2). Positional filtering untuk detached signatures (orphan out-of-scope) well-defined. Dedup byte-identical copies sebelum cardinality counting. Disjoint outcome universe exact.

### 4.2 Blocker R20-02 — multiplicity/identity producer-attestation artifact tidak machine-exact

Universe evidence adversarial yang sama memuat class keempat yang multiplicity-nya tidak ditangani di mana pun: producer attestation artifact itu sendiri. Konstruksi closure `M3`:

```text
T1 != T2 adalah dua distinct individually-valid signed producer attestation objects
keduanya bind (runId, outputArtifactId, observationWindow) scope sama
attestationId berbeda, contemporaneityProofRef berbeda,
sehingga attestationCanonicalDigest(T1) != attestationCanonicalDigest(T2)
zero detached signature, zero abort, zero observation
```

Mechanical facts dari design text:

1. Scan object (lines 453–476) tidak mempunyai attestation candidate refs, tidak mempunyai attestation ref field sama sekali — hanya `attestationDigestPresentBoolean` boolean. Tidak ada dedup, tidak ada multiplicity rejection untuk attestation class: N2 (line 569) hanya menghitung observation/detached-signature/abort. Closure `M3` lolos N0–N3 dengan `attestationDigestPresentBoolean=true`.
2. Axis evaluation line 550: `AS` mensyaratkan "exactly one detached attestation signature syntactically/domain-valid **atas digest itu**" — "digest itu" tunggal. Dengan dua digest berbeda, operand tunggal tidak ada. Bayangkan varian `M3'` dengan satu signature valid atas digest(T1) yang direferensikan posisi witnessEntries T1: satu validator membaca existential (valid atas salah satu digest) → `AS`; validator lain membaca universal/unique → ambiguous/`AD`. Divergen atas bytes sama.
3. Byte-equality operands pada rows `L08`/`L17`/`L24` dan occurrence-validation line 662 — "non-null byte-equal `attestationCanonicalDigest`" — tidak defined bila dua digest ada: abort declare digest(T1) byte-equal terhadap salah satu, tidak terhadap lainnya; outcome valid/invalid bergantung reading.
4. Positional signature filter line 565 mengumpulkan refs yang muncul pada posisi witnessEntries "di dalam closure" — dua attestations menyediakan dua sets of positions; occurrence records internal tiap attestation dapat mutually contradictory (T1 occurrence record `signed`, T2 `partial-incomplete` untuk witness sama) tanpa machine rule adjudikasi. Cross-channel byte-equality invariant ("exactly one pair cross-channel") tidak defined lintas dua attestation artifacts.
5. Grep-verified absence: zero occurrence untuk attestation uniqueness/cardinality — tidak ada `exactly one attestation`, `at most one`, dedup attestation, atau re-attestation rule di seluruh design (`paling banyak satu` hanya untuk abort records; `attestationId` muncul hanya sebagai schema field/preimage field).

Dengan demikian untuk sub-universe closures dengan attestation multiplicity — yang lolos pipeline persis sebagaimana multiplicity observation/abort lolos di r19 — evaluation function tidak machine-decidable exact dan outcome universe tidak total: tidak invalid machine, tidak normalized, tidak matrix-decidable unambiguous. Ini residual R19-02 dalam bentuk termodifikasi: truth table expanded menutup tiga evidence class tetapi multiplicity artifact class keempat yang menjadi konteks evaluation itu sendiri tidak represented.

Required correction (salah satu, machine-exact): (1) extend multiplicity rejection ke attestation class — distinct attestation groups per scope `>1` reject-all dengan literal exact baru, plus dedup byte-identical copies per N1; atau (2) pin exactly-one attestation resolution rule (mis. scan object wajib memuat `resolvedAttestationRefOrNull` dengan selection exact deterministic dan reject bila ambiguous), dan definisikan semua byte-equality/axis operands terhadap resolved ref itu; plus (3) dalam kedua opsi, scan object harus mencatat attestation operand identity sehingga evaluation recomputable.

Minor related observation (tidak blocking terpisah, difold ke R20-02): `attestationDigestPresentBoolean` comment "true IFF attestationCanonicalDigest present + recompute pass" tidak menyatakan present di mana — closure vector eksplisit atau run artifact universe. Perbaikan R20-02 harus sekaligus pin operand location exact.

## 5. Regression re-execution results

I re-executed/spot-verified regression positives mechanically from final git blobs. Diff-scoping verified round-20 hunks terbatas pada witness lifecycle/matrix/scan/inventory regions, sehingga invariant di region lain carried forward dari base yang sudah PASS di r19; selain itu beberapa item saya re-verify langsung. Reviewer did **not** run full `npm run verify`, per task constraint; lane npm/test claims remain lane claims.

| Regression item | Result |
|---|---|
| active `proofSignature` | PASS — zero occurrence in final design blob; 9 occurrences in contract blob semuanya historical/positive-maintenance phrases (`tetap absent`, `dihapus`), zero active usage |
| Addendum headings | PASS — zero heading occurrences in both blobs; `ownerPacketAddendumRef` (line 292) adalah field artifact pre-existing, bukan heading/authority |
| domain separator inventory | PASS — 17 matrix rows, 16 distinct `WS04-` separator literals plus detached-witness inheritance row exactly as r19 |
| measured_value closed union | PASS — §2.2A rule 12 textually intact: discriminant closed enum 4 variants, atomic unit closed enum exactly 10, variant-unit matrix total; metric register region tidak tersentuh diff round-20 (zero changed `WS04-` metric rows in range), r19 base count 47 rows/61 atomic/10 units preserved |
| host grammar | PASS — LDH positive regex `^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$` dan machine-UUID regex `^machine:[0-9a-f]{8}-...$` present unchanged di line 168 |
| checkpoint time-authority equality | PASS — monotonic-transcript final checkpoint `authorityIssuanceTimestampUtc` wajib byte-equal `checkpointTimestampUtc` present di line 563 dan 6 equality co-occurrences lain; derivation operands unchanged |
| honest closure status | PASS — contract round-20 dispositions `CORRECTION ATTEMPTED at docs level — NOT_CONFIRMED` exact; `NOT_CONFIRMED` 21 occurrences; tidak ada independent-confirmation claim |
| upstream constraints | PASS — U1/U2 acceptance, B8 trust/time-authority, R2-06 tetap upstream constraints di contract (R2-06 27 occurrences); WS-04 `NOT_DISPATCHABLE` present (45 contract occurrences) |
| file scope | PASS — exactly two lane docs files in range |
| whitespace/conflict | PASS — `git diff --check` exit 0 |
| lane verification claims consistency | PASS(textual) — lane claims 24/24 lifecycle rows dan 45/45 multiplicity rows match my independent mechanical counts; lane retrospective-SHA honesty pattern consistent |

## 6. Positives round-20 yang harus dipertahankan

1. Matrix explicitly final-closure shape consistency function dengan evaluation point machine object `ws04-witness-closure-scan`; tidak ada lagi temporal proof overclaim.
2. `abortTimestampUtc` signer-declared scalar dengan in-window consistency role saja; withdrawal wording tersebar konsisten dan grep-verified bersih.
3. Truth table M01–M45 literal total/exclusive dengan first-error precedence benar — mechanically verified independent.
4. Pipeline N0–N3 dengan dedup full-canonical-byte correct (digest equality necessary-not-sufficient karena signature exclusion).
5. Occurrence-validation enforcement menutup semua digest-nullness/byte-equality mismatch combinations sebagai invalid machine.
6. Positional filtering untuk detached signatures menutup orphan-signature influence dan — karena positions berada di dalam attestation artifact — secara struktural menjamin `digest implied true` pada matrix admission untuk signature-present cases.
7. Detached post-abort non-detection disclosed honestly exact.
8. `closureFinalBoolean` upgrade restriction: hanya absence-based rows; positive/abort rows closure-local — classification honest.
9. Semua regression positives round 16–19 intact (section 5).
10. Lane closure propagation honest: NOT_CONFIRMED, upstream constraints retained, WS-04 NOT_DISPATCHABLE, no owner/production GO claim.

## 7. AT-PIN / evidence-pin evaluation

Reviewed branch pin exact `739ba26c4a855a161c874bfdc4f7ad4230be09af`; final tree and blob hashes match evidence reviewed. Range mechanically clean dan scope-correct. AT-PIN **not** integration-ready karena blockers R20-01/R20-02 adalah substantive contract defects pada dimensions yang sama dengan blocker R19 yang diminta ditutup. Review ini tidak push/merge/PR/integrate target branch, tidak mengubah owner gates, tidak membuat production/dispatch decision.

## 8. Verification of this review lane

Performed by this independent lane:

- exact branch pin, commit/tree/blob extraction from git objects;
- exact file-scope check and `git diff --check` over range;
- diff-hunk scoping verification (5 regions only);
- independent Cartesian parse of 45-row multiplicity truth table: totality, exclusivity, precedence, pass-through routing;
- independent Cartesian parse of 24-row lifecycle matrix: totality, ref derivation, valid/invalid/incomplete classification;
- adversarial construction analysis: dangling signature without digest (closed by positional scoping), digest-nullness mismatch matrix (closed by occurrence-validation), attestation multiplicity construction `M3` (OPEN — R20-02), authority timestamp operand analysis (OPEN — R20-01);
- stale wording grep sweep: `dievaluasi exact pada`, `evidenceCutoffUtc`, `temporal contradiction`, `dibuktikan`-overclaim, post-abort timestamp rejection — all clean atau negated-withdrawn;
- regression spot re-verification from final blobs (section 5).

Not performed:

- no full `npm run verify` (explicitly constrained);
- no rehearsal execution, production copy inspection, implementation review, machine validator implementation;
- no owner decision, merge, push of target branch, PR, or production GO.

## 9. Final blocker list

| Blocker | Severity | Exact required closure |
|---|---|---|
| R20-01 terminal authority timestamp derivation not machine-total/unambiguous (`L01` structural vacuity/validator divergence; multi-attestation proof selection unspecified) | **blocking** | pin contemporaneity-proof operand exact dengan selection rule total termasuk kasus attestation scope absent, atau restructure ke run-level single proof, atau honest-downgrade `L01` valid disposition dan koreksi line 649 |
| R20-02 producer-attestation artifact multiplicity/cardinality not machine-exact (no dedup/uniqueness/rejection; singular digest operand ambiguous; positional filter and cross-channel projection undefined across multiple attestations; scan object lacks attestation ref operand) | **blocking** | extend multiplicity rejection/dedup ke attestation class atau pin exactly-one deterministic attestation resolution dengan scan-object ref operand, dan definisikan semua byte-equality/axis operands terhadapnya; pin `attestationDigestPresentBoolean` operand location exact |

Verdict remains **NEEDS-CHANGES**.
