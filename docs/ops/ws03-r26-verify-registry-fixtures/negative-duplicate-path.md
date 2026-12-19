# Registry artifact lintas-desain v1 — amendment candidate R4, koreksi R14

Tanggal: 2026-12
Status: **amendment candidate koreksi R14; belum authoritative sampai owner review/ratification; bukan implementation authorization dan bukan production GO**
Round-28 correction status: **CORRECTION ATTEMPTED NOT_CONFIRMED — docs-only registry correction atas blocker R27-01; belum independent re-review/owner confirmation**

Registry ini adalah kandidat single source untuk identitas artifact lintas WS-01/WS-02/WS-03b/c/d/e, chain EM6–EM10, exact federation lineage migration XG-22, dan signing/trust custody XG-25. Ia tidak menggantikan semantic authority domain masing-masing: partition/closure tetap `archive-cutoff-partition-closure-registry.v1`; selection executable tetap `copyforward-selection-matrix.v1`; report semantics tetap kontrak WS-03e; lineage/installer semantics tetap kontrak XG-22; custody/witness semantics tetap runbook XG-25. Registry ini hanya mengikat identitas, role, producer/consumer, binding, dan failure behavior artifact.

Integration context update: `docs/ops/exact-lineage-migration-design-2026-12.md` dan `docs/ops/signing-trust-custody-runbook-2026-12.md` sudah terintegrasi di main repo setelah base lane ini. Steering final dan refresh terakhir menunjukkan `integrate/keeper` telah bergerak ke WS-01 remediated streaming contract, partition registry blocked candidate, WS-04 rehearsal contract, EM7+ whitespace/scale contract cleanup, artifact CAS/retention correction, serta remediasi implementation-exact signing/trust custody evidence contract. Registry candidate ini mendaftarkan/mengoordinasikan family XG-22/XG-25 di section 2.5–2.6, memperketat WS-01 owner-correction identity di section 2.2, dan mendaftarkan tiga artifact WS-04 yang mempunyai schema exact di section 2.7. Karena owner packet, artifact CAS, WS-04 non-exact schemas, partition generated registry, EM7+ proposal formats, exact-lineage, custody, dan family correction-scoped lain masih subject hard gates/owner ratification, tidak ada row di sini yang boleh dibaca sebagai settled implementation authority sebelum owner/independent ratification.

R5 correction update: independent review `docs/reviews/ws03-r4-independent-review-2026-12.md` pada branch review memberi verdict NEEDS-CHANGES dengan enam blocker. Revisi ini menutupnya sebisa mungkin pada level contract: currency/invalidation dipisah dari provenance, dependency coverage diperluas dan scope claim dibatasi, ADV-06 diturunkan ke gate explicit, XG-22 envelope/first-write/compatibility diputus sebagai candidate exact, XG-25 diberi controlled vocabulary tetapi rows tetap conditional-deferred karena remediation upstream bergerak, dan WS-04 diberi rekonsiliasi pin-faithful tetapi rows tetap conditional-deferred karena remediation R2 upstream belum terintegrasi/diratifikasi. Tidak ada bagian R5 yang membuka Lane 28 atau production GO.

R6 correction update: independent review `docs/reviews/ws03-r5-independent-review-2026-12.md` (git object `f512570558aceaddcfd41d5bdd9115667201c323`) memberi verdict NEEDS-CHANGES dengan empat blocker baru R5-01..R5-04. Koreksi ini: (1) row/family machine model dipasang — `artifactRowModel` berisi 72 rows dengan `rowId` stabil, `artifactSchema` key unik, `familyId` exact, dan `normalizationState` per-row byte-copy dari family state; pseudo-family `lane-dispatch-context`/`test-contract-context` diformalkan sebagai `contextScopes` di luar affectedFamilies; `independent-negative-drill-report` terhubung ke dependency edges artifact-CAS/XG-25; mapping versioned custody↔currency family namespace dipasang. (2) `cross-design-artifact-registry-revalidation.v1` kini fully-specified di section 0B — canonicalization, closed schema, cardinality/ordering, digest formulas, decision tiers, witness rules, golden vectors — tanpa artifact valid yang memenuhinya currency closure tetap dilarang. (3) Keeper direconcile pada pin baru: WS-01 round-4 (`effectiveQtyUnits`/three-state quantity/exact-existing precedence) sudah terintegrasi dan family wire WS-01 di-upgrade; pernyataan R5 yang false tentang review WS-04 dikoreksi; state trust/WS-04/CAS/owner mencerminkan review terintegrasi terbaru. (4) XG-22 wire exactness: `snapshotOrIncarnationRef` byte-exact menggantikan invensi `productionIncarnationRef`, `proofPhase` ditempatkan exact, activation proof reference fields dinyatakan, `evidenceClass` dihapus dari family XG-22, trust/custody refs diputus opaque digest references. (5) XG-25 vocabulary machine-readable dengan native schemaRef inventory. (6) WS-04: transitional enum TIDAK distandardisasi — rows explicitly blocked; deviation-log wire schema dilengkapi dengan golden vectors. (7) Rekonsiliasi naming lintas-lane diputus per konflik. Tidak ada bagian R6 yang membuka Lane 28 atau production GO.

R7 correction update: independent review `docs/reviews/ws03-r6-independent-review-2026-12.md` (git object `0b6a1328d66440bf8646fa7da5f5dfdeda087fb3`) memberi verdict NEEDS-CHANGES dengan enam blocker R6-01..R6-06. Koreksi staged R7: (C1) R6-01/R6-02 — payload XV-P1 exact ASCII 226 bytes diterbitkan byte-exact beserta positive envelope object dan mutation rules XV-N1..N8; diskriminasi fase `firstWriteProofRef` diganti matrix exact (activation barrier memerlukan `activation-rehearsal-proof`, production closure memerlukan `production-first-write`, rehearsal tidak pernah memuaskan production closure, wrong-phase fail-closed). (C2) R6-03 — `artifactRowModel` v2 memuat per-row `custodyFamily` (versioned rule `custody-family-assignment.v1`, 72/72 covered) dan `artifactRole` machine field byte-exact; sentinel native diganti out-of-map versioned exception `native-evidence-out-of-map.v1`. (C3) R6-04 — deviation wire diputus **byte-preserved upstream** (tanpa semantic loss): row closed shape 22 fields exact per WS04PIN section 5.3 dengan types/nullability/cardinality/enums lengkap upstream-verbatim, inheritance consistency machine, DV-P1 terbit byte-exact (canonical 896 bytes, rowsDigest `b74ee34b5f74d06a84afd780449f2e74fc994b22d54f6924f49d2cf613f8130c`) dan DV-N1..N9 exact. (C4) R6-05 — `blobSha256` dinyatakan sole authoritative pinned digest (`dependency-digest-semantics.v1`); legacy field `sha256` withdrawn setelah terbukti STALE pada 3 dokumen pasca WS-01 round-4 (bukti dual-field berbahaya); fill rule `pinnedSha256` explicit. (C5) R6-06 — false statement CAS dikoreksi: round-3 review terintegrasi at pin NEEDS-CHANGES dengan round-4 dispatched; review evidence digest ditambahkan. (C6) FINAL-REFRESH GATE — pin refresh `9a3e8f6` -> `3f24ddd` (keeper tip authoring-time; nol dependency document berubah di antaranya, mechanical name-status proof), empat review terintegrasi baru (owner round-3, trust round-4, ws04 round-4, ws03-r6) masuk evidence group; state moving lanes exact per keeper ledger; rows upstream belum settle tetap conditional/deferred fail-closed. Tidak ada bagian R7 yang membuka Lane 28 atau production GO.

R8 refresh-only update: final-refresh gate R7 invalid karena pin `3f24ddd` bukan keeper tip saat commit. Koreksi ini murni freshness/identity tanpa mengubah substansi closure R6/R7: (1) identity exact — `registryCandidateRevision` dikoreksi `r8` supersedes `r7` (chain r7 cc48aa8..c6ce19c sebelumnya salah-label r6); (2) pin di-refresh ke keeper tip yang dibaca ulang saat eksekusi dengan loop gate tepat sebelum commit; (3) window pin ini mengandung **semantic movement pertama** terhadap dependency documents — owner-surface round-4 correction (READY-INTEGRATE) landed di keeper dan memodifikasi dokumen owner surface; seluruh blobSha256 direcompute byte-exact di pin baru; movement berada di dalam family yang memang sudah conditional-deferred sehingga tidak ada perubahan posture; (4) tiga review terintegrasi baru masuk evidence group: CAS round-4 NEEDS-CHANGES, WS-04 round-5 NEEDS-CHANGES, owner round-4 READY-INTEGRATE; (5) normalization states sengaja TIDAK diubah dalam refresh-only round — reassessment substance (termasuk dampak READY-INTEGRATE owner) adalah pekerjaan round substansi berikutnya, dan rows tetap conditional/deferred fail-closed. Tidak ada bagian R8 yang membuka Lane 28 atau production GO.

R9 micro-correction (sangat sempit, tanpa substansi): (1) state CAS/WS-04 dikoreksi ke fakta pin exact — ledger pada pin yang sama menyatakan CAS round-5 selesai di `14019bc` dan WS-04 round-6 selesai di `82643f96`, keduanya dengan re-review dispatched tetapi belum terintegrasi; klaim "in flight" sebelumnya stale-at-pin; (2) identity prose disamakan dengan machine (koreksi R8); (3) `dependencyManifestVersion` diputus eksplisit format-version revision-independent `dependency-manifest-format.v1` — literal `r6-pin-2026-12-v1` adalah stale misnomer; (4) pin loop gate ulang. Tidak ada bagian R9 yang membuka Lane 28 atau production GO.

R10 substantive correction: (1) R9-01 artifactRole machine model direkonsiliasi ke satu authority — canonical wire role kebab-case tanpa annotations, annotations machine-only closed-enum, matrixRoleText provenance byte-exact; positive wires XV-P1/DV kini validatable end-to-end. (2) R9-02 identity/provenance prose disamakan machine truth — revision r9, revisionPolicy exact, bf9a3f62 dilabel historis/superseded di semua dokumen. (3) pin loop ke 9fcfeaba194b640b7ba9d50cb0fe19378d7f4a17 dengan 65+2=67 dokumen (2 review evidence baru); semantic movement window berupa whitespace normalization sweep keeper-wide — 7 dependency documents digest berubah byte-level tanpa perubahan substansi kontrak, recomputed byte-exact; classification metadata-only untuk sweep tersebut, point-fixture updates pada file ops/ di luar manifest docs. Tidak ada bagian R10 yang membuka Lane 28 atau production GO.

R11 correction (empat blocker medium review round-10): (1) R10-01 — blockingDependencies/stateEvidenceRefs/movingLanePostPinStatesAtRefresh direkonsiliasi byte-consisten dengan integrated reviews at-pin (CAS r2..r6, WS-04 r2..r7, trust r13); window-movement note dikoreksi exact membedakan whitespace cleanup vs absolute-path sanitization vs point-fixture updates; recurrence kelas R6-06 ditutup struktural, posture fail-closed dipertahankan. (2) R10-02 — canonical review ws03-r9 + ws03-r10 masuk evidence manifest dengan correctionInputCompletenessRule explicit (manifest 72 dokumen). (3) R10-03 — residual example r8 pada revalidation schema dikoreksi current-exact. (4) R10-04 — companion addendum ada di reconciliation/self-review docs. Tidak ada bagian R11 yang membuka Lane 28 atau production GO.

R12/R13 corrections: R12 menutup R11-01/02/03 (paths exact, completeness r4, provenance properties). R13 STRUKTURAL: (a) correctionInputCompletenessRule v2 GENERATIVE — mechanical ls-tree enumeration invariant, omission = digest-visible invalidation; (b) point-in-time-semantics.v1 declared doctrine — moving-lane states byte-bound at-pin, staleness post-pin bukan defect, defect hanya fakta-salah-at-pin atau internal inconsistency; instance fixes note/round-8/r11-review diterapkan. Lane 28 tetap hard-blocked, bukan production GO.

R14 correction (revision r10, structural validation-order closure): (1) R13-01 — completeness kini STEP-9 eksplisit dalam validation order machine-complete dengan failureReason exact + counterexample proof test lane-authored machine-executed (omission invalid post-fix). (2) R13-02 — trust round-14/CAS round-7 states exact at-pin + state-manifest-consistency.v1 normative contract. (3) R13-03 — refreshNote current; point-in-time doctrine dipromosikan ke pointInTimeSemanticsContract normative machine contract. (4) R13-04 — revision increment r9 ke r10 per revisionPolicy sendiri (structural validation-rule change). Lane 28 tetap hard-blocked, bukan production GO.

R15/R16/R17 corrections: R15 structural machine closure (completeness universe machine-generated, movingLaneStates structured). R16 lag-window doctrine + generic universe + zero-dual-authority. R17 (revision r11): lagWindow KNOWN closed root schema field dengan validation exact; verdict-extraction.v2 dua-form total (heading-form + metadata-line-form, coverage nol UNKNOWN at pin); v1/v2 rule withdrawals machine-explicit dengan supersededBy exact — zero divergent authority; refreshNote consistency rule enforcing current-pin reference. Lane 28 tetap hard-blocked, bukan production GO.

R27 correction (revision r14, validation closure/byte-exact transcript/revision-policy coherence): (1) canonical verify-registry executor v5.4 mengeksekusi positive-control schema/golden-vector closure end-to-end — root schema closed, entries, canonical dependencySetDigest, familyEffects, decision/witness rules, completeness/state-manifest consistency, lagWindow, dan root addedPaths mirror; RL-N1..RL-N4 direpresentasikan sebagai fixture executable dan wajib FAIL nonzero. (2) transcript verify-registry v2 memakai explicit LF byte output (`sys.stdout.buffer`/`sys.stderr.buffer`) plus per-stream byte count/sha256; semantic normalization bukan lagi basis klaim. (3) substantive validation-rule amendment meng-increment registryCandidateRevision r13→r14 di seluruh coordinated current surfaces; positive control tetap frozen round-25 subject r13 sebagai external historical subject yang machine-documented, bukan current-candidate claim. Lane 28 tetap hard-blocked, bukan implementation authorization, bukan production GO.

R28 correction (revision r14, CORRECTION ATTEMPTED NOT_CONFIRMED): blocker R27-01 dikoreksi pada level contract+executor tanpa membuka implementation lane. Resolution domain diputus machine-exact sebagai declared inline artifact inventory dalam validation fixture bundle (`cross-design-artifact-reference-resolution-inventory.v1`), bukan git-object scan pada pinned integration commit, bukan ambient filesystem, dan bukan network/locator resolution. Canonical executor v5.5 mengeksekusi resolution oracle: setiap non-null `ownerDecisionRefs[].contentId` dan `witnessRefs[].evidenceRef` harus exactly-one declared entry, bytes didecode dari `bytesHex`, sha256 direcompute, dan digest equality diverifikasi; unresolvable/digest-mismatch invalid fail-closed dengan failure token exact. Positive control kini owner-ratified dengan refs yang benar-benar resolve; negative reference fixtures RR-N1/RR-N2 wajib FAIL nonzero. Transcript per-stream digests diregenerasi. Koreksi ini docs-only dan belum independent-confirmed; Lane 28 tetap dalam status hard-blocked, tanpa implementation authorization atau production GO.

## 0A. Provenance pin, dependency manifest, dan invalidation machine contract

Registry R5 memisahkan tiga hal yang pada R4 tercampur:

1. **provenance pin** — pin aktual selalu machine field `provenancePin` pada currency block (satu-satunya authoritative). Commit `bf9a3f62a2c5d0dba1013c8f339547a642cd7f30` adalah pin R5-era **historis/superseded** — pin telah di-refresh berkali-kali mengikuti keeper tip; pin manapun hanya menyatakan titik inspeksi historis tempat dependency manifest dihitung;
2. **machine currency** — digest dependency manifest plus revalidation artifact versioned yang harus ada sebelum ratification/implementation use;
3. **normalization state** — status exact/conditional/deferred per artifact family, sehingga upstream yang masih moving tidak dipalsukan menjadi settled.

Block JSON berikut adalah contract machine-readable. Ia bukan owner decision, bukan artifact authority baru, dan bukan proof bahwa upstream semantic final. `observedIntegrationCommit` tidak lagi menjadi currency requirement; ia murni provenance. Tidak ada self-invalidation literal: integrasi/review/ratification candidate R5 ini sendiri berada dalam self-exemption exact di bawah.

```json
{
  "schema": "cross-design-artifact-registry-currency.v3",
  "registryCandidateId": "ws03-r5-cross-design-artifact-registry-v1",
  "registryDocumentPath": "docs/ops/cross-design-artifact-registry-v1-2026-12.md",
  "registryCandidateRevision": "r14",
  "authorityState": "amendment-candidate-not-authoritative",
  "provenancePin": {
    "integrationBranch": "integrate/keeper",
    "integrationCommit": "90a2655bce40fae149d72fc0edbe5b25431988cc",
    "role": "provenance-only-point-in-time-inspection-not-currency",
    "digestAlgorithm": "sha256-over-git-blob-bytes",
    "refreshNote": "r21 pin-freeze: pin = 90a2655bce40fae149d72fc0edbe5b25431988cc per pin-sequencing.v2. refreshNoteConsistencyRule: field ini WAJIB memuat integrationCommit current byte-exact — inconsistency invalidating `provenance-inconsistency: refreshNote-stale`."
  },
  "selfIdentity": {
    "candidateRevision": "r14",
    "supersedesCandidateRevision": "r13",
    "selfExemption": "integration, review, status movement, or ratification of this exact candidate revision is not dependency movement and never invalidates this candidate; only owner rejection or a newer ratified/superseding amendment triggers REGISTRY_SUPERSEDED_OR_REJECTED",
    "identityCorrectionNote": "r8 identity correction: the round-7 correction chain (commits cc48aa8..c6ce19c) was published with stale identity r6/supersedes-r5; this r8 refresh corrects the lineage exact: r6 (4cca7ad) -> r7 (c6ce19c) -> r8 (this refresh). r8 is a freshness/identity-only refresh of r7 and changes no closure substance. r14 revision-policy correction: round-26 root/lagWindow validation-rule amendment is substantive, so current candidate revision increments r13->r14; positive control r13 is retained only as explicitly external historical round-25 subject."
  },
  "coverageScope": {
    "claim": "scoped-artifact-identity-dependency-inventory-not-complete-program-semantic-inventory",
    "meaning": "the manifest covers the semantic, review, owner-surface, lane-gate, and amendment-chain documents used by the artifact identity rows registered here; it is not a complete inventory of every program document and it does not prove upstream semantics final",
    "machineCompletenessRule": "a consumer may rely on this manifest only for families whose normalizationState is contract-exact-candidate; conditional-deferred-upstream-moving and deferred-out-of-scope families fail closed for authoritative implementation use"
  },
  "normalizationStateEnumVersion": "registry-normalization-states.v1",
  "normalizationStateEnum": [
    "contract-exact-candidate",
    "conditional-deferred-upstream-moving",
    "deferred-out-of-scope"
  ],
  "familyNormalizationStates": [
    {
      "familyId": "pre-existing-r4-cross-design-rows",
      "normalizationState": "contract-exact-candidate",
      "blockingDependencies": [],
      "stateEvidenceRefs": [
        "integrated semantic authority documents pinned digest-exact in groups crossdesign-base-semantic-authority/em6-streaming-semantic-authority/ratified-amendment-chain-history"
      ]
    },
    {
      "familyId": "xg22-exact-federation",
      "normalizationState": "contract-exact-candidate",
      "blockingDependencies": [],
      "stateEvidenceRefs": [
        "docs/ops/exact-lineage-migration-design-2026-12.md pinned digest-exact",
        "trust/custody references inside migration input are opaque digest references per section 2.5A decision; their schema validation is not a dependency of xg22 row identity exactness"
      ]
    },
    {
      "familyId": "ws01-owner-correction-wire",
      "normalizationState": "contract-exact-candidate",
      "blockingDependencies": [
        "moving-lane state authority: movingLaneStates machine object satu-satunya (v3 zero-dual-authority); prose per-round/verdict statements withdrawn sepenuhnya",
        "correction rounds upstream berlanjut; rows posture: contract-exact-candidate (contract-level, bukan implementation readiness)"
      ],
      "stateEvidenceRefs": [
        "docs/reviews/ws01-streaming-round3-independent-review-2026-12.md",
        "docs/reviews/ws01-streaming-round4-independent-review-2026-12.md"
      ]
    },
    {
      "familyId": "xg25-signing-trust-custody",
      "normalizationState": "conditional-deferred-upstream-moving",
      "blockingDependencies": [
        "moving-lane state authority: movingLaneStates machine object satu-satunya (v3 zero-dual-authority); prose per-round/verdict statements withdrawn sepenuhnya",
        "correction rounds upstream berlanjut; rows posture: conditional-deferred fail-closed"
      ],
      "stateEvidenceRefs": [
        "docs/reviews/trust-custody-remediation-r3-independent-review-2026-12.md",
        "docs/reviews/trust-custody-round4-independent-review-2026-12.md",
        "docs/reviews/trust-custody-round13-independent-review-2026-12.md",
        "docs/reviews/trust-custody-round14-independent-review-2026-12.md",
        "docs/reviews/trust-custody-round15-independent-review-2026-12.md"
      ]
    },
    {
      "familyId": "ws04-rehearsal-exact-artifacts",
      "normalizationState": "conditional-deferred-upstream-moving",
      "blockingDependencies": [
        "moving-lane state authority: movingLaneStates machine object satu-satunya (v3 zero-dual-authority); prose per-round/verdict statements withdrawn sepenuhnya",
        "correction rounds upstream berlanjut; rows posture: explicitly blocked — identity inventory only, fail-closed consumption"
      ],
      "stateEvidenceRefs": [
        "docs/reviews/ws04-remediation-r2-independent-review-2026-12.md",
        "docs/reviews/ws04-remediation-r3-independent-review-2026-12.md",
        "docs/reviews/ws04-remediation-r4-independent-review-2026-12.md",
        "docs/reviews/ws04-remediation-r5-independent-review-2026-12.md",
        "docs/reviews/ws04-remediation-r6-independent-review-2026-12.md",
        "docs/reviews/ws04-remediation-r7-independent-review-2026-12.md",
        "docs/reviews/ws04-remediation-r8-independent-review-2026-12.md",
        "docs/reviews/ws04-remediation-r9-independent-review-2026-12.md",
        "docs/reviews/ws04-remediation-r10-independent-review-2026-12.md",
        "docs/reviews/ws04-remediation-r11-independent-review-2026-12.md",
        "docs/reviews/ws04-remediation-r12-independent-review-2026-12.md",
        "docs/reviews/ws04-remediation-r13-independent-review-2026-12.md",
        "docs/reviews/ws04-remediation-r14-independent-review-2026-12.md",
        "docs/reviews/ws04-remediation-r15-independent-review-2026-12.md"
      ]
    },
    {
      "familyId": "artifact-cas-retention",
      "normalizationState": "deferred-out-of-scope",
      "blockingDependencies": [
        "moving-lane state authority: movingLaneStates machine object satu-satunya (v3 zero-dual-authority); prose per-round/verdict statements withdrawn sepenuhnya",
        "correction rounds upstream berlanjut; rows posture: deferred-out-of-scope"
      ],
      "stateEvidenceRefs": [
        "docs/reviews/artifact-cas-remediation-r2-independent-review-2026-12.md",
        "docs/reviews/artifact-cas-round3-independent-review-2026-12.md",
        "docs/reviews/artifact-cas-round4-independent-review-2026-12.md",
        "docs/reviews/artifact-cas-round5-independent-review-2026-12.md",
        "docs/reviews/artifact-cas-round6-independent-review-2026-12.md",
        "docs/reviews/artifact-cas-round7-independent-review-2026-12.md",
        "docs/reviews/artifact-cas-round8-independent-review-2026-12.md",
        "docs/reviews/artifact-cas-round9-independent-review-2026-12.md"
      ]
    },
    {
      "familyId": "owner-packet-machine-artifacts",
      "normalizationState": "conditional-deferred-upstream-moving",
      "blockingDependencies": [
        "moving-lane state authority: movingLaneStates machine object satu-satunya (v3 zero-dual-authority); prose per-round/verdict statements withdrawn sepenuhnya",
        "correction rounds upstream berlanjut; rows posture: conditional-deferred fail-closed"
      ],
      "stateEvidenceRefs": [
        "docs/reviews/owner-surface-remediation-r1-independent-review-2026-12.md",
        "docs/reviews/owner-surface-round2-independent-review-2026-12.md",
        "docs/reviews/owner-surface-round3-independent-review-2026-12.md",
        "docs/reviews/owner-surface-round4-independent-review-2026-12.md"
      ]
    },
    {
      "familyId": "em7plus-proposal-formats",
      "normalizationState": "deferred-out-of-scope",
      "blockingDependencies": [
        "owner supplemental gates and artifact-specific amendment absent"
      ],
      "stateEvidenceRefs": []
    },
    {
      "familyId": "partition-generated-registry-tablebindings",
      "normalizationState": "deferred-out-of-scope",
      "blockingDependencies": [
        "generated registry entries and final tableBindings shape not ratified"
      ],
      "stateEvidenceRefs": []
    },
    {
      "familyId": "independent-negative-drill-report",
      "normalizationState": "deferred-out-of-scope",
      "blockingDependencies": [
        "independent artifact schema absent; connected to dependency groups artifact-cas-retention-contract and xg25 custody groups because drill evidence validation depends on those upstream schemas settling"
      ],
      "stateEvidenceRefs": []
    }
  ],
  "movementClassification": {
    "metadataOnlyMovement": "branch/commit/status movement in which every dependency blob sha256 is byte-identical and no revalidation artifact declares semantic movement; commit-message prose is never evidence by itself",
    "semanticMovement": "any dependency byte digest change, dependency path deletion/rename, or familyEffects entry in a valid revalidation artifact declaring semantic-updated/superseded/deferred movement",
    "unclassifiedMovementRule": "if a movement cannot be classified solely by digest equality plus a valid revalidation artifact, treat it as semantic movement and fail closed",
    "familyAffectingDeclarationAuthority": {
      "artifactSchema": "cross-design-artifact-registry-revalidation.v1",
      "specificationSection": "0B",
      "specificationBinding": "the only valid revalidation artifact is one satisfying every machine rule of registry section 0B byte-exactly; the flat field list formerly here is withdrawn and is not the schema",
      "familyEffectEnum": [
        "unchanged",
        "metadata-only",
        "semantic-updated",
        "superseded",
        "deferred"
      ],
      "decisionKindEnum": [
        "lane-attested",
        "owner-ratified",
        "owner-rejected"
      ]
    }
  },
  "invalidationTriggerEnumVersion": "registry-invalidation-triggers.v1",
  "invalidationTriggers": [
    {
      "trigger": "DEPENDENCY_DIGEST_MISMATCH",
      "machineCondition": "current blob sha256 differs from the pinned sha256 for a dependency entry",
      "effect": "fail closed the affected families declared by that dependency group"
    },
    {
      "trigger": "DEPENDENCY_PATH_MISSING",
      "machineCondition": "a pinned dependency path is absent or renamed in the evaluated tree",
      "effect": "fail closed the affected families declared by that dependency group"
    },
    {
      "trigger": "DEPENDENCY_SET_UNVERIFIED",
      "machineCondition": "the evaluated tree cannot be checked against every manifest entry",
      "effect": "fail closed all authority-dependent uses"
    },
    {
      "trigger": "FAMILY_SEMANTIC_MOVEMENT_DECLARED",
      "machineCondition": "a valid revalidation artifact declares semantic-updated, superseded, or deferred for a family",
      "effect": "fail closed that family until a refreshed registry amendment is ratified"
    },
    {
      "trigger": "CONDITIONAL_OR_DEFERRED_FAMILY_REQUESTED",
      "machineCondition": "a consumer requests authoritative implementation use of a family whose normalizationState is conditional-deferred-upstream-moving or deferred-out-of-scope",
      "effect": "fail closed the requested use"
    },
    {
      "trigger": "REGISTRY_SUPERSEDED_OR_REJECTED",
      "machineCondition": "an owner-ratified artifact rejects this candidate or ratifies a newer superseding registry amendment",
      "effect": "fail closed all uses of this revision"
    },
    {
      "trigger": "RATIFICATION_REVALIDATION_ABSENT",
      "machineCondition": "authorityState is still amendment-candidate-not-authoritative or the required revalidation artifact is absent at ratification/implementation use",
      "effect": "fail closed all authority-dependent uses"
    }
  ],
  "dependencyInvalidationEffectEnum": {
    "family-fail-closed": "a byte/path mismatch in the group invalidates every affected family listed on the group",
    "revalidation-required": "a byte/path mismatch does not prove semantic change by itself, but ratification/implementation use is blocked until a valid revalidation artifact dispositions the change",
    "owner-disposition-required-before-ratification": "post-pin observation is evidence of moving upstream state; owner disposition/revalidation is required before ratification"
  },
  "consumerRule": "Before any authoritative use, parse this block or a ratified machine-generated descendant, verify the complete dependency set, verify the required revalidation artifact, evaluate the trigger enum exactly, and fail closed on the first matching trigger. The provenance pin alone is never a freshness proof.",
  "nonAuthorityRule": "Even when no trigger fires, this registry remains an amendment candidate and is never implementation authorization, implementation readiness, owner approval, production GO, or operational cutover GO.",
  "dependencyManifestVersion": "dependency-manifest-format.v1",
  "dependencyGroups": [
    {
      "dependencyGroupId": "crossdesign-base-semantic-authority",
      "disposition": "semantic-authority",
      "invalidationEffect": "family-fail-closed",
      "affectedFamilies": [
        "pre-existing-r4-cross-design-rows"
      ],
      "documents": [
        {
          "path": "docs/reviews/ws03-cross-design-reconciliation-2026-12.md",
          "blobSha256": "01e0efcd216083028ffcd9b029e4656b96bc5ab6beba417900ab2a4e226518a4"
        },
        {
          "path": "docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md",
          "blobSha256": "fcbf82848218d44f86925f4c7c251e8bc2d908649ec7b957b9bcb284b0b1f4d3"
        },
        {
          "path": "docs/ops/copy-forward-engine-design-2026-12.md",
          "blobSha256": "70a756589abd5076450e25a117f280a77c46fad9f573f6b91e0e488a5db6d8bf"
        },
        {
          "path": "docs/ops/federated-reporting-bridge-design-2026-12.md",
          "blobSha256": "19dce917f10bc3c27f367de974bd4783c74f7ea7cfe4d92ffc93756424483a7e"
        },
        {
          "path": "docs/ops/pre-migration-program-r2-2026-12.md",
          "blobSha256": "837238decd2a3515fd8df15ce3923b8a645b48f85f7c4727dd9b8478bee06fca"
        }
      ]
    },
    {
      "dependencyGroupId": "crossdesign-adversarial-register",
      "disposition": "adversarial-review",
      "invalidationEffect": "revalidation-required",
      "affectedFamilies": [
        "pre-existing-r4-cross-design-rows"
      ],
      "documents": [
        {
          "path": "docs/reviews/ws03-reconciliation-adversarial-2026-12.md",
          "blobSha256": "a41bdaacc50bd6d06029531fb5f2b26401bfe6a933b3a8ede5e0964c0a73b547"
        }
      ]
    },
    {
      "dependencyGroupId": "xg22-exact-lineage-semantic-authority",
      "disposition": "semantic-authority",
      "invalidationEffect": "family-fail-closed",
      "affectedFamilies": [
        "xg22-exact-federation"
      ],
      "documents": [
        {
          "path": "docs/ops/exact-lineage-migration-design-2026-12.md",
          "blobSha256": "992ddb39e80e49cf72c36eceabea6586d784e1851f41b3fc1e15e1fc51980689"
        }
      ]
    },
    {
      "dependencyGroupId": "xg22-exact-lineage-contract-review",
      "disposition": "adversarial-review",
      "invalidationEffect": "revalidation-required",
      "affectedFamilies": [
        "xg22-exact-federation"
      ],
      "documents": [
        {
          "path": "docs/reviews/exact-lineage-contract-r1-2026-12.md",
          "blobSha256": "5e9d18c556209137f32975ad953033a2492176c17f0c0bc97cd42bfd25d38a6f"
        }
      ]
    },
    {
      "dependencyGroupId": "xg25-signing-trust-custody-semantic-authority",
      "disposition": "semantic-authority",
      "invalidationEffect": "family-fail-closed",
      "affectedFamilies": [
        "xg25-signing-trust-custody",
        "independent-negative-drill-report"
      ],
      "documents": [
        {
          "path": "docs/ops/signing-trust-custody-runbook-2026-12.md",
          "blobSha256": "74202eb89b1fd3d7961d267bb6442160faa37a241e883b738c8866b9c3d294a5"
        }
      ]
    },
    {
      "dependencyGroupId": "xg25-signing-trust-custody-contract-review",
      "disposition": "adversarial-review",
      "invalidationEffect": "revalidation-required",
      "affectedFamilies": [
        "xg25-signing-trust-custody",
        "independent-negative-drill-report"
      ],
      "documents": [
        {
          "path": "docs/reviews/signing-trust-custody-r1-2026-12.md",
          "blobSha256": "fd2c1a1a3f4aa93a559a03a6c51381eb6488c806a3fff15f39e7d8592f0f30c8"
        }
      ]
    },
    {
      "dependencyGroupId": "ws01-scale-cost-semantic-authority",
      "disposition": "semantic-authority",
      "invalidationEffect": "family-fail-closed",
      "affectedFamilies": [
        "ws01-owner-correction-wire"
      ],
      "documents": [
        {
          "path": "docs/ops/ws01-scale-cost-fix-design-2026-12.md",
          "blobSha256": "bd04a8e575e2a713077fb9d147b0c592d6b4e476e9ba718ff6f4c6fd35b3d55a"
        }
      ]
    },
    {
      "dependencyGroupId": "ws01-streaming-contract-review",
      "disposition": "adversarial-review",
      "invalidationEffect": "revalidation-required",
      "affectedFamilies": [
        "ws01-owner-correction-wire"
      ],
      "documents": [
        {
          "path": "docs/reviews/ws01-streaming-contract-r1-2026-12.md",
          "blobSha256": "9e6e96417c3f651e642b037f0f5fa51fec5198a819b181c7999e0d570fc49915"
        }
      ]
    },
    {
      "dependencyGroupId": "em6-streaming-semantic-authority",
      "disposition": "semantic-authority",
      "invalidationEffect": "family-fail-closed",
      "affectedFamilies": [
        "pre-existing-r4-cross-design-rows"
      ],
      "documents": [
        {
          "path": "docs/ops/em6-streaming-redesign-2026-12.md",
          "blobSha256": "d7c29d3a93cfd3a0b03187865bc939e30812f214f11ac18cb8046478333fd783"
        }
      ]
    },
    {
      "dependencyGroupId": "ws04-rehearsal-semantic-authority",
      "disposition": "semantic-authority",
      "invalidationEffect": "family-fail-closed",
      "affectedFamilies": [
        "ws04-rehearsal-exact-artifacts"
      ],
      "documents": [
        {
          "path": "docs/ops/ws04-production-copy-rehearsal-design-2026-12.md",
          "blobSha256": "a88d23d8efb649923ce97d0f112ee4e6521740e5e357414fdbbc4e0cdda4d340"
        }
      ]
    },
    {
      "dependencyGroupId": "ws04-rehearsal-contract-review",
      "disposition": "adversarial-review",
      "invalidationEffect": "revalidation-required",
      "affectedFamilies": [
        "ws04-rehearsal-exact-artifacts"
      ],
      "documents": [
        {
          "path": "docs/reviews/ws04-rehearsal-contract-r1-2026-12.md",
          "blobSha256": "75f7b338bb40458398efbf54210b5e98a8a1c4b1fbc01dc2d327b450b3d7758d"
        }
      ]
    },
    {
      "dependencyGroupId": "partition-registry-semantic-authority",
      "disposition": "semantic-authority",
      "invalidationEffect": "family-fail-closed",
      "affectedFamilies": [
        "partition-generated-registry-tablebindings",
        "pre-existing-r4-cross-design-rows"
      ],
      "documents": [
        {
          "path": "docs/ops/partition-closure-registry-executable-spec-2026-12.md",
          "blobSha256": "d10ea4f08880f0d9244c944b37a052d9e9dc17be48d77f8acdd14f76df8ddf0e"
        }
      ]
    },
    {
      "dependencyGroupId": "partition-registry-contract-review",
      "disposition": "adversarial-review",
      "invalidationEffect": "revalidation-required",
      "affectedFamilies": [
        "partition-generated-registry-tablebindings"
      ],
      "documents": [
        {
          "path": "docs/reviews/partition-registry-spec-r1-2026-12.md",
          "blobSha256": "79a1f0888f4ce6389a06805191ba0d2116dc10e366009cf99a3e1c3fdf2ae014"
        }
      ]
    },
    {
      "dependencyGroupId": "em7plus-scale-semantic-authority",
      "disposition": "semantic-authority",
      "invalidationEffect": "family-fail-closed",
      "affectedFamilies": [
        "em7plus-proposal-formats"
      ],
      "documents": [
        {
          "path": "docs/ops/em7plus-scale-redesign-2026-12.md",
          "blobSha256": "1b24309f13a57487bc641f0532aa11874a9b3b5822a3599cdc64aa0f52e80e54"
        }
      ]
    },
    {
      "dependencyGroupId": "em7plus-scale-contract-review",
      "disposition": "adversarial-review",
      "invalidationEffect": "revalidation-required",
      "affectedFamilies": [
        "em7plus-proposal-formats"
      ],
      "documents": [
        {
          "path": "docs/reviews/em7plus-scale-contract-r1-2026-12.md",
          "blobSha256": "770615893c2398ab833e3847868ae20c6f59e48e6886d74a0fb3a5579fceff5f"
        }
      ]
    },
    {
      "dependencyGroupId": "artifact-cas-retention-contract",
      "disposition": "correction-required",
      "invalidationEffect": "family-fail-closed",
      "affectedFamilies": [
        "artifact-cas-retention",
        "independent-negative-drill-report"
      ],
      "documents": [
        {
          "path": "docs/ops/artifact-cas-retention-contract-2026-12.md",
          "blobSha256": "d9ee922fc25e593c06e635879a86e14e6d5c1461d698a2e93ef9ec6981b46884"
        },
        {
          "path": "docs/reviews/artifact-cas-retention-r1-2026-12.md",
          "blobSha256": "411672df421fcee5a0033b02312045d5b26bd3ced4a8f375c387a3883abea599"
        }
      ]
    },
    {
      "dependencyGroupId": "owner-surface-ops",
      "disposition": "semantic-authority",
      "invalidationEffect": "family-fail-closed",
      "affectedFamilies": [
        "owner-packet-machine-artifacts"
      ],
      "documents": [
        {
          "path": "docs/ops/owner-decision-packet-2026-12.md",
          "blobSha256": "55c787d9b1ce25a14167355da0fb91998308a3b8ec0816ae4216727b753a5400"
        },
        {
          "path": "docs/ops/owner-decision-worksheet-2026-12.md",
          "blobSha256": "9fbe526336f17b72c4459b1eee991b4b8bb2da400724f5fe59f9e8c4b07e0a03"
        },
        {
          "path": "docs/ops/owner-execution-playbook.md",
          "blobSha256": "6c7a3864ded81da45e74c1d7184dcd846300f4662269abc6f9689da74926568b"
        },
        {
          "path": "docs/ops/production-copy-governance-2026-12.md",
          "blobSha256": "9053ec94bc499a502465faab22b3cfef23898de2d26dbd31482fe157543dc956"
        },
        {
          "path": "docs/ops/production-copy-owner-checklist-2026-12.md",
          "blobSha256": "4b4d63ea019cf06efae030e265b82aa3185521bd3277ad85b989327cf2ea2940"
        }
      ]
    },
    {
      "dependencyGroupId": "owner-surface-reviews",
      "disposition": "adversarial-review",
      "invalidationEffect": "revalidation-required",
      "affectedFamilies": [
        "owner-packet-machine-artifacts"
      ],
      "documents": [
        {
          "path": "docs/reviews/owner-packet-r3-2026-12.md",
          "blobSha256": "fe1fc5841c067d60c3558f1dbe5f706f2c330f4ff42feed0cd0d6a0fa5b5d008"
        },
        {
          "path": "docs/reviews/owner-packet-r4-2026-12.md",
          "blobSha256": "f1e1ab530e0fba2ece70b9254580bf82c25b5fa2e9a759fd254584df5a4202b2"
        },
        {
          "path": "docs/reviews/owner-decision-worksheet-r1-2026-12.md",
          "blobSha256": "f200772163a1650096f2ef8c0a02f1188949868f4966911c467b41ec5ecf0ccc"
        },
        {
          "path": "docs/reviews/owner-packet-evidence-update-2026-12.md",
          "blobSha256": "431764a1f9c83ef0c82bbb2c3fca55c397579da9e6f02564f97b2bf0b09df89a"
        }
      ]
    },
    {
      "dependencyGroupId": "lane-hard-gate-context",
      "disposition": "informational-only",
      "invalidationEffect": "revalidation-required",
      "affectedFamilies": [],
      "documents": [
        {
          "path": "lane-prompts/post-migration/18-em6-streaming-fix.md",
          "blobSha256": "449a8cc7ab8a28367a582d2a6e68eacb55ab4078dea8a436125688f349a628ba"
        },
        {
          "path": "lane-prompts/post-migration/19-cutoff-security-implementation.md",
          "blobSha256": "70449b433e182e69615ece7e83a3901a7ee164d6405330fefd1b02f41fb7ecb7"
        },
        {
          "path": "lane-prompts/post-migration/19-federated-reporting-bridge.md",
          "blobSha256": "5cd150c2c9e55a6cba73077b39d9def70206af1031f408b1a190f245180fac75"
        },
        {
          "path": "lane-prompts/post-migration/20-archive-boundary-baseline.md",
          "blobSha256": "529447bc49f917acb8f5fd6ebbec28f152cf2918c5894db3a6e403dcaeec7bda"
        },
        {
          "path": "lane-prompts/post-migration/21-copy-forward-engine.md",
          "blobSha256": "171539c8c9437bf225283ff8bb677ce483bf7fe175aa2683e4f49c34aafe27d7"
        },
        {
          "path": "lane-prompts/post-migration/22-production-copy-rehearsal.md",
          "blobSha256": "4a6bbf10b1febe2a4f54e0250e8fa527ea2b6b6916a5d6c1d538292160964d9d"
        },
        {
          "path": "lane-prompts/post-migration/23-em7plus-scale-redesign.md",
          "blobSha256": "f8bf590f85fa4e2379d0e62ce5304b7df6d0b684d05922a64d3cf745893708bb"
        },
        {
          "path": "lane-prompts/post-migration/24-exact-lineage-migration.md",
          "blobSha256": "b82c3536af31316c4b1382d97ce7f2fac0516a090f5f779a85ffdb857ef25ecd"
        },
        {
          "path": "lane-prompts/post-migration/25-signing-trust-custody.md",
          "blobSha256": "7563d9b50bca68e84d0dca9b470883a7acdc72cb21f35e92f59742a65d876d6b"
        },
        {
          "path": "lane-prompts/post-migration/26-artifact-cas-retention.md",
          "blobSha256": "c69439f77f49163cdb6c670f354ce2106df3119b5c09545f56418a8fb161b95f"
        },
        {
          "path": "lane-prompts/post-migration/27-partition-registry-spec.md",
          "blobSha256": "3ef0239cf72fb72d0b9b5dcd3ea1e4d2e1ae3406474bb0e990a5f28b7e76d313"
        }
      ],
      "groupRole": "context-scope-no-artifact-family-effect"
    },
    {
      "dependencyGroupId": "ratified-amendment-chain-history",
      "disposition": "semantic-authority",
      "invalidationEffect": "family-fail-closed",
      "affectedFamilies": [
        "pre-existing-r4-cross-design-rows"
      ],
      "documents": [
        {
          "path": "docs/reviews/archive-boundary-amendments-r2-2026-12.md",
          "blobSha256": "d548dcf1e7041fc154d564a4fdc6e61967a17fd641d4b8455edd4d8ad6af95bb"
        },
        {
          "path": "docs/reviews/copy-forward-amendments-r2-2026-12.md",
          "blobSha256": "a8894fc863a0b0b51fd79150fd76e65b38b3813707804fbb041f478b26f9308d"
        },
        {
          "path": "docs/reviews/copy-forward-amendments-r3-2026-12.md",
          "blobSha256": "846329d7ee6ff1838d7643abea2316c22fec4722bc424e77be93afbb976cd2bc"
        },
        {
          "path": "docs/reviews/federated-bridge-amendments-r2-2026-12.md",
          "blobSha256": "d4e4ebd7a424a8aeedae8955d033b43c81d4eca092229891439a49979e131f62"
        },
        {
          "path": "docs/reviews/federated-bridge-amendments-r3-2026-12.md",
          "blobSha256": "711c836f9e2fcfabe9fea333fca78afaf997662a234da9e16d32329a6b87eae5"
        },
        {
          "path": "docs/reviews/em6-design-amendments-r2-2026-12.md",
          "blobSha256": "46562fe1937a78bcdb1ce6e14acf62f2408ff7f74fda6007bff65ca703c012a0"
        },
        {
          "path": "docs/reviews/em6-design-amendments-r3-2026-12.md",
          "blobSha256": "0c36cacef4b9b079fd7a788904a5dd7aa506796bbfb93b314fd520e7103125d2"
        }
      ]
    },
    {
      "dependencyGroupId": "migration-test-contract-coverage-context",
      "disposition": "informational-only",
      "invalidationEffect": "revalidation-required",
      "affectedFamilies": [],
      "documents": [
        {
          "path": "docs/reviews/migration-test-contract-coverage-2026-12.md",
          "blobSha256": "fd551dd592bda55b1986b993166ab8a53b364c2dd7ba4af846032ee9c428a081"
        }
      ],
      "groupRole": "context-scope-no-artifact-family-effect"
    },
    {
      "dependencyGroupId": "moving-lane-integrated-review-evidence",
      "invalidationEffect": "revalidation-required",
      "affectedFamilies": [
        "xg25-signing-trust-custody",
        "ws04-rehearsal-exact-artifacts",
        "artifact-cas-retention",
        "owner-packet-machine-artifacts",
        "ws01-owner-correction-wire"
      ],
      "documents": [
        {
          "path": "docs/reviews/artifact-cas-remediation-r2-independent-review-2026-12.md",
          "blobSha256": "bdc93c69c17eeea1a1d3e315c1fafaea53dfd49fae5db1adb971f504fe5272ae",
          "lane": "artifact-cas",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/artifact-cas-round3-independent-review-2026-12.md",
          "blobSha256": "4966036d2062eaf92ef7966b76938e7ffb3bf6034f8a71864657bf7fbed0018c",
          "lane": "artifact-cas",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/artifact-cas-round4-independent-review-2026-12.md",
          "blobSha256": "575baf559bd27e84f91efe95131b37bd71031ca45e48347a0bdc19b04ff6983f",
          "lane": "artifact-cas",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/artifact-cas-round5-independent-review-2026-12.md",
          "blobSha256": "870ff3a68aa900ce44da4be409c8f2d7f8d6b71acd00753f3828de9b9fe42dbd",
          "lane": "artifact-cas",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/artifact-cas-round6-independent-review-2026-12.md",
          "blobSha256": "357bb4802b05c0c660973e1f93c17f172aa753df03581816efec02b12880d956",
          "lane": "artifact-cas",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/artifact-cas-round7-independent-review-2026-12.md",
          "blobSha256": "caf3222949e603b44fad24646779f2d5f330320be7fbda4b5fb0f400b6930140",
          "lane": "artifact-cas",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/artifact-cas-round8-independent-review-2026-12.md",
          "blobSha256": "5da2d2d44f198290c4994093b69105d331577b17c43237055802556a15130c28",
          "lane": "artifact-cas",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/artifact-cas-round9-independent-review-2026-12.md",
          "blobSha256": "59d7c39a2552b62a1b857f40826c7daede4e53cc2bac2675a0f8f5f0b371030d",
          "lane": "artifact-cas",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/cross-contract-seam-r1-independent-review-2026-12.md",
          "blobSha256": "5bff523d8def774a73877c171c5ca2f292df67a9699c32a32bd119498154ff91",
          "lane": "cross-contract-seam-lane",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/cross-contract-seam-r2-independent-review-2026-12.md",
          "blobSha256": "6fbee05f917c22bb936c8929c5655d69158a13b2c0093ee306df6080a4a6dc3a",
          "lane": "cross-contract-seam-lane",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/cross-contract-seam-r3-independent-review-2026-12.md",
          "blobSha256": "8a06693fff5d70ad7011b7dc87ab7ab50dcaf92c40d1bfd6bf870e9b252cda6d",
          "lane": "cross-contract-seam-lane",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/owner-surface-remediation-r1-independent-review-2026-12.md",
          "blobSha256": "4b86169f2d7a0fed7da15fb72f7a24ddf63dc3333da39322ac70ab21a5bffcbe",
          "lane": "owner-surface",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/owner-surface-round2-independent-review-2026-12.md",
          "blobSha256": "dcd506f3b35cc73d215cec958f0e7d879d5e74d5d0495dbb4f57af356d5f6f7f",
          "lane": "owner-surface",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/owner-surface-round3-independent-review-2026-12.md",
          "blobSha256": "50b9adcb968e809df77e66c0a8199405d985e7b77fa82fea9e8b9e35a88f0300",
          "lane": "owner-surface",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/owner-surface-round4-independent-review-2026-12.md",
          "blobSha256": "0dc305e80d9dfbb1b82f8e1590baf1d75d72185ecccbc0d3b71c5d79f93c94e7",
          "lane": "owner-surface",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/trust-custody-remediation-r3-independent-review-2026-12.md",
          "blobSha256": "733794dc97f3246c1795b4069c49fc73c05cf3b5ab43c8685d02af2626624a02",
          "lane": "trust-custody",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/trust-custody-round13-independent-review-2026-12.md",
          "blobSha256": "89fe8045c5258ead3beea1474b12af998512e1fb0b6deb4c43dd5929decd6574",
          "lane": "trust-custody",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/trust-custody-round14-independent-review-2026-12.md",
          "blobSha256": "46881518e84290159d4ee84bbed299a113d5276c4e7146652f0fa84532727fe3",
          "lane": "trust-custody",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/trust-custody-round15-independent-review-2026-12.md",
          "blobSha256": "9135d8de7c6260dad8ca253039fee6e0061db5e345822b00cb915145f13f0fdd",
          "lane": "trust-custody",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/trust-custody-round4-independent-review-2026-12.md",
          "blobSha256": "2f8df9b6d8a27e795f2332a8da431684633dc9abef67a878cc480f9e61695d8a",
          "lane": "trust-custody",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws01-streaming-round3-independent-review-2026-12.md",
          "blobSha256": "be11c815a6a5651f727adc745423ac32581027c3f4c1d731ef0d7c88ecbd26af",
          "lane": "ws01-streaming",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws01-streaming-round4-independent-review-2026-12.md",
          "blobSha256": "c03d63da4a15d67b8dae583ef38a4e7eaae5f1a4f736fa36dd85b928ea389362",
          "lane": "ws01-streaming",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws03-r10-independent-review-2026-12.md",
          "blobSha256": "3cdc9542e3ded81e0128f732a0a2ef98d3538dcc2b86706a26399216f59e155e",
          "lane": "ws03-registry",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws03-r11-independent-review-2026-12.md",
          "blobSha256": "7a674d30470a2aef434b03fdf96c8cb02116cc183038c1b3157e2eb0f22d1160",
          "lane": "ws03-registry",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws03-r12-independent-review-2026-12.md",
          "blobSha256": "1ffa183cb3a08092073c3e48d9a889672c00500f17309850caa7fa3c458223fc",
          "lane": "ws03-registry",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws03-r13-independent-review-2026-12.md",
          "blobSha256": "490608840d8a91dad4b79181b9e0ed4bcc5ca0591a9591d47cc4cbb41c6ad770",
          "lane": "ws03-registry",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws03-r14-independent-review-2026-12.md",
          "blobSha256": "195172068ecee38fa9775e6b9d9197134f70cb941d6b381a17954811f35eaba4",
          "lane": "ws03-registry",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws03-r15-independent-review-2026-12.md",
          "blobSha256": "6b1d9d93bce92c4b9db1f2bec6b14155ad285846726722d5a14f5ee686bfd5ec",
          "lane": "ws03-registry",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws03-r16-independent-review-2026-12.md",
          "blobSha256": "2f081653b758e2179cdb74d276c0d1e91d97ada4762cbcb9a51be20704ebf7c2",
          "lane": "ws03-registry",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws03-r17-independent-review-2026-12.md",
          "blobSha256": "7163e125af413ee63c1148fcfcc167d1b8bd1fbb83446539776d40042915470c",
          "lane": "ws03-registry",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws03-r18-independent-review-2026-12.md",
          "blobSha256": "4e45fb449ec972b70014779dc7b657a104a115cbf2beac1ecedf3145b1c15cb9",
          "lane": "ws03-registry",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws03-r19-independent-review-2026-12.md",
          "blobSha256": "8899cd7ada48a08a91121154c6684272c74b34a18a2e47b4a49de046ffddf028",
          "lane": "ws03-registry",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws03-r20-independent-review-2026-12.md",
          "blobSha256": "12d74e89963e97329eabb0267ca2291f0ee5e4e01f58d15eecfa267a1978c646",
          "lane": "ws03-registry",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws03-r4-independent-review-2026-12.md",
          "blobSha256": "0ef71d3826f0596b24ff36fb7d02b73eb05c4964d4bb2566bdef6b75d95cdf52",
          "lane": "ws03-registry",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws03-r5-independent-review-2026-12.md",
          "blobSha256": "f762c29add20905cf2bb2283406e088361be92f2dd706ce06361f371cf989bda",
          "lane": "ws03-registry",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws03-r6-independent-review-2026-12.md",
          "blobSha256": "d8b0da8fbf0dfc1d3665d57fa4f54f6c2119b6cf4e2c5cdc83295395f9626491",
          "lane": "ws03-registry",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws03-r9-independent-review-2026-12.md",
          "blobSha256": "570d55fcd9c65b57f60426f794ab2b01675cbf08a0048c1200d1fcf9817248f8",
          "lane": "ws03-registry",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws04-remediation-r10-independent-review-2026-12.md",
          "blobSha256": "ef0131404b47fa62f86a9d632c9ef8ff2b82ee3f7d2c4147d5032b78202bb9ed",
          "lane": "ws04-remediation",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws04-remediation-r11-independent-review-2026-12.md",
          "blobSha256": "65b9f1f02b014791fda9bead9d091c85762a2577d7d2736315b67eb39174946c",
          "lane": "ws04-remediation",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws04-remediation-r12-independent-review-2026-12.md",
          "blobSha256": "3142e367cc33c1998f60f6002b3b73601e9ab009c3adf2748905a152e9434fe3",
          "lane": "ws04-remediation",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws04-remediation-r13-independent-review-2026-12.md",
          "blobSha256": "971c00481135156a971298d5ec2b386e183d8897d0779491ff48230de869ad0f",
          "lane": "ws04-remediation",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws04-remediation-r14-independent-review-2026-12.md",
          "blobSha256": "a57b2e87ed0809d1a47c58d7ff0adfbb40d3d31bc1547248fce67d71fb818d06",
          "lane": "ws04-remediation",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws04-remediation-r15-independent-review-2026-12.md",
          "blobSha256": "89e710b8088f3ec5087dc982284e6d1e62403b9b09a4ecd30383f7b3abed165e",
          "lane": "ws04-remediation",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws04-remediation-r2-independent-review-2026-12.md",
          "blobSha256": "ecf90badd6f9fb54ad1347746d7aa9c05486e3a54bed579318ee131515e75bf1",
          "lane": "ws04-remediation",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws04-remediation-r3-independent-review-2026-12.md",
          "blobSha256": "8b415ef6e5aa9740f5dd88dde8e071cad273b0623c5e775cfbcacd0103ef76c3",
          "lane": "ws04-remediation",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws04-remediation-r4-independent-review-2026-12.md",
          "blobSha256": "e26cc01add09fbc86f43a85cb9a858afcac1be10dc7aaef1af25b6fbfbbae82c",
          "lane": "ws04-remediation",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws04-remediation-r5-independent-review-2026-12.md",
          "blobSha256": "fb3a368b2c2e923d0575413a04e520e7280ddd663ded7a03f63b495929fa7b2e",
          "lane": "ws04-remediation",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws04-remediation-r6-independent-review-2026-12.md",
          "blobSha256": "b411142fff8b062f89640075ab0e7acaca34eefb57eb8d5f512b3484957a9907",
          "lane": "ws04-remediation",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws04-remediation-r7-independent-review-2026-12.md",
          "blobSha256": "76c5738832b9fe7156c4195aaaa020ed7182f071dc2642b1e3cd7bdc6fb5dd8b",
          "lane": "ws04-remediation",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws04-remediation-r8-independent-review-2026-12.md",
          "blobSha256": "67d9f1bbba8a819e6971418d6f31fe7cf11d840e096f48cc65256b7b90178bfa",
          "lane": "ws04-remediation",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        },
        {
          "path": "docs/reviews/ws04-remediation-r9-independent-review-2026-12.md",
          "blobSha256": "7e88e7675ba49280deac9c196955f72791dddaa95e6741b5c65e31ebd9dbcfba",
          "lane": "ws04-remediation",
          "role": "machine-generated per completeness-model.v4: integrated independent review evidence at pin"
        }
      ],
      "groupNote": "integrated independent review evidence for moving upstream lanes; byte movement here is evidence movement requiring revalidation, never silently ignored",
      "correctionInputCompletenessV2Withdrawal": {
        "status": "withdrawn",
        "normativeForce": "none",
        "supersededBy": "completeness-model.v4-machine-closed",
        "withdrawalNote": "v2 generative string-rule superseded oleh v4 machine-closed (generic filename universe + enumeratedInputSetDigest + unique-path invariant); v2 tidak lagi normative"
      }
    }
  ],
  "contextScopes": [
    {
      "contextScopeId": "lane-dispatch-context",
      "meaning": "lane prompt/hard-gate documents constrain dispatch preconditions only; their byte movement never fails any artifact family closed by itself, but ratification must re-check gate preconditions",
      "formalizationVersion": "registry-context-scopes.v1"
    },
    {
      "contextScopeId": "test-contract-context",
      "meaning": "test contract coverage documents constrain validator/negative-test expectations only; their byte movement never fails any artifact family closed by itself",
      "formalizationVersion": "registry-context-scopes.v1"
    }
  ],
  "artifactRowModel": {
    "rowModelVersion": "registry-row-model.v3",
    "rowKeyRule": "artifactSchema is the unique machine key identifying exactly one matrix row; rowId is a stable uppercase alias that never changes across registry revisions; consumers must key on artifactSchema, never on rowId casing variants or filenames",
    "rowCount": 72,
    "familyAssignmentRuleVersion": "registry-row-family-assignment.v1",
    "rows": [
      {
        "rowId": "ARCHIVE-CUTOFF-PARTITION-CLOSURE-REGISTRY-V1",
        "artifactSchema": "archive-cutoff-partition-closure-registry.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.1",
        "custodyFamily": "archive-boundary",
        "artifactRole": "semantic-registry",
        "matrixRoleText": "semantic-registry",
        "roleAnnotations": []
      },
      {
        "rowId": "ARCHIVE-CUTOFF-SCHEMA-DESCRIPTOR-V1",
        "artifactSchema": "archive-cutoff-schema-descriptor.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.1",
        "custodyFamily": "archive-boundary",
        "artifactRole": "schema-descriptor",
        "matrixRoleText": "schema-descriptor",
        "roleAnnotations": []
      },
      {
        "rowId": "ARCHIVE-CUTOFF-CANONICALIZATION-SUITE-V1",
        "artifactSchema": "archive-cutoff-canonicalization-suite.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.1",
        "custodyFamily": "archive-boundary",
        "artifactRole": "canonicalization-suite",
        "matrixRoleText": "canonicalization-suite",
        "roleAnnotations": []
      },
      {
        "rowId": "ARCHIVE-CUTOFF-TIMEZONE-COMPILATION-V1",
        "artifactSchema": "archive-cutoff-timezone-compilation.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.1",
        "custodyFamily": "archive-boundary",
        "artifactRole": "temporal-compilation",
        "matrixRoleText": "temporal-compilation",
        "roleAnnotations": []
      },
      {
        "rowId": "ARCHIVE-CUTOFF-FREEZE-RECONCILIATION-V1",
        "artifactSchema": "archive-cutoff-freeze-reconciliation.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.1",
        "custodyFamily": "archive-boundary",
        "artifactRole": "freeze-reconciliation",
        "matrixRoleText": "freeze-reconciliation",
        "roleAnnotations": []
      },
      {
        "rowId": "ARCHIVE-CUTOFF-KEY-IDEMPOTENCY-REGISTRY-V1",
        "artifactSchema": "archive-cutoff-key-idempotency-registry.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.1",
        "custodyFamily": "archive-boundary",
        "artifactRole": "key-idempotency-registry",
        "matrixRoleText": "key-idempotency-registry",
        "roleAnnotations": []
      },
      {
        "rowId": "ARCHIVE-CUTOFF-FRAUD-CLOSURE-REGISTRY-V1",
        "artifactSchema": "archive-cutoff-fraud-closure-registry.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.1",
        "custodyFamily": "archive-boundary",
        "artifactRole": "fraud-closure-registry",
        "matrixRoleText": "fraud-closure-registry",
        "roleAnnotations": []
      },
      {
        "rowId": "ARCHIVE-CUTOFF-TAIL-MEASUREMENT-V1",
        "artifactSchema": "archive-cutoff-tail-measurement.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.1",
        "custodyFamily": "archive-boundary",
        "artifactRole": "closure-tail-measurement",
        "matrixRoleText": "closure-tail-measurement",
        "roleAnnotations": []
      },
      {
        "rowId": "ARCHIVE-CUTOFF-ARCHIVE-SEAL-V1",
        "artifactSchema": "archive-cutoff-archive-seal.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.1",
        "custodyFamily": "archive-boundary",
        "artifactRole": "archive-seal",
        "matrixRoleText": "archive-seal",
        "roleAnnotations": []
      },
      {
        "rowId": "ARCHIVE-CUTOFF-BOUNDARY-MANIFEST-V1",
        "artifactSchema": "archive-cutoff-boundary-manifest.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.1",
        "custodyFamily": "archive-boundary",
        "artifactRole": "boundary-manifest",
        "matrixRoleText": "boundary-manifest",
        "roleAnnotations": []
      },
      {
        "rowId": "ARCHIVE-CUTOVER-CLOSURE-ATTESTATION-V1",
        "artifactSchema": "archive-cutover-closure-attestation.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.1",
        "custodyFamily": "archive-boundary",
        "artifactRole": "closure-attestation",
        "matrixRoleText": "closure-attestation",
        "roleAnnotations": []
      },
      {
        "rowId": "ARCHIVE-CUTOFF-TRUST-BUNDLE-V1",
        "artifactSchema": "archive-cutoff-trust-bundle.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.1",
        "custodyFamily": "archive-boundary",
        "artifactRole": "trust-bundle",
        "matrixRoleText": "trust-bundle external input",
        "roleAnnotations": [
          "external-input"
        ]
      },
      {
        "rowId": "COPYFORWARD-BASELINE-ARTIFACT-V1",
        "artifactSchema": "copyforward-baseline-artifact.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.2",
        "custodyFamily": "copyforward",
        "artifactRole": "baseline-artifact",
        "matrixRoleText": "baseline-artifact HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-BASELINE-INPUT-BOUNDARY-PROOF-V1",
        "artifactSchema": "copyforward-baseline-input-boundary-proof.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.2",
        "custodyFamily": "copyforward",
        "artifactRole": "baseline-input-boundary-proof",
        "matrixRoleText": "baseline-input-boundary-proof HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-BASELINE-MEMBERSHIP-ORACLE-MANIFEST-V1",
        "artifactSchema": "copyforward-baseline-membership-oracle-manifest.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.2",
        "custodyFamily": "copyforward",
        "artifactRole": "baseline-oracle-manifest",
        "matrixRoleText": "baseline-oracle-manifest HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-BASELINE-MEMBERSHIP-ORACLE-ROWS-V1",
        "artifactSchema": "copyforward-baseline-membership-oracle-rows.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.2",
        "custodyFamily": "copyforward",
        "artifactRole": "baseline-oracle-rows",
        "matrixRoleText": "baseline-oracle-rows HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-MOVEMENT-ORDERING-PROOF-V1",
        "artifactSchema": "copyforward-movement-ordering-proof.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.2",
        "custodyFamily": "copyforward",
        "artifactRole": "movement-ordering-proof",
        "matrixRoleText": "movement-ordering-proof HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-EFFECT-ALGEBRA-V1",
        "artifactSchema": "copyforward-effect-algebra.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.2",
        "custodyFamily": "copyforward",
        "artifactRole": "effect-algebra",
        "matrixRoleText": "effect-algebra HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "MOVEMENT-COST-RECONSTRUCTION-PROOF-V1",
        "artifactSchema": "movement-cost-reconstruction-proof.v1",
        "familyId": "ws01-owner-correction-wire",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.2",
        "custodyFamily": "ws01-owner-correction",
        "artifactRole": "cost-reconstruction-proof",
        "matrixRoleText": "cost-reconstruction-proof HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "MOVEMENT-COST-OWNER-CORRECTIONS",
        "artifactSchema": "movement_cost_owner_corrections",
        "familyId": "ws01-owner-correction-wire",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.2",
        "custodyFamily": "ws01-owner-correction",
        "artifactRole": "owner-correction",
        "matrixRoleText": "owner-correction input",
        "roleAnnotations": [
          "input"
        ]
      },
      {
        "rowId": "COPYFORWARD-SELECTION-MATRIX-V1",
        "artifactSchema": "copyforward-selection-matrix.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.3",
        "custodyFamily": "copyforward",
        "artifactRole": "selection-matrix",
        "matrixRoleText": "selection-matrix HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-RESOLVER-INVENTORY-V1",
        "artifactSchema": "copyforward-resolver-inventory.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.3",
        "custodyFamily": "copyforward",
        "artifactRole": "resolver-inventory",
        "matrixRoleText": "resolver-inventory HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-MUTABLE-SELECTIVE-MATRIX-V1",
        "artifactSchema": "copyforward-mutable-selective-matrix.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.3",
        "custodyFamily": "copyforward",
        "artifactRole": "mutable-matrix",
        "matrixRoleText": "mutable-matrix HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-DEPENDENCY-GRAPH-V1",
        "artifactSchema": "copyforward-dependency-graph.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.3",
        "custodyFamily": "copyforward",
        "artifactRole": "dependency-graph",
        "matrixRoleText": "dependency-graph HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-CLOSURE-PLAN-V1",
        "artifactSchema": "copyforward-closure-plan.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.3",
        "custodyFamily": "copyforward",
        "artifactRole": "closure-plan",
        "matrixRoleText": "closure-plan HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-COPY-PLAN-V1",
        "artifactSchema": "copyforward-copy-plan.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.3",
        "custodyFamily": "copyforward",
        "artifactRole": "copy-plan",
        "matrixRoleText": "copy-plan HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-SCHEMA-INVENTORY-V1",
        "artifactSchema": "copyforward-schema-inventory.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.3",
        "custodyFamily": "copyforward",
        "artifactRole": "schema-inventory",
        "matrixRoleText": "schema-inventory HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-ROW-PARTITION-MANIFEST-V1",
        "artifactSchema": "copyforward-row-partition-manifest.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.3",
        "custodyFamily": "copyforward",
        "artifactRole": "row-partition-summary",
        "matrixRoleText": "row-partition-summary HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-ROW-PARTITION-ROWS-V1",
        "artifactSchema": "copyforward-row-partition-rows.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.3",
        "custodyFamily": "copyforward",
        "artifactRole": "row-partition-rows",
        "matrixRoleText": "row-partition-rows HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-LOGICAL-LINEAGE-COMPANION-V1",
        "artifactSchema": "copyforward-logical-lineage-companion.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.3",
        "custodyFamily": "copyforward",
        "artifactRole": "logical-lineage-companion",
        "matrixRoleText": "logical-lineage-companion HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-MOVEMENT-ORDINAL-MANIFEST-V1",
        "artifactSchema": "copyforward-movement-ordinal-manifest.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.3",
        "custodyFamily": "copyforward",
        "artifactRole": "movement-ordinal-summary",
        "matrixRoleText": "movement-ordinal-summary HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-MOVEMENT-ORDINAL-ROWS-V1",
        "artifactSchema": "copyforward-movement-ordinal-rows.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.3",
        "custodyFamily": "copyforward",
        "artifactRole": "movement-ordinal-rows",
        "matrixRoleText": "movement-ordinal-rows HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-ARCHIVE-ONLY-COMPLEMENT-V1",
        "artifactSchema": "copyforward-archive-only-complement.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.3",
        "custodyFamily": "copyforward",
        "artifactRole": "archive-only-complement",
        "matrixRoleText": "archive-only-complement HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-ARCHIVE-ONLY-COMPLEMENT-KEYS-V1",
        "artifactSchema": "copyforward-archive-only-complement-keys.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.3",
        "custodyFamily": "copyforward",
        "artifactRole": "complement-key-stream",
        "matrixRoleText": "complement-key-stream conditional HOUT",
        "roleAnnotations": [
          "conditional",
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-KEY-HIGHWATER-MANIFEST-V1",
        "artifactSchema": "copyforward-key-highwater-manifest.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.3",
        "custodyFamily": "copyforward",
        "artifactRole": "key-highwater-manifest",
        "matrixRoleText": "key-highwater-manifest HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-IDEMPOTENCY-REGISTRY-V1",
        "artifactSchema": "copyforward-idempotency-registry.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.3",
        "custodyFamily": "copyforward",
        "artifactRole": "idempotency-registry",
        "matrixRoleText": "idempotency-registry HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-ATTACHMENT-MANIFEST-V1",
        "artifactSchema": "copyforward-attachment-manifest.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.3",
        "custodyFamily": "copyforward",
        "artifactRole": "attachment-manifest",
        "matrixRoleText": "attachment-manifest HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-SCALE-PROFILE-V1",
        "artifactSchema": "copyforward-scale-profile.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.3",
        "custodyFamily": "copyforward",
        "artifactRole": "scale-profile",
        "matrixRoleText": "scale-profile evidence",
        "roleAnnotations": [
          "evidence"
        ]
      },
      {
        "rowId": "COPYFORWARD-FINALIZATION-JOURNAL-V1",
        "artifactSchema": "copyforward-finalization-journal.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.3",
        "custodyFamily": "copyforward",
        "artifactRole": "finalization-journal",
        "matrixRoleText": "finalization-journal HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-CONTROL-EXPORT-V1",
        "artifactSchema": "copyforward-control-export.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.3",
        "custodyFamily": "copyforward",
        "artifactRole": "control-export",
        "matrixRoleText": "control-export HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-CONTROL-PLANE-PREDROP-DIGEST-V1",
        "artifactSchema": "copyforward-control-plane-predrop-digest.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.3",
        "custodyFamily": "copyforward",
        "artifactRole": "control-predrop-digest",
        "matrixRoleText": "control-predrop-digest HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-SEALED-TARGET-EVIDENCE-MANIFEST-V1",
        "artifactSchema": "copyforward-sealed-target-evidence-manifest.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.3",
        "custodyFamily": "copyforward",
        "artifactRole": "sealed-target-evidence",
        "matrixRoleText": "sealed-target-evidence HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "EM6-INPUT-INVENTORY-V1",
        "artifactSchema": "em6-input-inventory/v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.4",
        "custodyFamily": "em6-em10",
        "artifactRole": "em6-input-inventory",
        "matrixRoleText": "em6-input-inventory HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "EM6-INPUT-INVENTORY-V2",
        "artifactSchema": "em6-input-inventory/v2",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.4",
        "custodyFamily": "em6-em10",
        "artifactRole": "boundary-aware-input-inventory",
        "matrixRoleText": "conditional boundary-aware input inventory",
        "roleAnnotations": [
          "conditional"
        ]
      },
      {
        "rowId": "EM6-CONVERSION-SPEC-V1",
        "artifactSchema": "em6-conversion-spec/v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.4",
        "custodyFamily": "em6-em10",
        "artifactRole": "conversion-spec",
        "matrixRoleText": "conversion-spec HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "EM6-EXECUTION-CONTRACT-V1",
        "artifactSchema": "em6-execution-contract/v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.4",
        "custodyFamily": "em6-em10",
        "artifactRole": "execution-contract",
        "matrixRoleText": "execution-contract HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "EM6-EVIDENCE-MANIFEST-V1",
        "artifactSchema": "em6-evidence-manifest.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.4",
        "custodyFamily": "em6-em10",
        "artifactRole": "em6-evidence-manifest",
        "matrixRoleText": "em6-evidence-manifest HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "COPYFORWARD-PARTITION-VERIFIER-V1",
        "artifactSchema": "copyforward-partition-verifier.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.4",
        "custodyFamily": "copyforward",
        "artifactRole": "partition-verifier",
        "matrixRoleText": "partition-verifier conditional HOUT",
        "roleAnnotations": [
          "conditional",
          "HOUT"
        ]
      },
      {
        "rowId": "EM7-ACCEPTED-REPORT-V1",
        "artifactSchema": "em7-accepted-report.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.4",
        "custodyFamily": "em6-em10",
        "artifactRole": "em7-accepted-report",
        "matrixRoleText": "em7-accepted-report HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "EM10-RETIREMENT-EVIDENCE-V1",
        "artifactSchema": "em10-retirement-evidence.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.4",
        "custodyFamily": "em6-em10",
        "artifactRole": "em10-retirement-evidence",
        "matrixRoleText": "em10-retirement-evidence HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "BRIDGE-READINESS-EVIDENCE-V1",
        "artifactSchema": "bridge-readiness-evidence.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.4",
        "custodyFamily": "bridge-report",
        "artifactRole": "bridge-readiness",
        "matrixRoleText": "bridge-readiness evidence",
        "roleAnnotations": [
          "evidence"
        ]
      },
      {
        "rowId": "BRIDGE-PRODUCTION-EVIDENCE-V1",
        "artifactSchema": "bridge-production-evidence.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.4",
        "custodyFamily": "bridge-report",
        "artifactRole": "bridge-production",
        "matrixRoleText": "bridge-production evidence",
        "roleAnnotations": [
          "evidence"
        ]
      },
      {
        "rowId": "REPORT-CONSTRAINT-PROOF-V1",
        "artifactSchema": "report-constraint-proof.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.4",
        "custodyFamily": "bridge-report",
        "artifactRole": "report-constraint-proof",
        "matrixRoleText": "report-constraint-proof HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "FEDERATED-PROJECTION-MANIFEST-V1",
        "artifactSchema": "federated-projection-manifest.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.4",
        "custodyFamily": "bridge-report",
        "artifactRole": "projection-manifest",
        "matrixRoleText": "projection-manifest HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "FEDERATED-REPORT-COVERAGE-EVIDENCE-V1",
        "artifactSchema": "federated-report-coverage-evidence.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.4",
        "custodyFamily": "bridge-report",
        "artifactRole": "report-coverage",
        "matrixRoleText": "report-coverage evidence",
        "roleAnnotations": [
          "evidence"
        ]
      },
      {
        "rowId": "XG-CLOSURE-MATRIX-V1",
        "artifactSchema": "xg-closure-matrix.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.4",
        "custodyFamily": "bridge-report",
        "artifactRole": "xg-closure-matrix",
        "matrixRoleText": "XG closure matrix HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "XG-CLOSURE-EVIDENCE-BUNDLE-V1",
        "artifactSchema": "xg-closure-evidence-bundle.v1",
        "familyId": "pre-existing-r4-cross-design-rows",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.4",
        "custodyFamily": "bridge-report",
        "artifactRole": "xg-evidence-bundle",
        "matrixRoleText": "XG evidence bundle HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "EXACT-FEDERATION-WRITEPATH-REGISTRY-V1",
        "artifactSchema": "exact-federation-writepath-registry.v1",
        "familyId": "xg22-exact-federation",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.5",
        "custodyFamily": "exact-federation",
        "artifactRole": "writepath-registry",
        "matrixRoleText": "writepath-registry HIN/HOUT",
        "roleAnnotations": [
          "HIN/HOUT"
        ]
      },
      {
        "rowId": "EXACT-FEDERATION-MIGRATION-INPUT-V1",
        "artifactSchema": "exact-federation-migration-input.v1",
        "familyId": "xg22-exact-federation",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.5",
        "custodyFamily": "exact-federation",
        "artifactRole": "migration-input",
        "matrixRoleText": "migration-input HIN/HOUT",
        "roleAnnotations": [
          "HIN/HOUT"
        ]
      },
      {
        "rowId": "EXACT-FEDERATION-MIGRATION-AUTHORIZATION-V1",
        "artifactSchema": "exact-federation-migration-authorization.v1",
        "familyId": "xg22-exact-federation",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.5",
        "custodyFamily": "exact-federation",
        "artifactRole": "migration-authorization",
        "matrixRoleText": "migration-authorization HIN",
        "roleAnnotations": [
          "HIN"
        ]
      },
      {
        "rowId": "EXACT-FEDERATION-MIGRATION-REPORT-V1",
        "artifactSchema": "exact-federation-migration-report.v1",
        "familyId": "xg22-exact-federation",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.5",
        "custodyFamily": "exact-federation",
        "artifactRole": "migration-report",
        "matrixRoleText": "migration-report HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "EXACT-FEDERATION-FIRST-WRITE-PROOF-V1",
        "artifactSchema": "exact-federation-first-write-proof.v1",
        "familyId": "xg22-exact-federation",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.5",
        "custodyFamily": "exact-federation",
        "artifactRole": "first-write-proof",
        "matrixRoleText": "first-write-proof HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "EXACT-FEDERATION-ACTIVATION-V1",
        "artifactSchema": "exact-federation-activation.v1",
        "familyId": "xg22-exact-federation",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.5",
        "custodyFamily": "exact-federation",
        "artifactRole": "activation-evidence",
        "matrixRoleText": "activation-evidence conditional HOUT",
        "roleAnnotations": [
          "conditional",
          "HOUT"
        ]
      },
      {
        "rowId": "EXACT-FEDERATION-ORACLE-REPORT-V1",
        "artifactSchema": "exact-federation-oracle-report.v1",
        "familyId": "xg22-exact-federation",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.5",
        "custodyFamily": "exact-federation",
        "artifactRole": "oracle-report",
        "matrixRoleText": "oracle-report HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "EXACT-FEDERATION-ARTIFACT-ENVELOPE-V1",
        "artifactSchema": "exact-federation-artifact-envelope.v1",
        "familyId": "xg22-exact-federation",
        "normalizationState": "contract-exact-candidate",
        "registrySection": "2.5",
        "custodyFamily": "exact-federation",
        "artifactRole": "exact-artifact-envelope",
        "matrixRoleText": "detached exact artifact envelope",
        "roleAnnotations": [
          "detached"
        ]
      },
      {
        "rowId": "KASIR-SENDIRI-SIGNING-KEY-CUSTODY-CATALOG-V1",
        "artifactSchema": "kasir-sendiri.signing-key-custody-catalog.v1",
        "familyId": "xg25-signing-trust-custody",
        "normalizationState": "conditional-deferred-upstream-moving",
        "registrySection": "2.6",
        "custodyFamily": "signing-trust-custody",
        "artifactRole": "key-custody-catalog",
        "matrixRoleText": "key-custody-catalog external evidence",
        "roleAnnotations": [
          "external-evidence"
        ]
      },
      {
        "rowId": "KASIR-SENDIRI-SIGNING-KEY-CEREMONY-TRANSCRIPT-V1",
        "artifactSchema": "kasir-sendiri.signing-key-ceremony-transcript.v1",
        "familyId": "xg25-signing-trust-custody",
        "normalizationState": "conditional-deferred-upstream-moving",
        "registrySection": "2.6",
        "custodyFamily": "signing-trust-custody",
        "artifactRole": "key-ceremony-transcript",
        "matrixRoleText": "key-ceremony-transcript witness evidence",
        "roleAnnotations": [
          "witness-evidence"
        ]
      },
      {
        "rowId": "KASIR-SENDIRI-ARTIFACT-CUSTODY-EVENT-V1",
        "artifactSchema": "kasir-sendiri.artifact-custody-event.v1",
        "familyId": "xg25-signing-trust-custody",
        "normalizationState": "conditional-deferred-upstream-moving",
        "registrySection": "2.6",
        "custodyFamily": "signing-trust-custody",
        "artifactRole": "artifact-custody-event",
        "matrixRoleText": "artifact-custody-event ledger",
        "roleAnnotations": [
          "ledger"
        ]
      },
      {
        "rowId": "KASIR-SENDIRI-SIGNING-TRUST-VERIFICATION-REPORT-V1",
        "artifactSchema": "kasir-sendiri.signing-trust-verification-report.v1",
        "familyId": "xg25-signing-trust-custody",
        "normalizationState": "conditional-deferred-upstream-moving",
        "registrySection": "2.6",
        "custodyFamily": "signing-trust-custody",
        "artifactRole": "signing-trust-verification-report",
        "matrixRoleText": "signing-trust-verification-report HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "WS04-REHEARSAL-RUN-MANIFEST-V1",
        "artifactSchema": "ws04-rehearsal-run-manifest.v1",
        "familyId": "ws04-rehearsal-exact-artifacts",
        "normalizationState": "conditional-deferred-upstream-moving",
        "registrySection": "2.7",
        "custodyFamily": "ws04-rehearsal",
        "artifactRole": "rehearsal-run-manifest",
        "matrixRoleText": "rehearsal-run-manifest HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      },
      {
        "rowId": "WS04-REHEARSAL-DEVIATION-LOG-V1",
        "artifactSchema": "ws04-rehearsal-deviation-log.v1",
        "familyId": "ws04-rehearsal-exact-artifacts",
        "normalizationState": "conditional-deferred-upstream-moving",
        "registrySection": "2.7",
        "custodyFamily": "ws04-rehearsal",
        "artifactRole": "rehearsal-deviation-log",
        "matrixRoleText": "rehearsal-deviation-log mandatory HOUT",
        "roleAnnotations": [
          "mandatory",
          "HOUT"
        ]
      },
      {
        "rowId": "WS04-REPORT-ORACLE-RECONCILIATION-V1",
        "artifactSchema": "ws04-report-oracle-reconciliation.v1",
        "familyId": "ws04-rehearsal-exact-artifacts",
        "normalizationState": "conditional-deferred-upstream-moving",
        "registrySection": "2.7",
        "custodyFamily": "ws04-rehearsal",
        "artifactRole": "rehearsal-report-oracle-reconciliation",
        "matrixRoleText": "rehearsal-report-oracle-reconciliation HOUT",
        "roleAnnotations": [
          "HOUT"
        ]
      }
    ],
    "custodyFamilyAssignmentRule": {
      "ruleVersion": "custody-family-assignment.v1",
      "rule": "exact-match table first, then longest-prefix-match ordered table; no match fail-closed; the per-row custodyFamily values in this row model are the machine output and the prose matrix must not drift from them",
      "exactMap": {
        "movement-cost-reconstruction-proof.v1": "ws01-owner-correction",
        "movement_cost_owner_corrections": "ws01-owner-correction"
      },
      "prefixTableOrdered": [
        {
          "prefix": "archive-cutoff-",
          "custodyFamily": "archive-boundary"
        },
        {
          "prefix": "archive-cutover-",
          "custodyFamily": "archive-boundary"
        },
        {
          "prefix": "copyforward-",
          "custodyFamily": "copyforward"
        },
        {
          "prefix": "em6-",
          "custodyFamily": "em6-em10"
        },
        {
          "prefix": "em7-",
          "custodyFamily": "em6-em10"
        },
        {
          "prefix": "em10-",
          "custodyFamily": "em6-em10"
        },
        {
          "prefix": "bridge-",
          "custodyFamily": "bridge-report"
        },
        {
          "prefix": "report-",
          "custodyFamily": "bridge-report"
        },
        {
          "prefix": "federated-",
          "custodyFamily": "bridge-report"
        },
        {
          "prefix": "xg-closure-",
          "custodyFamily": "bridge-report"
        },
        {
          "prefix": "exact-federation-",
          "custodyFamily": "exact-federation"
        },
        {
          "prefix": "kasir-sendiri.",
          "custodyFamily": "signing-trust-custody"
        },
        {
          "prefix": "ws04-",
          "custodyFamily": "ws04-rehearsal"
        }
      ],
      "rationale": "bridge/report/federated/xg-closure artifacts form the report-and-closure evidence family bridge-report; em6/em7/em10 chain artifacts form em6-em10; copyforward-partition-verifier is a copyforward artifact by prefix even though partition-registry remains reserved-deferred for generated entries"
    },
    "artifactRoleRule": "artifactRole is the canonical wire role byte-value: the exact string producers must write into the artifact envelope artifactRole field, lowercase kebab-case, NO directionality/hardness/evidence annotations. roleAnnotations is a machine-only ordered array of closed-enum annotation tokens (HIN, HOUT, HIN/HOUT, conditional, mandatory, input, external-input, evidence, witness-evidence, external-evidence, ledger, detached) capturing matrix direction/hardness/evidence metadata; annotations are NEVER part of the wire role and an artifact whose envelope artifactRole contains any annotation token or whitespace is invalid. matrixRoleText is the original prose matrix pre-slash cell preserved byte-exact as provenance-only text; it is non-authoritative for wire validation. The decomposition is per-row explicit in this model (authority), not algorithmic; drift-check: matrixRoleText must byte-equal the prose matrix pre-slash cell every revision.",
    "wireValidationRule": "for any registry-covered artifact, envelope artifactRole must byte-equal artifactRowModel.rows[].artifactRole exactly; positive examples: XV-P1 envelope artifactRole \"first-write-proof\" byte-equals the canonical role of exact-federation-first-write-proof.v1; WS-04 deviation log root artifactRole \"rehearsal-deviation-log\" byte-equals the canonical role of ws04-rehearsal-deviation-log.v1. Annotated forms such as \"first-write-proof HOUT\" or \"rehearsal-deviation-log mandatory HOUT\" on the wire are invalid (annotation leakage negative test)."
  },
  "custodyToCurrencyFamilyMap": {
    "mapVersion": "custody-currency-family-map.v2",
    "direction": "each custody-artifact-vocabulary.v1 family value except native-domain-evidence maps to exactly one registry currency familyId; unmapped or reverse-mapped values fail closed; native-domain-evidence is governed by the versioned out-of-map rule below, not by this map",
    "map": {
      "archive-boundary": "pre-existing-r4-cross-design-rows",
      "copyforward": "pre-existing-r4-cross-design-rows",
      "em6-em10": "pre-existing-r4-cross-design-rows",
      "bridge-report": "pre-existing-r4-cross-design-rows",
      "exact-federation": "xg22-exact-federation",
      "signing-trust-custody": "xg25-signing-trust-custody",
      "ws01-owner-correction": "ws01-owner-correction-wire",
      "ws04-rehearsal": "ws04-rehearsal-exact-artifacts",
      "owner-packet": "owner-packet-machine-artifacts",
      "artifact-cas": "artifact-cas-retention",
      "partition-registry": "partition-generated-registry-tablebindings"
    },
    "outOfMapRules": {
      "native-domain-evidence": {
        "ruleVersion": "native-evidence-out-of-map.v1",
        "rule": "native-domain-evidence asserts no registry currency familyId; resolution is per native contract schemaRef against the domain authoritative document; if the native schemaRef is absent from the inventory or the domain contract does not state it machine-readably, the artifact object fails closed; this is an explicit versioned exception, not a family mapping"
      }
    }
  },
  "postPinObservations": {
    "role": "informational-only-non-normative",
    "note": "pin beku 90a2655bce40; observasi dievaluasi at 6795036da295ac9ce44647528850c83102ad590d; post-pin additions ter-disclose machine di postPinAdditionsDisclosure.",
    "documents": [],
    "observationAt": "6795036da295ac9ce44647528850c83102ad590d",
    "movingLaneStatesRef": "movingLaneStates machine object adalah satu-satunya authority untuk moving-lane states; prose list withdrawn sejak moving-lane-states.v2"
  },
  "dependencyManifestDigestSemantics": {
    "semanticsVersion": "dependency-digest-semantics.v1",
    "authoritativeDigestField": "blobSha256",
    "valueShape": "64 lowercase hex chars, no prefix",
    "byteSemantics": "sha256 over the exact git blob bytes of documents[].path at the pinned integration commit provenancePin.integrationCommit; byte-content digest, not a git object id",
    "uniformShapeRule": "every dependency manifest document object carries exactly {path, blobSha256} plus optional annotation role; no other digest fields permitted; unknown digest fields invalid",
    "precedenceRule": "blobSha256 is the sole authoritative pinned digest for revalidation; revalidation entries[].pinnedSha256 must be filled byte-equal from documents[].blobSha256 for the same path; any consumer that substitutes path-content hashes, tree hashes, or commit ids fails closed",
    "legacyNote": "revisions r5/r6 carried a duplicate field sha256 on 49 original documents. r7 verification against pin blob bytes proved it byte-identical for 46 documents but STALE/WRONG for 3 documents (docs/ops/ws01-scale-cost-fix-design-2026-12.md, docs/reviews/ws01-streaming-contract-r1-2026-12.md, docs/ops/em6-streaming-redesign-2026-12.md — the legacy field was not updated when WS-01 round-4 integration changed those blobs; blobSha256 was correct for all 57). The field is withdrawn in r7 as redundant and demonstrably dangerous: dual digest fields can silently disagree. The 8 review-evidence documents never carried it. Producers must not emit the legacy field; consumers encountering it in pre-r7 revisions must treat blobSha256 as authoritative and the legacy field as non-authoritative annotation"
  },
  "dependencyManifestVersionNote": "explicit decision r9: this field is a FORMAT version of the dependency manifest shape (groups/documents/digest semantics), NOT a pin stamp and NOT a candidate-revision stamp; pin provenance lives in provenancePin.integrationCommit and revision identity in registryCandidateRevision. The prior value r6-pin-2026-12-v1 was a stale misnomer surviving from r6; it is corrected here. Format unchanged since r5 — value remains v1.",
  "revisionPolicy": "revision-policy.v1 exact: substantive corrections yang mengubah machine model, wire schema, validation rule, atau digest semantics WAJIB increment registryCandidateRevision (r9 adalah substantive increment karena R9-01 mengubah artifactRole machine model); non-substantive errata murni pin-facts/title-label yang tidak mengubah machine semantics boleh mempertahankan revision dengan note eksplisit. Setiap increment wajib menyelaraskan machine revision, document title, status line, dan companion documents dalam satu kesatuan.",
  "pointInTimeSemanticsContract": "point-in-time-semantics.v2 NORMATIVE MACHINE CONTRACT (promoted dari informational note): seluruh moving-lane states dalam currency block adalah fakta exact AT-PIN integrationCommit — validity byte-bound pada pin, bukan klaim keeper masa depan. Staleness post-pin BUKAN defect; defect hanya (1) fakta salah AT-PIN, atau (2) internal inconsistency pada observationAt sama, atau (3) state-inconsistent-with-manifest per state-manifest-consistency.v3. Consumer wajib menilai freshness terhadap pin exact; contract ini bagian machine-validation semantics.",
  "completenessModel": {
    "modelVersion": "completeness-model.v4-machine-closed",
    "generationRule": "dependency evidence entries MACHINE-GENERATED dari enumerasi universe at pin; manual patching dilarang; unique-path invariant machine-enforced: setiap path muncul TEPAT satu kali di seluruh dependencyGroups — independent-review paths hidup hanya di evidence group",
    "generatorVersion": "r16-generative-enumerator.v2",
    "uniquePathInvariant": "cardinality manifest = unique path count exact; duplicate path object manapun menginvalidasi currency block failureReason `completeness-violation: duplicate-path: <path>` — omission tidak dapat bersembunyi di balik duplikat",
    "universe": {
      "definition": "exact generic filename rule — TANPA exception: setiap blob path yang match genericIndependentReviewRegex pada pinned integrationCommit adalah universe member; tidak ada inclusion/exclusion per-kasus",
      "genericIndependentReviewRegex": "^docs/reviews/[a-z0-9-]*independent-review[a-z0-9-]*\\.md$",
      "exclusionRule": "machine-exact by-construction: file yang tidak memuat independent-review dalam filename bukan universe member (misal ws01-streaming-contract-r1-2026-12.md excluded karena bukan independent-review artifact; adversarial/amendments/characterization/self-review excluded oleh regex yang sama); rule ini generik — lane baru otomatis tercakup tanpa amendment",
      "enumerationAlgorithm": "git ls-tree <provenancePin.integrationCommit> docs/reviews/ --name-only lalu filter genericIndependentReviewRegex; output sorted byte-wise ascending",
      "laneAttributionPatterns": [
        {
          "lane": "ws03-registry",
          "regex": "^docs/reviews/ws03-r\\d+-independent-review",
          "purpose": "attribution untuk movingLaneStates saja — BUKAN universe membership"
        },
        {
          "lane": "ws01-streaming",
          "regex": "^docs/reviews/ws01-streaming-round\\d+-independent-review",
          "purpose": "attribution untuk movingLaneStates saja — BUKAN universe membership"
        },
        {
          "lane": "ws04-remediation",
          "regex": "^docs/reviews/ws04-remediation-r\\d+-independent-review",
          "purpose": "attribution untuk movingLaneStates saja — BUKAN universe membership"
        },
        {
          "lane": "artifact-cas",
          "regex": "^docs/reviews/artifact-cas-(remediation-r\\d+|round\\d+)-independent-review",
          "purpose": "attribution untuk movingLaneStates saja — BUKAN universe membership"
        },
        {
          "lane": "trust-custody",
          "regex": "^docs/reviews/trust-custody-(remediation-r\\d+|round\\d+)-independent-review",
          "purpose": "attribution untuk movingLaneStates saja — BUKAN universe membership"
        },
        {
          "lane": "owner-surface",
          "regex": "^docs/reviews/owner-surface-(remediation-r\\d+|round\\d+)-independent-review",
          "purpose": "attribution untuk movingLaneStates saja — BUKAN universe membership"
        }
      ]
    },
    "enumeratedInputSetDigest": {
      "algorithm": "sha256 atas concatenation byte-exact: setiap path UTF-8 sorted ascending global, masing-masing diikuti single LF 0x0A",
      "value": "6a884bf647f55aff19fb7d170d31e4624034c2f29a6f6bdd7b96020d96399f00",
      "pathCount": 51,
      "pinSemantics": "enumerasi exactly at provenancePin.integrationCommit; pin-vs-evaluated ambiguity dilarang — evaluator menggunakan pinned commit untuk step-9, evaluated commit untuk lag-window"
    },
    "goldenVectors": {
      "positive": "enumeratedInputSetDigest.value positive vector — recompute identik at pin",
      "negativeOmission": "NV-COMP-1: hilangkan satu universe member dari evidence entries — step-9(c) FAIL failureReason exact `completeness-violation: enumerated-universe-member-absent-from-dependencyGroups: <path>`",
      "negativeExtraneous": "NV-COMP-2: tambahkan path non-universe sebagai evidence entry — step-9(d) FAIL failureReason exact `completeness-violation: extraneous-lane-review-entry-not-in-universe: <path>`",
      "negativeDuplicate": "NV-COMP-3: duplikatkan satu document object — FAIL failureReason exact `completeness-violation: duplicate-path: <path>`"
    }
  },
  "movingLaneStates": {
    "stateSchemaVersion": "moving-lane-states.v5-extraction-v5",
    "generationRule": "object ini satu-satunya authority moving-lane states; SEMUA prose verdict/round statements di blockingDependencies/postPinObservations withdrawn — tidak ada dual authority",
    "orderingRule": "exact: integratedReviewsAtPin sorted ascending per (round numeric, path byte-wise) — ordering rule ini satu-satunya; tidak ada byte-wise-vs-round ambiguity",
    "verdictExtraction": "per verdictExtractionGrammar v5.1 — SATU pointer exact tunggal (harmonisasi v5/v5.1: grammar authority adalah v5.1, embedded executor adalah canonical implementation)",
    "lanes": [
      {
        "laneId": "artifact-cas",
        "registryFamily": "artifact-cas-retention",
        "integratedReviewsAtPin": [
          {
            "path": "docs/reviews/artifact-cas-remediation-r2-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 2
          },
          {
            "path": "docs/reviews/artifact-cas-round3-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 3
          },
          {
            "path": "docs/reviews/artifact-cas-round4-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 4
          },
          {
            "path": "docs/reviews/artifact-cas-round5-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 5
          },
          {
            "path": "docs/reviews/artifact-cas-round6-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 6
          },
          {
            "path": "docs/reviews/artifact-cas-round7-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 7
          },
          {
            "path": "docs/reviews/artifact-cas-round8-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 8
          },
          {
            "path": "docs/reviews/artifact-cas-round9-independent-review-2026-12.md",
            "verdict": "READY-INTEGRATE",
            "round": 9
          }
        ],
        "latestIntegratedReviewAtPin": {
          "path": "docs/reviews/artifact-cas-round9-independent-review-2026-12.md",
          "verdict": "READY-INTEGRATE",
          "round": 9
        },
        "rowsPostureAtPin": "deferred-out-of-scope"
      },
      {
        "laneId": "cross-contract-seam-lane",
        "registryFamily": "uncovered",
        "integratedReviewsAtPin": [
          {
            "path": "docs/reviews/cross-contract-seam-r1-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 1
          },
          {
            "path": "docs/reviews/cross-contract-seam-r2-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 2
          },
          {
            "path": "docs/reviews/cross-contract-seam-r3-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 3
          }
        ],
        "latestIntegratedReviewAtPin": {
          "path": "docs/reviews/cross-contract-seam-r3-independent-review-2026-12.md",
          "verdict": "NEEDS-CHANGES",
          "round": 3
        },
        "rowsPostureAtPin": "uncovered-no-registry-rows — fallback-lane attribution generik"
      },
      {
        "laneId": "owner-surface",
        "registryFamily": "owner-packet-machine-artifacts",
        "integratedReviewsAtPin": [
          {
            "path": "docs/reviews/owner-surface-remediation-r1-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 1
          },
          {
            "path": "docs/reviews/owner-surface-round2-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 2
          },
          {
            "path": "docs/reviews/owner-surface-round3-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 3
          },
          {
            "path": "docs/reviews/owner-surface-round4-independent-review-2026-12.md",
            "verdict": "READY-INTEGRATE",
            "round": 4
          }
        ],
        "latestIntegratedReviewAtPin": {
          "path": "docs/reviews/owner-surface-round4-independent-review-2026-12.md",
          "verdict": "READY-INTEGRATE",
          "round": 4
        },
        "rowsPostureAtPin": "conditional-deferred fail-closed"
      },
      {
        "laneId": "trust-custody",
        "registryFamily": "xg25-signing-trust-custody",
        "integratedReviewsAtPin": [
          {
            "path": "docs/reviews/trust-custody-remediation-r3-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 3
          },
          {
            "path": "docs/reviews/trust-custody-round4-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 4
          },
          {
            "path": "docs/reviews/trust-custody-round13-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 13
          },
          {
            "path": "docs/reviews/trust-custody-round14-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 14
          },
          {
            "path": "docs/reviews/trust-custody-round15-independent-review-2026-12.md",
            "verdict": "READY-INTEGRATE",
            "round": 15
          }
        ],
        "latestIntegratedReviewAtPin": {
          "path": "docs/reviews/trust-custody-round15-independent-review-2026-12.md",
          "verdict": "READY-INTEGRATE",
          "round": 15
        },
        "rowsPostureAtPin": "conditional-deferred fail-closed"
      },
      {
        "laneId": "ws01-streaming",
        "registryFamily": "ws01-owner-correction-wire",
        "integratedReviewsAtPin": [
          {
            "path": "docs/reviews/ws01-streaming-round3-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 3
          },
          {
            "path": "docs/reviews/ws01-streaming-round4-independent-review-2026-12.md",
            "verdict": "READY-INTEGRATE",
            "round": 4
          }
        ],
        "latestIntegratedReviewAtPin": {
          "path": "docs/reviews/ws01-streaming-round4-independent-review-2026-12.md",
          "verdict": "READY-INTEGRATE",
          "round": 4
        },
        "rowsPostureAtPin": "contract-exact-candidate (contract-level)"
      },
      {
        "laneId": "ws03-registry",
        "registryFamily": "n/a-self-lane",
        "integratedReviewsAtPin": [
          {
            "path": "docs/reviews/ws03-r4-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 4
          },
          {
            "path": "docs/reviews/ws03-r5-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 5
          },
          {
            "path": "docs/reviews/ws03-r6-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 6
          },
          {
            "path": "docs/reviews/ws03-r9-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 9
          },
          {
            "path": "docs/reviews/ws03-r10-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 10
          },
          {
            "path": "docs/reviews/ws03-r11-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 11
          },
          {
            "path": "docs/reviews/ws03-r12-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 12
          },
          {
            "path": "docs/reviews/ws03-r13-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 13
          },
          {
            "path": "docs/reviews/ws03-r14-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 14
          },
          {
            "path": "docs/reviews/ws03-r15-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 15
          },
          {
            "path": "docs/reviews/ws03-r16-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 16
          },
          {
            "path": "docs/reviews/ws03-r17-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 17
          },
          {
            "path": "docs/reviews/ws03-r18-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 18
          },
          {
            "path": "docs/reviews/ws03-r19-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 19
          },
          {
            "path": "docs/reviews/ws03-r20-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 20
          }
        ],
        "latestIntegratedReviewAtPin": {
          "path": "docs/reviews/ws03-r20-independent-review-2026-12.md",
          "verdict": "NEEDS-CHANGES",
          "round": 20
        },
        "rowsPostureAtPin": "self-lane correction-input chain"
      },
      {
        "laneId": "ws04-remediation",
        "registryFamily": "ws04-rehearsal-exact-artifacts",
        "integratedReviewsAtPin": [
          {
            "path": "docs/reviews/ws04-remediation-r2-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 2
          },
          {
            "path": "docs/reviews/ws04-remediation-r3-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 3
          },
          {
            "path": "docs/reviews/ws04-remediation-r4-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 4
          },
          {
            "path": "docs/reviews/ws04-remediation-r5-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 5
          },
          {
            "path": "docs/reviews/ws04-remediation-r6-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 6
          },
          {
            "path": "docs/reviews/ws04-remediation-r7-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 7
          },
          {
            "path": "docs/reviews/ws04-remediation-r8-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 8
          },
          {
            "path": "docs/reviews/ws04-remediation-r9-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 9
          },
          {
            "path": "docs/reviews/ws04-remediation-r10-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 10
          },
          {
            "path": "docs/reviews/ws04-remediation-r11-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 11
          },
          {
            "path": "docs/reviews/ws04-remediation-r12-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 12
          },
          {
            "path": "docs/reviews/ws04-remediation-r13-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 13
          },
          {
            "path": "docs/reviews/ws04-remediation-r14-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 14
          },
          {
            "path": "docs/reviews/ws04-remediation-r15-independent-review-2026-12.md",
            "verdict": "NEEDS-CHANGES",
            "round": 15
          }
        ],
        "latestIntegratedReviewAtPin": {
          "path": "docs/reviews/ws04-remediation-r15-independent-review-2026-12.md",
          "verdict": "NEEDS-CHANGES",
          "round": 15
        },
        "rowsPostureAtPin": "explicitly blocked — identity inventory only, fail-closed consumption"
      }
    ],
    "consistencyRule": "state-manifest-consistency.v3 EXECUTABLE: validator wajib (a) recompute enumerasi per lane attribution at pinned integrationCommit dan byte-compare integratedReviewsAtPin — mismatch failureReason `state-inconsistent-with-dependencyGroups: lane <laneId> enumeration-mismatch`; (b) verify setiap entry path ada dalam dependencyGroups entries — failureReason `state-inconsistent-with-dependencyGroups: <path> absent`; (c) verify verdict setiap entry byte-equal re-extraction per grammar — failureReason `state-inconsistent-with-dependencyGroups: verdict-mismatch <path>`; violation menginvalidasi currency block total",
    "negativeVector": "NV-STATE-1 REPRESENTABLE machine exact: JSON mutation menghapus latest entry path dari integratedReviewsAtPin sementara path tetap ada dalam dependencyGroups — validator step-10 FAIL failureReason (a) enumeration-mismatch pada lane terkait; vector ini constructible sebagai exact JSON patch [{op: remove, path: /movingLaneStates/lanes/<i>/integratedReviewsAtPin/<last>}]",
    "validationOrderStep": "step-10 validation order: execute consistencyRule v3 persis",
    "laneAttributionRule": "exact generik tanpa interpretasi: laneAttributionPatterns regex match pertama byte-exact; fallback transformation EXACT machine: basename → strip -(roundN|rN)-independent-* suffix → strip -independent-* suffix → append -lane; deterministic pure function atas path bytes, zero interpretation; round failure distinct field roundExtractionFailure: true — TIDAK silent round 0"
  },
  "lagWindowSemantics": {
    "version": "lag-window.v1-machine-exact",
    "fixpointAcknowledgement": "registry pinned at commit C tidak dapat memuat independent review atas state C yang baru dibuat setelah C — self-inclusion fixpoint circular, TIDAK dikejar. Lag tidak dapat dihilangkan; yang dimodelkan adalah bounded/explicit/machine-auditable lag",
    "expectedLagDefinition": "review blobs yang ada di evaluated keeper tree tetapi post-pin additions relatif terhadap provenancePin.integrationCommit adalah EXPECTED LAG — bukan defect, bukan omission",
    "detectionRule": "evaluator machine-computes: evalUniverse = enumerate(evaluatedCommit) per enumerationAlgorithm; pinnedUniverseDigest dari artifact; postPinAdditions = set-difference(evalUniverse, pinnedUniverse) exact; revalidation artifact wajib mendisclose lagWindow.addedPaths byte-equal postPinAdditions sorted ascending — true omission tidak dapat bersembunyi karena omission-at-pin ditangkap step-9 pada pinned enumeration, sedangkan post-pin addition yang tidak ter-disclose invalidating",
    "revalidationLagWindowFields": {
      "evaluatedCommit": "commit dievaluasi saat revalidation diproduksi",
      "pinnedUniverseDigest": "byte-equal completenessModel.enumeratedInputSetDigest.value — EXECUTABLE CHECK step-11(b): evaluator recompute digest atas pinnedUniverse paths di artifact dan byte-compare; failureReason exact `lag-window-violation: pinned-universe-digest-mismatch`",
      "evaluatedUniverseDigest": "recompute pada evaluatedCommit",
      "addedPaths": "sorted ascending array — authoritative sole post-pin addition disclosure; presence valid; byte-equal postPinAdditions",
      "addedPathsDigests": "DEFINED exact: object path→blobSha256 atas blob pada evaluatedCommit; construction sha256 byte-exact blob bytes; binding: keys byte-equal set addedPaths — mismatch failureReason `lag-window-violation: addedPathsDigests-binding-mismatch`; optional tetapi bila present valid hanya dengan binding konsisten penuh — mutation tidak lolos"
    },
    "failureReasons": [
      "lag-window-violation: missing-required-lagWindow-field",
      "lag-window-violation: undisclosed-post-pin-addition: <path>",
      "lag-window-violation: disclosed-path-not-a-post-pin-addition: <path>",
      "lag-window-violation: evaluated-universe-digest-mismatch",
      "lag-window-violation: evaluatedCommit-binding-mismatch",
      "schema-violation: unknown-lagWindow-field: <name>",
      "lag-window-violation: pinned-universe-digest-mismatch",
      "lag-window-violation: addedPathsDigests-binding-mismatch",
      "schema-violation: root-addedPaths-binding-mismatch"
    ],
    "auditabilityClaim": "independent reviewer dapat machine-verify exactly review mana yang post-date pin dan bahwa disclosure byte-equal set itu — staleness menjadi machine-checkable tanpa manual trust; residual manual hanya produksi revalidation artifact itu sendiri",
    "authorityStructure": "authority-ref: revalidationRootSchemaExtension.truthTable2x2 adalah satu-satunya authority untuk kombinasi root addedPaths/lagWindow; semua statement lain non-authoritative provenance",
    "presenceWording": "lagWindow required-present: presence selalu wajib dan valid; absence invalid selalu sebagai missing required root field"
  },
  "verdictExtractionGrammar": "verdict-extraction.v5.1 (canonical implementation = embedded executor v5.5 sha256:c37f07ea7ab6657504b3cbddeaf559651cbfff903939892f8c9ef7db079ee1ed) SATU regex authority exact — parenthetical contradicting text WITHDRAWN machine-explicit: whole-line form authority regex byte-exact `^\\s*(?:[-*]\\s*)?(?:\\*\\*|__)?(READY-INTEGRATE|NEEDS-CHANGES)[.:]?(?:\\*\\*|__)?\\s*[.:]?\\s*$` — satu-satunya authority, tidak ada variasi parenthetical. Assertion forms: (i) whole-line per regex di atas; (ii) verdict-label ^\\s*[-*]?\\s*Verdict\\s*:; (iii) inline dalam sentence segment ber-cue verdict. Tokenization uniquely determined: verdict tokens case-sensitive uppercase; cues case-insensitive. Historical-mention exclusion per segment exact. Precedence fail-closed NEEDS-CHANGES>READY-INTEGRATE order-independent. CANONICAL EXECUTOR embedded dalam dokumen ini fenced python-executor-v5 digest-pinned — executable dari committed blob saja, menghilangkan kelas boolean-tanpa-executor.",
  "stateManifestConsistencyRuleV1Withdrawal": {
    "status": "withdrawn",
    "normativeForce": "none",
    "supersededBy": "movingLaneStates.consistencyRule state-manifest-consistency.v3",
    "withdrawalNote": "v1 string-rule tidak lagi normative apapun; satu-satunya authority executable adalah v3 dalam movingLaneStates machine object — tidak ada dua authority aktif semantically divergen"
  },
  "revalidationRootSchemaExtension": {
    "extensionVersion": "revalidation-root-schema.v2-lagwindow",
    "note": "SATU-SATUNYA schema extension pada round-17: lagWindow menjadi KNOWN closed field pada revalidation root; tidak ada field lain ditambahkan",
    "knownFields": [
      "lagWindow",
      "lagWindow.evaluatedCommit",
      "lagWindow.pinnedUniverseDigest",
      "lagWindow.evaluatedUniverseDigest",
      "lagWindow.addedPaths",
      "lagWindow.addedPathsDigests"
    ],
    "closedSemantics": "root schema tetap closed — unknown fields rejected; lagWindow adalah required root field selalu; absence invalid sebagai missing required root field pada closed schema",
    "nestedPathNotation": "exact: dotted rows (lagWindow.evaluatedCommit dll) adalah nested-path notation atas object lagWindow — bukan flat keys; object lagWindow sendiri CLOSED: unknown nested field rejected failureReason `schema-violation: unknown-lagWindow-field: <name>`",
    "evaluatedCommitBinding": "lagWindow.evaluatedCommit wajib byte-equal root field evaluatedIntegrationCommit artifact yang sama — inconsistency failureReason `lag-window-violation: evaluatedCommit-binding-mismatch`",
    "addedPathsOverlapResolution": "authority-ref: revalidationRootSchemaExtension.truthTable2x2 adalah satu-satunya authority untuk kombinasi root addedPaths/lagWindow; semua statement lain non-authoritative provenance",
    "failureReasonsEnum": [
      "lag-window-violation: missing-required-lagWindow-field",
      "lag-window-violation: undisclosed-post-pin-addition: <path>",
      "lag-window-violation: disclosed-path-not-a-post-pin-addition: <path>",
      "lag-window-violation: evaluated-universe-digest-mismatch",
      "lag-window-violation: evaluatedCommit-binding-mismatch",
      "schema-violation: unknown-lagWindow-field: <name>",
      "lag-window-violation: pinned-universe-digest-mismatch",
      "lag-window-violation: addedPathsDigests-binding-mismatch",
      "schema-violation: root-addedPaths-binding-mismatch"
    ],
    "boundedDefinition": "exact machine-checkable predicate: lag BOUNDED iff setiap addedPath (x) match genericIndependentReviewRegex, (y) exists sebagai blob at evaluatedCommit, (z) NOT exists sebagai blob at pinnedCommit — ketiga predicate machine-checkable via ls-tree/cat-file; tidak ada bound numerik arbitrer, bound adalah exactness of disclosure itu sendiri",
    "lagWindowPresenceRule": "lagWindow object required-present: presence SELALU wajib dan valid; absence invalid selalu sebagai missing required root field — kontradiksi penolakan presence withdrawn machine-explicit",
    "addedPathsFinalResolution": "authority-ref: revalidationRootSchemaExtension.truthTable2x2 adalah satu-satunya authority untuk kombinasi root addedPaths/lagWindow; semua statement lain non-authoritative provenance",
    "positiveControlLiteral": {
      "description": "positive control object literal — kombinasi valid root-present + lagWindow-present yang schema-complete, owner-ratified, dan reference-resolved executable-validated pada round-28",
      "externalHistoricalSubject": {
        "bindingKind": "external-historical-subject",
        "registryCommit": "48e79bef03baee76488feca9e032775a067a836c",
        "registryPath": "docs/ops/cross-design-artifact-registry-v1-2026-12.md",
        "registryBytesSha256": "fd81ea44a6fae6f4d2850ad057a1789641a7488248ed4b3dd1757216394c6bcb",
        "subjectCandidateRevision": "r13",
        "evaluatedIntegrationCommit": "6795036da295ac9ce44647528850c83102ad590d",
        "rationale": "positive control intentionally validates frozen round-25 subject r13 bytes as an external historical subject; it is not a validation claim over current r14 candidate bytes because embedding a digest of the mutable containing registry would be circular"
      },
      "validArtifact": {
        "schema": "cross-design-artifact-registry-revalidation.v1",
        "revalidationId": "rv-r26-positive-control-frozen-r25-6795036da295",
        "registryCandidateId": "ws03-r5-cross-design-artifact-registry-v1",
        "registryRevision": "r13",
        "lagWindow": {
          "evaluatedCommit": "6795036da295ac9ce44647528850c83102ad590d",
          "pinnedUniverseDigest": "6a884bf647f55aff19fb7d170d31e4624034c2f29a6f6bdd7b96020d96399f00",
          "evaluatedUniverseDigest": "dc9de031c2d6cdde27e1b890e87a8e23dafd8d3114ee818f42d8d938e74f8d81",
          "addedPaths": [
            "docs/reviews/cross-contract-seam-r4-independent-review-2026-12.md",
            "docs/reviews/cross-contract-seam-r5-independent-review-2026-12.md",
            "docs/reviews/cross-contract-seam-r6-independent-review-2026-12.md",
            "docs/reviews/ws03-r21-independent-review-2026-12.md",
            "docs/reviews/ws03-r22-independent-review-2026-12.md",
            "docs/reviews/ws03-r23-independent-review-2026-12.md",
            "docs/reviews/ws03-r24-independent-review-2026-12.md",
            "docs/reviews/ws04-remediation-r16-independent-review-2026-12.md",
            "docs/reviews/ws04-remediation-r17-independent-review-2026-12.md",
            "docs/reviews/ws04-remediation-r18-independent-review-2026-12.md",
            "docs/reviews/ws04-remediation-r19-independent-review-2026-12.md"
          ],
          "addedPathsDigests": {
            "docs/reviews/cross-contract-seam-r4-independent-review-2026-12.md": "073fb19d3627b378ea061ac431a07f7b97389131a54f9df62ab2994e708b9c49",
            "docs/reviews/cross-contract-seam-r5-independent-review-2026-12.md": "75eaef1c1e65cad9dd2720be07353590fa2ab7c34a2d859fc8a2ccef4e19d207",
            "docs/reviews/cross-contract-seam-r6-independent-review-2026-12.md": "d4d8dbc1fb40d52de42f690e31021d660b43eb7158c7e596262f8052a7c408ac",
            "docs/reviews/ws03-r21-independent-review-2026-12.md": "8998cbcd612dc69c5f4a1509c6964d9bbdd8f10085edc7222fa6e25e2566db1e",
            "docs/reviews/ws03-r22-independent-review-2026-12.md": "a7c852ee2f3b799c1f3bf2bbf378158a8efdc9ad2d91bd96ee6d63c63e44aeed",
            "docs/reviews/ws03-r23-independent-review-2026-12.md": "294dc109454fae831633722114ac141adcee815338b3732bff6f16a541e9cdf9",
            "docs/reviews/ws03-r24-independent-review-2026-12.md": "0139ad1280116bd0f8a57e24387c861770e1cb78a94dbf34b3543b3250bb2ffc",
            "docs/reviews/ws04-remediation-r16-independent-review-2026-12.md": "f6d335f7a97ce3dec454fbbd7d1f6d1c8b825b2cc86de418cf16ac00cb030498",
            "docs/reviews/ws04-remediation-r17-independent-review-2026-12.md": "cd2eb15c0082235b6756ff3891c5816dd7ed1ed0668d181ab3f9dc4661b28af0",
            "docs/reviews/ws04-remediation-r18-independent-review-2026-12.md": "9049976d08512c4712a90ea7b54ec90e51bfb1e34ac586ad2f953fe794d1dc0e",
            "docs/reviews/ws04-remediation-r19-independent-review-2026-12.md": "eb315251672975beb760fcd295f1ea43c7876858de34ee9d5e5865a9886af94b"
          }
        },
        "registryContentDigest": "sha256:fd81ea44a6fae6f4d2850ad057a1789641a7488248ed4b3dd1757216394c6bcb",
        "evaluatedIntegrationBranch": "integrate/keeper",
        "evaluatedIntegrationCommit": "6795036da295ac9ce44647528850c83102ad590d",
        "dependencySetDigest": "sha256:730225add1293bcd1c440d4ab3f50b9f5012a3da694a992c62b2c9ddc903af3d",
        "entries": [
          {
            "path": "docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md",
            "pinnedSha256": "fcbf82848218d44f86925f4c7c251e8bc2d908649ec7b957b9bcb284b0b1f4d3",
            "currentSha256": "fcbf82848218d44f86925f4c7c251e8bc2d908649ec7b957b9bcb284b0b1f4d3",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/ops/artifact-cas-retention-contract-2026-12.md",
            "pinnedSha256": "d9ee922fc25e593c06e635879a86e14e6d5c1461d698a2e93ef9ec6981b46884",
            "currentSha256": "d9ee922fc25e593c06e635879a86e14e6d5c1461d698a2e93ef9ec6981b46884",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/ops/copy-forward-engine-design-2026-12.md",
            "pinnedSha256": "70a756589abd5076450e25a117f280a77c46fad9f573f6b91e0e488a5db6d8bf",
            "currentSha256": "70a756589abd5076450e25a117f280a77c46fad9f573f6b91e0e488a5db6d8bf",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/ops/em6-streaming-redesign-2026-12.md",
            "pinnedSha256": "d7c29d3a93cfd3a0b03187865bc939e30812f214f11ac18cb8046478333fd783",
            "currentSha256": "d7c29d3a93cfd3a0b03187865bc939e30812f214f11ac18cb8046478333fd783",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/ops/em7plus-scale-redesign-2026-12.md",
            "pinnedSha256": "1b24309f13a57487bc641f0532aa11874a9b3b5822a3599cdc64aa0f52e80e54",
            "currentSha256": "1b24309f13a57487bc641f0532aa11874a9b3b5822a3599cdc64aa0f52e80e54",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/ops/exact-lineage-migration-design-2026-12.md",
            "pinnedSha256": "992ddb39e80e49cf72c36eceabea6586d784e1851f41b3fc1e15e1fc51980689",
            "currentSha256": "992ddb39e80e49cf72c36eceabea6586d784e1851f41b3fc1e15e1fc51980689",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/ops/federated-reporting-bridge-design-2026-12.md",
            "pinnedSha256": "19dce917f10bc3c27f367de974bd4783c74f7ea7cfe4d92ffc93756424483a7e",
            "currentSha256": "19dce917f10bc3c27f367de974bd4783c74f7ea7cfe4d92ffc93756424483a7e",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/ops/owner-decision-packet-2026-12.md",
            "pinnedSha256": "55c787d9b1ce25a14167355da0fb91998308a3b8ec0816ae4216727b753a5400",
            "currentSha256": "55c787d9b1ce25a14167355da0fb91998308a3b8ec0816ae4216727b753a5400",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/ops/owner-decision-worksheet-2026-12.md",
            "pinnedSha256": "9fbe526336f17b72c4459b1eee991b4b8bb2da400724f5fe59f9e8c4b07e0a03",
            "currentSha256": "9fbe526336f17b72c4459b1eee991b4b8bb2da400724f5fe59f9e8c4b07e0a03",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/ops/owner-execution-playbook.md",
            "pinnedSha256": "6c7a3864ded81da45e74c1d7184dcd846300f4662269abc6f9689da74926568b",
            "currentSha256": "6c7a3864ded81da45e74c1d7184dcd846300f4662269abc6f9689da74926568b",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/ops/partition-closure-registry-executable-spec-2026-12.md",
            "pinnedSha256": "d10ea4f08880f0d9244c944b37a052d9e9dc17be48d77f8acdd14f76df8ddf0e",
            "currentSha256": "d10ea4f08880f0d9244c944b37a052d9e9dc17be48d77f8acdd14f76df8ddf0e",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/ops/pre-migration-program-r2-2026-12.md",
            "pinnedSha256": "837238decd2a3515fd8df15ce3923b8a645b48f85f7c4727dd9b8478bee06fca",
            "currentSha256": "837238decd2a3515fd8df15ce3923b8a645b48f85f7c4727dd9b8478bee06fca",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/ops/production-copy-governance-2026-12.md",
            "pinnedSha256": "9053ec94bc499a502465faab22b3cfef23898de2d26dbd31482fe157543dc956",
            "currentSha256": "9053ec94bc499a502465faab22b3cfef23898de2d26dbd31482fe157543dc956",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/ops/production-copy-owner-checklist-2026-12.md",
            "pinnedSha256": "4b4d63ea019cf06efae030e265b82aa3185521bd3277ad85b989327cf2ea2940",
            "currentSha256": "4b4d63ea019cf06efae030e265b82aa3185521bd3277ad85b989327cf2ea2940",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/ops/signing-trust-custody-runbook-2026-12.md",
            "pinnedSha256": "74202eb89b1fd3d7961d267bb6442160faa37a241e883b738c8866b9c3d294a5",
            "currentSha256": "74202eb89b1fd3d7961d267bb6442160faa37a241e883b738c8866b9c3d294a5",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/ops/ws01-scale-cost-fix-design-2026-12.md",
            "pinnedSha256": "bd04a8e575e2a713077fb9d147b0c592d6b4e476e9ba718ff6f4c6fd35b3d55a",
            "currentSha256": "bd04a8e575e2a713077fb9d147b0c592d6b4e476e9ba718ff6f4c6fd35b3d55a",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/ops/ws04-production-copy-rehearsal-design-2026-12.md",
            "pinnedSha256": "a88d23d8efb649923ce97d0f112ee4e6521740e5e357414fdbbc4e0cdda4d340",
            "currentSha256": "a88d23d8efb649923ce97d0f112ee4e6521740e5e357414fdbbc4e0cdda4d340",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/archive-boundary-amendments-r2-2026-12.md",
            "pinnedSha256": "d548dcf1e7041fc154d564a4fdc6e61967a17fd641d4b8455edd4d8ad6af95bb",
            "currentSha256": "d548dcf1e7041fc154d564a4fdc6e61967a17fd641d4b8455edd4d8ad6af95bb",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/artifact-cas-remediation-r2-independent-review-2026-12.md",
            "pinnedSha256": "bdc93c69c17eeea1a1d3e315c1fafaea53dfd49fae5db1adb971f504fe5272ae",
            "currentSha256": "bdc93c69c17eeea1a1d3e315c1fafaea53dfd49fae5db1adb971f504fe5272ae",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/artifact-cas-retention-r1-2026-12.md",
            "pinnedSha256": "411672df421fcee5a0033b02312045d5b26bd3ced4a8f375c387a3883abea599",
            "currentSha256": "411672df421fcee5a0033b02312045d5b26bd3ced4a8f375c387a3883abea599",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/artifact-cas-round3-independent-review-2026-12.md",
            "pinnedSha256": "4966036d2062eaf92ef7966b76938e7ffb3bf6034f8a71864657bf7fbed0018c",
            "currentSha256": "4966036d2062eaf92ef7966b76938e7ffb3bf6034f8a71864657bf7fbed0018c",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/artifact-cas-round4-independent-review-2026-12.md",
            "pinnedSha256": "575baf559bd27e84f91efe95131b37bd71031ca45e48347a0bdc19b04ff6983f",
            "currentSha256": "575baf559bd27e84f91efe95131b37bd71031ca45e48347a0bdc19b04ff6983f",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/artifact-cas-round5-independent-review-2026-12.md",
            "pinnedSha256": "870ff3a68aa900ce44da4be409c8f2d7f8d6b71acd00753f3828de9b9fe42dbd",
            "currentSha256": "870ff3a68aa900ce44da4be409c8f2d7f8d6b71acd00753f3828de9b9fe42dbd",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/artifact-cas-round6-independent-review-2026-12.md",
            "pinnedSha256": "357bb4802b05c0c660973e1f93c17f172aa753df03581816efec02b12880d956",
            "currentSha256": "357bb4802b05c0c660973e1f93c17f172aa753df03581816efec02b12880d956",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/artifact-cas-round7-independent-review-2026-12.md",
            "pinnedSha256": "caf3222949e603b44fad24646779f2d5f330320be7fbda4b5fb0f400b6930140",
            "currentSha256": "caf3222949e603b44fad24646779f2d5f330320be7fbda4b5fb0f400b6930140",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/artifact-cas-round8-independent-review-2026-12.md",
            "pinnedSha256": "5da2d2d44f198290c4994093b69105d331577b17c43237055802556a15130c28",
            "currentSha256": "5da2d2d44f198290c4994093b69105d331577b17c43237055802556a15130c28",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/artifact-cas-round9-independent-review-2026-12.md",
            "pinnedSha256": "59d7c39a2552b62a1b857f40826c7daede4e53cc2bac2675a0f8f5f0b371030d",
            "currentSha256": "59d7c39a2552b62a1b857f40826c7daede4e53cc2bac2675a0f8f5f0b371030d",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/copy-forward-amendments-r2-2026-12.md",
            "pinnedSha256": "a8894fc863a0b0b51fd79150fd76e65b38b3813707804fbb041f478b26f9308d",
            "currentSha256": "a8894fc863a0b0b51fd79150fd76e65b38b3813707804fbb041f478b26f9308d",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/copy-forward-amendments-r3-2026-12.md",
            "pinnedSha256": "846329d7ee6ff1838d7643abea2316c22fec4722bc424e77be93afbb976cd2bc",
            "currentSha256": "846329d7ee6ff1838d7643abea2316c22fec4722bc424e77be93afbb976cd2bc",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/cross-contract-seam-r1-independent-review-2026-12.md",
            "pinnedSha256": "5bff523d8def774a73877c171c5ca2f292df67a9699c32a32bd119498154ff91",
            "currentSha256": "5bff523d8def774a73877c171c5ca2f292df67a9699c32a32bd119498154ff91",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/cross-contract-seam-r2-independent-review-2026-12.md",
            "pinnedSha256": "6fbee05f917c22bb936c8929c5655d69158a13b2c0093ee306df6080a4a6dc3a",
            "currentSha256": "6fbee05f917c22bb936c8929c5655d69158a13b2c0093ee306df6080a4a6dc3a",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/cross-contract-seam-r3-independent-review-2026-12.md",
            "pinnedSha256": "8a06693fff5d70ad7011b7dc87ab7ab50dcaf92c40d1bfd6bf870e9b252cda6d",
            "currentSha256": "8a06693fff5d70ad7011b7dc87ab7ab50dcaf92c40d1bfd6bf870e9b252cda6d",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/em6-design-amendments-r2-2026-12.md",
            "pinnedSha256": "46562fe1937a78bcdb1ce6e14acf62f2408ff7f74fda6007bff65ca703c012a0",
            "currentSha256": "46562fe1937a78bcdb1ce6e14acf62f2408ff7f74fda6007bff65ca703c012a0",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/em6-design-amendments-r3-2026-12.md",
            "pinnedSha256": "0c36cacef4b9b079fd7a788904a5dd7aa506796bbfb93b314fd520e7103125d2",
            "currentSha256": "0c36cacef4b9b079fd7a788904a5dd7aa506796bbfb93b314fd520e7103125d2",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/em7plus-scale-contract-r1-2026-12.md",
            "pinnedSha256": "770615893c2398ab833e3847868ae20c6f59e48e6886d74a0fb3a5579fceff5f",
            "currentSha256": "770615893c2398ab833e3847868ae20c6f59e48e6886d74a0fb3a5579fceff5f",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/exact-lineage-contract-r1-2026-12.md",
            "pinnedSha256": "5e9d18c556209137f32975ad953033a2492176c17f0c0bc97cd42bfd25d38a6f",
            "currentSha256": "5e9d18c556209137f32975ad953033a2492176c17f0c0bc97cd42bfd25d38a6f",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/federated-bridge-amendments-r2-2026-12.md",
            "pinnedSha256": "d4e4ebd7a424a8aeedae8955d033b43c81d4eca092229891439a49979e131f62",
            "currentSha256": "d4e4ebd7a424a8aeedae8955d033b43c81d4eca092229891439a49979e131f62",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/federated-bridge-amendments-r3-2026-12.md",
            "pinnedSha256": "711c836f9e2fcfabe9fea333fca78afaf997662a234da9e16d32329a6b87eae5",
            "currentSha256": "711c836f9e2fcfabe9fea333fca78afaf997662a234da9e16d32329a6b87eae5",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/migration-test-contract-coverage-2026-12.md",
            "pinnedSha256": "fd551dd592bda55b1986b993166ab8a53b364c2dd7ba4af846032ee9c428a081",
            "currentSha256": "fd551dd592bda55b1986b993166ab8a53b364c2dd7ba4af846032ee9c428a081",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/owner-decision-worksheet-r1-2026-12.md",
            "pinnedSha256": "f200772163a1650096f2ef8c0a02f1188949868f4966911c467b41ec5ecf0ccc",
            "currentSha256": "f200772163a1650096f2ef8c0a02f1188949868f4966911c467b41ec5ecf0ccc",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/owner-packet-evidence-update-2026-12.md",
            "pinnedSha256": "431764a1f9c83ef0c82bbb2c3fca55c397579da9e6f02564f97b2bf0b09df89a",
            "currentSha256": "431764a1f9c83ef0c82bbb2c3fca55c397579da9e6f02564f97b2bf0b09df89a",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/owner-packet-r3-2026-12.md",
            "pinnedSha256": "fe1fc5841c067d60c3558f1dbe5f706f2c330f4ff42feed0cd0d6a0fa5b5d008",
            "currentSha256": "fe1fc5841c067d60c3558f1dbe5f706f2c330f4ff42feed0cd0d6a0fa5b5d008",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/owner-packet-r4-2026-12.md",
            "pinnedSha256": "f1e1ab530e0fba2ece70b9254580bf82c25b5fa2e9a759fd254584df5a4202b2",
            "currentSha256": "f1e1ab530e0fba2ece70b9254580bf82c25b5fa2e9a759fd254584df5a4202b2",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/owner-surface-remediation-r1-independent-review-2026-12.md",
            "pinnedSha256": "4b86169f2d7a0fed7da15fb72f7a24ddf63dc3333da39322ac70ab21a5bffcbe",
            "currentSha256": "4b86169f2d7a0fed7da15fb72f7a24ddf63dc3333da39322ac70ab21a5bffcbe",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/owner-surface-round2-independent-review-2026-12.md",
            "pinnedSha256": "dcd506f3b35cc73d215cec958f0e7d879d5e74d5d0495dbb4f57af356d5f6f7f",
            "currentSha256": "dcd506f3b35cc73d215cec958f0e7d879d5e74d5d0495dbb4f57af356d5f6f7f",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/owner-surface-round3-independent-review-2026-12.md",
            "pinnedSha256": "50b9adcb968e809df77e66c0a8199405d985e7b77fa82fea9e8b9e35a88f0300",
            "currentSha256": "50b9adcb968e809df77e66c0a8199405d985e7b77fa82fea9e8b9e35a88f0300",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/owner-surface-round4-independent-review-2026-12.md",
            "pinnedSha256": "0dc305e80d9dfbb1b82f8e1590baf1d75d72185ecccbc0d3b71c5d79f93c94e7",
            "currentSha256": "0dc305e80d9dfbb1b82f8e1590baf1d75d72185ecccbc0d3b71c5d79f93c94e7",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/partition-registry-spec-r1-2026-12.md",
            "pinnedSha256": "79a1f0888f4ce6389a06805191ba0d2116dc10e366009cf99a3e1c3fdf2ae014",
            "currentSha256": "79a1f0888f4ce6389a06805191ba0d2116dc10e366009cf99a3e1c3fdf2ae014",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/signing-trust-custody-r1-2026-12.md",
            "pinnedSha256": "fd2c1a1a3f4aa93a559a03a6c51381eb6488c806a3fff15f39e7d8592f0f30c8",
            "currentSha256": "fd2c1a1a3f4aa93a559a03a6c51381eb6488c806a3fff15f39e7d8592f0f30c8",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/trust-custody-remediation-r3-independent-review-2026-12.md",
            "pinnedSha256": "733794dc97f3246c1795b4069c49fc73c05cf3b5ab43c8685d02af2626624a02",
            "currentSha256": "733794dc97f3246c1795b4069c49fc73c05cf3b5ab43c8685d02af2626624a02",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/trust-custody-round13-independent-review-2026-12.md",
            "pinnedSha256": "89fe8045c5258ead3beea1474b12af998512e1fb0b6deb4c43dd5929decd6574",
            "currentSha256": "89fe8045c5258ead3beea1474b12af998512e1fb0b6deb4c43dd5929decd6574",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/trust-custody-round14-independent-review-2026-12.md",
            "pinnedSha256": "46881518e84290159d4ee84bbed299a113d5276c4e7146652f0fa84532727fe3",
            "currentSha256": "46881518e84290159d4ee84bbed299a113d5276c4e7146652f0fa84532727fe3",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/trust-custody-round15-independent-review-2026-12.md",
            "pinnedSha256": "9135d8de7c6260dad8ca253039fee6e0061db5e345822b00cb915145f13f0fdd",
            "currentSha256": "9135d8de7c6260dad8ca253039fee6e0061db5e345822b00cb915145f13f0fdd",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/trust-custody-round4-independent-review-2026-12.md",
            "pinnedSha256": "2f8df9b6d8a27e795f2332a8da431684633dc9abef67a878cc480f9e61695d8a",
            "currentSha256": "2f8df9b6d8a27e795f2332a8da431684633dc9abef67a878cc480f9e61695d8a",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws01-streaming-contract-r1-2026-12.md",
            "pinnedSha256": "9e6e96417c3f651e642b037f0f5fa51fec5198a819b181c7999e0d570fc49915",
            "currentSha256": "9e6e96417c3f651e642b037f0f5fa51fec5198a819b181c7999e0d570fc49915",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws01-streaming-round3-independent-review-2026-12.md",
            "pinnedSha256": "be11c815a6a5651f727adc745423ac32581027c3f4c1d731ef0d7c88ecbd26af",
            "currentSha256": "be11c815a6a5651f727adc745423ac32581027c3f4c1d731ef0d7c88ecbd26af",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws01-streaming-round4-independent-review-2026-12.md",
            "pinnedSha256": "c03d63da4a15d67b8dae583ef38a4e7eaae5f1a4f736fa36dd85b928ea389362",
            "currentSha256": "c03d63da4a15d67b8dae583ef38a4e7eaae5f1a4f736fa36dd85b928ea389362",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws03-cross-design-reconciliation-2026-12.md",
            "pinnedSha256": "01e0efcd216083028ffcd9b029e4656b96bc5ab6beba417900ab2a4e226518a4",
            "currentSha256": "01e0efcd216083028ffcd9b029e4656b96bc5ab6beba417900ab2a4e226518a4",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws03-r10-independent-review-2026-12.md",
            "pinnedSha256": "3cdc9542e3ded81e0128f732a0a2ef98d3538dcc2b86706a26399216f59e155e",
            "currentSha256": "3cdc9542e3ded81e0128f732a0a2ef98d3538dcc2b86706a26399216f59e155e",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws03-r11-independent-review-2026-12.md",
            "pinnedSha256": "7a674d30470a2aef434b03fdf96c8cb02116cc183038c1b3157e2eb0f22d1160",
            "currentSha256": "7a674d30470a2aef434b03fdf96c8cb02116cc183038c1b3157e2eb0f22d1160",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws03-r12-independent-review-2026-12.md",
            "pinnedSha256": "1ffa183cb3a08092073c3e48d9a889672c00500f17309850caa7fa3c458223fc",
            "currentSha256": "1ffa183cb3a08092073c3e48d9a889672c00500f17309850caa7fa3c458223fc",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws03-r13-independent-review-2026-12.md",
            "pinnedSha256": "490608840d8a91dad4b79181b9e0ed4bcc5ca0591a9591d47cc4cbb41c6ad770",
            "currentSha256": "490608840d8a91dad4b79181b9e0ed4bcc5ca0591a9591d47cc4cbb41c6ad770",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws03-r14-independent-review-2026-12.md",
            "pinnedSha256": "195172068ecee38fa9775e6b9d9197134f70cb941d6b381a17954811f35eaba4",
            "currentSha256": "195172068ecee38fa9775e6b9d9197134f70cb941d6b381a17954811f35eaba4",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws03-r15-independent-review-2026-12.md",
            "pinnedSha256": "6b1d9d93bce92c4b9db1f2bec6b14155ad285846726722d5a14f5ee686bfd5ec",
            "currentSha256": "6b1d9d93bce92c4b9db1f2bec6b14155ad285846726722d5a14f5ee686bfd5ec",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws03-r16-independent-review-2026-12.md",
            "pinnedSha256": "2f081653b758e2179cdb74d276c0d1e91d97ada4762cbcb9a51be20704ebf7c2",
            "currentSha256": "2f081653b758e2179cdb74d276c0d1e91d97ada4762cbcb9a51be20704ebf7c2",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws03-r17-independent-review-2026-12.md",
            "pinnedSha256": "7163e125af413ee63c1148fcfcc167d1b8bd1fbb83446539776d40042915470c",
            "currentSha256": "7163e125af413ee63c1148fcfcc167d1b8bd1fbb83446539776d40042915470c",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws03-r18-independent-review-2026-12.md",
            "pinnedSha256": "4e45fb449ec972b70014779dc7b657a104a115cbf2beac1ecedf3145b1c15cb9",
            "currentSha256": "4e45fb449ec972b70014779dc7b657a104a115cbf2beac1ecedf3145b1c15cb9",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws03-r19-independent-review-2026-12.md",
            "pinnedSha256": "8899cd7ada48a08a91121154c6684272c74b34a18a2e47b4a49de046ffddf028",
            "currentSha256": "8899cd7ada48a08a91121154c6684272c74b34a18a2e47b4a49de046ffddf028",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws03-r20-independent-review-2026-12.md",
            "pinnedSha256": "12d74e89963e97329eabb0267ca2291f0ee5e4e01f58d15eecfa267a1978c646",
            "currentSha256": "12d74e89963e97329eabb0267ca2291f0ee5e4e01f58d15eecfa267a1978c646",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws03-r4-independent-review-2026-12.md",
            "pinnedSha256": "0ef71d3826f0596b24ff36fb7d02b73eb05c4964d4bb2566bdef6b75d95cdf52",
            "currentSha256": "0ef71d3826f0596b24ff36fb7d02b73eb05c4964d4bb2566bdef6b75d95cdf52",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws03-r5-independent-review-2026-12.md",
            "pinnedSha256": "f762c29add20905cf2bb2283406e088361be92f2dd706ce06361f371cf989bda",
            "currentSha256": "f762c29add20905cf2bb2283406e088361be92f2dd706ce06361f371cf989bda",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws03-r6-independent-review-2026-12.md",
            "pinnedSha256": "d8b0da8fbf0dfc1d3665d57fa4f54f6c2119b6cf4e2c5cdc83295395f9626491",
            "currentSha256": "d8b0da8fbf0dfc1d3665d57fa4f54f6c2119b6cf4e2c5cdc83295395f9626491",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws03-r9-independent-review-2026-12.md",
            "pinnedSha256": "570d55fcd9c65b57f60426f794ab2b01675cbf08a0048c1200d1fcf9817248f8",
            "currentSha256": "570d55fcd9c65b57f60426f794ab2b01675cbf08a0048c1200d1fcf9817248f8",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws03-reconciliation-adversarial-2026-12.md",
            "pinnedSha256": "a41bdaacc50bd6d06029531fb5f2b26401bfe6a933b3a8ede5e0964c0a73b547",
            "currentSha256": "a41bdaacc50bd6d06029531fb5f2b26401bfe6a933b3a8ede5e0964c0a73b547",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws04-rehearsal-contract-r1-2026-12.md",
            "pinnedSha256": "75f7b338bb40458398efbf54210b5e98a8a1c4b1fbc01dc2d327b450b3d7758d",
            "currentSha256": "75f7b338bb40458398efbf54210b5e98a8a1c4b1fbc01dc2d327b450b3d7758d",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws04-remediation-r10-independent-review-2026-12.md",
            "pinnedSha256": "ef0131404b47fa62f86a9d632c9ef8ff2b82ee3f7d2c4147d5032b78202bb9ed",
            "currentSha256": "ef0131404b47fa62f86a9d632c9ef8ff2b82ee3f7d2c4147d5032b78202bb9ed",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws04-remediation-r11-independent-review-2026-12.md",
            "pinnedSha256": "65b9f1f02b014791fda9bead9d091c85762a2577d7d2736315b67eb39174946c",
            "currentSha256": "65b9f1f02b014791fda9bead9d091c85762a2577d7d2736315b67eb39174946c",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws04-remediation-r12-independent-review-2026-12.md",
            "pinnedSha256": "3142e367cc33c1998f60f6002b3b73601e9ab009c3adf2748905a152e9434fe3",
            "currentSha256": "3142e367cc33c1998f60f6002b3b73601e9ab009c3adf2748905a152e9434fe3",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws04-remediation-r13-independent-review-2026-12.md",
            "pinnedSha256": "971c00481135156a971298d5ec2b386e183d8897d0779491ff48230de869ad0f",
            "currentSha256": "971c00481135156a971298d5ec2b386e183d8897d0779491ff48230de869ad0f",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws04-remediation-r14-independent-review-2026-12.md",
            "pinnedSha256": "a57b2e87ed0809d1a47c58d7ff0adfbb40d3d31bc1547248fce67d71fb818d06",
            "currentSha256": "a57b2e87ed0809d1a47c58d7ff0adfbb40d3d31bc1547248fce67d71fb818d06",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws04-remediation-r15-independent-review-2026-12.md",
            "pinnedSha256": "89e710b8088f3ec5087dc982284e6d1e62403b9b09a4ecd30383f7b3abed165e",
            "currentSha256": "89e710b8088f3ec5087dc982284e6d1e62403b9b09a4ecd30383f7b3abed165e",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws04-remediation-r2-independent-review-2026-12.md",
            "pinnedSha256": "ecf90badd6f9fb54ad1347746d7aa9c05486e3a54bed579318ee131515e75bf1",
            "currentSha256": "ecf90badd6f9fb54ad1347746d7aa9c05486e3a54bed579318ee131515e75bf1",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws04-remediation-r3-independent-review-2026-12.md",
            "pinnedSha256": "8b415ef6e5aa9740f5dd88dde8e071cad273b0623c5e775cfbcacd0103ef76c3",
            "currentSha256": "8b415ef6e5aa9740f5dd88dde8e071cad273b0623c5e775cfbcacd0103ef76c3",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws04-remediation-r4-independent-review-2026-12.md",
            "pinnedSha256": "e26cc01add09fbc86f43a85cb9a858afcac1be10dc7aaef1af25b6fbfbbae82c",
            "currentSha256": "e26cc01add09fbc86f43a85cb9a858afcac1be10dc7aaef1af25b6fbfbbae82c",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws04-remediation-r5-independent-review-2026-12.md",
            "pinnedSha256": "fb3a368b2c2e923d0575413a04e520e7280ddd663ded7a03f63b495929fa7b2e",
            "currentSha256": "fb3a368b2c2e923d0575413a04e520e7280ddd663ded7a03f63b495929fa7b2e",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws04-remediation-r6-independent-review-2026-12.md",
            "pinnedSha256": "b411142fff8b062f89640075ab0e7acaca34eefb57eb8d5f512b3484957a9907",
            "currentSha256": "b411142fff8b062f89640075ab0e7acaca34eefb57eb8d5f512b3484957a9907",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws04-remediation-r7-independent-review-2026-12.md",
            "pinnedSha256": "76c5738832b9fe7156c4195aaaa020ed7182f071dc2642b1e3cd7bdc6fb5dd8b",
            "currentSha256": "76c5738832b9fe7156c4195aaaa020ed7182f071dc2642b1e3cd7bdc6fb5dd8b",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws04-remediation-r8-independent-review-2026-12.md",
            "pinnedSha256": "67d9f1bbba8a819e6971418d6f31fe7cf11d840e096f48cc65256b7b90178bfa",
            "currentSha256": "67d9f1bbba8a819e6971418d6f31fe7cf11d840e096f48cc65256b7b90178bfa",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "docs/reviews/ws04-remediation-r9-independent-review-2026-12.md",
            "pinnedSha256": "7e88e7675ba49280deac9c196955f72791dddaa95e6741b5c65e31ebd9dbcfba",
            "currentSha256": "7e88e7675ba49280deac9c196955f72791dddaa95e6741b5c65e31ebd9dbcfba",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "lane-prompts/post-migration/18-em6-streaming-fix.md",
            "pinnedSha256": "449a8cc7ab8a28367a582d2a6e68eacb55ab4078dea8a436125688f349a628ba",
            "currentSha256": "449a8cc7ab8a28367a582d2a6e68eacb55ab4078dea8a436125688f349a628ba",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "lane-prompts/post-migration/19-cutoff-security-implementation.md",
            "pinnedSha256": "70449b433e182e69615ece7e83a3901a7ee164d6405330fefd1b02f41fb7ecb7",
            "currentSha256": "70449b433e182e69615ece7e83a3901a7ee164d6405330fefd1b02f41fb7ecb7",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "lane-prompts/post-migration/19-federated-reporting-bridge.md",
            "pinnedSha256": "5cd150c2c9e55a6cba73077b39d9def70206af1031f408b1a190f245180fac75",
            "currentSha256": "5cd150c2c9e55a6cba73077b39d9def70206af1031f408b1a190f245180fac75",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "lane-prompts/post-migration/20-archive-boundary-baseline.md",
            "pinnedSha256": "529447bc49f917acb8f5fd6ebbec28f152cf2918c5894db3a6e403dcaeec7bda",
            "currentSha256": "529447bc49f917acb8f5fd6ebbec28f152cf2918c5894db3a6e403dcaeec7bda",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "lane-prompts/post-migration/21-copy-forward-engine.md",
            "pinnedSha256": "171539c8c9437bf225283ff8bb677ce483bf7fe175aa2683e4f49c34aafe27d7",
            "currentSha256": "171539c8c9437bf225283ff8bb677ce483bf7fe175aa2683e4f49c34aafe27d7",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "lane-prompts/post-migration/22-production-copy-rehearsal.md",
            "pinnedSha256": "4a6bbf10b1febe2a4f54e0250e8fa527ea2b6b6916a5d6c1d538292160964d9d",
            "currentSha256": "4a6bbf10b1febe2a4f54e0250e8fa527ea2b6b6916a5d6c1d538292160964d9d",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "lane-prompts/post-migration/23-em7plus-scale-redesign.md",
            "pinnedSha256": "f8bf590f85fa4e2379d0e62ce5304b7df6d0b684d05922a64d3cf745893708bb",
            "currentSha256": "f8bf590f85fa4e2379d0e62ce5304b7df6d0b684d05922a64d3cf745893708bb",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "lane-prompts/post-migration/24-exact-lineage-migration.md",
            "pinnedSha256": "b82c3536af31316c4b1382d97ce7f2fac0516a090f5f779a85ffdb857ef25ecd",
            "currentSha256": "b82c3536af31316c4b1382d97ce7f2fac0516a090f5f779a85ffdb857ef25ecd",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "lane-prompts/post-migration/25-signing-trust-custody.md",
            "pinnedSha256": "7563d9b50bca68e84d0dca9b470883a7acdc72cb21f35e92f59742a65d876d6b",
            "currentSha256": "7563d9b50bca68e84d0dca9b470883a7acdc72cb21f35e92f59742a65d876d6b",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "lane-prompts/post-migration/26-artifact-cas-retention.md",
            "pinnedSha256": "c69439f77f49163cdb6c670f354ce2106df3119b5c09545f56418a8fb161b95f",
            "currentSha256": "c69439f77f49163cdb6c670f354ce2106df3119b5c09545f56418a8fb161b95f",
            "status": "unchanged",
            "classification": "not-required"
          },
          {
            "path": "lane-prompts/post-migration/27-partition-registry-spec.md",
            "pinnedSha256": "3ef0239cf72fb72d0b9b5dcd3ea1e4d2e1ae3406474bb0e990a5f28b7e76d313",
            "currentSha256": "3ef0239cf72fb72d0b9b5dcd3ea1e4d2e1ae3406474bb0e990a5f28b7e76d313",
            "status": "unchanged",
            "classification": "not-required"
          }
        ],
        "addedPaths": [
          {
            "path": "docs/reviews/cross-contract-seam-r4-independent-review-2026-12.md",
            "currentSha256": "073fb19d3627b378ea061ac431a07f7b97389131a54f9df62ab2994e708b9c49",
            "note": "post-pin-addition-disclosure"
          },
          {
            "path": "docs/reviews/cross-contract-seam-r5-independent-review-2026-12.md",
            "currentSha256": "75eaef1c1e65cad9dd2720be07353590fa2ab7c34a2d859fc8a2ccef4e19d207",
            "note": "post-pin-addition-disclosure"
          },
          {
            "path": "docs/reviews/cross-contract-seam-r6-independent-review-2026-12.md",
            "currentSha256": "d4d8dbc1fb40d52de42f690e31021d660b43eb7158c7e596262f8052a7c408ac",
            "note": "post-pin-addition-disclosure"
          },
          {
            "path": "docs/reviews/ws03-r21-independent-review-2026-12.md",
            "currentSha256": "8998cbcd612dc69c5f4a1509c6964d9bbdd8f10085edc7222fa6e25e2566db1e",
            "note": "post-pin-addition-disclosure"
          },
          {
            "path": "docs/reviews/ws03-r22-independent-review-2026-12.md",
            "currentSha256": "a7c852ee2f3b799c1f3bf2bbf378158a8efdc9ad2d91bd96ee6d63c63e44aeed",
            "note": "post-pin-addition-disclosure"
          },
          {
            "path": "docs/reviews/ws03-r23-independent-review-2026-12.md",
            "currentSha256": "294dc109454fae831633722114ac141adcee815338b3732bff6f16a541e9cdf9",
            "note": "post-pin-addition-disclosure"
          },
          {
            "path": "docs/reviews/ws03-r24-independent-review-2026-12.md",
            "currentSha256": "0139ad1280116bd0f8a57e24387c861770e1cb78a94dbf34b3543b3250bb2ffc",
            "note": "post-pin-addition-disclosure"
          },
          {
            "path": "docs/reviews/ws04-remediation-r16-independent-review-2026-12.md",
            "currentSha256": "f6d335f7a97ce3dec454fbbd7d1f6d1c8b825b2cc86de418cf16ac00cb030498",
            "note": "post-pin-addition-disclosure"
          },
          {
            "path": "docs/reviews/ws04-remediation-r17-independent-review-2026-12.md",
            "currentSha256": "cd2eb15c0082235b6756ff3891c5816dd7ed1ed0668d181ab3f9dc4661b28af0",
            "note": "post-pin-addition-disclosure"
          },
          {
            "path": "docs/reviews/ws04-remediation-r18-independent-review-2026-12.md",
            "currentSha256": "9049976d08512c4712a90ea7b54ec90e51bfb1e34ac586ad2f953fe794d1dc0e",
            "note": "post-pin-addition-disclosure"
          },
          {
            "path": "docs/reviews/ws04-remediation-r19-independent-review-2026-12.md",
            "currentSha256": "eb315251672975beb760fcd295f1ea43c7876858de34ee9d5e5865a9886af94b",
            "note": "post-pin-addition-disclosure"
          }
        ],
        "familyEffects": {
          "pre-existing-r4-cross-design-rows": {
            "effect": "unchanged",
            "evidenceEntryPaths": [],
            "note": "all pinned dependency entries byte-unchanged at evaluatedCommit"
          },
          "xg22-exact-federation": {
            "effect": "unchanged",
            "evidenceEntryPaths": [],
            "note": "all pinned dependency entries byte-unchanged at evaluatedCommit"
          },
          "ws01-owner-correction-wire": {
            "effect": "unchanged",
            "evidenceEntryPaths": [],
            "note": "all pinned dependency entries byte-unchanged at evaluatedCommit"
          },
          "xg25-signing-trust-custody": {
            "effect": "unchanged",
            "evidenceEntryPaths": [],
            "note": "all pinned dependency entries byte-unchanged at evaluatedCommit"
          },
          "ws04-rehearsal-exact-artifacts": {
            "effect": "unchanged",
            "evidenceEntryPaths": [],
            "note": "all pinned dependency entries byte-unchanged at evaluatedCommit"
          },
          "artifact-cas-retention": {
            "effect": "unchanged",
            "evidenceEntryPaths": [],
            "note": "all pinned dependency entries byte-unchanged at evaluatedCommit"
          },
          "owner-packet-machine-artifacts": {
            "effect": "unchanged",
            "evidenceEntryPaths": [],
            "note": "all pinned dependency entries byte-unchanged at evaluatedCommit"
          },
          "em7plus-proposal-formats": {
            "effect": "unchanged",
            "evidenceEntryPaths": [],
            "note": "all pinned dependency entries byte-unchanged at evaluatedCommit"
          },
          "partition-generated-registry-tablebindings": {
            "effect": "unchanged",
            "evidenceEntryPaths": [],
            "note": "all pinned dependency entries byte-unchanged at evaluatedCommit"
          },
          "independent-negative-drill-report": {
            "effect": "unchanged",
            "evidenceEntryPaths": [],
            "note": "all pinned dependency entries byte-unchanged at evaluatedCommit"
          }
        },
        "decision": {
          "kind": "owner-ratified",
          "decisionUtcMicros": "1797700800000000"
        },
        "ownerDecisionRefs": [
          {
            "artifactSchema": "owner-decision.v1",
            "contentId": "sha256:854b3d68ca4a30a4b2345351f29223cdb3059d26307a27156161b0905b8c23c7",
            "role": "owner-ratification"
          }
        ],
        "createdUtcMicros": "1797700800000000",
        "witnessRefs": [
          {
            "witnessId": "owner-witness-positive",
            "witnessKind": "owner",
            "evidenceRef": "sha256:766855db1f68fca29c458cfdf8fb502f52111c503d6e9ffe1b950f94c84d2be6"
          }
        ]
      },
      "verification": "round-28 executable verification: validArtifact adalah owner-ratified positive control; ownerDecisionRefs[0].contentId dan witnessRefs[0].evidenceRef wajib resolve melalui revalidationRootSchemaExtension.referenceResolutionDomain dengan digest recomputation exact. Canonical verify-registry mengeksekusi root schema, entries/digest closure, familyEffects, decision/witness shape plus reference-resolution oracle, completeness/state-manifest consistency, lagWindow, dan root addedPaths mirror. Control subject tetap frozen round-25 registry bytes sha256:fd81ea44a6fae6f4d2850ad057a1789641a7488248ed4b3dd1757216394c6bcb sebagai external historical subject r13 yang di-bind machine-explicit oleh externalHistoricalSubject; ia bukan validation claim atas current r14 candidate bytes karena artifact embedded tidak dapat byte-bind containing mutable registry tanpa self-reference."
    },
    "referenceResolutionDomain": {
      "schema": "cross-design-artifact-reference-resolution-inventory.v1",
      "resolutionDomainId": "ws03-r28-positive-control-fixture-resolution",
      "resolutionRule": "declared-inline-artifact-inventory: exactly artifacts[] entries are resolvable; bytesHex is lowercase hexadecimal exact artifact bytes; consumer decodes bytesHex, recomputes sha256, and byte-compares declared contentId; no git objects, filesystem paths, network locators, ambient files, or undeclared bytes are in domain",
      "artifacts": [
        {
          "artifactSchema": "owner-decision.v1",
          "role": "owner-ratification",
          "contentId": "sha256:854b3d68ca4a30a4b2345351f29223cdb3059d26307a27156161b0905b8c23c7",
          "bytesHex": "7b226172746966616374536368656d61223a226f776e65722d6465636973696f6e2e7631222c226465636973696f6e223a227261746966696564222c226465636973696f6e5574634d6963726f73223a2231373937373030383030303030303030222c2265766964656e6365436c617373223a22636f6e74726163742d66697874757265222c22726576616c69646174696f6e4964223a2252562d5231332d46524f5a454e2d504f534954495645222c22726f6c65223a226f776e65722d726174696669636174696f6e222c227375626a6563745265676973747279446967657374223a227368613235363a66643831656134346136666165366634643238353061643035376131373839363431613734383832343865643462336464313735373231363339346336626362227d"
        },
        {
          "artifactSchema": "owner-witness-evidence.v1",
          "role": "witness-evidence",
          "contentId": "sha256:766855db1f68fca29c458cfdf8fb502f52111c503d6e9ffe1b950f94c84d2be6",
          "bytesHex": "7b226172746966616374536368656d61223a226f776e65722d7769746e6573732d65766964656e63652e7631222c2265766964656e6365436c617373223a22636f6e74726163742d66697874757265222c2273746174656d656e74223a22706f7369746976652d636f6e74726f6c206f776e6572207769746e6573732065766964656e636520666f72206465636973696f6e207265666572656e6365207265736f6c7574696f6e222c227375626a6563744465636973696f6e436f6e74656e744964223a227368613235363a38353462336436386361346133306134623233343533353166323932323363646233303539643236333037613237313536313631623039303562386332336337222c227769746e6573734964223a226f776e65722d7769746e6573732d706f736974697665222c227769746e6573734b696e64223a226f776e6572222c227769746e65737365645574634d6963726f73223a2231373937373030383030303030303031227d"
        }
      ]
    },
    "truthTable2x2": {
      "root-absent + lagWindow-absent": "INVALID — missing required root field addedPaths dan missing required root field lagWindow",
      "root-absent + lagWindow-present": "INVALID — missing required root field addedPaths",
      "root-present + lagWindow-absent": "INVALID — missing required root field lagWindow",
      "root-present + lagWindow-present": "VALID — satu-satunya kombinasi valid, hanya bila root addedPaths byte-bound mirror lagWindow.addedPaths; mismatch invalid schema-violation: root-addedPaths-binding-mismatch",
      "exactlyOneValidCombination": "root-present + lagWindow-present",
      "exactlyOneAuthority": "authority-ref: revalidationRootSchemaExtension.truthTable2x2 adalah satu-satunya authority untuk kombinasi root addedPaths/lagWindow; semua statement lain non-authoritative provenance"
    },
    "rootLagWindowGoldenVectors": {
      "vectorVersion": "root-lagwindow-golden-vectors.v1",
      "positiveVector": "revalidationRootSchemaExtension.positiveControlLiteral.validArtifact",
      "exactlyOneValidCombination": "root-present + lagWindow-present",
      "negativeMutationVectors": [
        {
          "id": "RL-N1-root-absent",
          "jsonPatch": [
            {
              "op": "remove",
              "path": "/addedPaths"
            }
          ],
          "expectedFailure": "missing required root field addedPaths"
        },
        {
          "id": "RL-N2-lagWindow-absent",
          "jsonPatch": [
            {
              "op": "remove",
              "path": "/lagWindow"
            }
          ],
          "expectedFailure": "missing required root field lagWindow"
        },
        {
          "id": "RL-N3-root-unbound",
          "jsonPatch": [
            {
              "op": "remove",
              "path": "/addedPaths/0"
            }
          ],
          "expectedFailure": "schema-violation: root-addedPaths-binding-mismatch"
        },
        {
          "id": "RL-N4-lagWindow-omission",
          "jsonPatch": [
            {
              "op": "remove",
              "path": "/lagWindow/addedPaths/0"
            }
          ],
          "expectedFailure": "lag-window-violation: undisclosed-post-pin-addition: docs/reviews/cross-contract-seam-r4-independent-review-2026-12.md"
        }
      ]
    }
  },
  "machineCoverageProof": {
    "grammarVersion": "v5.1",
    "computedAtPin": "90a2655bce40fae149d72fc0edbe5b25431988cc",
    "universeCount": 51,
    "formAOnly": 43,
    "formBOnly": 5,
    "bothForms": 3,
    "neitherForm": 0,
    "unknownAfterV51": 0,
    "executorReference": "embedded executor v5.5 sha256:c37f07ea7ab6657504b3cbddeaf559651cbfff903939892f8c9ef7db079ee1ed (41658 bytes/710 lines LF-count-exact)",
    "honestyNote": "counts machine-recomputed under literal v5.1 grammar pada pin declared — tidak ada klaim atas execution yang tidak dilakukan"
  },
  "pinSequencingProcedure": "pin-sequencing.v2 PIN-FREEZE doctrine exact (jalan (a) dipilih round-21 menggantikan regenerasi-total jalan (b) yang terbukti error-prone manual): (1) declared pin P beku — SEMUA machine facts dalam satu currency block WAJIB computed at P yang sama byte-exact; mixed-pin adalah violation `pin-coherence-violation: mixed-pin-facts`. (2) pin advance adalah keputusan deliberat infrequent, bukan chasing otomatis — advance hanya saat lane memilih, dengan regenerasi total dalam satu pass. (3) antara advances: post-pin additions di keeper adalah EXPECTED LAG — disclosure wajib dalam postPinAdditionsDisclosure machine field: set-difference(universe at evaluation, universe at P) byte-exact sorted; absence disclosure saat additions ada = invalidating `pin-sequencing-violation: undisclosed-post-pin-additions`. (4) final gate pre-commit: re-read tip; bila bergerak JANGAN regenerate — update HANYA postPinAdditionsDisclosure + observationAt; facts tetap at-P coherent. (5) step-9 wajib PASS pada declared pin P persis.",
  "closureProof": {
    "computedAtPin": "90a2655bce40fae149d72fc0edbe5b25431988cc",
    "declaredPin": "90a2655bce40fae149d72fc0edbe5b25431988cc",
    "steps": {
      "9a-enumerate": true,
      "9b-digest-recompute": true,
      "9c-no-omission": true,
      "9d-no-extraneous": true,
      "9e-unique": true,
      "9f-zero-uncovered-no-lane": true,
      "10-consistency": true,
      "digest-all": true
    },
    "allPass": true,
    "executorReference": "embedded executor v5.5 sha256:c37f07ea7ab6657504b3cbddeaf559651cbfff903939892f8c9ef7db079ee1ed (41658 bytes/710 lines LF-count-exact)",
    "pinCoherence": "SEMUA facts computed at declaredPin byte-exact — pin-sequencing.v2"
  },
  "extractionProbesProof": {
    "grammarVersion": "v5.1",
    "computedAtPin": "90a2655bce40fae149d72fc0edbe5b25431988cc",
    "executorReference": "embedded executor v5.5 sha256:c37f07ea7ab6657504b3cbddeaf559651cbfff903939892f8c9ef7db079ee1ed",
    "probes": {
      "bare-mention-fp": {
        "expected": "UNKNOWN",
        "got": "UNKNOWN",
        "pass": true,
        "inputBytesSha256": "b838a24ddab5350a92c6fd13a0a412541aa570aecb8c6598471d4ba744b01f7e"
      },
      "historical-mention": {
        "expected": "READY-INTEGRATE",
        "got": "READY-INTEGRATE",
        "pass": true,
        "inputBytesSha256": "9315e58c8349eb2d84a227aa89ba754a524f265a400156f85c4c48ecb495d3ad"
      },
      "whole-line-punct-in-bold": {
        "expected": "NEEDS-CHANGES",
        "got": "NEEDS-CHANGES",
        "pass": true,
        "inputBytesSha256": "280e579c0f4be0e8075f0e6569ac6d4548699b28728a4c82d717efa32a151626"
      },
      "unbalanced-bold": {
        "expected": "NEEDS-CHANGES",
        "got": "NEEDS-CHANGES",
        "pass": true,
        "inputBytesSha256": "12780bd866e9f5fae998113856014f331a20d521fb1bdf754d4b96c7280307ee"
      },
      "hidden-extraction-window": {
        "expected": "UNKNOWN",
        "got": "UNKNOWN",
        "pass": true,
        "inputBytesSha256": "0f1cad98bb366c9d592b80af5f9c7ac0e4f3eb8efdc8dc33ce88e511e1c516b1"
      },
      "backtick-mention": {
        "expected": "NEEDS-CHANGES",
        "got": "NEEDS-CHANGES",
        "pass": true,
        "inputBytesSha256": "75473e35345c8ebf3cea9ab19b0cb9ba51510fbd40a6cc77db51d6541e77e57c"
      },
      "verdict-label": {
        "expected": "READY-INTEGRATE",
        "got": "READY-INTEGRATE",
        "pass": true,
        "inputBytesSha256": "eb8a60e4ac8eb3d68d7b1237fd1e184fc414c3615b410cda6271304daa22690e"
      },
      "verdict-label-historical": {
        "expected": "READY-INTEGRATE",
        "got": "READY-INTEGRATE",
        "pass": true,
        "inputBytesSha256": "5bd0b22389373c61c7e8d198cc63737802c3300bb4170fbaf2b1fa8c14364cb1"
      },
      "negated-whole-line": {
        "expected": "UNKNOWN",
        "got": "UNKNOWN",
        "pass": true,
        "inputBytesSha256": "cd0158d7a3595c7382d5abb2002f5a4826966b42843769850f14c24b9d260667"
      },
      "tie-conservative": {
        "expected": "NEEDS-CHANGES",
        "got": "NEEDS-CHANGES",
        "pass": true,
        "inputBytesSha256": "791c6f01451de29fd19fac5790e752bac9a70bbf825a53ec6fb2a1ef420ca35f"
      },
      "lowercase": {
        "expected": "UNKNOWN",
        "got": "UNKNOWN",
        "pass": true,
        "inputBytesSha256": "e7a626f3d363627e752dad9456ebeddb4587869dbd243aa6f90357b0b739634a"
      },
      "form-b": {
        "expected": "NEEDS-CHANGES",
        "got": "NEEDS-CHANGES",
        "pass": true,
        "inputBytesSha256": "0266207259cfa8e23c2dc399a5f1b981db36a8d808e724d32d567a7a60268e60"
      }
    },
    "probeCount": 12,
    "allPass": true,
    "executorImplementationVersion": "v5.5"
  },
  "companionPropagationRule": "exact per-section: (1) title convention adalah current-revision-only — companion title memakai revision current byte-exact dan tidak append historical round chain; (2) revision-history ledger lines TIDAK ditulis ulang — propagation hanya append addendum baru dengan heading `## Addendum propagation R<round>`; (3) blind substitution atas historical references DILARANG — koreksi false history machine-explicit documented; (4) companion tidak mengklaim koreksi independent atas substansi revision baru",
  "postPinAdditionsDisclosure": {
    "evaluatedAt": "6795036da295ac9ce44647528850c83102ad590d",
    "declaredPin": "90a2655bce40fae149d72fc0edbe5b25431988cc",
    "addedPaths": [
      "docs/reviews/cross-contract-seam-r4-independent-review-2026-12.md",
      "docs/reviews/cross-contract-seam-r4-independent-review-2026-12.md",
      "docs/reviews/cross-contract-seam-r5-independent-review-2026-12.md",
      "docs/reviews/cross-contract-seam-r6-independent-review-2026-12.md",
      "docs/reviews/ws03-r21-independent-review-2026-12.md",
      "docs/reviews/ws03-r22-independent-review-2026-12.md",
      "docs/reviews/ws03-r23-independent-review-2026-12.md",
      "docs/reviews/ws03-r24-independent-review-2026-12.md",
      "docs/reviews/ws04-remediation-r16-independent-review-2026-12.md",
      "docs/reviews/ws04-remediation-r17-independent-review-2026-12.md",
      "docs/reviews/ws04-remediation-r18-independent-review-2026-12.md",
      "docs/reviews/ws04-remediation-r19-independent-review-2026-12.md"
    ],
    "nonEmptySemantics": "disclosure non-empty: byte-equal set-difference eval-vs-pin — EXPECTED LAG machine-checkable oleh verify-registry mode executor embedded",
    "semantics": "EXPECTED LAG bukan defect"
  },
  "manualVsMachineStatement": "exact: MACHINE-VERIFIED dari committed evidence — extraction verdicts (executor extract/verify), universe enumeration digest, probe suite, withdrawal scan strings. MANUAL — full regeneration authoring (evidence entries/blob digests/closure authoring dilakukan generator lane manual per pin advance deliberat), companion propagation editing. Tidak ada klaim machine atas bagian manual.",
  "committedTranscript": {
    "note": "transcript lengkap round-28 committed di docs/ops/ws03-r26-verify-registry-transcript.json; command/exit/raw stdout/stderr exact ada di artifact itu, dengan explicit LF byte output dan per-stream byte count/sha256 — bukan prose summary dan bukan semantic normalization. Replay byte-exact wajib mematerialisasi fixture markdown dari git object bytes atau LF-preserving extraction; checkout Windows core.autocrlf=true yang mengubah LF menjadi CRLF bukan input transcript sah.",
    "commands": [
      "python docs/ops/ws03-r26-canonical-executor.py selftest",
      "python docs/ops/ws03-r26-canonical-executor.py verify 90a2655bce40fae149d72fc0edbe5b25431988cc",
      "python docs/ops/ws03-r26-canonical-executor.py extract 90a2655bce40fae149d72fc0edbe5b25431988cc",
      "python docs/ops/ws03-r26-canonical-executor.py verify-registry 6795036da295ac9ce44647528850c83102ad590d docs/ops/ws03-r26-verify-registry-fixtures/positive-frozen.md"
    ],
    "executorSha256": "c37f07ea7ab6657504b3cbddeaf559651cbfff903939892f8c9ef7db079ee1ed",
    "executorImplementationVersion": "v5.5",
    "transcriptArtifact": "docs/ops/ws03-r26-verify-registry-transcript.json",
    "fixtureDirectory": "docs/ops/ws03-r26-verify-registry-fixtures/"
  }
}
```

Rule normative: consumer implementation tidak boleh hanya membaca heading dokumen atau membandingkan commit pin. Ia wajib memparse block ini atau machine-generated descendant yang diratifikasi, memverifikasi seluruh dependency set, memverifikasi `cross-design-artifact-registry-revalidation.v1` yang required sebelum authority use, lalu mengevaluasi trigger enum persis. Metadata-only movement hanya berarti digest seluruh dependency tetap byte-identical dan tidak ada family-effect semantic yang dideklarasikan. Setiap byte digest berubah, path hilang/rename, atau deklarasi semantic movement valid adalah semantic movement. Bila classifier tidak dapat memutuskan hanya dari bukti machine-readable, movement diperlakukan semantic dan fail-closed.

Manifest ini sengaja **tidak** mengklaim complete program semantic inventory. Ia adalah inventory dependency yang dipakai rows identity registry ini. Scope claim itu adalah pembatasan explicit, bukan loophole: family yang berada pada `conditional-deferred-upstream-moving` atau `deferred-out-of-scope` tidak boleh dipakai sebagai authoritative implementation contract sampai remediation/owner-ratified revalidation menyelesaikannya. Enam belas digest awal R4 plus `owner-packet-r4` yang telah diverifikasi independent 17/17 dipertahankan byte-exact dalam grup baru; coverage diperluas ke semantic roots, owner surface, lane hard gates, amendment chain, dan post-pin audit observations. Audit post-pin bukan semantic authority otomatis; ia adalah evidence moving-target yang memerlukan owner disposition/revalidation.

## 0B. `cross-design-artifact-registry-revalidation.v1` — specification machine-complete

Section ini adalah satu-satunya specification authority untuk revalidation artifact. Flat field list R5 **withdrawn** dan bukan schema. Artifact yang gagal satu pun rule di sini **bukan** revalidation artifact valid; consumer harus memperlakukannya sama dengan artifact absent (trigger `RATIFICATION_REVALIDATION_ABSENT`).

### 0B.1 Canonicalization `crossdesign-canonical-json.v1`

1. Byte output adalah UTF-8 JSON text tanpa insignificant whitespace (tidak ada spasi/newline di luar string) dan tanpa trailing newline.
2. Object member keys di-sort ascending oleh UTF-16 code unit per key (perbandingan per unit, bukan locale, bukan NFC-dependent).
3. Array order signifikan dan dipertahankan persis seperti tertulis.
4. String escaping minimal: hanya `"` menjadi `\"`, `\` menjadi `\\`, dan control character U+0000–U+001F menjadi `\u00xx` lowercase hex; semua karakter lain literal UTF-8. Solidus `/` tidak di-escape.
5. **Numbers forbidden**: setiap nilai numeric dalam artifact family ini wajib decimal string canonical (`-?(0|[1-9][0-9]*)`); boolean/null lowercase literal. Implementasi yang menemukan bare number invalid.
6. Canonicalization ini dipakai untuk revalidation artifact, deviation-log rows, dan setiap artifact registry-generated; ia **bukan** `report-federation-canonical-json-sha256-v1` milik XG-22 dan bukan canonicalization boundary. Mencampur domain canonicalization invalid.

### 0B.2 Root schema closed

Root object wajib memuat tepat fields berikut — tidak boleh missing, tidak boleh ada unknown field:

| field | type/nullability | rule exact |
|---|---|---|
| `schema` | string | byte-equal constant `cross-design-artifact-registry-revalidation.v1` |
| `revalidationId` | string(1..160) | unique per artifact; reuse invalid |
| `registryCandidateId` | string | byte-equal `registryCandidateId` pada currency block yang dievaluasi |
| `registryRevision` | string | byte-equal `registryCandidateRevision` yang dievaluasi (current-exact untuk revision berlaku, misal `r14`) |
| `lagWindow` | object | KNOWN closed required field — wajib ada selalu; bila evaluatedCommit == provenancePin.integrationCommit maka addedPaths empty; bila berbeda addedPaths wajib byte-equal post-pin set-difference; absent selalu invalid sebagai missing required root field |
| `lagWindow.evaluatedCommit` | string | commit dievaluasi saat revalidation diproduksi |
| `lagWindow.pinnedUniverseDigest` | string | byte-equal completenessModel.enumeratedInputSetDigest.value |
| `lagWindow.evaluatedUniverseDigest` | string | recompute enumerated input set pada evaluatedCommit |
| `lagWindow.addedPaths` | array[string] | sorted ascending; authoritative sole post-pin addition disclosure; presence valid; byte-equal set-difference(enumerated universe at evaluatedCommit, at pinnedCommit); empty bila set-difference empty; undisclosed post-pin addition invalidating `lag-window-violation: undisclosed-post-pin-addition: <path>` |
| `lagWindow.addedPathsDigests` | object\|absent | optional per-path blobSha256 pada evaluatedCommit |
| `registryContentDigest` | string | `sha256:` + 64 lowercase hex sha256 atas **exact bytes file markdown registry** yang dievaluasi; mismatch berarti artifact tidak terikat candidate ini |
| `evaluatedIntegrationBranch` | string | branch yang dievaluasi, misal `integrate/keeper` |
| `evaluatedIntegrationCommit` | string | 40 lowercase hex commit yang dievaluasi |
| `dependencySetDigest` | string | formula section 0B.5; recompute wajib byte-equal |
| `entries` | array | section 0B.3; cardinality exact |
| `addedPaths` | array (wajib; boleh kosong) | closed objects `{path, currentSha256, note}`; amendment R26 replace-inline: field retained sebagai required derived mirror non-authoritative atas `lagWindow.addedPaths` (withdrawal lama superseded); sorted ascending UTF-16 by `path`; set `path` wajib byte-equal `lagWindow.addedPaths`; `currentSha256` blobSha256 at evaluatedCommit; `note` byte-equal `post-pin-addition-disclosure`; mismatch invalid `schema-violation: root-addedPaths-binding-mismatch` |
| `familyEffects` | object | section 0B.4; key coverage exact |
| `decision` | object | section 0B.6 |
| `ownerDecisionRefs` | array (boleh kosong) | closed objects `{artifactSchema, contentId, role}`; `contentId` wajib `sha256:`+64hex dan wajib resolve+digest-verify dalam resolution domain 0B.6 item 6 |
| `createdUtcMicros` | string | decimal string microseconds UTC |
| `witnessRefs` | array (boleh kosong) | closed objects `{witnessId, witnessKind, evidenceRef}`; `witnessKind` enum `lane-author\|independent-reviewer\|owner\|operator`; `evidenceRef` nullable, bila ada `sha256:`+64hex dan wajib resolve+digest-verify dalam resolution domain 0B.6 item 6 |

### 0B.3 `entries` rules machine-decidable

1. Cardinality exact: `len(entries)` == jumlah dokumen dalam dependency manifest registry yang dievaluasi. Kurang/lebih invalid.
2. Setiap entry closed object tepat `{path, pinnedSha256, currentSha256, status, classification}`; unknown/missing field invalid.
3. `path` unik; entries wajib sorted ascending UTF-16 by `path`; setiap path manifest tercakup tepat sekali.
4. `pinnedSha256`/`currentSha256` 64 lowercase hex tanpa prefix; `currentSha256` null hanya bila `status:"missing"`. `pinnedSha256` mechanically fillable: wajib byte-equal `documents[].blobSha256` pada dependency manifest registry untuk `path` yang sama (authoritative digest field, lihat `dependencyManifestDigestSemantics`); `currentSha256` adalah sha256 atas blob bytes dokumen itu pada tree yang dievaluasi.
5. `status` enum `unchanged|digest-changed|missing`; consistency: `unchanged` ⇒ pinned==current; `digest-changed` ⇒ pinned!=current dan current non-null.
6. `classification` enum `not-required|metadata-only|semantic`; consistency: `unchanged` ⇒ `not-required`; `digest-changed`/`missing` ⇒ `metadata-only` atau `semantic`.
7. `metadata-only` pada entry milik dependency group `crossdesign-base-semantic-authority`, `xg22-exact-lineage-semantic-authority`, `xg25-signing-trust-custody-semantic-authority`, `ws01-scale-cost-semantic-authority`, `ws04-rehearsal-semantic-authority`, `em6-streaming-semantic-authority`, atau `partition-registry-semantic-authority` **hanya valid bila `decision.kind` == `owner-ratified`**; pada lane-attested artifact ia invalid (semantic-authority byte change adalah semantic, tanpa kecuali self-attested).
8. `addedPaths` tidak mengubah cardinality rule entries dan tidak pernah menjadi dependency authority; ia hanya disclosure.

### 0B.4 `familyEffects` rules

1. Keys object tepat himpunan `familyId` pada `familyNormalizationStates` registry yang dievaluasi — tidak kurang, tidak lebih, tidak unknown.
2. Setiap value closed object tepat `{effect, evidenceEntryPaths, note}`; `note` nullable string(0..400); `evidenceEntryPaths` array string yang subset dari `entries[].path`.
3. `effect` enum `unchanged|metadata-only|semantic-updated|superseded|deferred`.
4. Consistency machine: `effect:"unchanged"` invalid bila ada entry dalam `evidenceEntryPaths` (atau dalam group yang affectedFamilies-nya memuat family itu) ber-status `digest-changed`/`missing` dengan `classification:"semantic"`.

### 0B.5 Digest formulas exact

1. `registryContentDigest` = `"sha256:"` + lowercase hex sha256 atas byte exact file `docs/ops/cross-design-artifact-registry-v1-2026-12.md` yang dievaluasi (blob bytes apa adanya; bukan canonicalized).
2. `dependencySetDigest` = `"sha256:"` + lowercase hex sha256 atas concatenation: `ascii("crossdesign-registry-dep-set/v1") || 0x00 || u64be(len(entries)) ||` untuk setiap entry dalam canonical order: `u64be(byteLength(canon(entry))) || canon(entry)` — di mana `canon(entry)` adalah byte UTF-8 canonical entry object menurut `crossdesign-canonical-json.v1`. Tidak ada formula lain; rounding/encoding/ordering berbeda invalid.

### 0B.6 Decision semantics, owner/ratifier validation, witness rules

1. `decision` closed object tepat `{kind, decisionUtcMicros}`; `kind` enum `lane-attested|owner-ratified|owner-rejected`; `decisionUtcMicros` decimal string.
2. `lane-attested`: self-attested observation lane. Ia **boleh** menyatakan movement/deferral arah konservatif (`semantic-updated`, `superseded`, `deferred`, `metadata-only` bila digest unchanged). Ia **tidak pernah** boleh (a) meng-upgrade normalizationState family menjadi exact, (b) mengklasifikasi byte-change pada semantic-authority group sebagai `metadata-only`, atau (c) menghapus blocking dependency. Violation salah satu = artifact invalid.
3. `owner-ratified` valid hanya bila: `ownerDecisionRefs` non-empty; setiap ref closed shape valid; **dan** minimal satu `witnessRefs` entry dengan `witnessKind` `owner` atau `independent-reviewer` yang `evidenceRef` non-null. Ref yang bytes-nya tidak dapat di-resolve/diverifikasi digest oleh consumer membuat artifact invalid, bukan silent downgrade. Resolution domain machine-exact dan failure token exact di item 6 adalah bagian normative inseparable dari rule ini.
4. `owner-rejected` valid dengan syarat sama seperti owner-ratified; efeknya trigger `REGISTRY_SUPERSEDED_OR_REJECTED` untuk seluruh candidate.
5. Kehadiran artifact valid dengan `owner-ratified` tidak pernah auto-refresh registry; ia hanya evidence disposition sampai refreshed registry amendment teratifikasi.
6. **Resolution domain machine-exact (R28).** Resolution domain sah satu-satunya untuk canonical verify-registry adalah declared inline artifact inventory dalam validation fixture bundle dengan schema `cross-design-artifact-reference-resolution-inventory.v1`; instantiation canonical ada di `revalidationRootSchemaExtension.referenceResolutionDomain`. Inventory closed object tepat `{schema, resolutionDomainId, resolutionRule, artifacts}`; setiap artifact entry closed object tepat `{artifactSchema, role, contentId, bytesHex}`. `bytesHex` adalah lowercase hexadecimal exact artifact bytes. Resolution tidak boleh memakai git-object scan pada pinned integration commit, ambient filesystem scan, network fetch, basename/path/locatorHint substitution, atau undeclared bytes. Untuk setiap non-null `ownerDecisionRefs[].contentId` dan `witnessRefs[].evidenceRef` — tanpa memandang decision kind — consumer wajib menemukan exactly-one entry dengan declared `contentId` sama, decode `bytesHex`, recompute sha256 atas exact bytes, dan byte-compare digest. Absent/not-exactly-one/malformed entry membuat artifact invalid; digest mismatch juga invalid. Failure token exact: `schema-violation: ownerDecisionRef-contentId-unresolvable: <index>`, `schema-violation: ownerDecisionRef-contentId-digest-mismatch: <index>`, `schema-violation: witnessRef-evidenceRef-unresolvable: <index>`, dan `schema-violation: witnessRef-evidenceRef-digest-mismatch: <index>`; malformed inventory fail-closed dengan `schema-violation: reference-resolution-...` exact dari executor.

### 0B.7 Validation order machine

Consumer wajib: (1) parse canonical; reject unknown/missing root field; (2) verify schema/candidate/revision byte-equal; (3) recompute `registryContentDigest`; (4) verify entries cardinality/sorting/uniqueness/coverage/consistency; (5) recompute `dependencySetDigest`; (6) verify familyEffects key coverage dan consistency; (7) verify decision tier rules dan execute decision/witness reference-resolution oracle item 0B.6.6 — setiap non-null owner/witness ref wajib exactly-one declared inventory entry dan digest-recompute equal; (8) mengevaluasi family effects terhadap trigger enum section 0A; (9) **completeness machine check machine-closed** — validator wajib: (a) enumerate universe exactly per completenessModel.universe.enumerationAlgorithm at artifact-pinned integrationCommit; (b) recompute enumeratedInputSetDigest dan byte-compare terhadap completenessModel.enumeratedInputSetDigest.value — mismatch failureReason `completeness-violation: enumerated-input-set-digest-mismatch`; (c) verify setiap universe member ada dalam dependencyGroups entries — omission failureReason exact `completeness-violation: enumerated-universe-member-absent-from-dependencyGroups: <path>`; (d) verify tidak ada extraneous lane-review entry — `completeness-violation: extraneous-lane-review-entry-not-in-universe: <path>`; (e) verify unique-path invariant — duplicate failureReason `completeness-violation: duplicate-path: <path>`; golden vectors NV-COMP-1/2/3 wajib FAIL dengan reason exact; (10) **state-manifest consistency executable** — execute movingLaneStates.consistencyRule v3 persis (enumeration byte-compare per lane, dependencyGroups presence, verdict re-extraction per verdictExtractionGrammar) dengan failureReasons exact `state-inconsistent-with-dependencyGroups: ...`; NV-STATE-1 representable sebagai exact JSON patch wajib FAIL; (11) **lag-window check** — compute postPinAdditions = set-difference(enumerated universe at evaluatedCommit, at pinnedCommit) dan verify required lagWindow.addedPaths byte-equal sorted ascending — violation failureReason exact per lagWindowSemantics.failureReasons; post-pin additions yang ter-disclose adalah EXPECTED LAG bukan defect (fixpoint circularity acknowledged, self-inclusion tidak dikejar). Kegagalan langkah mana pun = artifact invalid total; tidak ada partial validity.

### 0B.8 Golden vectors

**Positive vector RV-P1** (synthetic minimal, lane-attested, 2 entries). Entries canonical order:

- entry[0]: `{"classification":"not-required","currentSha256":"aaaa…(32x aa)","path":"docs/ops/alpha.md","pinnedSha256":"aaaa…(32x aa)","status":"unchanged"}` canonical bytes length **246**
- entry[1]: path `docs/ops/beta.md`, pinned `bb…(32x)`, current `cc…(32x)`, status `digest-changed`, classification `semantic`

`dependencySetDigest` wajib byte-equal:

```text
sha256:065c097db5aaecaf05b092aeecda925e2ca47a49e1f969e14e8e94ef0229d349
```

digest input pre-image length **548** bytes. Consumer implementation yang menghitung nilai berbeda invalid.

**Negative vectors** (masing-masing cukup untuk invalid total): RV-N1 entries tidak sorted; RV-N2 cardinality kurang/lebih dari manifest; RV-N3 unknown root/entry/familyEffect field; RV-N4 `metadata-only` pada semantic-authority entry dalam lane-attested artifact; RV-N5 `owner-ratified` tanpa ownerDecisionRefs atau tanpa witness qualified; RV-N6 `registryContentDigest` mismatch terhadap file registry; RV-N7 effect `unchanged` sementara entry semantic digest-changed dalam family itu; RV-N8 `proofPhase`-style decimal integer ditulis sebagai bare number JSON; RV-N9 `dependencySetDigest` dihitung dengan ordering/encoding/framing berbeda; RV-N10 revalidationId reuse; RV-N11 owner/witness ref well-formed tetapi unresolvable dalam declared resolution inventory; RV-N12 declared inventory entry untuk ref ada tetapi recompute digest mismatch.

**Root/lagWindow golden vectors R26** machine-exact di `revalidationRootSchemaExtension.rootLagWindowGoldenVectors`: positive control adalah schema-complete literal; RL-N1..RL-N4 adalah JSON-patch mutation vectors exact untuk root-absent, lagWindow-absent, root-unbound, dan lagWindow omission. Exactly-one valid combination adalah `root-present + lagWindow-present` dengan root mirror byte-bound; semua kombinasi lain invalid total.

**Reference-resolution golden vectors R28**: positive control adalah owner-ratified artifact dengan `ownerDecisionRefs[0].contentId` dan `witnessRefs[0].evidenceRef` yang benar-benar resolve+digest-verify dalam `referenceResolutionDomain`. RR-N1 (`negative-owner-ratified-unresolvable-refs.md`) mereproduksi adversarial probe reviewer R27 byte-exact secara semantic: `decision.kind="owner-ratified"`, owner ref `sha256:000…000`, witness owner evidence `sha256:111…111`; expected failures exact `schema-violation: ownerDecisionRef-contentId-unresolvable: 0` dan `schema-violation: witnessRef-evidenceRef-unresolvable: 0`. RR-N2 (`negative-reference-digest-mismatch.md`) mempertahankan refs positive tetapi mengkorupsi `bytesHex` kedua inventory entries; expected failures exact `schema-violation: ownerDecisionRef-contentId-digest-mismatch: 0` dan `schema-violation: witnessRef-evidenceRef-digest-mismatch: 0`. Keduanya wajib exit nonzero/`pass=false`.

## 1. Model identitas yang exact

### 1.1 Separasi schema, role, filename, encoding, dan content id

1. `artifactSchema` adalah logical schema/version, tanpa suffix encoding atau filename. Contoh valid: `copyforward-row-partition-manifest.v1`. Contoh invalid sebagai schema: `copyforward-row-partition-manifest.v1.jsonl`, `baseline-artifact.v1`, path Windows/POSIX, basename tanpa version.
2. `artifactRole` adalah peran dalam chain, misalnya `boundary-manifest`, `baseline-artifact`, `row-partition-manifest`. Satu schema boleh dipakai pada lebih dari satu role hanya bila registry menyatakannya.
3. `canonicalFilename` adalah hint nama file/portable package, bukan identity. Suffix `.jsonl` hanya encoding transport untuk stream canonical JSONL dan tidak masuk `artifactSchema`.
4. `mediaType` wajib salah satu:
   - `application/vnd.kasirsendiri.canonical-json` untuk canonical JSON object;
   - `application/vnd.kasirsendiri.canonical-jsonl` untuk stream JSONL;
   - `application/octet-stream` hanya untuk byte artifact non-JSON yang registry daftar eksplisit.
5. `artifactContentId` adalah `sha256:<64 lowercase hex>` atas canonical logical payload **uncompressed**. Ia adalah derived identity yang disimpan pada reference/manifest/sidecar eksternal, **bukan field di dalam payload itu sendiri**; self-embedding digest dilarang karena circular. Kompresi gzip/zip adalah representasi transport derived dan digest byte transport disimpan terpisah bila dipakai.
6. `locatorHint`, drive letter, mount path, dan basename tidak authoritative. Collision nama file tidak pernah mengubah identity.

### 1.2 Canonical envelope umum

Artifact JSON/JSONL production/rehearsal memakai envelope logical berikut atau field equivalent yang dinyatakan baris registry:

```text
artifactSchema:string exact
artifactRole:string exact
artifactVersion:string exact
canonicalization:"kasir-sendiri-canonical-json-sha256-v1"
mediaType:"application/vnd.kasirsendiri.canonical-json|application/vnd.kasirsendiri.canonical-jsonl|application/octet-stream"
producer:{lane,toolVersion,gitCommit,buildDigest,createdUtcMicros}
environment:"fixture|rehearsal|production"
evidenceClass:"contract-fixture|readiness|production|diagnostic"
installationId:string|null
databaseInstanceId:string|null
snapshotBinding:object|null
signatureEnvelope:object|null
extensions:object optional namespaced
```

`CfHex32Prefixed` adalah `sha256:` plus 64 hex lowercase. Optional digest memakai tagged presence: field absent berarti tidak applicable; `null` berarti applicable tetapi belum tersedia hanya untuk state journal/transient yang registry izinkan. Production seal tidak boleh memiliki critical ref `null`.

Unknown critical field, unknown schema/version, duplicate JSON key, digest mismatch, wrong environment, wrong role, signature/domain mismatch, wrong canonicalization domain, atau schema alias lama => fail-closed sebelum semantic evaluation.

`canonicalization` pada envelope/row matrix adalah authority. Shorthand media type hanya menyatakan JSON vs JSONL vs bytes; ia tidak menyatakan dialect canonicalization. Default dialect registry adalah `kasir-sendiri-canonical-json-sha256-v1`, kecuali row family yang eksplisit override. Exact federation artifacts memakai `report-federation-canonical-json-sha256-v1` untuk semantic payload/envelope; upstream boundary/copy-forward bytes tetap diverifikasi memakai boundary canonicalization. Verifier tidak boleh merecompute satu artifact dengan dialect lain lalu menyamakan digest.

### 1.3 Environment dan snapshot binding machine-checkable

Objek `snapshotBinding` wajib memakai field berikut bila applicable:

```text
installationId, databaseInstanceId, snapshotId, freezeIdentity,
incarnationId?, branchSequence?,
archiveByteDigest?, semanticSnapshotChecksum?, fraudPaymentInputDigest?,
schemaDescriptorRef/digest, boundaryManifestRef/digest?,
readOnlyProofRef/digest?, freezeReconciliationRef/digest?
```

Aturan substitution-negative:

1. `fixture` dan `rehearsal` tidak pernah valid sebagai production evidence walau signature valid.
2. Readiness evidence boleh memakai rehearsal production-shaped snapshot; ia tidak boleh mengisi field production seal, closure attestation, operational cutover, atau XG state `production-verified`.
3. Artifact production harus cocok pada installation/database/frozen snapshot/incarnation sesuai row matrix. Perbedaan satu field critical => substitution failure.
4. Byte-identical copy boleh dibuktikan lewat canonical database content identity, tetapi locator/path tidak menaikkan/menurunkan environment.
5. Synthetic signed fixtures hanya `evidenceClass=contract-fixture`; label ini tidak dapat dipromosikan tanpa artifact baru.

## 2. Hard input/output artifact matrix lintas-desain

Tabel berikut adalah minimum wajib. `P` berarti producer; `C` consumer/verifier; `HIN` hard input untuk downstream production-shaped chain; `HOUT` hard output yang wajib survive cleanup. Semua digest binding critical bersifat fail-closed bila absent/mismatch.

Dalam kolom role, shorthand `JSON` berarti media type exact `application/vnd.kasirsendiri.canonical-json`; shorthand `JSONL` berarti `application/vnd.kasirsendiri.canonical-jsonl`. Bila filename ditulis hanya `.json` atau `.jsonl`, canonical filename default adalah `<artifactSchema>.json` atau `<artifactSchema>.jsonl`. Filename explicit yang berbeda tetap hint transport dan tidak mengubah schema identity.

R5 regression note untuk ADV-06: matrix ini masih **belum** memuat retention class, lifecycle state, dan dependency-order rank per artifact sebagai kolom machine-complete. `HOUT` hanya label cleanup-survival, bukan retention contract. Karena itu artifact list di bawah tidak boleh dibaca sebagai penutup penuh requirement ADV-06. Dimensi retention/lifecycle/dependency-order ditunda fail-closed ke `R4-REG-RETENTION-DEPENDENCY-ORDER-GATE` yang didefinisikan di section 2.8; consumer yang membutuhkan dimensi itu sebelum gate tertutup harus STOP.

### 2.1 Boundary/archive/owner evidence

| artifactSchema | role / canonical filename-mediaType | producer → consumer | digest/binding wajib | failure behavior |
|---|---|---|---|---|
| `archive-cutoff-partition-closure-registry.v1` | semantic-registry / `partition-closure-registry.v1.json` JSON | WS-03b/c → WS-03d/e, EM6 boundary verifier bila mode boundary-aware | schema descriptor, canonicalization suite, table/resolver/closure/effect rule digests | unknown version/hash mismatch STOP |
| `archive-cutoff-schema-descriptor.v1` | schema-descriptor / `.json` JSON | WS-03b/c → semua lane | source/target/final inventory hashes, migration chain digest | drift critical STOP |
| `archive-cutoff-canonicalization-suite.v1` | canonicalization-suite / `.json` JSON | WS-03b/c → generator/verifier | golden vector ids/bytes/digests | vector fail STOP |
| `archive-cutoff-timezone-compilation.v1` | temporal-compilation / `.json` JSON | cutoff compiler → boundary/baseline/report | policy input, output `E0/E0Utc/B0`, tzdb/compiler digests | non-midnight invalid scope STOP |
| `archive-cutoff-freeze-reconciliation.v1` | freeze-reconciliation / `.json` JSON | WS-03b/c → manifest/verifier | fencing, per-table universe, file digests, `H` refs | writer/universe mismatch STOP |
| `archive-cutoff-key-idempotency-registry.v1` | key-idempotency-registry / `.jsonl` JSONL | WS-03b/c → WS-03d/runtime allocator gate | full source key coverage incl archive-only, boundary universe digest | key reuse/coverage gap STOP |
| `archive-cutoff-fraud-closure-registry.v1` | fraud-closure-registry / `.json` JSON | WS-03b/c → manifest/fraud gate | input highwaters/digests, scan mode | coverage fail STOP |
| `archive-cutoff-tail-measurement.v1` | closure-tail-measurement / `.json` JSON | WS-03b/c → owner packet/manifest | parameter `E0/H`, counts/digests/witness | absent production STOP |
| `archive-cutoff-archive-seal.v1` | archive-seal / `.json` JSON | WS-03b/c → chain | archive byte/semantic/schema identity, trust refs | byte mutation STOP |
| `archive-cutoff-boundary-manifest.v1` | boundary-manifest / `.json` JSON | WS-03b/c → all downstream | `E0/P0/H`, registry/schema/key/baseline/projection validation refs, signature envelope | wrong env/signature/missing critical ref STOP |
| `archive-cutover-closure-attestation.v1` | closure-attestation / `.json` JSON | WS-03b/c after chain → owner/runtime/audit | pre/post chain digests, exact genesis, EM6/EM7/first write evidence | chain discontinuity STOP |
| `archive-cutoff-trust-bundle.v1` | trust-bundle external input / `.json` JSON | owner custody → verifier | key epoch/fingerprint/custody/witness evidence | untrusted/unwitnessed key STOP |

### 2.2 Baseline, cost proof, ordering, dan effect algebra

| artifactSchema | role / canonical filename-mediaType | producer → consumer | digest/binding wajib | failure behavior |
|---|---|---|---|---|
| `copyforward-baseline-artifact.v1` | baseline-artifact HOUT / `.json` JSON | WS-03c → WS-03d/e, EM6 boundary verifier | `economicCutoffE0`, `baselineInputBoundaryP0`, oracle refs, effect algebra ref, grain digests, source boundary refs, cost reconstruction ref | missing oracle/grain/digest STOP |
| `copyforward-baseline-input-boundary-proof.v1` | baseline-input-boundary-proof HOUT / `.json` JSON | WS-03c → baseline builder/WS-03d/boundary verifier | derivation mode, `P0` typed vector, equality-to-`H` exact, writer-stop/fencing refs, ingestion evidence/digests, owner decision ref when required | unsigned/inferred/non-recomputable `P0` STOP |
| `copyforward-baseline-membership-oracle-manifest.v1` | baseline-oracle-manifest HOUT / `.json` JSON | WS-03c → WS-03d/e/verifier | typed `P0`, row stream count/bytes/digests, ordering proof, signature | stream mismatch STOP |
| `copyforward-baseline-membership-oracle-rows.v1` | baseline-oracle-rows HOUT / `.jsonl` JSONL | WS-03c → WS-03d/e/verifier | one row per typed universe `P0`, canonical key ordering, source row digest | absence ambiguity STOP |
| `copyforward-movement-ordering-proof.v1` | movement-ordering-proof HOUT / `.json` JSON | WS-03c → WS-03d/e | ordering family/version, input universe digest, economic/knowledge derivation refs, tie-break proof | insufficient derivation evidence STOP/owner gate |
| `copyforward-effect-algebra.v1` | effect-algebra HOUT / `.json` JSON | WS-03c/domain owner → WS-03d/e/EM7/verifier | per-family/version rules, signed effect AST/DSL digest | unknown effect rule STOP |
| `movement-cost-reconstruction-proof.v1` | cost-reconstruction-proof HOUT / `.json` JSON | WS-01 tool → WS-03c baseline/EM6/owner packet | full-history scan binding, correction artifact hash/null, per-row proof digest, journal corroboration digest, replay algorithm version | correction/proof mismatch STOP |
| `movement_cost_owner_corrections` | owner-correction input / `.json` JSON | owner+WS-01 evidence tool → EM6 input inventory/scan, WS-01/WS-02 workspace/accessor, WS-03c proof | `formatVersion=1`, validation rules `movement-cost-owner-corrections-validation/v1`, canonical byte label `movement-cost-owner-corrections-artifact-json/v1`, installation/schema/app/backup/execution-window/owner-decision bindings, corrections numeric-ascending unique movementId, per-row reconstruction evidence hash, `artifactContentHash` sha256 atas raw canonical bytes, max 1 MiB | noncanonical/unknown field/hash mismatch/unsorted/duplicate/wrong item/unknown movement/unused correction STOP |

`movement_cost_owner_corrections` adalah artifact kind existing EM6 envelope dan sengaja belum mengikuti pola `*.v1`; registry mempertahankan spelling itu untuk compatibility v1. Consumer baru wajib menerima exact kind ini dan tidak menggantinya dengan spelling alternatif. Canonicalization row ini override default registry ke label artifact WS-01 `movement-cost-owner-corrections-artifact-json/v1`; label itu kompatibel untuk plain JSON dengan canonical small-object EM6 tetapi bukan root binding object `em6-canonical-json-small/v1` dan bukan license untuk total `ReadonlyMap` production. Artifact ini **tidak** memakai generic registry envelope section 1.2: `artifactKind=movement_cost_owner_corrections` adalah identity wire, `formatVersion=1` adalah version wire, dan label canonicalization adalah contract external, bukan field payload. Menyuntikkan `artifactSchema`, `artifactRole`, `artifactVersion`, `canonicalization`, `mediaType`, `producer`, `environment`, `evidenceClass`, atau field registry-envelope lain ke file artifact adalah `artifact_unknown_field`/invalid. Environment/evidence class dan producer binding harus dibawa oleh `ExactMoneyArtifactReference`, EM6 input inventory/execution evidence, atau wrapper custody eksternal; mereka tidak boleh mengubah canonical payload WS-01. Integration resolution note R6: defect eligibility/precedence round-3 kini **terselesaikan pada level contract** — WS-01 round-4 terintegrasi di `integrate/keeper` pada pin R6 dengan independent review verdict READY-INTEGRATE. Semantics exact yang kini berlaku: (a) physical exact-presence guard mempunyai precedence tertinggi — setiap row dengan `unit_cost_minor IS NOT NULL` terminal invalid sebagai `movement_already_exact` walaupun legacy `unit_cost` dirty/overscale/conflict membuat baseline conversion `rejected`; owner correction tidak pernah menimpa exact-existing evidence; (b) `null-exact` berarti exact `unit_cost_minor IS NULL` dan tidak menyiratkan apa pun tentang `qty_scaled`; (c) three-state quantity model: `quantity_exact_existing` (physical `qty_scaled IS NOT NULL` bigint/int64 nonzero), `quantity_legacy_convertible` (`qty_scaled IS NULL` dan deterministic baseline conversion legacy `movements.qty` menghasilkan `converted`), dan missing/unconvertible sebagai state terminal ineligible; (d) `effectiveQtyUnits` adalah physical `qty_scaled` bila existing valid, atau exact units hasil deterministic baseline conversion bila `qty_scaled IS NULL`; sign/shape eligibility dinilai dari effective quantity, bukan presence mentah; (e) discovery filter sengaja superset (`unit_cost_minor IS NOT NULL OR unit_cost IS NOT NULL` tanpa proxy `qty_scaled`) dan bukan eligibility proof. Row `movement_cost_owner_corrections` di atas kini coordination candidate yang konsisten dengan semantics itu pada level artifact wire identity/canonical bytes/hash/order/sparse-provenance/failure naming. Batas tegas tetap: integrasi ini contract-level docs-only — **bukan** implementation readiness, bukan owner ratification, bukan production GO; bila amendment owner/ratifier mengubah artifact bytes/validationRulesVersion/failure codes, row ini menjadi stale untuk family WS-01 sesuai section 0A. Demikian pula `em6-input-inventory/v1`, `em6-conversion-spec/v1`, dan `em6-execution-contract/v1` mempertahankan slash-form algorithm/schema spelling authoritative EM6; registry tidak menormalisasikannya menjadi dot-form.

### 2.3 Copy-forward planning/control/copy artifacts

| artifactSchema | role / canonical filename-mediaType | producer → consumer | digest/binding wajib | failure behavior |
|---|---|---|---|---|
| `copyforward-selection-matrix.v1` | selection-matrix HOUT / `.json` JSON | WS-03d generator → executor/verifier/bridge | schema binding, `E0/P0/H`, 111-table entries, predicate AST, fixture ids, registry digest | free-form predicate/unknown table STOP |
| `copyforward-resolver-inventory.v1` | resolver-inventory HOUT / `.json` JSON | WS-03d generated scan → planner/verifier/bridge | HEAD static scan digest, snapshot distinct-value digest, resolver rule digests | unknown reference type STOP |
| `copyforward-mutable-selective-matrix.v1` | mutable-matrix HOUT / `.json` JSON | WS-03d generator → reconcile/verifier | key, mutable/immutable columns, transitions, fixture ids, version | immutable drift overwrite forbidden; STOP |
| `copyforward-dependency-graph.v1` | dependency-graph HOUT / `.json` JSON | WS-03d planner → executor/verifier | node/edge digest, topological levels, cycle certificate, self-edge ordering proof | waves-only proof invalid STOP |
| `copyforward-closure-plan.v1` | closure-plan HOUT / `.json` JSON | WS-03d planner → copy planner/verifier/session | selection matrix digest, closure fixpoint digest, inclusion/exclusion proof, dependency graph ref | closure/session mismatch STOP |
| `copyforward-copy-plan.v1` | copy-plan HOUT / `.json` JSON | WS-03d planner → executor/verifier/session | closure plan digest, batch/key ranges, copy units, attachment plan refs, topological order digest | plan/session mismatch STOP |
| `copyforward-schema-inventory.v1` | schema-inventory HOUT / `.json` JSON | WS-03d/WS-03b/c → all | migration-load hash, expected-final hash, object SQL digests, trigger proof | schema ambiguity STOP |
| `copyforward-row-partition-manifest.v1` | row-partition-summary HOUT / `.json` JSON | WS-03d → EM6/EM7/bridge/reports/verifier | summary/count/digest per partition, rows-stream digest, baseline/complement binding, partition enum version, signature | downstream full-table interpretation STOP |
| `copyforward-row-partition-rows.v1` | row-partition-rows HOUT / `.jsonl` JSONL | WS-03d → EM6/EM7/bridge/reports/verifier | exactly one line per copied row; canonical key, partition/reason, baseline membership ref, source row digest | missing/extra row or key mismatch STOP |
| `copyforward-logical-lineage-companion.v1` | logical-lineage-companion HOUT / `.jsonl` JSONL | WS-03d → bridge/reports/audit | one-to-one reconcile with row partition rows stream; logical/original/copy identity | missing/extra lineage STOP |
| `copyforward-movement-ordinal-manifest.v1` | movement-ordinal-summary HOUT / `.json` JSON | WS-03d finalizer → inventory/kartu stok/opname/allocator/bridge | ordering proof ref, rows-stream digest, dense count/highwater `N`, key/highwater binding, signature | gap/collision/allocator mismatch STOP |
| `copyforward-movement-ordinal-rows.v1` | movement-ordinal-rows HOUT / `.jsonl` JSONL | WS-03d finalizer → inventory/kartu stok/opname/allocator/bridge | canonical movement key→ordinal dense `1..N`, ordered stream digest | gap/collision/missing mapping STOP |
| `copyforward-archive-only-complement.v1` | archive-only-complement HOUT / `.json` JSON | WS-03d → projection/verifier | counts/key digests/completeness equation/proof level per table | aggregate substitution insufficient STOP |
| `copyforward-archive-only-complement-keys.v1` | complement-key-stream conditional HOUT / `.jsonl` JSONL | WS-03d → projection/verifier | row-key stream when `ROW_KEY_STREAM` required | absent required stream STOP |
| `copyforward-key-highwater-manifest.v1` | key-highwater-manifest HOUT / `.jsonl` JSONL | WS-03d → runtime allocator/final migration | typed highwaters, sqlite_sequence evidence, archive tail, membership digests | first-write proof absent STOP |
| `copyforward-idempotency-registry.v1` | idempotency-registry HOUT / `.jsonl` JSONL | WS-03d → runtime/final migration/verifier | unique/business/idempotency key coverage incl archive-only | collision surface missing STOP |
| `copyforward-attachment-manifest.v1` | attachment-manifest HOUT / `.jsonl` JSONL | WS-03d → bridge/runtime/verifier | scan/copy/fence evidence, byte digests, quarantine resolution | scan mismatch/missing bytes STOP |
| `copyforward-scale-profile.v1` | scale-profile evidence / `.json` JSON | WS-03d harness → owner/rehearsal gate | input/output histograms, seed, hardware/env metrics | fixture substitution STOP |
| `copyforward-finalization-journal.v1` | finalization-journal HOUT / `.jsonl` JSONL | WS-03d finalizer → recovery/verifier/closure | monotonic hash chain, fsync evidence, state transitions | corrupt/truncated chain STOP |
| `copyforward-control-export.v1` | control-export HOUT / `.jsonl` JSONL | WS-03d finalizer → recovery/verifier/closure | ordered `_cf_session`, `_cf_copy_unit`, `_cf_batch`, `_cf_final_gate`, per-row/per-table digests | missing table/row digest STOP |
| `copyforward-control-plane-predrop-digest.v1` | control-predrop-digest HOUT / `.json` JSON | WS-03d finalizer → recovery/verifier | independent streaming digest before `_cf_*` drop, export digest equality | post-drop proof absent STOP |
| `copyforward-sealed-target-evidence-manifest.v1` | sealed-target-evidence HOUT / `.json` JSON | WS-03d finalizer → EM6/EM7/closure | target final content hash, control export/journal/partition/key/schema/attachment refs, signature | target write after hash invalidates seal |


### 2.3A Compatibility ripple summary+rows R5

Perubahan row partition dan movement ordinal menjadi pair summary+rows adalah breaking schema amendment candidate. Ia tidak membuat root paralel: spelling lama yang menambahkan `.jsonl` pada schema atau menyebut satu manifest tunggal adalah pre-amendment transport prose, bukan schema authoritative baru. Consumer yang masih memakai spelling lama harus resolve translation exact berikut atau fail-closed; tidak ada silent inference.

| Legacy/upstream reference pre-R5 | R5 authoritative artifact set | Writer rule R5 | Consumer compatibility rule | Affected consumers/docs |
|---|---|---|---|---|
| `copyforward-row-partition-manifest.v1(.jsonl)` atau “row partition manifest” tunggal | `copyforward-row-partition-manifest.v1` JSON summary **plus** `copyforward-row-partition-rows.v1` JSONL rows | artifact baru wajib menulis pair; schema tidak pernah ber-suffix `.jsonl` | reference lama berarti summary ref yang wajib hash-bind rows stream; rows absent/mismatch fail-closed, tidak boleh diasumsikan | exact migration input XG-22, WS-04 artifact inventory, EM6/EM7/bridge/reports/verifier, lane prompts 21/22/24/28 |
| `copyforward-movement-ordinal-manifest.v1` sebagai manifest tunggal tanpa rows stream explicit | `copyforward-movement-ordinal-manifest.v1` JSON summary **plus** `copyforward-movement-ordinal-rows.v1` JSONL rows | artifact baru wajib menulis pair dense `1..N` | reference lama valid hanya bila rows stream companion ada dan digest cocok; gap/collision/missing mapping fail-closed | allocator/inventory/kartu stok/opname/bridge/exact input, lane prompts 21/24/28 |
| `copyforward-finalization-journal.v1.jsonl` | `copyforward-finalization-journal.v1` JSONL stream | tetap satu stream; tidak di-split | `.jsonl` hanya filename/media shorthand, bukan schema identity | recovery/verifier/closure |
| `copyforward-logical-lineage-companion.v1` | `copyforward-logical-lineage-companion.v1` JSONL stream | tetap satu stream; tidak di-split | sama: suffix transport tidak masuk schema | installer exact federation/bridge/audit |

Translation ini adalah reference-resolution compatibility, bukan rewrite content. Bila consumer upstream belum diamendemen untuk memahami pair, consumer itu tetap incompatible dan harus STOP sampai ripple ratified. Validator tidak boleh membuat artifact parallel lama hanya untuk compatibility.

### 2.3B Cross-lane schema naming reconciliation R6

Disposition exact per konflik naming yang ditemukan independent review artifact-CAS R2; registry adalah central naming authority candidate dan tidak ada parallel root:

| Konflik | Disposition | Rule exact |
|---|---|---|
| `copyforward-row-partition-manifest.v1(.jsonl)` pada CAS storage contract vs pair `copyforward-row-partition-manifest.v1` `.json` + `copyforward-row-partition-rows.v1` `.jsonl` | `adopt-central-pair` | Pair summary+rows adalah satu-satunya bentuk registry-canonical. Spelling `.v1.jsonl` sebagai schema identity invalid; referensi lama resolve hanya sebagai reference translation input-only dan artifact baru tidak boleh menulisnya. Konsisten dengan disposition `adopt-central-name-conditional` pada CAS correction round-3 branch. |
| `movement-cost-reconstruction-proof.v1` vs `ws01-cost-reconstruction-proof.v1` | `adopt-central-name` | `movement-cost-reconstruction-proof.v1` adalah schema identity canonical (byte-equal row matrix section 2.2). `ws01-cost-reconstruction-proof.v1` adalah spelling lokal yang **withdrawn, bukan alias** — tidak ada translation mapping; consumer yang menemukannya fail-closed sebagai unknown schema. Tidak ada dokumen WS-01 authoritative yang memakai spelling ws01- tersebut. |
| `copyforward-control-export.v1`/`copyforward-control-plane-predrop-digest.v1` vs CAS `_cf_*` faithful export inventory | `requires-central-and-copyforward-amendment` | Kedua rows terdaftar sebagai candidate pada section 2.3, tetapi faithfulness/control-plane coverage adalah `UNRESOLVED-ADV14`; tidak ada duplicate artifact root; storage-scope inventory CAS boleh mereferensikan logical artifacts yang sama tanpa membuat schema baru; closure memerlukan amendment copy-forward authoritative plus validator/golden vectors. |

Anti-moving-target rule: consumer wajib membandingkan registry revision/content digest terhadap dependency-status artifact; mismatch berarti `STILL_BLOCKED`, bukan pemilihan nama terbaru.

### 2.4 EM6/EM7/EM10, genesis, bridge, reports, XG

| artifactSchema | role / canonical filename-mediaType | producer → consumer | digest/binding wajib | failure behavior |
|---|---|---|---|---|
| `em6-input-inventory/v1` | em6-input-inventory HOUT / `input-inventory.json` JSON | EM6 → EM6 verifier/closure/boundary verifier | installation/content identity, schema/app/conversion, semantic snapshot/fraud/cost correction, runtime/SQLite, algorithm labels; `boundaryModel` mode field | unknown algorithm/input substitution STOP |
| `em6-input-inventory/v2` | conditional boundary-aware input inventory / `input-inventory.json` JSON | EM6 boundary-aware → EM6 verifier/closure/partition gates | seluruh binding v1 plus boundary manifest, baseline artifact, row partition, selection matrix, complement, effect algebra digests | hanya valid setelah ODG-EM6-01 memilih boundary-aware; absent boundary refs STOP |
| `em6-conversion-spec/v1` | conversion-spec HOUT / `conversion-spec.json` JSON | EM6 → verifier | logical ALL_COLUMNS order, raw/effective mutability, correction semantics version | raw-only hash insufficient STOP |
| `em6-execution-contract/v1` | execution-contract HOUT / `execution-contract.json` JSON | EM6 → verifier/closure | data/execution binding, window/backup/drill/fencing evidence | renewal without evidence STOP |
| `em6-evidence-manifest.v1` | em6-evidence-manifest HOUT / `.json` JSON | EM6 → EM7/closure/verifier | chunk count/sequence/chain, payload digest, input inventory/sidecar hashes | missing/chunk discontinuity STOP |
| `copyforward-partition-verifier.v1` | partition-verifier conditional HOUT / `.json` JSON | downstream boundary verifier → EM7/closure when EM6 partition-agnostic | row partition, baseline, complement, effect algebra, target copy digests; exact equations and verdict | absent in partition-agnostic mode or equation mismatch STOP |
| `em7-accepted-report.v1` | em7-accepted-report HOUT / `.json` JSON | EM7 → EM8/EM9/EM10/closure | EM6 report hash lock, rebuild/evidence digest | hash mismatch STOP |
| `em10-retirement-evidence.v1` | em10-retirement-evidence HOUT / `.json` JSON | EM10 → genesis binding/closure | exact readiness/cost completeness/staging retention evidence | premature drop/ readiness fail STOP |
| `bridge-readiness-evidence.v1` | bridge-readiness evidence / `.json` JSON | WS-03e rehearsal harness → pre-signing validation | rehearsal env, production-shaped snapshot id, projection/router/report coverage digests, artifact contract versions | rehearsal-as-production substitution STOP |
| `bridge-production-evidence.v1` | bridge-production evidence / `.json` JSON | WS-03e production run → operational cutover/closure | production frozen snapshot/copy/partition/baseline/projection/report digests | absent before operational cutover STOP |
| `report-constraint-proof.v1` | report-constraint-proof HOUT / `.json` JSON | WS-03e generator → router/verifier/bridge evidence | endpoint/filter binding, closed AST, proof/version/digest, negative test ids | default exact/archive-only without proof forbidden |
| `federated-projection-manifest.v1` | projection-manifest HOUT / `.json` JSON | WS-03e projection builder → router/verifier | projection artifact content id, completeness/set-difference digest, partition/lineage/ordinal refs | projection incomplete STOP |
| `federated-report-coverage-evidence.v1` | report-coverage evidence / `.json` JSON | WS-03e harness → boundary/cutover gates | endpoint matrix, fixture ids, oracle digests, environment | report-family missing STOP |
| `xg-closure-matrix.v1` | XG closure matrix HOUT / `.json` JSON | program integrator → owner packet/implementation dispatch/closure | gate ids, applicability, decision refs, artifact/test/rehearsal/production evidence refs, evidence state | `resolved-doc` cannot satisfy production evidence |
| `xg-closure-evidence-bundle.v1` | XG evidence bundle HOUT / `.json` JSON | program integrator → owner/closure | matrix digest plus artifact ids/digests/witness/environment | absent bundle blocks XG-28 |


### 2.5 Exact federation lineage/migration artifacts XG-22

Rows berikut mendaftarkan artifact family yang diperkenalkan `docs/ops/exact-lineage-migration-design-2026-12.md`. Semantic detail installer/DDL/oracle tetap milik dokumen XG-22; registry hanya mengikat identity dan coordination. Payload/envelope family ini memakai `report-federation-canonical-json-sha256-v1`, bukan boundary canonicalization. `artifactContentId` logical tetap `sha256:<payloadSha256>`; `payloadSha256` sendiri lowercase hex 64 atas canonical payload. Wrapper/container transport tidak pernah menjadi payload identity.

| artifactSchema | role / canonical filename-mediaType | producer → consumer | digest/binding wajib | failure behavior |
|---|---|---|---|---|
| `exact-federation-writepath-registry.v1` | writepath-registry HIN/HOUT / `.json` JSON + exact envelope | exact runtime/migration lane setelah owner scope → migration installer/runtime writers/oracle/bridge | schema/algorithm/environment/installation/implementation commit, write-path coverage universe, action→redaction-class registry, runtime-installed registry digest | absent/unknown write/table/digest mismatch STOP |
| `exact-federation-migration-input.v1` | migration-input HIN/HOUT / `.json` JSON + exact envelope | exact migration input assembler → installer/genesis/oracle/activation/closure | upstream artifact refs+digests (boundary, baseline/oracle, row partition+rows, lineage companion, movement ordinal+rows, key/highwater/idempotency, schema descriptor/registry, archive audit terminal, trust/custody, writepath), target schema descriptor, implementation commit/package, environment, installation/database/incarnation, migration algorithm version; untuk production-shaped full R4 chain wajib juga EM6 evidence manifest/report, EM7 accepted report, dan EM10 retirement evidence sesuai sequencing; fixture/rehearsal subset hanya valid dengan environment/scope label non-production exact | missing/wrong/drifted input STOP; content digest adalah satu-satunya `migrationArtifactSha256` |
| `exact-federation-migration-authorization.v1` | migration-authorization HIN / `.json` JSON + signed exact envelope | owner/owner-delegated signing authority → migration installer/oracle | owner decision XG-22 ref+digest, freeze scope, input digest, implementation/schema digest, environment/installation/incarnation/window/actor/session/device binding, predecessor evidence, expiry, trust/witness refs; no private key/secret | unsigned/expired/wrong environment/wrong input/secret present STOP; bukan operational cutover authorization |
| `exact-federation-migration-report.v1` | migration-report HOUT / `.json` JSON + exact envelope | sealed migration installer → activation/oracle/bridge/closure/owner evidence | input+authorization digests, migration id, state/journal/batch chain, lineage/count/digest reconciliation, schema/trigger inventory, genesis/audit/allocator evidence, crash/recovery evidence, environment | report cannot substitute input; digest/count/state mismatch STOP |
| `exact-federation-first-write-proof.v1` | first-write-proof HOUT / `.json` JSON + exact envelope | first-write rehearsal/proof harness atau runtime activation verifier → bridge/runtime allocator/closure | closed `proofPhase` exact, boundary/ordinal/input/report digests, highwater `N`, first runtime identity, proof `firstOrdinal=N+1`, commit group/ledger/lineage/audit linkage, negative/concurrency test ids, environment plus snapshot/incarnation/copy binding sesuai phase | absent/mismatch before operational report-relevant write STOP; rehearsal phase cannot satisfy production closure |
| `exact-federation-activation.v1` | activation-evidence conditional HOUT / `.json` JSON + exact envelope | activation verifier → runtime startup/bridge/closure | migration report pass, first-write proof, writepath registry digest/runtime build, owner/runtime decision refs, bridge consumer version, environment | treating it as owner operational cutover approval/production GO invalid; absent barrier STOP |
| `exact-federation-oracle-report.v1` | oracle-report HOUT / `.json` JSON + exact envelope | independent exact federation verifier → activation/closure/owner evidence | input/authorization/migration report/upstream/writepath/fixture refs, exact DB read-only snapshot binding, per-check pass/fail evidence, implementation package digest, oracle version, environment | oracle using runtime mutation composer as source of truth invalid; fixture PASS cannot promote production |
| `exact-federation-artifact-envelope.v1` | detached exact artifact envelope / `.json` JSON | exact artifact producer → exact artifact consumer/oracle | artifactRole/schema/version/content id/payload digest/canonicalization exact, producer/installation/database refs, signer key epoch, signature algorithm/domain, signature, witness refs | wrapper/container digest substituted for payload digest, wrong domain/signature/key epoch, or payload mutation STOP |

Representation decision R5: `exact-federation-artifact-envelope.v1` adalah detached metadata envelope. `payloadBytes` adalah **decimal string byte count** dari canonical payload bytes uncompressed yang di-digest; ia bukan raw payload, bukan base64 payload, bukan locator, bukan array bytes, dan bukan row stream. Payload canonical JSON adalah sibling byte/string part terpisah dalam transport/publication container. Envelope yang menyimpan payload embedded, envelope tanpa payload sibling, `payloadBytes` yang tidak sama dengan panjang byte payload, atau digest wrapper/container yang disubstitusikan untuk `payloadSha256` invalid. Row-stream/inline-rows representation tidak valid untuk family ini karena setiap payload exact federation adalah satu canonical JSON object. Transport boleh membungkus payload+envelope untuk storage/network, tetapi logical separation wajib dapat diverifikasi byte-exact dan tidak mengubah content identity.

First-write lifecycle decision R5: satu schema `exact-federation-first-write-proof.v1` dipakai dengan closed enum `proofPhase`:

| `proofPhase` | Legal binding | Evidence yang dipenuhi | Evidence yang tidak dipenuhi |
|---|---|---|---|
| `activation-rehearsal-proof` | payload `environment` non-production (fixture/rehearsal); `installationId`/`databaseInstanceId` rehearsal/disposable target; `snapshotOrIncarnationRef` mereferensikan rehearsal copy/snapshot, tidak pernah production incarnation | activation barrier rehearsal/fixture sebelum production activation | production first-write, production closure, XG `production-verified` |
| `production-first-write` | payload `environment=production`; actual production `installationId`/`databaseInstanceId`; `snapshotOrIncarnationRef` production incarnation exact plus migration input/report/activation chain digest binding | actual first exact runtime write/no-reuse/closure evidence | activation rehearsal precondition |

Field `proofPhase` wajib; absent atau unknown value fail-closed. Kedua phase memakai proof ordinal/highwater/commit-group/negative-test shape yang sama, tetapi binding target berbeda exact. Ini menghindari parallel schema tanpa menyamakan evidence. Activation evidence untuk barrier pre-production hash-bind `activation-rehearsal-proof` (bukan production-first-write); closure/production evidence wajib hash-bind `production-first-write` yang terjadi pada incarnation production actual. Matrix exact ada di section 2.5A item 3. Tidak ada auto-promotion.

Authorization note: signature owner pada `exact-federation-migration-authorization.v1` adalah semantic permission evidence. Signature pada generic exact artifact envelope adalah artifact authenticity/custody evidence. Satu tidak menggantikan yang lain; verifier memeriksa keduanya sesuai role.

### 2.5A XG-22 wire exactness R6

Koreksi R6 atas wire field family XG-22, byte-exact terhadap upstream `docs/ops/exact-lineage-migration-design-2026-12.md`:

1. **Incarnation reference mapping exact.** Payload common fields upstream memakai `snapshotOrIncarnationRef` (byte-exact, sibling dari `schemaVersion`/`algorithmVersion`/`environment`/`installationId`/`databaseInstanceId`/`createdAtUtcMicros`). Literal `productionIncarnationRef` yang tercetak pada candidate R5 adalah **invensi candidate-local, withdrawn tanpa alias** — pre-ratification tidak ada consumer, jadi tidak ada compatibility translation. Consumer yang menemukan `productionIncarnationRef` pada artifact baru fail-closed sebagai unknown field.
2. **`proofPhase` placement exact.** `proofPhase` adalah payload root member dari `exact-federation-first-write-proof.v1` canonical payload — sibling dari `schemaVersion`/`environment`/`snapshotOrIncarnationRef`, type closed string enum `activation-rehearsal-proof|production-first-write`, critical: ia berada di dalam canonical payload bytes sehingga tercakup `payloadSha256`; absent/unknown value adalah closed-schema violation fail-closed. Karena belum ada artifact production apa pun (pre-implementation), penambahan payload-critical field ini adalah amendment zero-cost yang tetap memerlukan owner ratification; ia bukan namespaced `extensions` additive dan tidak boleh dipindah ke sana karena extension tidak pernah critical.
3. **Activation proof reference fields exact.** Payload `exact-federation-activation.v1` yang mereferensikan first-write proof wajib memakai closed object shape `firstWriteProofRef` = tepat `{artifactSchema, contentId, payloadSha256, proofPhase}`: `artifactSchema` byte-equal `exact-federation-first-write-proof.v1`; `contentId` berbentuk `sha256:<64hex>`; `payloadSha256` 64 lowercase hex tanpa prefix; consistency machine hex(`contentId`) == `payloadSha256` modulo prefix; `proofPhase` wajib byte-equal dengan nilai `proofPhase` di dalam payload proof yang direferensikan. Phase discrimination exact menggantikan slash wording:

| consumer/binding | required `proofPhase` | wrong-phase result |
|---|---|---|
| `exact-federation-activation.v1` pre-production activation barrier | `activation-rehearsal-proof` | fail-closed |
| production closure/production-first-write evidence | `production-first-write` | fail-closed |
| any attempt to satisfy production closure with rehearsal proof | never valid | fail-closed |

Activation evidence **wajib** hash-bind `activation-rehearsal-proof` untuk barrier pre-production (sesuai upstream rehearsal-before-activation); closure/production evidence **wajib** hash-bind `production-first-write` pada incarnation production actual. Spoofing phase pada reference atau payload mismatch fail-closed.
4. **`evidenceClass` tidak berlaku untuk family XG-22.** Exact federation artifacts tidak memakai generic registry envelope section 1.2 dan tidak memakai `evidenceClass`; satu-satunya envelope wire adalah `exact-federation-artifact-envelope.v1` dengan payload canonical `report-federation-canonical-json-sha256-v1`. Referensi `evidenceClass` yang sebelumnya tercetak pada tabel `proofPhase` R5 withdrawn; environment/phase discrimination sepenuhnya dibawa payload fields upstream plus `proofPhase`.
5. **Trust/custody references = opaque digest references.** Referensi trust/custody evidence di dalam `exact-federation-migration-input.v1` adalah opaque: bentuk exact `{artifactSchema label, contentId sha256:<hex>}` yang divalidasi well-formedness dan presence-nya sesuai required-ref list upstream, **tanpa** schema validation terhadap artifact custody. Validasi schema XG-25 adalah gate terpisah milik custody lane dan bukan dependency exactness row XG-22. Inilah alasan family `xg22-exact-federation` dapat `contract-exact-candidate` sementara `xg25-signing-trust-custody` tetap conditional-deferred: tidak ada transitive schema dependency. Cryptographic trust-chain verification runtime (`archive-cutoff-trust-bundle.v1`) tetap wajib oleh upstream XG-22 sendiri dan orthogonal terhadap artifact-identity exactness registry ini.
6. **Golden vectors XG-22** — exact, recomputable.

**XV-P1 positive base artifact.** Payload exact ASCII bytes (226 bytes, tidak ada trailing newline, string JSON tunggal persis seperti tercetak):

```text
{"environment":"rehearsal","proofPhase":"activation-rehearsal-proof","schemaVersion":"exact-federation-first-write-proof.v1","snapshotOrIncarnationRef":"sha256:1111111111111111111111111111111111111111111111111111111111111111"}
```

Canonical interpretation: byte sequence persis isi fenced block di atas dikurangi newline framing fence; sha256 atas bytes itu wajib `1b6d0d62625439e9049e2d7654f27415ab9525a0104fce6255ea04cfc2859fc4`; decimal byte count `"226"`. Envelope positive object yang valid untuk payload ini (field values exact; canonical serialization envelope mengikuti upstream `report-federation-canonical-json-sha256-v1` — vector ini meminimumkan relasi byte-count/digest/phase, bukan canonicalization envelope):

```json
{
  "artifactRole": "first-write-proof",
  "artifactSchema": "exact-federation-first-write-proof.v1",
  "artifactVersion": "1",
  "artifactContentId": "sha256:1b6d0d62625439e9049e2d7654f27415ab9525a0104fce6255ea04cfc2859fc4",
  "payloadBytes": "226",
  "payloadSha256": "1b6d0d62625439e9049e2d7654f27415ab9525a0104fce6255ea04cfc2859fc4",
  "canonicalization": "report-federation-canonical-json-sha256-v1"
}
```

Consistency machine yang diuji vector: hex digest pada `artifactContentId` byte-equal `payloadSha256` modulo prefix `sha256:`; `payloadBytes` decimal string byte-equal panjang bytes payload; payload JSON parse menghasilkan object dengan `proofPhase:"activation-rehearsal-proof"` byte-exact.

**XV-N1..N8 exact mutation rules atas base XV-P1** (masing-masing cukup untuk reject):

| id | mutation exact atas base | rejection rule |
|---|---|---|
| XV-N1 | payload bytes dimasukkan embedded/inline/base64 sebagai member envelope | representation invalid — envelope adalah detached metadata |
| XV-N2 | `payloadBytes` diubah `"225"` atau `"227"` | byte-count mismatch |
| XV-N3 | `payloadSha256` diganti digest wrapper/container atau hex lain | digest mismatch atas payload bytes |
| XV-N4 | member `proofPhase` dihapus dari payload atau diganti `"production"` | closed-schema violation / unknown enum |
| XV-N5 | envelope+payload XV-P1 (rehearsal phase) dipakai memenuhi production closure binding | phase mismatch per matrix item 3 |
| XV-N6 | payload memakai member `productionIncarnationRef` menggantikan `snapshotOrIncarnationRef` | withdrawn literal — unknown field |
| XV-N7 | `artifactContentId` hex berbeda dari `payloadSha256` modulo prefix | consistency violation |
| XV-N8 | payload di-canonicalize/digest memakai boundary canonicalization alih-alih `report-federation-canonical-json-sha256-v1` | canonicalization-domain confusion | Selain itu annotation-leakage negative exact wajib: envelope dengan `artifactRole` memuat annotation (`first-write-proof HOUT`, trailing whitespace, atau token closed-enum lain) invalid — wire role tidak pernah annotated.

Consumer implementation yang tidak reject satu pun mutation invalid.

### 2.6 Signing/trust custody artifacts XG-25

Rows berikut mendaftarkan family yang diperkenalkan `docs/ops/signing-trust-custody-runbook-2026-12.md`. Schema spelling memakai prefix `kasir-sendiri.` persis seperti runbook; jangan dinormalisasi menjadi dot/dash variant lain. Family ini memakai default `kasir-sendiri-canonical-json-sha256-v1`. Remediasi upstream kini mempunyai implementation-exact nested object contract §5.2A/§5.2B; registry tidak menduplikasi seluruh nested schema itu, tetapi validator Lane 28 yang nanti dibuka wajib memperlakukan contract itu sebagai schema detail candidate yang diratifikasi, bukan hanya tabel prose §5.4–§5.7.

R5 normalization state: empat rows custody di bawah adalah **conditional-deferred-upstream-moving**, bukan normalized exact-final. Alasannya trust-custody remediation R3 dan disposition crypto-adversarial upstream masih bergerak/belum terintegrasi-diratifikasi pada inspeksi R5. Controlled vocabulary di bawah menutup dead-end `family/kind/role` sebagai candidate exact, tetapi tidak mengubah state rows menjadi production acceptance. Consumer yang membutuhkan custody rows sebagai implementation authority sebelum revalidation/remediation ratified harus fail-closed. Signature operational memakai preimage `utf8(domainLabel) || 0x00 || raw32(canonicalPayloadHash)`, dengan `canonicalPayloadHash` sama dengan root digest artifact, dengan domain exact:

| artifact kind | domain label exact |
|---|---|
| key custody catalog | `kasir-sendiri/signing-trust-custody/key-custody-catalog/v1` |
| key ceremony witness transcript | `kasir-sendiri/signing-trust-custody/key-ceremony-transcript/v1` |
| artifact custody event | `kasir-sendiri/signing-trust-custody/artifact-custody-event/v1` |
| verification report | `kasir-sendiri/signing-trust-custody/verification-report/v1` |


Controlled vocabulary candidate `custody-artifact-vocabulary.v1` untuk nested `artifactObject`/subject:

1. `family` adalah closed enum exact berikut, tanpa alias: `archive-boundary`, `copyforward`, `em6-em10`, `bridge-report`, `exact-federation`, `signing-trust-custody`, `ws01-owner-correction`, `ws04-rehearsal`, `owner-packet`, `artifact-cas`, `partition-registry`, `native-domain-evidence`.
2. Family mapping machine-exact: per-row custody family adalah machine field `custodyFamily` pada `artifactRowModel.rows[]`, dihasilkan oleh versioned rule `custody-family-assignment.v1` (exact-match table + longest-prefix ordered table; lihat currency block). Prose ringkasnya: `archive-boundary` untuk rows `archive-cutoff-*`/`archive-cutover-*`; `copyforward` untuk rows `copyforward-*` kecuali cost/owner-correction artifacts; `em6-em10` untuk rows `em6-*`/`em7-*`/`em10-*`; `bridge-report` untuk rows `bridge-*`/`report-*`/`federated-*`/`xg-closure-*`; `exact-federation` untuk `exact-federation-*`; `signing-trust-custody` untuk `kasir-sendiri.*`; `ws01-owner-correction` untuk `movement-cost-reconstruction-proof.v1` dan `movement_cost_owner_corrections`; `ws04-rehearsal` untuk `ws04-*`; `owner-packet`, `artifact-cas`, dan `partition-registry` reserved-deferred sampai family machine artifacts dinormalisasi; `native-domain-evidence` diatur oleh out-of-map versioned exception pada currency block (bukan family mapping).
3. Untuk artifact yang mempunyai row registry, `kind` wajib byte-equal dengan `artifactSchema` registry row, dan `role` wajib byte-equal dengan machine field `artifactRole` (canonical wire role, tanpa annotations) pada `artifactRowModel.rows[]` untuk schema itu. Direction/hardness/evidence annotations HIN/HOUT/conditional/mandatory/evidence adalah machine metadata `roleAnnotations`, tidak pernah menjadi bagian wire role; annotated role pada wire invalid. Tidak ada synonyms atau normalized casing. Untuk native evidence tanpa row registry, `kind` wajib byte-equal dengan native `schemaRef` exact pada domain contract dan `role` wajib role native exact; bila domain contract tidak menyatakan role machine-readable, artifact itu belum boleh dipakai sebagai production custody evidence.
4. `contentId`/`contentDigest` mengikuti digest rule registry: untuk canonical JSON/JSONL registry-covered artifacts, content identity adalah digest logical uncompressed payload menurut artifact contract; untuk native/non-JSON artifact, native internal digest tidak menggantikan external reference digest yang dinyatakan digest override note. Prefix `sha256:` hanya pada `contentId`; `contentDigest` lowercase hex tanpa prefix.
5. Signing-key exception: `subject.kind:"signing-key"` tidak memakai `artifactObject`, tidak memiliki `family/kind/role/contentId` artifact, dan tidak boleh merepresentasikan private-key copy sebagai artifact. Public fingerprint tetap key evidence, bukan artifact content digest.
6. Packet composition: `subject.kind:"packet"` memakai ordered `artifactRefs[]` berisi `digestRef` 1–256 untuk artifact anggota packet. Packet tidak mempunyai satu `artifactContentId` monolitik pada vocabulary v1, tidak memiliki `artifactObject` root, dan validity dievaluasi dari member refs+digests plus artifact evidence companions.
7. Unknown family/kind/role, deprecated alias, unbounded/empty string, registry-covered schema yang diberi family salah, native schemaRef tanpa domain role machine-readable, atau packet yang menyuntikkan artifact root monolitik => fail-closed. Vocabulary ini candidate R5 dan tidak menjadi production acceptance selama rows custody conditional-deferred.

Namespace dua-bentuk exact R6 (menutup ambiguity byte): **artifact schema name** custody memakai dotted form `kasir-sendiri.signing-key-custody-catalog.v1` persis seperti upstream runbook; **signature domain label** memakai path form `kasir-sendiri/signing-trust-custody/key-custody-catalog/v1`. Keduanya namespace berbeda untuk purpose berbeda; keduanya upstream-exact; tidak ada normalization/toggling di antara keduanya, dan menggunakan salah satu pada posisi yang lain invalid. `kind` pada vocabulary byte-equal dengan **dotted artifactSchema** row registry. Machine vocabulary versioned:

```json
{
  "schema": "custody-artifact-vocabulary.v1",
  "vocabularyVersion": "r6-2026-12-v1",
  "familyEnum": ["archive-boundary","copyforward","em6-em10","bridge-report","exact-federation","signing-trust-custody","ws01-owner-correction","ws04-rehearsal","owner-packet","artifact-cas","partition-registry","native-domain-evidence"],
  "kindRule": "byte-equal artifactSchema row registry untuk artifact registry-covered; byte-equal native schemaRef untuk native-domain-evidence",
  "roleRule": "byte-equal artifactRowModel.rows[].artifactRole machine field — canonical wire role tanpa annotations — untuk artifact registry-covered (bukan prose matrix cell, bukan matrixRoleText); native evidence tanpa role machine-readable pada domain contract tidak boleh menjadi production custody evidence",
  "contentIdRule": "prefix sha256: hanya pada contentId; contentDigest lowercase hex tanpa prefix",
  "rowTableRef": "currency block artifactRowModel.rows adalah machine-generated row table authoritative untuk family/kind/role/normalizationState/custodyFamily mapping; artifactRole adalah canonical wire role satu-satunya authority, matrixRoleText provenance-only; drift antara matrixRoleText dan prose matrix pre-slash cell invalid dan drift-checked mechanically per revision",
  "nativeSchemaRefInventory": [
    {"nativeSchemaRef": "em6-relocation-event/v1", "domain": "em6-streaming", "roleStatus": "native-role-prose-only-not-machine-enum"},
    {"nativeSchemaRef": "kasir-sendiri/signing-trust-custody/artifact-custody-chain-link/v1", "domain": "signing-trust-custody", "roleStatus": "chain-internal-not-artifact-row"},
    {"nativeSchemaRef": "kasir-sendiri/signing-trust-custody/artifact-custody-chain-genesis/v1", "domain": "signing-trust-custody", "roleStatus": "chain-internal-not-artifact-row"},
    {"nativeSchemaRef": "archive-cutoff-trust-bundle.v1", "domain": "archive-boundary", "roleStatus": "registry-row-exists-use-row-not-native"}
  ],
  "inventoryRule": "native-domain-evidence kind harus byte-equal salah satu nativeSchemaRef di atas atau schemaRef yang dinyatakan machine-readable pada domain contract ratified; selain itu fail-closed",
  "rowsConditionalNote": "empat rows custody tetap conditional-deferred-upstream-moving sampai trust remediation dan owner disposition settle; vocabulary ini tidak mengubah state rows"
}
```

| artifactSchema | role / canonical filename-mediaType | producer → consumer | digest/binding wajib | failure behavior |
|---|---|---|---|---|
| `kasir-sendiri.signing-key-custody-catalog.v1` | key-custody-catalog external evidence / `.json` JSON | owner/custodian evidence process → trust-bundle adapter/verifier/owner packet/closure | exact closed root/nested object shape §5.2A/§5.2B, environment/installation, catalog sequence+previous digest, epoch ordinal monotonic, public key/fingerprint recompute, exactly-one-active production epoch, valid-from/until transcript digests, previous-epoch digest formula/golden vector, externally captured fingerprint/source class, ownerDecisionRefs/policyRefs/correctionOfCatalogDigest, custody copy entries; no private key/hash private key | chain gap/rollback/fork, fingerprint reuse, wrong source class, zero/multiple active operational pass, secret present STOP |
| `kasir-sendiri.signing-key-ceremony-transcript.v1` | key-ceremony-transcript witness evidence / `.json` JSON | ceremony operator/witness/custodian → catalog/custody ledger/verifier/owner packet | exact closed root/nested object shape §5.2A/§5.2B, transcript sequence+previous digest, ceremony kind exact, ownerDecisionRefs, participant/subject/procedure/execution context, ordered steps, artifact refs, deviations, secret scan, controlled witness mode/attestation artifact/owner deviation binding, transcriptDigest | bare label as production witness, unapproved deviation, missing chain/digest, secret leak STOP |
| `kasir-sendiri.artifact-custody-event.v1` | artifact-custody-event ledger / `.jsonl` JSONL | custodian/operator artifact process → verification report/trust validation/owner packet/closure | exact closed root/nested object shape §5.2A/§5.2B, ledger id, sequence+previous event digest, artifact object content id/digest/environment/incarnation required-nullable, closed action enum `create/verify/relocate/backup/restore-verify/approve-destruction/destroy/quarantine`, action endpoint matrix `fromCustody`/`toCustody`, verification object, native evidence refs, witness/owner refs; JSONL newline framing excluded from event digest | sequence gap/fork, content mismatch, missing critical witness/policy ref, malformed JSONL/canonical line STOP |
| `kasir-sendiri.signing-trust-verification-report.v1` | signing-trust-verification-report HOUT / `.json` JSON | independent trust/custody verifier → owner packet/trust-bundle validation/closure | exact closed root/nested object shape §5.2A/§5.2B, subject artifact digest/binding, trusted fingerprint source class+capture/catalog digests, trust bundle digest when applicable, verifier identity/version/independence, closed checkId registry canonical order, exact `XG25_*` failure codes/`failureReasons[]` aggregation, negative drill refs, outcome exact `pass/fail-closed/quarantined` | `pass-with-gaps` invalid; `artifact-root`/`database-under-verify` trusted source pass invalid; checks missing/outcome inconsistency STOP |

Digest override note untuk family XG-25: runbook mendefinisikan `catalogDigest`, `transcriptDigest`, `eventDigest`, dan `reportDigest` sebagai field embedded, tetapi input root digest explicitly menghilangkan root digest property itu dan root `signature` tanpa stripping recursive pada nested refs. Karena itu pola ini tidak melanggar larangan circular self-embedding registry: digest tetap dihitung atas unsigned canonical object, bukan bytes yang memuat digest itu sendiri. JSONL newline pada custody event hanya framing transport dan tidak ikut event digest. Jangan mencampur dua digest level: root object digest untuk empat evidence JSON memakai canonical object bytes; `digestRef`/`evidenceRef` Lane 25 memakai canonical bytes bila targetnya object JSON operational, tetapi final file bytes bila targetnya file/artifact non-JSON atau native artifact dengan internal streaming/content-id contract berbeda. Native internal artifact digest tidak menggantikan reference digest eksternal Lane 25.

Custody artifacts adalah operational evidence inputs/companions. Mereka tidak menggantikan `archive-cutoff-trust-bundle.v1`, native `em6-relocation-event/v1`, backup verification evidence, copy governance forms, atau artifact bytes/content digest sebagai authority. Mereka mereferensikan native evidence by digest; mismatch content tidak pernah dapat “disahkan” oleh custody event. Private-key copy bukan content-bearing artifact dan tidak boleh direpresentasikan sebagai `artifact-custody-event.v1` atau dimasukkan ke `artifacts[]` transcript; canonical representation v1 hanya transcript `subject.kind:"signing-key"` plus `custodyCopies[]` catalog, tanpa private-key bytes/hash dan tanpa fingerprint-as-content-digest.

### 2.7 WS-04 production-copy rehearsal artifacts

Rows berikut hanya mendaftarkan artifact WS-04 yang mempunyai schema/version exact pada integrated design. Mereka adalah rehearsal evidence, bukan production evidence. Semantic phase/gate/custody WS-04 tetap milik `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md`; registry tidak mengubah owner thresholds, XG-27/XG-28, atau production migration GO. Artifact roles WS-04 lain yang belum mempunyai schema exact tetap deferred di section 2.8.

R5 normalization state: tiga rows di bawah adalah **conditional-deferred-upstream-moving**, bukan normalized exact-final. WS-04 remediation R2 branch telah bergerak tetapi belum terintegrasi/diratifikasi pada inspeksi R5, dan remediation itu dapat mengubah taxonomy data/copy measurement. Karena itu contract reconciliation berikut adalah pin-faithful candidate terhadap desain pada provenance pin, bukan klaim final atas upstream moving target.

R5 candidate taxonomy reconciliation pada pin:

1. Untuk WS-04 rows, `artifactPurpose` adalah field equivalent authoritative yang menggantikan generic `evidenceClass`; writer artifact WS-04 baru tidak menulis `evidenceClass` ganda. Compatibility mapping one-way untuk consumer lintas registry: `contract-fixture`↔`contract-fixture`, `readiness`↔`readiness-evidence`, `production`↔`production-evidence`, `diagnostic`↔`diagnostic`. `rehearsal-evidence` tidak mempunyai padanan dalam generic `evidenceClass` dan tidak boleh dipetakan ke `readiness`; consumer lama yang tidak memahami `artifactPurpose` harus fail-closed.
2. **R6 reversal — transitional enum TIDAK distandardisasi.** Keputusan R5 yang mencetak transitional enum `synthetic|production-copy-pure|controlled-write-diagnostic|production-live` **withdrawn**: independent review WS-04 remediation R2 (terintegrasi pada pin) menolak literal `production-copy-pure`/`controlled-write-diagnostic` dan menggantinya dengan axis orthogonal `copyRole`/`mutationOverlay`/`trackClass`/`admissibilityClass`, sementara pinned upstream design masih memuat literal transitional itu dan remediation final belum terintegrasi. Karena taxonomy upstream unsettled, registry **tidak memilih dan tidak menstandardisasi enum mana pun** untuk dimensi copy/mutation: tiga rows WS-04 adalah **explicitly blocked** — identity inventory saja, fail-closed untuk setiap consumption, sampai remediation taxonomy terintegrasi/diratifikasi dan revalidation artifact owner-dispositioned memilih taxonomy final.
3. Rule sementara yang machine-safe: artifact WS-04 yang ditulis terhadap pinned upstream taxonomy (`synthetic|production-copy|production-live` plus literal transitional yang ada pada pin) **tidak** memperoleh acceptance dari registry ini; writer baru tidak boleh menulis apa pun atas otoritas registry; remediation-direction axes (`copyRole`/`mutationOverlay`/`trackClass`/`admissibilityClass`) dicatat sebagai arah upstream non-normatif, bukan schema registry. `artifactPurpose` tetap authoritative untuk rows sesuai pinned upstream dan mapping one-way pada item 1 tetap valid pada level identity.

| artifactSchema | role / canonical filename-mediaType | producer → consumer | digest/binding wajib | failure behavior |
|---|---|---|---|---|
| `ws04-rehearsal-run-manifest.v1` | rehearsal-run-manifest HOUT / `.json` JSON | WS-04 harness/operator → owner packet, XG-27/XG-28 evidence reviewer, closure support | run/rehearsal/candidate/copy identity, migration mode, copy topology, source backup/content scope/restore evidence, phase entries, artifact inventory content ids/digests/byte counts/schema versions/producers/custody/redaction/retention/environment/dataClass/artifactPurpose, measurement/failure/deviation/oracle/custody refs, witness/actor refs | wrong environment/dataClass, missing zero-row/deviation refs, artifact digest/custody mismatch, rehearsal-as-production substitution STOP |
| `ws04-rehearsal-deviation-log.v1` | rehearsal-deviation-log mandatory HOUT / `.json` JSON object berisi `rows[]` | WS-04 harness/operator → run manifest/owner packet/XG-27 evidence reviewer | run/candidate/migration mode/phase binding, contractRef, deviation class, redacted description, actor/witness/timestamps, affected artifact/measurement refs, impact, owner disposition refs; explicit zero-row artifact plus empty-set digest when no deviations | absent log never means zero deviations; owner-pending row without written disposition, invalidating accepted deviation, raw production rows, or failure disguised as deviation STOP |
| `ws04-report-oracle-reconciliation.v1` | rehearsal-report-oracle-reconciliation HOUT / `.json` JSON | independent WS-04 oracle harness → run manifest/owner packet/bridge readiness assessment | frozen query matrix refs/digests, oracle artifact refs, router artifact refs, comparison results, exact mismatch/provenance counts/digests, snapshot/phase/environment/dataClass binding, performance measurements | non-independent oracle, changed query matrix without amendment, sampling substitution, numeric/provenance/error mismatch, mixed epoch, partial export STOP |

Deviation representation decision R5 (pin-faithful candidate): `ws04-rehearsal-deviation-log.v1` adalah canonical JSON object berisi `rows[]`, bukan JSONL/row-stream. Root wajib memuat `artifactSchema`, `artifactRole`, `artifactVersion`, `canonicalization`, `mediaType`, `producer`, `environment`, `dataClass`, `artifactPurpose`, `runId`, `candidateId`, `migrationMode`, `rowCount` decimal string, `rowsDigest`, dan `rows`. Setiap row mempertahankan `schemaVersion="ws04-rehearsal-deviation-log.v1"` persis sama dengan root schema version untuk compatibility dengan logical row contract upstream. `rows[]` canonical order adalah ascending UTF-16 by `deviationId`; duplicate/missing ordering fail-closed. `rowsDigest` exact adalah lowercase hex sha256 atas byte concatenation `ascii("ws04-rehearsal-deviation-log-rows/v1") || 0x00 || concat(u64be(byteLength(canonicalRowBytes)) || canonicalRowBytes)` untuk setiap row dalam canonical order; untuk zero rows concatenation row kosong sehingga `rowCount="0"`, `rows=[]`, dan `rowsDigest` wajib constant exact `f23c06057f12b1030245e490cea8312d5e1183af951c01c4bfb34f912572d080`. JSONL newline stream, absent log, rowCount mismatch, row-level schemaVersion mismatch, unsorted rows, atau empty rows tanpa constant digest fail-closed/evidence-incomplete. Wire schema R7 — **byte-preserved upstream decision**: registry mempertahankan exact logical row contract upstream `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` section 5.3 tanpa rename/omit; bukan registry-normalized wire. Row object closed tepat 22 fields berikut (21 wajib + `dispositionRef` nullable yang wajib hadir sebagai key dengan nilai null bila tidak ada) — unknown/missing field invalid:

| field | type/nullability exact | rule |
|---|---|---|
| `schemaVersion` | string | byte-equal constant `ws04-rehearsal-deviation-log.v1` (sama dengan root schema version sesuai upstream) |
| `deviationId` | string(1..128) | unique dalam log; canonical ordering key |
| `runId` | string(1..160) | inherited: byte-equal root `runId` |
| `candidateId` | string(1..160) | inherited: byte-equal root `candidateId` |
| `migrationMode` | string(1..80) | inherited: byte-equal root `migrationMode` |
| `phaseId` | string(1..80) | phase identifier run |
| `contractRef` | string(1..400) | clause/section exact yang disimpangi |
| `deviationClass` | closed enum string | upstream exact: `scope\|environment\|procedure\|evidence-shape\|schedule` |
| `descriptionRedacted` | string(0..2000) | counts/classes/refs saja; raw production rows forbidden |
| `reason` | string(1..2000) | alasan tertulis deviation |
| `actorRef` | string nullable | digest-ref `sha256:`+64hex atau null sesuai redaction class (registry tightening atas upstream) |
| `witnessRefs` | array cardinality 0..16 | tiap item digest-ref `sha256:`+64hex |
| `occurredAtUtc` | string(1..64) | timestamp UTC non-empty; format exact ISO-8601 `YYYY-MM-DDTHH:MM:SSZ` opsional fractional seconds adalah registry tightening candidate atas upstream logical type |
| `recordedAtUtc` | string(1..64) | sama; `recordedAtUtc` tidak boleh mendahului `occurredAtUtc` |
| `affectedArtifactRefs` | array cardinality 0..64 | tiap item digest-ref `sha256:`+64hex |
| `affectedMeasurementRefs` | array cardinality 0..64 | tiap item digest-ref `sha256:`+64hex |
| `impactOnEvidence` | closed enum string | upstream exact: `none\|partial\|invalidating` |
| `disposition` | closed enum string | upstream exact: `owner-pending\|owner-accepted\|owner-rejected` |
| `dispositionRef` | string nullable | digest-ref `sha256:`+64hex atau null; consistency machine (registry tightening atas upstream "bila ada"): `owner-pending` ⇒ null; `owner-accepted`/`owner-rejected` ⇒ non-null |
| `environment` | string(1..40) | inherited: byte-equal root `environment` |
| `dataClass` | string(1..80) | inherited: byte-equal root `dataClass`; taxonomy unsettled — tidak ada enum distandardisasi registry selama rows blocked |
| `artifactPurpose` | string(1..80) | inherited: byte-equal root `artifactPurpose` |

Inheritance consistency machine: enam inherited fields (`runId`, `candidateId`, `migrationMode`, `environment`, `dataClass`, `artifactPurpose`) pada setiap row wajib byte-equal nilai root; mismatch fail-closed. Root object closed tepat `{artifactSchema, artifactRole, artifactVersion, canonicalization, mediaType, producer, environment, dataClass, artifactPurpose, runId, candidateId, migrationMode, rowCount, rowsDigest, rows}` dengan types: `artifactSchema` byte-equal constant; `artifactRole` byte-equal `rehearsal-deviation-log`; `artifactVersion` decimal string `"1"`; `canonicalization` byte-equal `crossdesign-canonical-json.v1`; `mediaType` byte-equal `application/json`; `producer` string(1..160); `rowCount` decimal string canonical (`-?(0|[1-9][0-9]*)` tanpa sign untuk count) byte-equal panjang `rows`; `rowsDigest` 64 lowercase hex tanpa prefix; `rows` array berisi row objects dalam canonical order ascending UTF-16 by `deviationId` (duplicate/missing ordering fail-closed). Canonical row bytes adalah `crossdesign-canonical-json.v1` (section 0B.1) atas row object; `rowsDigest` formula persis seperti teks di atas.

Semantic-loss note owner-facing: tidak ada — shape ini byte-preserving terhadap upstream logical contract; satu-satunya tightening registry adalah digest-ref typing actor/witness/affected refs, timestamp format, dan dispositionRef consistency, semuanya dinyatakan eksplisit sebagai tightening, bukan perubahan semantic.

Golden vectors exact recomputable. DV-P0 zero-row object: `rowCount="0"`, `rows=[]`, `rowsDigest` wajib constant `f23c06057f12b1030245e490cea8312d5e1183af951c01c4bfb34f912572d080` (recompute-verified). DV-P1 one-row synthetic: row object exact (canonical interpretation: object JSON persis members/values berikut):

```json
{"actorRef":"sha256:2222222222222222222222222222222222222222222222222222222222222222","affectedArtifactRefs":[],"affectedMeasurementRefs":[],"artifactPurpose":"rehearsal-evidence","candidateId":"CAND-SYNTHETIC-0001","contractRef":"ws04-production-copy-rehearsal-design-2026-12.md#5.3","dataClass":"synthetic","descriptionRedacted":"measurement artifact count 1 unavailable; no raw rows","deviationClass":"evidence-shape","deviationId":"D-0001","disposition":"owner-pending","dispositionRef":null,"environment":"rehearsal","impactOnEvidence":"none","migrationMode":"rehearsal-copy","occurredAtUtc":"2026-12-18T00:00:00Z","phaseId":"P-closeout","reason":"synthetic fixture measurement gap","recordedAtUtc":"2026-12-18T00:00:01Z","runId":"RUN-SYNTHETIC-0001","schemaVersion":"ws04-rehearsal-deviation-log.v1","witnessRefs":["sha256:3333333333333333333333333333333333333333333333333333333333333333"]}
```

Canonical bytes row ini panjang **896** bytes dan `rowsDigest` wajib `b74ee34b5f74d06a84afd780449f2e74fc994b22d54f6924f49d2cf613f8130c`. Negative exact DV-N1..N9 mutation rules atas base DV-P1/DV-P0:

| id | mutation exact | rejection rule |
|---|---|---|
| DV-N1 | log direpresentasikan JSONL/row-stream alih-alih object-with-rows | representation invalid |
| DV-N2 | log absent dibaca sebagai zero deviations | absent log = evidence-incomplete |
| DV-N3 | rows tidak sorted ascending UTF-16 by deviationId / duplicate deviationId | ordering/uniqueness violation |
| DV-N4 | row `schemaVersion` berbeda dari root constant | schemaVersion mismatch |
| DV-N5 | `disposition:"owner-pending"` dengan `dispositionRef` non-null, atau `owner-accepted`/`owner-rejected` dengan null | disposition consistency violation |
| DV-N6 | `rowCount` tidak byte-equal panjang rows | count binding violation |
| DV-N7 | zero-row object tanpa constant digest `f23c0605…` | empty-set digest violation |
| DV-N8 | row memuat unknown field atau missing satu dari 22 fields (termasuk `dispositionRef` null) | closed-shape violation |
| DV-N9 | row `impactOnEvidence:"invalidating"` diterima sebagai evidence valid | invalidating deviation tidak pernah evidence valid |

Keputusan ini tetap explicitly-blocked bersama rows WS-04 sampai remediation taxonomy/wire upstream diratifikasi; wire schema lengkap di atas adalah candidate exact untuk drift-check/validator, bukan license production.

WS-04 rows tidak menjadi production evidence karena signed atau schema-valid. `environment`/`dataClass`/`artifactPurpose` adalah critical binding; promoting controlled rehearsal evidence into production seal, activation, operational cutover, XG `production-verified`, atau migration input semantic authority harus fail-closed.

### 2.8 Integrated-scope boundary dan deferred correction surface

1. `xg25-signing-trust-custody-packet` adalah logical packet composition, bukan satu artifact schema/file monolitik. Ia tidak mempunyai `artifactContentId` tunggal dalam registry v1; packet validity dievaluasi dari catalog/transcript/custody-event/verification-report/native-evidence refs dan digest chain masing-masing.
2. Negative drill report belum mempunyai independent artifact schema pada runbook terintegrasi. Ia hanya registered sebagai reference/evidence input pada verification report sampai Lane 25 atau amendment owner menghasilkan schema versioned. Jangan menganggap prose drill ad hoc machine-valid.
3. Owner packet machine artifact, artifact CAS copy/restore/verification/relocation/retention/destruction artifact schemas, EM7+ proposal formats, dan WS-04 artifact roles tanpa schema exact **out of scope normalization registry v1** walaupun dokumen upstream mereka sudah terintegrasi/atau dikoreksi pada `integrate/keeper` yang diinspeksi. Alasannya bukan lagi ketiadaan dokumen, melainkan status owner-ratification/correction/supplemental-gate yang belum final dan belum adanya schema artifact machine-complete untuk family tersebut. Rows WS-01/WS-04 yang didaftarkan di atas hanya coordination candidate; rows bridge/projection/scale lama tetap candidate contract dan tidak boleh dibaca sebagai final CAS/EM7+/WS-04 schema. Menambah/mengubah family itu memerlukan refreshed registry amendment setelah owner-ratified/correction-scoped schema ada.
4. Partition executable spec menyatakan `tableBindings[]` pada selection matrix sebagai dependency additive/amendment dan generated full registry entries belum machine-complete. Registry v1 tidak menganggap shape final `tableBindings[]` settled; implementation matrix wajib fail/STOP sampai schema itu diratifikasi/versioned.
5. Exact federation family didaftarkan sebagai coordination candidate. Ia tidak membatalkan hard gates XG-22, XG-19, schema allocation, writepath refactor, production artifact availability, WS-04 rehearsal, owner authorization, atau operational cutover gates.
6. `exact-genesis-binding.v1` dari draft R4 awal **de-registered/superseded sebelum ratifikasi** oleh `exact-federation-migration-input.v1` sebagai `migrationArtifactSha256`. Ia tidak terdaftar sebagai artifact production, tidak boleh menjadi root paralel, dan consumer yang menemukannya pada artifact baru harus fail-closed sebagai unknown/unsupported schema kecuali owner-approved compatibility translation eksplisit ada.
7. `exact-federation-first-write-proof.v1` tidak lagi lifecycle-ambiguous pada candidate R5: satu schema memakai closed `proofPhase` `activation-rehearsal-proof|production-first-write` sesuai section 2.5. Yang tetap dikunci: fixture/rehearsal proof tidak pernah memenuhi production first-write/closure evidence, dan production evidence harus terikat actual production incarnation/input/report/activation chain. Owner/ratifier masih dapat menolak one-schema decision dan meminta role/version split, tetapi absence of decision bukan lagi contract ambiguity di registry candidate ini.
8. WS-04 rehearsal evidence adalah gate/decision-support evidence, bukan semantic lineage input. Registry v1 tidak menambahkan WS-04 run/oracle refs ke `migrationArtifactSha256` minimum; apakah owner authorization atau XG closure evidence wajib hash-bind refs itu tetap pertanyaan ratification terpisah. Jangan mempromosikan rehearsal artifact menjadi production artifact hanya karena schema valid.
9. `R4-REG-RETENTION-DEPENDENCY-ORDER-GATE` adalah gate bernama untuk menutup dimensi ADV-06 yang belum ada di matrix: versioned artifact lifecycle registry dengan per-artifact `retentionClass`, `lifecycleState`, `dependencyOrderRank` atau predecessor refs machine-readable, cleanup/destruction interaction, dan CAS/native evidence mapping. Gate ini memerlukan input artifact-CAS remediation/owner-ratified schema dan output berupa amendment registry/versioned generated contract. Sampai output itu ada, ADV-06 tidak boleh diklaim closed-by-contract dan consumer yang memerlukan retention/dependency-order exact harus fail-closed.

## 3. Namespace literal yang tidak boleh type-confused

1. Migration partition authoritative tetap exact: `EXACT_ACTIVITY_COPY`, `BASELINE_EFFECT`, `REFERENCE_COPY`, `ARCHIVE_ONLY_DETAIL`, `REJECT_QUARANTINED`.
2. Report route classification authoritative berada di namespace berbeda: `REPORT_ROUTE_ARCHIVE_ONLY`, `REPORT_ROUTE_EXACT_ONLY`, `REPORT_ROUTE_CROSSING`. Jika compatibility UI/wire lama memakai literal pendek `ARCHIVE_ONLY|EXACT_ONLY|CROSSING`, field name wajib `reportRoute` atau `classification`, bukan `partition`.
3. Bridge visibility labels `COPY_FORWARD_ACTIVITY`, `ARCHIVE_ONLY`, `QUARANTINED` hanya compatibility/read-model dan wajib dibungkus object `{visibilityLabel, translationMapVersion}`; literal itu tidak valid pada field `partition`.
4. Negative tests wajib membuktikan JSON/DDL/API yang menaruh `ARCHIVE_ONLY` pada `partition` atau `ARCHIVE_ONLY_DETAIL` pada `reportRoute` ditolak sebagai type confusion.

## 4. Completeness proof level archive-only

`copyforward-archive-only-complement.v1` wajib menyimpan per table/report-family:

```text
completenessProofLevel = ROW_KEY_STREAM | AGGREGATE_DIGEST_SUFFICIENT | NOT_REPORT_RELEVANT
rowKeyStreamRef?:artifactRef
setDifferenceEquationRef:string
orderingVersion:string
count, canonicalKeyDigest, canonicalRowDigest?, firstKey?, lastKey?, typedBoundaryRef
```

Aturan exact:

1. `ROW_KEY_STREAM` wajib bila report/projection perlu row-level derivation, dedupe logical identity, audit lineage, movement/journal/receivable/clearing/opname reconstruction, atau negative substitution test tidak dapat dibuktikan dari aggregate.
2. `AGGREGATE_DIGEST_SUFFICIENT` hanya untuk terminal evidence yang registry nyatakan non-report-relevant atau hanya aggregate-count relevant, tanpa reverse lookup operational/report detail.
3. `NOT_REPORT_RELEVANT` tetap memerlukan count/key digest untuk completeness partition tetapi tidak menjadi serving universe projection.
4. Set difference wajib membuktikan: `archiveUniverse(table,H) - copiedRows(table,rowPartitionManifest) == archiveOnlyRows(table,complementProof)` dengan count dan canonical key digest cocok; ordering digest memakai canonical key ordering, bukan insertion order.
5. Negative substitution wajib mengganti aggregate-only dengan row-key requirement dan sebaliknya; verifier harus fail.

## 5. Evidence states dan environment promotion

Evidence state machine untuk artifact/gate:

```text
unresolved -> resolved-doc -> implemented -> rehearsed -> production-verified
                                               \-> not-applicable-approved
```

1. `resolved-doc` berarti dokumen/schema ada; tidak membuktikan code.
2. `implemented` memerlukan test ids di HEAD implementation dan artifact contract fixture.
3. `rehearsed` memerlukan rehearsal production-shaped evidence id dan environment `rehearsal`.
4. `production-verified` memerlukan production evidence id, production snapshot binding, owner witness, dan closure references.
5. `not-applicable-approved` memerlukan owner decision ref, scope exact, reason code, dan negative proof bahwa gate memang tidak applicable. Ia bukan escape hatch “relevant”.

Tidak ada auto-promotion. Evidence pada environment lebih rendah tidak pernah mengisi state lebih tinggi.

## 6. Compatibility dan versioning

1. Major semantic/digest/canonicalization change => schema version baru dan consumer lama reject.
2. Minor additive hanya field non-critical dalam `extensions.x.*`; consumer v1 boleh reject.
3. Schema alias lama adalah input translation-only bila mapping eksplisit ada; artifact baru tidak boleh menulis alias.
4. Registry sendiri memakai schema logical `cross-design-artifact-registry.v1`. Perubahan entry critical adalah major amendment dan memerlukan owner ratification ulang.
5. Registry tidak membuat artifact implementation ada; ia hanya kontrak yang harus dibuktikan lane implementation/rehearsal/production.

## 7. Golden vectors minimum registry

Golden vector positive/negative wajib dibuat saat implementation lane dibuka, meliputi: schema valid, `.jsonl` suffix pada `artifactSchema` reject, `baseline-artifact.v1` alias reject, wrong role, wrong environment, fixture-as-production reject, missing snapshot binding, optional digest absent-vs-null confusion, compressed bytes mistaken for logical payload digest, basename collision, type confusion partition/reportRoute, ordinal manifest gap, complement substitution, evidence-state illegal promotion, exact artifact canonicalization-domain confusion (boundary vs report-federation), WS-01 owner-correction canonical-byte/noncanonical/ordering/hash/unused-correction negatives, WS-04 rehearsal-as-production promotion, absent deviation log falsely interpreted as zero deviations, invalidating deviation falsely accepted as valid evidence, WS-04 locatorHint substitution for content identity, registry currency trigger enum ignored atau revalidation absent, dependency digest/path mismatch, conditional/deferred family requested as authoritative, wrong exact signature domain, migration input/report substitution, authorization containing secret, exact envelope embedded/inline payload atau `payloadBytes` byte-count mismatch, first-write `proofPhase` absent/unknown/promoted, custody vocabulary unknown family/kind/role atau signing-key/packet shape confusion, custody catalog sequence/fingerprint rollback, custody event JSONL newline/digest framing error, witness transcript bare-label substitution, verification report `pass-with-gaps` invalid outcome, WS-04 `artifactPurpose` mapped incorrectly to generic `readiness`, legacy `production-copy` written by new artifact, deviation log JSONL/unsorted/zero-row digest mismatch, dan trusted fingerprint sourced from artifact-root/database-under-verify.

## Canonical executor embedded (digest-pinned, GENERATED-FENCE protocol)

Extraction instructions strict-boundary exact: program bytes adalah tepat bytes antara opening fence line dan closing fence line — tanpa trimming. Program: 41658 bytes, 710 lines LF-count-exact, sha256 `c37f07ea7ab6657504b3cbddeaf559651cbfff903939892f8c9ef7db079ee1ed`. Modes: selftest | extract <pin> | verify <pin> | verify-registry <evalCommit> <regpath>. Zero-triple-backtick fence-safe by construction.

```python-executor-v5
#!/usr/bin/env python3
# cross-design-artifact-registry canonical extraction executor v5.5 — COMMITTED, executable
# usage: python executor.py selftest                          -> embedded probes, JSON results
#        python executor.py extract <pin-commit>              -> JSONL verdicts per universe member
#        python executor.py verify <pin-commit>               -> universe digest + unknown count
#        python executor.py verify-registry <evalCommit> <regpath> -> pin coherence + lag disclosure + positive-control schema/golden-vector closure, FAIL nonzero on violation
import json, re, subprocess, hashlib, sys, struct
NEG_CUES = ['belum ', 'tidak ', 'bukan ', 'not ', 'non-', 'no longer', 'belum pernah', 'bukanlah ']
HIST_RX = re.compile(r'\br\d+\b|round\s*\d+|sebelumnya|terdahulu|was\b|previously|historis|lalu\b', re.I)
TOKEN_RX = re.compile(r'\b(READY-INTEGRATE|NEEDS-CHANGES)\b')
WHOLE_LINE_RX = re.compile(r'^\s*(?:[-*]\s*)?(?:\*\*|__)?(READY-INTEGRATE|NEEDS-CHANGES)[.:]?(?:\*\*|__)?\s*[.:]?\s*$')
UNIVERSE_RX = re.compile(r'^docs/reviews/[a-z0-9-]*independent-review[a-z0-9-]*\.md$')
ROUND_RX = re.compile(r'-(?:round|r)(\d+)-independent-review-')
HEX64_RX = re.compile(r'^[0-9a-f]{64}$')
COMMIT_RX = re.compile(r'^[0-9a-f]{40}$')
DECIMAL_RX = re.compile(r'-?(0|[1-9][0-9]*)$')
ROOT_FIELDS = {
    'schema', 'revalidationId', 'registryCandidateId', 'registryRevision', 'lagWindow',
    'registryContentDigest', 'evaluatedIntegrationBranch', 'evaluatedIntegrationCommit',
    'dependencySetDigest', 'entries', 'addedPaths', 'familyEffects', 'decision',
    'ownerDecisionRefs', 'createdUtcMicros', 'witnessRefs'
}
ENTRY_FIELDS = {'path', 'pinnedSha256', 'currentSha256', 'status', 'classification'}
FAMILY_EFFECT_FIELDS = {'effect', 'evidenceEntryPaths', 'note'}
LAG_REQUIRED_FIELDS = {'evaluatedCommit', 'pinnedUniverseDigest', 'evaluatedUniverseDigest', 'addedPaths'}
LAG_KNOWN_FIELDS = LAG_REQUIRED_FIELDS | {'addedPathsDigests'}
ROOT_ADDED_FIELDS = {'path', 'currentSha256', 'note'}
OWNER_REF_FIELDS = {'artifactSchema', 'contentId', 'role'}
WITNESS_FIELDS = {'witnessId', 'witnessKind', 'evidenceRef'}
DECISION_FIELDS = {'kind', 'decisionUtcMicros'}
RESOLUTION_DOMAIN_FIELDS = {'schema', 'resolutionDomainId', 'resolutionRule', 'artifacts'}
RESOLUTION_ARTIFACT_FIELDS = {'artifactSchema', 'role', 'contentId', 'bytesHex'}
RESOLUTION_DOMAIN_SCHEMA = 'cross-design-artifact-reference-resolution-inventory.v1'
HEX_EVEN_RX = re.compile(r'^[0-9a-f]*$')
REVALIDATION_SCHEMA = 'cross-design-artifact-registry-revalidation.v1'
REGISTRY_PATH = 'docs/ops/cross-design-artifact-registry-v1-2026-12.md'
SEMANTIC_AUTHORITY_GROUPS = {
    'crossdesign-base-semantic-authority', 'xg22-exact-lineage-semantic-authority',
    'xg25-signing-trust-custody-semantic-authority', 'ws01-scale-cost-semantic-authority',
    'ws04-rehearsal-semantic-authority', 'em6-streaming-semantic-authority',
    'partition-registry-semantic-authority'
}
UNIVERSE_CACHE = {}
BLOB_CACHE = {}
VERDICT_CACHE = {}
CATFILE_BATCH = None
class GitFailure(Exception):
    def __init__(self, args, returncode, stderr):
        super().__init__('git subprocess failed')
        self.args = args
        self.returncode = returncode
        self.stderr = stderr
def git_bytes(args):
    r = subprocess.run(args, capture_output=True)
    if r.returncode != 0:
        raise GitFailure(args, r.returncode, r.stderr)
    return r.stdout
def write_bytes(data, err=False):
    (sys.stderr.buffer if err else sys.stdout.buffer).write(data)
def write_json(obj, err=False):
    write_bytes((json.dumps(obj, indent=1) + '\n').encode('utf-8'), err)
def utf16_key(s):
    return s.encode('utf-16-be', 'surrogatepass')
def utf16_sorted(values):
    return sorted(values, key=utf16_key)
def canonical_string(s):
    out = []
    for ch in s:
        o = ord(ch)
        if ch == chr(34): out.append(chr(92) + chr(34))
        elif ch == chr(92): out.append(chr(92) + chr(92))
        elif o < 32: out.append(chr(92) + 'u%04x' % o)
        else: out.append(ch)
    return chr(34) + ''.join(out) + chr(34)
def canon_json(v):
    if v is None: return 'null'
    if v is True: return 'true'
    if v is False: return 'false'
    if isinstance(v, str): return canonical_string(v)
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        raise ValueError('bare JSON number forbidden')
    if isinstance(v, list): return '[' + ','.join(canon_json(x) for x in v) + ']'
    if isinstance(v, dict):
        return '{' + ','.join(canonical_string(k) + ':' + canon_json(v[k]) for k in sorted(v, key=utf16_key)) + '}'
    raise TypeError(type(v).__name__)
def find_bare_numbers(v, path='$'):
    if v is None or isinstance(v, (str, bool)): return []
    if isinstance(v, (int, float)): return [path]
    if isinstance(v, list):
        out = []
        for i, x in enumerate(v): out += find_bare_numbers(x, path + '/' + str(i))
        return out
    if isinstance(v, dict):
        out = []
        for k in sorted(v, key=utf16_key): out += find_bare_numbers(v[k], path + '/' + k)
        return out
    return [path]
def sha256_hex(data):
    return hashlib.sha256(data).hexdigest()
def path_set_digest(paths):
    return hashlib.sha256(''.join(p + '\n' for p in paths).encode('utf-8')).hexdigest()
def dependency_set_digest(entries):
    pre = b'crossdesign-registry-dep-set/v1' + b'\0' + struct.pack('>Q', len(entries))
    for entry in entries:
        canon = canon_json(entry).encode('utf-8')
        pre += struct.pack('>Q', len(canon)) + canon
    return 'sha256:' + hashlib.sha256(pre).hexdigest(), len(pre)
def extract_machine_block_text(txt):
    bt = chr(96) * 3
    m = re.search(bt + r'json\n(\{\n  "schema": "cross-design-artifact-registry-currency\.v3".*?\n\})\n' + bt, txt, re.S)
    return json.loads(m.group(1)) if m else None
def catfile_batch(spec):
    global CATFILE_BATCH
    if CATFILE_BATCH is None or CATFILE_BATCH.poll() is not None:
        CATFILE_BATCH = subprocess.Popen(['git', 'cat-file', '--batch'], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    CATFILE_BATCH.stdin.write((spec + chr(10)).encode('utf-8'))
    CATFILE_BATCH.stdin.flush()
    header = CATFILE_BATCH.stdout.readline().decode('utf-8', 'replace').rstrip(chr(10))
    if header.endswith(' missing') or not header:
        return None
    parts = header.split()
    if len(parts) < 3 or parts[1] != 'blob':
        return None
    size = int(parts[2])
    data = CATFILE_BATCH.stdout.read(size)
    CATFILE_BATCH.stdout.read(1)
    return data
def git_blob_or_none(commit, path):
    key = (commit, path)
    if key not in BLOB_CACHE:
        BLOB_CACHE[key] = catfile_batch(commit + ':' + path)
    return BLOB_CACHE[key]
def verdict_at(commit, path):
    key = (commit, path)
    if key not in VERDICT_CACHE:
        blob = git_blob_or_none(commit, path)
        VERDICT_CACHE[key] = extract_verdict(blob.decode('utf-8', 'replace')) if blob is not None else 'UNKNOWN'
    return VERDICT_CACHE[key]
def segment_sentences(text):
    segs = []; start = 0
    for i, ch in enumerate(text):
        if ch in '.!?;\n':
            segs.append(text[start:i+1]); start = i+1
    if start < len(text): segs.append(text[start:])
    return segs
def scan_assertions(window_text):
    out = []
    for line in window_text.split('\n'):
        wm = WHOLE_LINE_RX.match(line)
        if wm:
            low = line.lower()
            if not any(c in low[:low.find(wm.group(1).lower())] for c in NEG_CUES): out.append(wm.group(1))
            continue
        if re.match(r'^\s*[-*]?\s*Verdict\s*:', line, re.I):
            for seg in segment_sentences(line):
                if HIST_RX.search(seg): continue
                low = seg.lower()
                for mm in TOKEN_RX.finditer(seg):
                    if not any(c in low[:mm.start()] for c in NEG_CUES): out.append(mm.group(1))
            continue
        for seg in segment_sentences(line):
            if HIST_RX.search(seg): continue
            low = seg.lower()
            if 'verdict' not in low: continue
            for mm in TOKEN_RX.finditer(seg):
                if any(c in low[:mm.start()] for c in NEG_CUES): continue
                if seg[:mm.start()].count('`') % 2 == 1: continue
                out.append(mm.group(1))
    return out
def extract_verdict(txt):
    lines = txt.split('\n'); toks = []
    for i, l in enumerate(lines[:80]):
        if re.match(r'^#{1,3}\s+0?\.?\s*Verdict', l):
            toks += scan_assertions('\n'.join(lines[i:i+40])); break
    for l in lines[:30]:
        mm = re.match(r'^Verdict:\s*\*\*(READY-INTEGRATE|NEEDS-CHANGES)\*\*', l)
        if mm:
            low = l.lower()
            if not any(c in low[:low.find(mm.group(1).lower())] for c in NEG_CUES): toks.append(mm.group(1))
            break
    if 'NEEDS-CHANGES' in toks: return 'NEEDS-CHANGES'
    if 'READY-INTEGRATE' in toks: return 'READY-INTEGRATE'
    return 'UNKNOWN'
PROBES = [
    ('bare-mention-fp', '## Verdict\nLane menargetkan READY-INTEGRATE suatu hari nanti.', 'UNKNOWN'),
    ('historical-mention', '## Verdict\nNEEDS-CHANGES pada r15. Verdict round ini: READY-INTEGRATE', 'READY-INTEGRATE'),
    ('whole-line-punct-in-bold', '## Verdict\n**NEEDS-CHANGES.**', 'NEEDS-CHANGES'),
    ('unbalanced-bold', '## Verdict\n**NEEDS-CHANGES', 'NEEDS-CHANGES'),
    ('hidden-extraction-window', '## Pendahuluan\nVerdict lane READY-INTEGRATE disebut di sini tanpa heading verdict.\n\n## Ringkasan\nTidak ada verdict section.', 'UNKNOWN'),
    ('backtick-mention', '## Verdict\nIstilah `READY-INTEGRATE` hanya contoh. Verdict: NEEDS-CHANGES', 'NEEDS-CHANGES'),
    ('verdict-label', '## 0. Verdict\nVerdict: READY-INTEGRATE dengan catatan.', 'READY-INTEGRATE'),
    ('verdict-label-historical', '## Verdict\nVerdict: NEEDS-CHANGES pada r15 lalu. Verdict: READY-INTEGRATE', 'READY-INTEGRATE'),
    ('negated-whole-line', '## Verdict\nbelum READY-INTEGRATE', 'UNKNOWN'),
    ('tie-conservative', '## Verdict\nREADY-INTEGRATE\nNEEDS-CHANGES', 'NEEDS-CHANGES'),
    ('lowercase', '## Verdict\nready-integrate', 'UNKNOWN'),
    ('form-b', 'Verdict: **NEEDS-CHANGES**\nx', 'NEEDS-CHANGES'),
]
def selftest():
    results = []
    for name, txt, expect in PROBES:
        got = extract_verdict(txt)
        results.append({'probe': name, 'expected': expect, 'got': got, 'pass': got == expect,
                        'inputBytesSha256': hashlib.sha256(txt.encode()).hexdigest()})
    rv0 = {'classification':'not-required','currentSha256':'aa'*32,'path':'docs/ops/alpha.md','pinnedSha256':'aa'*32,'status':'unchanged'}
    rv1 = {'classification':'semantic','currentSha256':'cc'*32,'path':'docs/ops/beta.md','pinnedSha256':'bb'*32,'status':'digest-changed'}
    rv_digest, rv_len = dependency_set_digest([rv0, rv1])
    rv_pass = rv_digest == 'sha256:065c097db5aaecaf05b092aeecda925e2ca47a49e1f969e14e8e94ef0229d349' and rv_len == 548
    out = {'mode': 'selftest', 'allPass': all(r['pass'] for r in results) and rv_pass, 'probes': results,
           'canonicalDigestVectors': [{'vector':'RV-P1','expected':'sha256:065c097db5aaecaf05b092aeecda925e2ca47a49e1f969e14e8e94ef0229d349','got':rv_digest,'preimageBytes':rv_len,'pass':rv_pass}]}
    write_json(out)
    return 0 if out['allPass'] else 1
def universe_at(pin):
    if pin not in UNIVERSE_CACHE:
        tree = git_bytes(['git','ls-tree',pin,'docs/reviews/','--name-only']).decode('utf-8','replace').split()
        UNIVERSE_CACHE[pin] = sorted((p for p in tree if UNIVERSE_RX.match(p)), key=lambda p: p.encode('utf-8'))
    return UNIVERSE_CACHE[pin]
def extract_at(pin):
    for p in universe_at(pin):
        blob = git_bytes(['git','cat-file','blob',pin+':'+p])
        txt = blob.decode('utf-8','replace')
        write_bytes((json.dumps({'path': p, 'verdict': extract_verdict(txt), 'blobSha256': hashlib.sha256(blob).hexdigest()}) + '\n').encode('utf-8'))
    return 0
def verify(pin):
    uni = universe_at(pin)
    digest = path_set_digest(uni)
    unk = 0
    for p in uni:
        if verdict_at(pin, p) == 'UNKNOWN': unk += 1
    write_json({'mode': 'verify', 'pin': pin, 'universeCount': len(uni),
                'enumeratedInputSetDigest': digest, 'unknownCount': unk})
    return 0
def flatten_manifest(subject_block):
    docs = []
    path_group = {}
    for group in subject_block.get('dependencyGroups', []):
        for doc in group.get('documents', []):
            docs.append((group, doc))
            path_group[doc.get('path')] = group
    return docs, path_group
def resolve_positive_subject(positive_control, artifact):
    failures = []
    meta = positive_control.get('externalHistoricalSubject')
    required = {'bindingKind','registryCommit','registryPath','registryBytesSha256','subjectCandidateRevision','evaluatedIntegrationCommit','rationale'}
    if not isinstance(meta, dict):
        return None, None, None, ['positive-control-subject-binding-missing']
    missing = utf16_sorted(required - set(meta))
    unknown = utf16_sorted(set(meta) - required)
    if missing or unknown or meta.get('bindingKind') != 'external-historical-subject':
        failures.append('positive-control-subject-binding-invalid')
        return None, None, meta, failures
    if meta.get('evaluatedIntegrationCommit') != artifact.get('evaluatedIntegrationCommit'):
        failures.append('positive-control-subject-evaluatedIntegrationCommit-mismatch')
    if not COMMIT_RX.fullmatch(str(meta.get('registryCommit', ''))):
        failures.append('positive-control-subject-registryCommit-invalid')
        return None, None, meta, failures
    blob = git_bytes(['git','cat-file','blob',meta['registryCommit'] + ':' + meta.get('registryPath','')])
    if sha256_hex(blob) != meta.get('registryBytesSha256'):
        failures.append('positive-control-subject-binding-digest-mismatch')
    subject_block = extract_machine_block_text(blob.decode('utf-8'))
    if subject_block is None:
        failures.append('positive-control-subject-machine-block-missing')
    elif meta.get('subjectCandidateRevision') != subject_block.get('registryCandidateRevision'):
        failures.append('positive-control-subject-revision-mismatch')
    return blob, subject_block, meta, failures
def validate_entries(artifact, subject_block):
    failures = []
    entries = artifact.get('entries')
    manifest_docs, path_group = flatten_manifest(subject_block)
    manifest = {doc.get('path'): doc.get('blobSha256') for group, doc in manifest_docs}
    if not isinstance(entries, list):
        return ['schema-violation: entries-not-array'], {}, 0, manifest, path_group
    eval_commit = artifact.get('evaluatedIntegrationCommit')
    paths = []
    for i, entry in enumerate(entries):
        if not isinstance(entry, dict):
            failures.append('schema-violation: entry-not-object: ' + str(i)); continue
        missing = utf16_sorted(ENTRY_FIELDS - set(entry))
        unknown = utf16_sorted(set(entry) - ENTRY_FIELDS)
        if missing or unknown:
            failures.append('schema-violation: entry-shape-mismatch: ' + str(i)); continue
        path = entry.get('path')
        paths.append(path)
        if not isinstance(path, str): failures.append('schema-violation: entry-path-type: ' + str(i))
        for field in ('pinnedSha256', 'currentSha256'):
            value = entry.get(field)
            if value is not None and not HEX64_RX.fullmatch(str(value)):
                failures.append('schema-violation: entry-digest-format: ' + str(path))
    if len(entries) != len(manifest_docs):
        failures.append('schema-violation: entries-cardinality-mismatch')
    if paths != utf16_sorted(paths):
        failures.append('schema-violation: entries-unsorted')
    if len(paths) != len(set(paths)):
        failures.append('completeness-violation: duplicate-entry-path')
    entry_paths = set(paths)
    for path in utf16_sorted(set(manifest) - entry_paths):
        failures.append('schema-violation: entries-coverage-missing: ' + path)
    for path in utf16_sorted(entry_paths - set(manifest)):
        failures.append('schema-violation: entries-coverage-extraneous: ' + path)
    decision_kind = artifact.get('decision', {}).get('kind') if isinstance(artifact.get('decision'), dict) else None
    entry_map = {}
    for entry in entries:
        if not isinstance(entry, dict) or not isinstance(entry.get('path'), str): continue
        path = entry['path']
        entry_map[path] = entry
        if path in manifest and entry.get('pinnedSha256') != manifest[path]:
            failures.append('schema-violation: entry-pinnedSha256-binding-mismatch: ' + path)
        blob = git_blob_or_none(eval_commit, path) if isinstance(eval_commit, str) else None
        actual = sha256_hex(blob) if blob is not None else None
        if entry.get('currentSha256') != actual:
            failures.append('schema-violation: entry-currentSha256-binding-mismatch: ' + path)
        status = entry.get('status')
        classification = entry.get('classification')
        if status not in {'unchanged','digest-changed','missing'}:
            failures.append('schema-violation: entry-status-unknown: ' + path)
        if classification not in {'not-required','metadata-only','semantic'}:
            failures.append('schema-violation: entry-classification-unknown: ' + path)
        if entry.get('currentSha256') is None and status != 'missing':
            failures.append('schema-violation: entry-current-null-status-mismatch: ' + path)
        if status == 'unchanged' and entry.get('pinnedSha256') != entry.get('currentSha256'):
            failures.append('schema-violation: entry-unchanged-digest-mismatch: ' + path)
        if status == 'digest-changed' and (entry.get('currentSha256') is None or entry.get('pinnedSha256') == entry.get('currentSha256')):
            failures.append('schema-violation: entry-digest-changed-consistency-mismatch: ' + path)
        if status == 'missing' and entry.get('currentSha256') is not None:
            failures.append('schema-violation: entry-missing-consistency-mismatch: ' + path)
        if status == 'unchanged' and classification != 'not-required':
            failures.append('schema-violation: entry-unchanged-classification-mismatch: ' + path)
        if status in {'digest-changed','missing'} and classification not in {'metadata-only','semantic'}:
            failures.append('schema-violation: entry-changed-classification-mismatch: ' + path)
        group = path_group.get(path, {})
        if (classification == 'metadata-only' and decision_kind == 'lane-attested' and
                group.get('dependencyGroupId') in SEMANTIC_AUTHORITY_GROUPS):
            failures.append('schema-violation: semantic-authority-metadata-only-in-lane-attested: ' + path)
    preimage_len = 0
    try:
        digest, preimage_len = dependency_set_digest(entries)
        if artifact.get('dependencySetDigest') != digest:
            failures.append('schema-violation: dependencySetDigest-mismatch')
    except (TypeError, ValueError):
        failures.append('schema-violation: dependencySetDigest-uncomputable')
    return failures, entry_map, preimage_len, manifest, path_group
def validate_family_effects(artifact, subject_block, entry_map, path_group):
    failures = []
    effects = artifact.get('familyEffects')
    family_ids = [f.get('familyId') for f in subject_block.get('familyNormalizationStates', [])]
    if not isinstance(effects, dict):
        return ['schema-violation: familyEffects-not-object']
    if set(effects) != set(family_ids):
        failures.append('schema-violation: familyEffects-key-coverage-mismatch')
    entry_paths = set(entry_map)
    semantic_changed = {p for p, e in entry_map.items() if e.get('classification') == 'semantic' and e.get('status') in {'digest-changed','missing'}}
    for family in utf16_sorted(effects):
        value = effects[family]
        if not isinstance(value, dict) or set(value) != FAMILY_EFFECT_FIELDS:
            failures.append('schema-violation: familyEffect-shape-mismatch: ' + family); continue
        if value.get('effect') not in {'unchanged','metadata-only','semantic-updated','superseded','deferred'}:
            failures.append('schema-violation: familyEffect-effect-unknown: ' + family)
        evidence = value.get('evidenceEntryPaths')
        if not isinstance(evidence, list) or not all(isinstance(p, str) for p in evidence):
            failures.append('schema-violation: familyEffect-evidence-type-mismatch: ' + family); evidence = []
        elif not set(evidence) <= entry_paths:
            failures.append('schema-violation: familyEffect-evidence-not-entry: ' + family)
        note = value.get('note')
        if note is not None and (not isinstance(note, str) or len(note) > 400):
            failures.append('schema-violation: familyEffect-note-invalid: ' + family)
        group_paths = {doc.get('path') for group in subject_block.get('dependencyGroups', [])
                       if family in group.get('affectedFamilies', []) for doc in group.get('documents', [])}
        if value.get('effect') == 'unchanged' and semantic_changed & (set(evidence) | group_paths):
            failures.append('schema-violation: familyEffect-unchanged-conflicts-semantic-entry: ' + family)
    return failures
def validate_reference_resolution_domain(block):
    result = {'artifacts': {}, 'failures': []}
    failures = result['failures']
    rse = block.get('revalidationRootSchemaExtension')
    domain = rse.get('referenceResolutionDomain') if isinstance(rse, dict) else None
    if not isinstance(domain, dict) or set(domain) != RESOLUTION_DOMAIN_FIELDS:
        failures.append('schema-violation: reference-resolution-domain-shape-mismatch')
        return result
    if domain.get('schema') != RESOLUTION_DOMAIN_SCHEMA:
        failures.append('schema-violation: reference-resolution-domain-schema-mismatch')
    if not isinstance(domain.get('resolutionDomainId'), str) or not (1 <= len(domain.get('resolutionDomainId','')) <= 160):
        failures.append('schema-violation: reference-resolution-domain-id-invalid')
    if not isinstance(domain.get('resolutionRule'), str) or not domain.get('resolutionRule'):
        failures.append('schema-violation: reference-resolution-domain-rule-invalid')
    artifacts = domain.get('artifacts')
    if not isinstance(artifacts, list):
        failures.append('schema-violation: reference-resolution-artifacts-not-array')
        return result
    for i, item in enumerate(artifacts):
        if not isinstance(item, dict) or set(item) != RESOLUTION_ARTIFACT_FIELDS:
            failures.append('schema-violation: reference-resolution-artifact-shape-mismatch: ' + str(i))
            continue
        for field in ('artifactSchema', 'role'):
            if not isinstance(item.get(field), str) or not item.get(field):
                failures.append('schema-violation: reference-resolution-artifact-' + field + '-invalid: ' + str(i))
        content_id = item.get('contentId')
        content_valid = isinstance(content_id, str) and re.fullmatch(r'sha256:[0-9a-f]{64}', content_id)
        if not content_valid:
            failures.append('schema-violation: reference-resolution-artifact-contentId-invalid: ' + str(i))
        bytes_hex = item.get('bytesHex')
        bytes_valid = isinstance(bytes_hex, str) and len(bytes_hex) % 2 == 0 and HEX_EVEN_RX.fullmatch(bytes_hex)
        if not bytes_valid:
            failures.append('schema-violation: reference-resolution-artifact-bytesHex-invalid: ' + str(i))
        if not (content_valid and bytes_valid):
            continue
        if content_id in result['artifacts']:
            failures.append('schema-violation: reference-resolution-artifact-duplicate-contentId: ' + str(i))
            continue
        result['artifacts'][content_id] = 'sha256:' + sha256_hex(bytes.fromhex(bytes_hex))
    return result
def reference_resolution_status(content_id, artifacts):
    actual = artifacts.get(content_id)
    if actual is None:
        return 'unresolvable'
    if actual != content_id:
        return 'digest-mismatch'
    return 'resolved'
def validate_decision_and_witnesses(artifact, resolution):
    failures = list(resolution.get('failures', []))
    resolution_artifacts = resolution.get('artifacts', {})
    decision = artifact.get('decision')
    if not isinstance(decision, dict) or set(decision) != DECISION_FIELDS:
        failures.append('schema-violation: decision-shape-mismatch')
        kind = None
    else:
        kind = decision.get('kind')
        if kind not in {'lane-attested','owner-ratified','owner-rejected'}:
            failures.append('schema-violation: decision-kind-unknown')
        if not isinstance(decision.get('decisionUtcMicros'), str) or not DECIMAL_RX.fullmatch(decision.get('decisionUtcMicros','')):
            failures.append('schema-violation: decisionUtcMicros-not-decimal-string')
    owner_refs = artifact.get('ownerDecisionRefs')
    if not isinstance(owner_refs, list):
        failures.append('schema-violation: ownerDecisionRefs-not-array'); owner_refs = []
    for i, ref in enumerate(owner_refs):
        if not isinstance(ref, dict) or set(ref) != OWNER_REF_FIELDS:
            failures.append('schema-violation: ownerDecisionRef-shape-mismatch: ' + str(i))
        elif not re.fullmatch(r'sha256:[0-9a-f]{64}', str(ref.get('contentId',''))):
            failures.append('schema-violation: ownerDecisionRef-contentId-invalid: ' + str(i))
        else:
            status = reference_resolution_status(ref.get('contentId'), resolution_artifacts)
            if status != 'resolved':
                failures.append('schema-violation: ownerDecisionRef-contentId-' + status + ': ' + str(i))
    witnesses = artifact.get('witnessRefs')
    if not isinstance(witnesses, list):
        failures.append('schema-violation: witnessRefs-not-array'); witnesses = []
    qualified = False
    for i, ref in enumerate(witnesses):
        if not isinstance(ref, dict) or set(ref) != WITNESS_FIELDS:
            failures.append('schema-violation: witnessRef-shape-mismatch: ' + str(i)); continue
        if ref.get('witnessKind') not in {'lane-author','independent-reviewer','owner','operator'}:
            failures.append('schema-violation: witnessRef-kind-unknown: ' + str(i))
        evidence = ref.get('evidenceRef')
        if evidence is not None and not re.fullmatch(r'sha256:[0-9a-f]{64}', str(evidence)):
            failures.append('schema-violation: witnessRef-evidenceRef-invalid: ' + str(i))
        elif evidence is not None:
            status = reference_resolution_status(evidence, resolution_artifacts)
            if status != 'resolved':
                failures.append('schema-violation: witnessRef-evidenceRef-' + status + ': ' + str(i))
        if ref.get('witnessKind') in {'owner','independent-reviewer'} and evidence is not None:
            qualified = True
    if kind in {'owner-ratified','owner-rejected'} and (not owner_refs or not qualified):
        failures.append('schema-violation: owner-decision-witness-requirement-missing')
    return failures
def validate_completeness(subject_block):
    failures = []
    pin = subject_block.get('provenancePin', {}).get('integrationCommit')
    uni = universe_at(pin)
    model = subject_block.get('completenessModel', {})
    expected_digest = model.get('enumeratedInputSetDigest', {}).get('value')
    if path_set_digest(uni) != expected_digest:
        failures.append('completeness-violation: enumerated-input-set-digest-mismatch')
    docs = []
    for group in subject_block.get('dependencyGroups', []):
        docs += [doc.get('path') for doc in group.get('documents', [])]
    doc_set = set(docs)
    for path in uni:
        if path not in doc_set:
            failures.append('completeness-violation: enumerated-universe-member-absent-from-dependencyGroups: ' + path)
    for path in docs:
        if UNIVERSE_RX.match(path or '') and path not in set(uni):
            failures.append('completeness-violation: extraneous-lane-review-entry-not-in-universe: ' + path)
    for path in utf16_sorted({p for p in docs if docs.count(p) > 1}):
        failures.append('completeness-violation: duplicate-path: ' + path)
    return failures
def lane_and_round(path, patterns):
    lane = None
    for lane_name, rx in patterns:
        if rx.search(path):
            lane = lane_name; break
    base = path.rsplit('/', 1)[-1]
    m = ROUND_RX.search(base)
    round_no = int(m.group(1)) if m else None
    if lane is None:
        lane = (base[:m.start()] if m else re.sub(r'\.md$', '', base)) + '-lane'
    return lane, round_no
def validate_state_manifest(subject_block):
    failures = []
    pin = subject_block.get('provenancePin', {}).get('integrationCommit')
    uni = universe_at(pin)
    patterns = [(x['lane'], re.compile(x['regex'])) for x in subject_block.get('completenessModel', {}).get('universe', {}).get('laneAttributionPatterns', [])]
    expected = {}
    for path in uni:
        lane, round_no = lane_and_round(path, patterns)
        entry = {'path': path, 'verdict': verdict_at(pin, path), 'round': round_no}
        expected.setdefault(lane, []).append(entry)
    for lane in expected:
        expected[lane].sort(key=lambda x: (x['round'] if x['round'] is not None else -1, x['path']))
    lanes = subject_block.get('movingLaneStates', {}).get('lanes', [])
    if {x.get('laneId') for x in lanes} != set(expected):
        failures.append('state-inconsistent-with-dependencyGroups: lane-coverage-mismatch')
    docs = []
    for group in subject_block.get('dependencyGroups', []):
        docs += [doc.get('path') for doc in group.get('documents', [])]
    doc_set = set(docs)
    for lane_obj in lanes:
        lane_id = lane_obj.get('laneId')
        got = lane_obj.get('integratedReviewsAtPin', [])
        if got != expected.get(lane_id, []):
            failures.append('state-inconsistent-with-dependencyGroups: lane ' + str(lane_id) + ' enumeration-mismatch')
        for entry in got:
            path = entry.get('path')
            if path not in doc_set:
                failures.append('state-inconsistent-with-dependencyGroups: ' + str(path) + ' absent')
            if entry.get('verdict') != verdict_at(pin, path):
                failures.append('state-inconsistent-with-dependencyGroups: verdict-mismatch ' + str(path))
    return failures
def validate_lag_window_and_root(artifact, subject_block):
    failures = []
    lag = artifact.get('lagWindow')
    if not isinstance(lag, dict):
        return ['missing required root field lagWindow']
    missing = utf16_sorted(LAG_REQUIRED_FIELDS - set(lag))
    unknown = utf16_sorted(set(lag) - LAG_KNOWN_FIELDS)
    if missing:
        failures.append('lag-window-violation: missing-required-lagWindow-field')
    for field in unknown:
        failures.append('schema-violation: unknown-lagWindow-field: ' + field)
    pin = subject_block.get('provenancePin', {}).get('integrationCommit')
    eval_commit = artifact.get('evaluatedIntegrationCommit')
    uni_pin = universe_at(pin)
    uni_eval = universe_at(eval_commit)
    if lag.get('evaluatedCommit') != eval_commit:
        failures.append('lag-window-violation: evaluatedCommit-binding-mismatch')
    pin_digest = path_set_digest(uni_pin)
    model_digest = subject_block.get('completenessModel', {}).get('enumeratedInputSetDigest', {}).get('value')
    if lag.get('pinnedUniverseDigest') != pin_digest or lag.get('pinnedUniverseDigest') != model_digest:
        failures.append('lag-window-violation: pinned-universe-digest-mismatch')
    eval_digest = path_set_digest(uni_eval)
    if lag.get('evaluatedUniverseDigest') != eval_digest:
        failures.append('lag-window-violation: evaluated-universe-digest-mismatch')
    disclosed = lag.get('addedPaths')
    if not isinstance(disclosed, list) or not all(isinstance(p, str) for p in disclosed):
        failures.append('lag-window-violation: missing-required-lagWindow-field')
        disclosed = []
    if disclosed != utf16_sorted(disclosed):
        failures.append('schema-violation: lagWindow-addedPaths-unsorted')
    expected_adds = utf16_sorted(set(uni_eval) - set(uni_pin))
    disclosed_set = set(disclosed)
    expected_set = set(expected_adds)
    for path in expected_adds:
        if path not in disclosed_set:
            failures.append('lag-window-violation: undisclosed-post-pin-addition: ' + path)
    for path in utf16_sorted(disclosed_set - expected_set):
        failures.append('lag-window-violation: disclosed-path-not-a-post-pin-addition: ' + path)
    digests = lag.get('addedPathsDigests')
    disclosure_invalid = any(f.startswith('lag-window-violation: undisclosed-post-pin-addition:') or f.startswith('lag-window-violation: disclosed-path-not-a-post-pin-addition:') for f in failures)
    if digests is not None and not disclosure_invalid:
        digest_bad = False
        if not isinstance(digests, dict) or set(digests) != disclosed_set:
            digest_bad = True
        else:
            for path, value in digests.items():
                blob = git_blob_or_none(eval_commit, path)
                if blob is None or sha256_hex(blob) != value:
                    digest_bad = True
        if digest_bad:
            failures.append('lag-window-violation: addedPathsDigests-binding-mismatch')
    lag_invalid = any(f.startswith('lag-window-violation:') for f in failures)
    root_bad = False
    root_added = artifact.get('addedPaths')
    if not isinstance(root_added, list):
        root_bad = True; root_paths = []
    else:
        root_paths = []
        for item in root_added:
            if not isinstance(item, dict) or set(item) != ROOT_ADDED_FIELDS:
                root_bad = True; continue
            path = item.get('path')
            root_paths.append(path)
            if item.get('note') != 'post-pin-addition-disclosure':
                root_bad = True
            blob = git_blob_or_none(eval_commit, path) if isinstance(path, str) else None
            if blob is None or sha256_hex(blob) != item.get('currentSha256'):
                root_bad = True
        if root_paths != utf16_sorted(root_paths) or root_paths != disclosed:
            root_bad = True
    if root_bad and not lag_invalid:
        failures.append('schema-violation: root-addedPaths-binding-mismatch')
    return failures
def validate_positive_control(block):
    result = {'pass': False, 'failures': [], 'rootFields': 0, 'entries': 0, 'familyEffects': 0,
              'dependencyPreimageBytes': 0, 'subjectBinding': None, 'triggerEvaluation': []}
    failures = result['failures']
    rse = block.get('revalidationRootSchemaExtension')
    if not isinstance(rse, dict) or not isinstance(rse.get('positiveControlLiteral'), dict):
        failures.append('positive-control-missing'); return result
    positive_control = rse['positiveControlLiteral']
    artifact = positive_control.get('validArtifact')
    if not isinstance(artifact, dict):
        failures.append('positive-control-validArtifact-missing'); return result
    result['rootFields'] = len(artifact)
    bare = find_bare_numbers(artifact)
    if bare:
        failures.append('schema-violation: bare-json-number: ' + bare[0])
    missing = utf16_sorted(ROOT_FIELDS - set(artifact))
    unknown = utf16_sorted(set(artifact) - ROOT_FIELDS)
    for field in missing:
        failures.append('missing required root field ' + field)
    for field in unknown:
        failures.append('schema-violation: unknown-root-field: ' + field)
    if missing or unknown or bare:
        return result
    if artifact.get('schema') != REVALIDATION_SCHEMA:
        failures.append('schema-violation: schema-mismatch')
    if not isinstance(artifact.get('revalidationId'), str) or not (1 <= len(artifact.get('revalidationId','')) <= 160):
        failures.append('schema-violation: revalidationId-invalid')
    if not isinstance(artifact.get('evaluatedIntegrationBranch'), str) or not artifact.get('evaluatedIntegrationBranch'):
        failures.append('schema-violation: evaluatedIntegrationBranch-invalid')
    if not isinstance(artifact.get('evaluatedIntegrationCommit'), str) or not COMMIT_RX.fullmatch(artifact.get('evaluatedIntegrationCommit','')):
        failures.append('schema-violation: evaluatedIntegrationCommit-invalid')
        return result
    if not isinstance(artifact.get('createdUtcMicros'), str) or not DECIMAL_RX.fullmatch(artifact.get('createdUtcMicros','')):
        failures.append('schema-violation: createdUtcMicros-not-decimal-string')
    subject_blob, subject_block, subject_meta, subject_failures = resolve_positive_subject(positive_control, artifact)
    failures.extend(subject_failures)
    if subject_block is None:
        return result
    result['subjectBinding'] = {k: subject_meta[k] for k in ('bindingKind','registryCommit','registryPath','registryBytesSha256','subjectCandidateRevision','evaluatedIntegrationCommit')}
    if artifact.get('registryCandidateId') != subject_block.get('registryCandidateId'):
        failures.append('schema-violation: registryCandidateId-mismatch')
    if artifact.get('registryRevision') != subject_block.get('registryCandidateRevision'):
        failures.append('schema-violation: registryRevision-mismatch')
    actual_registry_digest = 'sha256:' + sha256_hex(subject_blob)
    if artifact.get('registryContentDigest') != actual_registry_digest:
        failures.append('schema-violation: registryContentDigest-mismatch')
    entry_failures, entry_map, preimage_len, manifest, path_group = validate_entries(artifact, subject_block)
    failures.extend(entry_failures)
    result['entries'] = len(artifact.get('entries', [])) if isinstance(artifact.get('entries'), list) else 0
    result['dependencyPreimageBytes'] = preimage_len
    failures.extend(validate_family_effects(artifact, subject_block, entry_map, path_group))
    result['familyEffects'] = len(artifact.get('familyEffects', {})) if isinstance(artifact.get('familyEffects'), dict) else 0
    resolution = validate_reference_resolution_domain(block)
    failures.extend(validate_decision_and_witnesses(artifact, resolution))
    failures.extend(validate_completeness(subject_block))
    failures.extend(validate_state_manifest(subject_block))
    failures.extend(validate_lag_window_and_root(artifact, subject_block))
    triggers = []
    if any(e.get('status') == 'digest-changed' for e in entry_map.values()): triggers.append('DEPENDENCY_DIGEST_MISMATCH')
    if any(e.get('status') == 'missing' for e in entry_map.values()): triggers.append('DEPENDENCY_PATH_MISSING')
    if isinstance(artifact.get('familyEffects'), dict) and any(v.get('effect') in {'semantic-updated','superseded','deferred'} for v in artifact['familyEffects'].values() if isinstance(v, dict)):
        triggers.append('FAMILY_SEMANTIC_MOVEMENT_DECLARED')
    if isinstance(artifact.get('decision'), dict) and artifact['decision'].get('kind') == 'owner-rejected':
        triggers.append('REGISTRY_SUPERSEDED_OR_REJECTED')
    result['triggerEvaluation'] = triggers
    result['pass'] = not failures
    return result
def verify_registry(eval_commit, regpath):
    # CLI arg = frozen evaluation commit exact — TIDAK hardcoded moving integrate/keeper
    raw = open(regpath, 'rb').read()
    txt = raw.decode('utf-8')
    block = extract_machine_block_text(txt)
    if block is None:
        write_json({'mode': 'verify-registry', 'error': 'machine block not found'}); return 2
    declared = block['provenancePin']['integrationCommit']
    uni_pin = universe_at(declared)
    uni_eval = universe_at(eval_commit)
    adds = sorted(set(uni_eval) - set(uni_pin))
    disc = block.get('postPinAdditionsDisclosure', {})
    disc_paths_raw = disc.get('addedPaths', [])
    disc_paths = sorted(disc_paths_raw)
    failures = []
    if declared != block.get('closureProof', {}).get('computedAtPin'): failures.append('mixed-pin-facts')
    if disc_paths != adds: failures.append('lag-disclosure-mismatch')
    if disc_paths_raw != sorted(disc_paths_raw): failures.append('addedPaths-unsorted-mutation')
    if 'evaluatedAt' not in disc: failures.append('evaluatedAt-missing')
    elif disc.get('evaluatedAt') != eval_commit: failures.append('evaluatedAt-divergence')
    digest = path_set_digest(uni_pin)
    if digest != block['completenessModel']['enumeratedInputSetDigest']['value']: failures.append('enumeratedInputSetDigest-mismatch')
    positive = validate_positive_control(block)
    failures.extend(positive['failures'])
    out = {'mode': 'verify-registry', 'declaredPin': declared, 'evalCommit': eval_commit,
           'pinUniverse': len(uni_pin), 'evalUniverse': len(uni_eval),
           'postPinAdditions': len(adds), 'disclosed': len(disc_paths),
           'positiveControl': positive,
           'failures': failures, 'pass': not failures}
    write_json(out)
    return 0 if not failures else 1
def main():
    try:
        if len(sys.argv) >= 2 and sys.argv[1] == 'selftest': return selftest()
        if len(sys.argv) >= 3 and sys.argv[1] == 'extract': return extract_at(sys.argv[2])
        if len(sys.argv) >= 3 and sys.argv[1] == 'verify': return verify(sys.argv[2])
        if len(sys.argv) >= 4 and sys.argv[1] == 'verify-registry': return verify_registry(sys.argv[2], sys.argv[3])
        write_bytes(b'usage: executor.py selftest | extract <pin> | verify <pin> | verify-registry <evalCommit> <regpath>\n', True); return 2
    except GitFailure as e:
        out = {'error': 'git-subprocess-failed', 'command': e.args, 'exitCode': e.returncode,
               'stderr': e.stderr.decode('utf-8','replace')}
        write_json(out, True)
        return 2
if __name__ == '__main__':
    sys.exit(main())
```
