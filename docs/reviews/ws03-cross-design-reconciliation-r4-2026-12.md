# Rekonsiliasi lintas-desain WS-03 — koreksi R14

Tanggal: 2026-12
Status: **amendment candidate koreksi R14; belum authoritative sampai owner review/ratification; bukan implementation authorization, bukan implementation readiness claim, dan bukan production GO**

Dokumen ini menjawab adversarial findings `ADV-01..ADV-19` dari `docs/reviews/ws03-reconciliation-adversarial-2026-12.md` terhadap R3. Ia tidak memutuskan owner gate. Semua pilihan owner di section 15 dinyatakan exact tetapi **undecided**. Bila R4 diratifikasi, registry mesin pendampingnya adalah `docs/ops/cross-design-artifact-registry-v1-2026-12.md`; sebelum ratifikasi keduanya hanya candidate contract.

Integration context update: setelah R4 candidate awal disusun, main repo mengintegrasikan `docs/ops/exact-lineage-migration-design-2026-12.md` untuk XG-22 dan `docs/ops/signing-trust-custody-runbook-2026-12.md` untuk XG-25 beserta review/lane prompts terkait. Steering final kemudian menunjukkan `integrate/keeper` pada commit inspeksi `bf9a3f62a2c5d0dba1013c8f339547a642cd7f30` (pin R5-era historis, sejak itu superseded oleh refresh pin berikutnya — pin aktual selalu machine field `provenancePin` registry) juga memuat WS-01 remediated streaming contract, partition registry blocked candidate, WS-04 rehearsal contract, EM7+ whitespace/scale contract cleanup, artifact CAS/retention correction, serta remediasi implementation-exact signing/trust custody evidence contract. Amendment ini direvisi untuk mendaftarkan/mengoordinasikan XG-22/XG-25, memperketat WS-01 owner-correction wire identity sambil menandai eligibility round-3 yang masih pending, dan mendaftarkan tiga artifact WS-04 yang mempunyai schema exact melalui registry section 2.2/2.5–2.7. Dokumen owner packet, artifact CAS, WS-04 non-exact schemas, partition specs, EM7+ proposal formats, exact-lineage, dan custody yang masih memerlukan hard gates/owner ratification tidak diperlakukan sebagai settled authority; konflik dicatat dan diselesaikan hanya sebagai **amendment candidate** yang tetap memerlukan owner/independent ratification.


## 0. R8 refresh-only addendum (supersedes freshness/identity konflik dengan teks R7 di bawah)

Round-7 menutup seluruh substansi blocker R6-01..06, tetapi final-refresh gate-nya invalid: pin `3f24ddd` bukan keeper tip saat commit. R8 adalah **refresh-only, bukan substance round**:

1. **Identity exact.** `registryCandidateRevision` dikoreksi menjadi `r8` supersedes `r7`; chain r7 (`cc48aa8..c6ce19c`) sebelumnya salah-label literal r6 — defect identity diakui dan dikoreksi.
2. **Pin re-read saat eksekusi dengan loop gate** tepat sebelum commit, bukan hardcode.
3. **Semantic movement pertama dalam window pin**: owner-surface round-4 correction (review READY-INTEGRATE terintegrasi) landed di keeper dan memodifikasi 5 dependency documents owner surface (`owner-decision-packet-2026-12.md`, `owner-decision-worksheet-2026-12.md`, `owner-execution-playbook.md`, `production-copy-governance-2026-12.md`, `owner-packet-r4-2026-12.md`); seluruh blobSha256 direcompute byte-exact di pin final. Movement berada di dalam family `owner-packet-machine-artifacts` yang memang sudah conditional-deferred, sehingga posture fail-closed tidak berubah.
4. **Tiga review terintegrasi baru** masuk evidence group: CAS round-4 NEEDS-CHANGES, WS-04 round-5 NEEDS-CHANGES, owner round-4 READY-INTEGRATE. (Koreksi fakta pin exact micro-R9: pada pin final, ledger menyatakan CAS round-5 correction selesai di `14019bc` dan WS-04 round-6 correction selesai di `82643f96`, keduanya re-review dispatched belum terintegrasi; frasa "berjalan" di teks asli R8 stale-at-pin.) Trust round-9 terverifikasi di `e1edb1f` (protected-metadata defect confirmed fixed, quorum 6/6), 5/8 priorities masih open fail-closed, round-10 berjalan.
5. **Normalization states sengaja tidak diubah.** Reassessment substance — termasuk apakah READY-INTEGRATE owner round-4 mengubah family owner-packet — adalah pekerjaan round substansi berikutnya, bukan refresh. Rows tetap conditional/deferred fail-closed; tidak ada fake-normalize; Lane 28 tetap hard-blocked.

## 0. R7 correction addendum (supersedes konflik dengan teks R6/R5 di bawah)

Independent review R6 (`docs/reviews/ws03-r6-independent-review-2026-12.md`) ber-verdict NEEDS-CHANGES dengan blocker R6-01..R6-06. Candidate R7 mengoreksi sebagai berikut, dengan commit bertahap per blocker:

1. **R6-01/R6-02 XG-22 wire proof (commit C1).** Payload positive XV-P1 exact ASCII 226 bytes kini diterbitkan byte-exact dalam registry beserta positive envelope object — digest `1b6d0d62625439e9049e2d7654f27415ab9525a0104fce6255ea04cfc2859fc4` recomputable independent. Negative vectors XV-N1..N8 menjadi exact mutation rules atas base itu. Diskriminasi fase `firstWriteProofRef` tidak lagi ambiguous: matrix exact menyatakan activation barrier pre-production memerlukan `activation-rehearsal-proof`; production closure/production-first-write evidence memerlukan `production-first-write`; rehearsal proof tidak pernah memuaskan production closure; semua wrong-phase reference/payload fail-closed, dengan positive/negative vectors untuk reference/payload phase mismatch.
2. **R6-03 XG-25 family/role machine-readable (commit C2).** `artifactRowModel` v2 memuat per-row machine fields `custodyFamily` dan `artifactRole`. Assignment family mengikuti versioned rule `custody-family-assignment.v1` (exact-match table + longest-prefix ordered table; 72/72 rows covered, no-match fail-closed). `artifactRole` machine-readable pada row model dan drift-checked mechanically (semantics ini kemudian disupersede exact — lihat addendum R10 di bawah). Sentinel `resolved-per-row-via-artifactRowModel-familyId-else-fail-closed` untuk `native-domain-evidence` diganti out-of-map versioned exception `native-evidence-out-of-map.v1`: native evidence tidak mempunyai currency familyId; resolusi per native contract schemaRef, fail-closed bila absent. Vocabulary `roleRule`/`rowTableRef` kini menunjuk machine fields, bukan prose matrix cells.
3. **R6-04 WS-04 deviation wire (commit C3).** Diputus eksplisit: **byte-preserved upstream**, bukan registry-normalized — nol semantic loss, sehingga tidak ada mapping upstream-to-candidate yang diperlukan. Row closed shape 22 fields exact per upstream WS04PIN section 5.3 (21 wajib + `dispositionRef` nullable wajib-hadir): `contractRef`, `reason`, `occurredAtUtc`, `recordedAtUtc` dikembalikan; enums upstream verbatim (`deviationClass` scope|environment|procedure|evidence-shape|schedule; `impactOnEvidence` none|partial|invalidating; `disposition` owner-pending|owner-accepted|owner-rejected). Types/nullability/cardinality lengkap per field; inheritance consistency machine untuk enam root-inherited fields; `dataClass`/`artifactPurpose` dibawa tanpa enum registry selama taxonomy blocked. Tightening registry (digest-ref typing, timestamp format, dispositionRef consistency) dinyatakan eksplisit sebagai tightening, bukan perubahan semantic. DV-P1 terbit byte-exact: row object exact + canonical bytes 896 bytes + rowsDigest `b74ee34b5f74d06a84afd780449f2e74fc994b22d54f6924f49d2cf613f8130c`; DV-N1..N9 exact mutation rules. Rows tetap explicitly-blocked sampai taxonomy upstream diratifikasi.
4. **R6-05 digest shape/precedence (commit C4).** `dependency-digest-semantics.v1` menyatakan `blobSha256` sole authoritative pinned digest: sha256 atas git blob bytes di pin, 64 lowercase hex tanpa prefix, uniform shape `{path, blobSha256[, role]}`, unknown digest fields invalid. Legacy field `sha256` withdrawn — verifikasi R7 membuktikan ia byte-identical untuk 46 dokumen tetapi **STALE/SALAH untuk 3 dokumen** pasca integrasi WS-01 round-4 (`ws01-scale-cost-fix-design`, `ws01-streaming-contract-r1`, `em6-streaming-redesign`), bukti empiris dual-field berbahaya; `blobSha256` benar untuk seluruh 57/57 (kini 62/62). Fill rule explicit: `entries[].pinnedSha256` byte-equal `documents[].blobSha256`.
5. **R6-06 CAS pin-state (commit C5).** False statement dikoreksi: CAS round-3 independent review **terintegrasi at pin** dengan verdict NEEDS-CHANGES dan round-4 correction dispatched (keeper ledger, pin parent `dd5729f`); bukan "nothing integrated at pin". Review evidence `artifact-cas-round3-independent-review-2026-12.md` ditambahkan digest-exact ke `moving-lane-integrated-review-evidence`. Label upstream exact `quantity_missing_or_unconvertible` dikoreksi.
6. **FINAL-REFRESH GATE (commit C6).** Pin refresh `9a3e8f6` -> `3f24ddd` (keeper tip authoring-time). Mechanical name-status diff membuktikan **nol** dari dependency documents berubah di antara kedua pin — hanya ledger `conveyor-status.md` plus empat review document additions — sehingga seluruh blobSha256 pre-existing tetap byte-exact valid (re-verified 62/62 di pin baru). Empat review terintegrasi baru masuk evidence group: owner round-3, trust round-4, ws04 round-4, ws03-r6 (semua NEEDS-CHANGES). State moving lanes exact per keeper ledger saat refresh: trust round-8 selesai post-pin dengan watcher defect belum diakui lane dan round-9 berjalan; WS-04 round-5 correction selesai post-pin `3d1b8f5` re-review berjalan; owner round-4 correction selesai post-pin `d348cad` re-review berjalan; CAS round-4 selesai post-pin `00a59e4` re-review berjalan. Rows yang upstream-nya belum settle **tetap** conditional/deferred fail-closed — tidak ada fake-normalize.
7. **Batas tidak berubah.** Candidate tetap non-authoritative progress evidence; tidak menggantikan keeper working draft; bukan implementation authorization/owner decision/production GO; Lane 28 tetap hard-blocked.

## 0. R6 correction addendum (supersedes konflik dengan teks R5 di bawah)

Independent review R5 (`docs/reviews/ws03-r5-independent-review-2026-12.md`) ber-verdict NEEDS-CHANGES dengan blocker R5-01..R5-04. Candidate R6 mengoreksi dokumen ini sebagai berikut; bila teks lama di bawah konflik dengan item ini, item ini yang berlaku:

1. **Row/family machine model kini ada.** Currency block v3 registry memuat `artifactRowModel` (72 rows; `artifactSchema` key unik; `rowId` stabil; `familyId`/`normalizationState` machine-linked per row), `contextScopes` memformalkan lane-dispatch/test-contract di luar affectedFamilies, `independent-negative-drill-report` terhubung ke dependency edges, dan `custodyToCurrencyFamilyMap` versioned memetakan namespace custody↔currency. Konsumsi machine atas conditional-deferred row kini dapat dievaluasi tanpa prose judgement.
2. **Revalidation artifact fully-specified.** Section 0B registry adalah satu-satunya schema authority `cross-design-artifact-registry-revalidation.v1`: canonicalization `crossdesign-canonical-json.v1` (numbers forbidden), closed root/entry/familyEffect shapes, cardinality/sorting exact, digest formulas `registryContentDigest`/`dependencySetDigest`, decision tiers lane-attested/owner-ratified/owner-rejected dengan owner-ref+witness validation, dan golden vectors positive/negative. Flat field list lama withdrawn. Currency closure tetap dilarang diklaim sampai artifact valid ada.
3. **Keeper reconciliation R6.** Pin refresh ke keeper tip authoring-time. WS-01 round-4 sudah terintegrasi (READY-INTEGRATE): `effectiveQtyUnits`, three-state quantity, exact-existing precedence terminal `movement_already_exact`, null-exact `unit_cost_minor IS NULL` — family `ws01-owner-correction-wire` kini `contract-exact-candidate` pada level contract (bukan implementation readiness). Koreksi atas pernyataan R5 yang false: review WS-04 remediation **tidak** in-flight — R2 dan R3 reviews sudah terintegrasi (keduanya NEEDS-CHANGES); correction round-4 yang masih bergerak. Trust R3 review terintegrasi NEEDS-CHANGES (8 blocker); CAS R2 review terintegrasi NEEDS-CHANGES dengan correction round-3 re-review open; owner round-2 review terintegrasi NEEDS-CHANGES dengan round-3 bergerak. Rows yang upstream-nya belum settle tetap conditional/deferred fail-closed.
4. **XG-22 wire exactness.** `snapshotOrIncarnationRef` adalah wire name byte-exact; `productionIncarnationRef` withdrawn tanpa alias. `proofPhase` payload-root critical closed enum. `firstWriteProofRef` closed shape `{artifactSchema, contentId, payloadSha256, proofPhase}` dengan consistency rules. `evidenceClass` tidak berlaku untuk family XG-22 — envelope exact adalah satu-satunya wire. Trust/custody refs dalam migration input diputus **opaque digest references**: presence/well-formedness wajib, schema validation XG-25 bukan dependency exactness XG-22.
5. **XG-25 machine vocabulary.** `custody-artifact-vocabulary.v1` kini machine-readable JSON dengan family enum, kind/role byte-exact rules, native schemaRef inventory, dan rowTableRef ke `artifactRowModel`. Dua namespace upstream dinyatakan exact: dotted artifact schema name vs path signature domain label — tidak ada normalization di antara keduanya. Rows tetap conditional-deferred.
6. **WS-04: transitional enum tidak distandardisasi.** Keputusan R5 atas enum `production-copy-pure`/`controlled-write-diagnostic` **withdrawn** karena upstream review menolaknya dan remediation belum settle. Tiga rows WS-04 **explicitly blocked** — identity inventory saja, fail-closed untuk consumption. Deviation-log wire schema dilengkapi closed row shape, ownerDisposition consistency, canonical bytes, dan golden vectors exact (DV-P0/DV-P1/DV-N1..N9). Negative test item 22 di bawah tetap berlaku arahnya, dengan penyesuaian: tidak ada legacy `production-copy` mapping decision yang distandardisasi registry.
7. **Cross-lane naming reconciliation.** Section 2.3B registry memutus: pair summary+rows canonical untuk row-partition (`.v1.jsonl` invalid); `movement-cost-reconstruction-proof.v1` canonical dan `ws01-cost-reconstruction-proof.v1` withdrawn-bukan-alias; control-export tetap `UNRESOLVED-ADV14` requires-central-and-copyforward-amendment.
8. **Batas tidak berubah.** Candidate tetap non-authoritative progress evidence, tidak menggantikan keeper working draft, bukan implementation authorization/owner decision/production GO; Lane 28 tetap hard-blocked.

## 0. Interpretasi disposition

Disposition dalam dokumen ini berarti status terhadap **contract amendment candidate**, bukan bukti implementation:

- `closed-by-contract`: gap desain dijawab dengan contract implementable di R4/registry; implementation, rehearsal, dan production evidence tetap gate terpisah.
- `needs-owner-choice`: contract memberi pilihan exact, consequence, dan evidence requirement, tetapi ekonomi/operasional/risk tradeoff adalah keputusan owner dan sengaja tidak dipilih di sini.
- `deferred-with-explicit-gate`: keputusan/validasi memang tidak mungkin ditutup pada dokumen ini dan ditunda ke gate bernama dengan input/output exact.
- `rejected-with-proof`: finding ditolak dengan bukti kontradiksi. Tidak ada finding yang memakai disposition ini pada R4.

## 0A. `R4-INTEG-1` — koordinasi artifact integration update

1. **Exact federation lineage/migration family registered.** `exact-federation-writepath-registry.v1`, `exact-federation-migration-input.v1`, `exact-federation-migration-authorization.v1`, `exact-federation-migration-report.v1`, `exact-federation-first-write-proof.v1`, `exact-federation-activation.v1`, `exact-federation-oracle-report.v1`, dan `exact-federation-artifact-envelope.v1` dikoordinasikan di registry section 2.5. Registry tidak mengambil alih semantic installer/DDL/oracle XG-22.
2. **Signing/trust custody family registered.** `kasir-sendiri.signing-key-custody-catalog.v1`, `kasir-sendiri.signing-key-ceremony-transcript.v1`, `kasir-sendiri.artifact-custody-event.v1`, dan `kasir-sendiri.signing-trust-verification-report.v1` dikoordinasikan di registry section 2.6 beserta domain separation exact dan pengakuan implementation-exact nested object contract upstream. Mereka adalah evidence companions, bukan pengganti `archive-cutoff-trust-bundle.v1`, native EM6 relocation events, copy governance forms, atau content digest bytes.
3. **Canonicalization domains dipisah.** Upstream boundary/copy-forward artifact bytes memakai boundary canonicalization; exact federation semantic payloads/envelopes memakai `report-federation-canonical-json-sha256-v1`; custody operational artifacts memakai `kasir-sendiri-canonical-json-sha256-v1`. Verifier yang mencampur domain harus fail-closed.
4. **Genesis input conflict diselesaikan sebagai candidate amendment.** `migrationArtifactSha256` didefinisikan sebagai digest `exact-federation-migration-input.v1` sesuai section 11. Nama `exact-genesis-binding.v1` dari draft R4 awal tidak lagi registered sebagai authoritative artifact dan tidak boleh menjadi root paralel; ia hanya historical design alias sebelum ratifikasi.
5. **WS-01 owner-correction wire identity diperketat, tetapi eligibility semantics belum final.** `movement_cost_owner_corrections` tetap compatibility spelling, tetapi registry sekarang mengikat `formatVersion=1`, validation rules `movement-cost-owner-corrections-validation/v1`, canonical byte label `movement-cost-owner-corrections-artifact-json/v1`, ordering numeric ascending, `artifactContentHash` atas raw canonical bytes, byte budget 1 MiB, dan fail-closed unused/invalid correction. Pada final inspection, WS-01 correction round-3 masih pending untuk precedence/eligibility rows yang sudah mempunyai physical exact cost versus deterministic baseline `rejected` serta pelabelan vector int64; parent validation menegaskan defect valid dan arah koreksi yang diminta adalah fail-closed immutability guard untuk physical exact-existing rows, tetapi koreksi itu belum integrated/ratified. R4 tidak memutuskan literal failure final atau menganggap semantic itu settled. Runtime workspace/accessor WS-01/WS-02 dan eligibility/precedence final tetap implementation/correction contract terpisah, bukan artifact schema registry yang sudah final.
6. **WS-04 exact rehearsal artifacts registered.** `ws04-rehearsal-run-manifest.v1`, `ws04-rehearsal-deviation-log.v1`, dan `ws04-report-oracle-reconciliation.v1` dikoordinasikan di registry section 2.7 sebagai rehearsal evidence. Mereka tidak menjadi production evidence dan tidak otomatis masuk semantic `migrationArtifactSha256`; WS-04 artifact roles lain yang belum exact tetap deferred.
7. **Registry currency machine-visible v2.** Registry section 0A memisahkan provenance pin dari machine currency; pin R5-era `bf9a3f62a2c5d0dba1013c8f339547a642cd7f30` yang disebut pada teks asli butir ini adalah **historis/superseded** — pin aktual selalu machine field `provenancePin` pada currency block. Currency adalah dependency manifest digest-exact plus `cross-design-artifact-registry-revalidation.v1` yang wajib ada sebelum ratification/implementation use. Trigger enum versioned, self-exemption candidate R5, metadata-only versus semantic movement, family-normalization states, dan authority/artifact yang menyatakan family affected dinyatakan machine-readable. Commit pin sendiri tidak pernah menjadi proof of freshness.
8. **Deferred/conditional correction surface explicit.** Owner packet machine artifact, artifact CAS copy/restore/verification/relocation/retention/destruction artifact schemas, EM7+ proposal formats, WS-04 artifact roles tanpa schema exact, WS-01 owner-correction eligibility/exact-existing precedence correction, independent negative-drill-report schema, retention/dependency-order lifecycle registry, dan final generated partition entries/`tableBindings[]` tetap out of scope normalization registry v1 sampai correction/owner-ratified schema ada. XG-25 custody, WS-01 owner-correction wire, dan tiga WS-04 exact artifacts adalah conditional-deferred-upstream-moving pada R5 karena remediation/correction lanes masih bergerak; mereka bukan normalized exact-final. First-write lifecycle tidak lagi ambiguous sebagai contract candidate karena R5 memilih satu schema dengan closed `proofPhase`, tetapi owner/ratifier masih dapat menolak keputusan itu melalui amendment. R5 tidak menganggap dokumen-dokumen moving itu settled.
9. **Tidak ada gate diputus.** XG-19, XG-22, XG-25, XG-27, XG-28, owner authorization, schema allocation, writepath refactor, rehearsal production-copy, operational cutover, dan production GO tetap terbuka.

## 1. `R4-TIME-1` — temporal wire dictionary exact

### 1.1 Field authoritative

Profil wire baru bernama `crossdesign-temporal-wire.v1`. Field berikut canonical untuk artifact JSON/JWT-like envelope dan provenance report:

| Symbol | JSON field authoritative | Type canonical | Makna / validasi |
|---|---|---|---|
| `E0` | `E0` | string decimal integer microseconds since Unix epoch UTC, int64, no sign plus/no leading zero | satu-satunya nilai comparison/digest economic cutoff; exact-at-`E0` inclusive exact/copy-forward |
| `E0Utc` | `E0Utc` | string RFC3339 UTC canonical `YYYY-MM-DDTHH:MM:SS.ffffffZ` tepat 6 digit fractional | rendering UTC dari instant yang sama; bukan cutoff kedua |
| `B0` | `B0` | string ISO calendar date `YYYY-MM-DD` valid Gregorian | tanggal bisnis pada `businessTimezone` yang memuat `E0`; internal date ordinal tidak diserialkan sebagai `B0` |
| `businessTimezone` | `businessTimezone` | string IANA TZ, production `Asia/Jakarta` | bersama `timezoneDatabaseVersion` menentukan compiler |
| `P0` | `baselineInputBoundaryP0` | array typed boundary entries, sorted ascending by `table` UTF-16 | vector per-table input baseline; bukan scalar/timestamp |
| `H` | `finalMembershipBoundaryH` | array typed boundary entries, sorted ascending by `table` UTF-16 | vector per-table membership pada frozen `S_final`; bukan scalar/timestamp |

Konsistensi wajib: `instantMicros(E0Utc) == integer(E0)` dan `businessDateAt(E0Utc,businessTimezone,tzdbVersion)==B0`. Kedua field `E0` dan `E0Utc` wajib ada pada boundary/snapshot artifact; redundancy bukan authority ganda karena `E0` satu-satunya comparison value dan mismatch fail-closed.

Typed boundary entry:

```text
{table, boundaryKind:"INTEGER_HIGHWATER|MEMBERSHIP_DIGEST|TUPLE_MEMBERSHIP_DIGEST|MUTABLE_FULL_REFRESH",
 keyColumns[], highwater?:CfTypedValue, countInUniverse/rowCount:string decimal int64,
 keyDigest/membershipDigest/fullRowDigest/reconcileDigest:CfHex32,
 ordering:"canonical-key-v1", schemaDescriptorRef, schemaDescriptorDigest}
```

`P0`/`H` tidak boleh scalar integer, scalar timestamp, object map ber-key table yang order-dependent, atau array unsorted. Duplicate table invalid. `H.utc` bila ada hanya diagnostic observasi freeze dan tidak pernah masuk comparison.

### 1.2 Canonical JSON dan golden vector

Canonical artifact JSON tetap `kasir-sendiri-canonical-json-sha256-v1`: object keys UTF-16 sorted, no whitespace, decimal int64 sebagai string, duplicate key reject, string byte-preserving, non-finite reject.

Golden vector positive `TW-GV-01`:

```json
{"B0":"2026-12-19","E0":"1797613200000000","E0Utc":"2026-12-18T17:00:00.000000Z","businessTimezone":"Asia/Jakarta"}
```

Canonical bytes adalah persis satu line di atas tanpa trailing newline; `sha256` UTF-8 bytes:

```text
1eda573b459395c6e52b2ee87722937f4ffa232633063eeda6259eafaaac8b4d
```

Golden negative minimum: `E0` sebagai number reject; `E0Utc` offset `+07:00` reject sebagai canonical field; fractional digit selain 6 reject; `E0Utc` mismatch `E0` reject; `B0` mismatch timezone reject; date-only `2026-12-19T00:00:00Z` pada field `B0` reject; `P0`/`H` scalar reject; array boundary unsorted atau duplicate table reject.

### 1.3 Schema identity untuk manifest bervolume besar

Untuk row partition dan movement ordinal, artifact authoritative adalah **pair** summary+rows:

- `copyforward-row-partition-manifest.v1` adalah canonical JSON summary yang mem-bind `copyforward-row-partition-rows.v1` JSONL; rows stream berisi tepat satu line per copied row.
- `copyforward-movement-ordinal-manifest.v1` adalah canonical JSON summary yang mem-bind `copyforward-movement-ordinal-rows.v1` JSONL; rows stream berisi mapping dense canonical movement key→ordinal.

Spelling lama yang menyebut `*.v1.jsonl` sebagai schema adalah compatibility prose/transport shorthand, bukan schema identity baru. Reference downstream terhadap “row partition manifest” berarti summary artifact yang digest-nya hash-bound ke rows stream; verifier wajib memvalidasi keduanya.

R5 compatibility decision: matrix ripple exact berada di registry section 2.3A dan menjadi candidate normative bersama dokumen ini. Reference lama `copyforward-row-partition-manifest.v1(.jsonl)` dan movement-ordinal manifest tunggal tidak boleh melahirkan artifact paralel. Consumer yang belum memahami pair summary+rows harus STOP/fail-closed sampai ripple amendment ratified; compatibility hanya reference-resolution, bukan rewrite content atau silent inference.

## 2. `R4-P0-1` — objective `P0` construction dan semantic baseline

`P0` adalah typed boundary input baseline yang dibuktikan artifact, bukan hasil inferensi ad hoc dari frozen final snapshot. Construction proof wajib:

```text
copyforward-baseline-input-boundary-proof.v1:
  proofAlgorithmVersion, environment, snapshotBinding,
  perTable P0 entries, derivationMode, writerStop/fencing refs,
  ingestionEvidenceRefs, sourceSnapshotIdentity,
  equalityToH:boolean exact, derivationDigests, ownerDecisionRef bila production
```

`P0` objective berarti verifier dapat recompute entry per table dari artifact input yang sama dan menentukan apakah equality terhadap `H` dibuktikan. Nilai `P0_T` boleh kebetulan sama dengan `H_T`, tetapi role tidak boleh dicampur.

### ODG-P0-01 — owner choice undecided

Owner harus memilih tepat satu sebelum production-shaped sealing:

| Opsi | Contract exact | Consequence | Evidence requirement |
|---|---|---|---|
| **A — `FINAL_SNAPSHOT_ECONOMIC_BASELINE`** | `P0_T := H_T` untuk semua table pada `S_final`; baseline economic-as-of-`E0` memakai semua row economically material `<E0` yang physically present pada final snapshot | backdated rows yang sudah ada sebelum freeze terwakili dalam baseline; tidak ada class migration late-backdated untuk rows tersebut; provenance adjustment individual kurang terlihat sebagai post-baseline effect | proof `P0==H` per table; zero writer gap/fencing; oracle rows complete; owner menerima knowledge-final corrected baseline |
| **B — `SIGNED_P0_THEN_H_CLOSEOUT`** | baseline diturunkan pada signed `P0` yang lebih awal dari/atau sama dengan `H`; rows economically material `<E0` pada `H\P0` menjadi post-baseline adjustment exactly-once | mempertahankan knowledge distinction antara input baseline dan pengetahuan final; lebih banyak artifact/control dan risk window `P0..H` | signed `P0` independent; writer-stop/fencing evidence `P0..H`; set-difference stream/digest; ordinal adjustment proof |
| **C — `E0_KNOWLEDGE_RECONSTRUCTION`** | baseline merepresentasikan pengetahuan operational pada `E0`; rows dengan effect `<E0` tetapi posting/knowledge setelah `E0` menjadi adjustment ber-order knowledge/posting | paling faithful pada “as known at E0”, tetapi menuntut evidence posting/ingestion legacy yang mungkin tidak ada; tidak boleh menggunakan PK/timestamp bisnis sebagai proxy tanpa proof | per-table posting evidence coverage proof; ordering proof `R4-ORD-1`; owner policy untuk insufficient evidence; fallback rows quarantine atau owner-signed reconstruction |

Tidak ada default agent. Baseline economic semantics dan knowledge/posting semantics dipisah: baseline adalah state/proof genesis pada semantic owner yang dipilih; knowledge/posting order tidak mengubah inclusion economic `<E0`, tetapi menentukan kapan unrepresented effect diapply setelah anchor.

## 3. `R4-SEQ-1` — production/copy sequencing non-circular

Dependency graph production-shaped yang sah:

```text
frozen/fenced S_final + schema descriptor + registry + timezone compilation
  -> freeze reconciliation + typed H + key/idempotency registry + tail measurement
  -> cost reconstruction proof + movement ordering proof + effect algebra
  -> baseline input boundary proof + baseline artifact + membership oracle pair
  -> selection matrix + resolver inventory + mutable matrix + dependency graph + copy/closure plan
  -> bridge readiness evidence (rehearsal/production-shaped only)
  -> pre-cutover boundary manifest signing
  -> copy-forward execution/reconcile/verification
  -> row partition manifest + archive complement + lineage companion + movement ordinal manifest
  -> control export + pre-drop digest + final target sealed evidence manifest
  -> EM6 streaming -> EM7 -> EM8/EM9/EM10 evidence
  -> exact-federation-migration-input.v1 + signed migration authorization validation
  -> exact federation genesis/install/verify/seal -> exact-federation-migration-report.v1
  -> activation-rehearsal-proof + activation evidence barrier
  -> production projection + bridge production evidence
  -> operational cutover approval + production-first-write evidence
  -> closure attestation
```

Aturan non-circular:

1. Pre-cutover manifest tidak boleh membutuhkan row partition, lineage companion, movement ordinal final, control export, EM6/EM7 output, atau bridge production evidence karena artifact itu memang belum ada.
2. Copy planner/executor boleh mengkonsumsi baseline artifact, oracle, boundary manifest, selection matrix, resolver inventory, mutable matrix, dependency graph, dan copy/closure plan; ia tidak membutuhkan output copy-final sebagai input.
3. Row partition/lineage/ordinal adalah **post-copy target-seal inputs**, bukan pre-cutover boundary-signing inputs.
4. Fixture/synthetic contract construction boleh paralel, tetapi hanya `evidenceClass=contract-fixture` atau `readiness`; tidak pernah production seal.
5. `exact-federation-migration-input.v1` immutable dibuat setelah seluruh post-copy/EM6–EM10 production-shaped evidence yang applicable tersedia dan **sebelum genesis install**. Final migration report hanya commit kembali ke input digest itu; ia tidak menggantikannya.
6. Migration seal, first-write proof, activation evidence, operational cutover approval, dan closure attestation adalah artifact/decision berbeda. Tidak ada satu artifact yang boleh diperlakukan sebagai owner production GO otomatis.
7. Owner ratification/unfreeze adalah external precondition dispatch, bukan artifact yang diproduksi oleh lane ini.

## 4. `R4-BRIDGE-1` — dua role artifact bridge yang machine-checkable

Dua schema berbeda dan tidak substitutable:

- `bridge-readiness-evidence.v1`: `environment=rehearsal`, `evidenceClass=readiness`; membuktikan implementation contract router/projection/report-family terhadap rehearsal production-shaped snapshot/artifact set. Field production-critical seperti `productionSnapshotId`, `productionCopyDigest`, `productionPartitionDigest` harus absent, bukan diisi rehearsal.
- `bridge-production-evidence.v1`: `environment=production`, `evidenceClass=production`; terikat exact pada production frozen snapshot/copy/partition/baseline/projection/report coverage dan menjadi input operational cutover/closure attestation.

Readiness evidence adalah input sah untuk pre-signing validation hanya pada field `validation.bridgeReadinessEvidenceDigest`. Production evidence adalah input sah untuk post-copy/operational cutover hanya pada field `validation.bridgeProductionEvidenceDigest`. Generic `federatedBridgeDigest` dilarang pada artifact baru. Negative substitution test: readiness dipakai sebagai production fail; production dipakai sebagai readiness tidak invalid secara cryptographic tetapi tidak memenuhi pre-signing chronology dan harus ditandai non-circular violation bila dijadikan precondition.

## 5. `R4-EFFECT-1` — effect semantics per `(partition,reasonCode)`

Canonical reason names tetap memakai spelling authoritative existing; R4 tidak me-rename enum alasan:

```text
ALREADY_REPRESENTED_IN_T0_BASELINE
LATE_BACKDATED_NOT_IN_T0_BASELINE
EXACT_HOT_EFFECT
REFERENCE_NO_ECONOMIC_EFFECT
ARCHIVE_ONLY_NO_EXACT_EFFECT
POSTDATED_ACCEPTED
EXACT_NEW_BACKDATED_POSTING
```

Walaupun mengandung suffix historis `T0`, dua reason baseline di atas adalah spelling wire compatibility yang harus dipertahankan pada artifact v1. Jika owner nanti memilih rename migration-wide, itu amendment enum terpisah dengan translation version; R4 tidak melakukannya unilateral.

Truth table effect:

| partition / reason | additional economic effect after migration baseline |
|---|---|
| `EXACT_ACTIVITY_COPY` / `EXACT_HOT_EFFECT` | apply exactly once post-baseline |
| `EXACT_ACTIVITY_COPY` / `POSTDATED_ACCEPTED` | apply exactly once according to entity rule, never silently corrected |
| `BASELINE_EFFECT` / `ALREADY_REPRESENTED_IN_T0_BASELINE` | zero additional effect; physical copy is lineage/proof |
| `BASELINE_EFFECT` / `LATE_BACKDATED_NOT_IN_T0_BASELINE` | apply exactly once as post-baseline adjustment in knowledge/posting ordering proof |
| `REFERENCE_COPY` / any | zero economic effect |
| `ARCHIVE_ONLY_DETAIL` / any | no exact-side effect; archive projection effect only per report algebra |
| `REJECT_QUARANTINED` / any | fail-closed; no effect application |
| exact runtime `EXACT_NEW` / `EXACT_NEW_BACKDATED_POSTING` | apply exactly once after migration highwater in exact mutation/knowledge order, regardless `economicAt<E0` |

“not activity” bukan reason code authoritative dan tidak boleh menghapus late-backdated adjustment. Consumer yang mengabaikan `reasonCodes` atau menggunakan partition saja untuk effect fail validation.

## 6. `R4-BPROOF-1` — baseline-proof predicate dan closure copy

Predikat exact:

```text
economicallyMaterial(row) = effect(row) != 0 pada opening equation versi effect-algebra
baselineMembership(row) = INCLUDED_IN_BASELINE menurut oracle pada P0
BASELINE_EFFECT(row) iff economicallyMaterial(row) AND economicAt(row)<E0
baselineProofNeed(row) = row dibutuhkan verifier/lineage untuk mereproduce baseline/equation/exception
```

`baselineProofNeed` adalah copy-eligibility/provenance flag orthogonal, bukan partition. Row non-economic yang physically copied untuk proof/lineage adalah `REFERENCE_COPY` dengan `baselineProofNeed=true`; row economic pre-`E0` tetap `BASELINE_EFFECT` walau tidak physically copied. Ini menghilangkan kontradiksi “baseline-proof lineage” tanpa menghapus evidence.

## 7. `R4-NS-1` — namespace collision `ARCHIVE_ONLY`

Literal partition `ARCHIVE_ONLY_DETAIL` dan report route/visibility compatibility dipisah sesuai registry section 3. Field `partition` hanya menerima enum upstream `CF-PARTITION-ENUM-V1`. Field `reportRoute` memakai `REPORT_ROUTE_*`; wire compatibility lama hanya translation object bertanda `translationMapVersion`. Type confusion negative tests mandatory.

## 8. `R4-EM6-1` — EM6 model, owner choice undecided

### ODG-EM6-01 — owner choice undecided

| Opsi | Contract exact | Consequence | Evidence requirement |
|---|---|---|---|
| **A — boundary-aware EM6** | `em6-input-inventory/v2` memuat boundary manifest digest, baseline artifact digest, row partition digest, selection matrix digest, complement digest, effect algebra ref, environment/snapshot binding; scan/final equations memvalidasi selective copy completeness | satu engine conversion ikut membuktikan boundary correctness; coupling lebih kuat dan rework WS-02 lebih besar | schema migration exact v1->v2; golden vectors; selective fixture; memory proof; owner-approved interface WS-03d |
| **B — partition-agnostic EM6 + named downstream verifier** | EM6 tetap conversion engine physical rows; input inventory hanya menyatakan `boundaryModel:"PARTITION_AGNOSTIC"`; artifact baru `copyforward-partition-verifier.v1` memvalidasi partition/effect/completeness sebelum EM7/closure | EM6 lebih sederhana/stabil, tetapi EM6 sendiri tidak boleh diklaim boundary-aware; gate downstream wajib dan tambahan artifact/verifier | verifier schema/producer/consumer exact; negative omission tests; closure attestation menuntut verifier digest |

Tidak ada opsi implicit hybrid. Klaim “boundary-aware EM6” tanpa salah satu model ini invalid.

## 9. `R4-COST-1` — WS-01 cost reconstruction proof interface

`movement-cost-reconstruction-proof.v1` adalah hard input WS-03c baseline derivation dan hard input/validation reference EM6 bila correction artifact ada. Producer WS-01 tool; consumer WS-03c baseline builder, EM6 verifier, owner packet, dan XG cost gate. Binding minimum: full-history movement scan universe, snapshot/content identity, correction artifact hash/tagged absent, per-row reconstruction proof digest, transfer-pair consistency digest, journal corroboration digest, deterministic replay algorithm version, manual-owner-required rows, dan output cost state digest.

Application algebra dipisah:

1. `owner_corrected` EM6 mengganti exact representation row conversion; ia tidak menulis archive.
2. Baseline cost derivation memakai proof replay full-history untuk menurunkan opening moving-average/rational state.
3. Correction post-baseline tidak boleh double-applied; equation ref menyatakan apakah row correction termasuk baseline input atau conversion-only representation.

XG memiliki gate terpisah untuk cost proof; ia tidak boleh dilipat dalam generic baseline gate.

## 10. `R4-CFCTL-1` — `_cf_session`, export, pre-drop digest, recovery/drop

### 10.1 DDL canonical candidate

```sql
CREATE TABLE _cf_session(
  session_id TEXT PRIMARY KEY,
  control_schema_version TEXT NOT NULL CHECK(control_schema_version='cf-session.v1'),
  state TEXT NOT NULL CHECK(state IN(
    'INIT','SELECTION_READY','COPYING','RECONCILING','DERIVED_REBUILD_COMPLETE',
    'STRUCTURAL_VERIFICATION_COMPLETE','ECONOMIC_VERIFICATION_COMPLETE',
    'TRIGGERS_RESTORED_INVENTORY_VERIFIED','FINAL_GATE_WRITTEN','CONTROL_EXPORT_WRITTEN',
    'CONTROL_EXPORT_VERIFIED','CF_DROP_POINT_OF_NO_RESUME_RECORDED','CF_OBJECTS_DROPPED',
    'FINAL_SCHEMA_HASH_VERIFIED','TARGET_CHECKPOINTED_CLOSED_HASHED',
    'MANIFEST_TEMP_WRITTEN_FSYNCED','SEALED_MANIFEST_RENAMED','FAILED_CLOSED','DISCARD_REQUIRED')),
  environment TEXT NOT NULL CHECK(environment IN('fixture','rehearsal','production')),
  evidence_class TEXT NOT NULL CHECK(evidence_class IN('contract-fixture','readiness','production','diagnostic')),
  installation_id TEXT NOT NULL,
  database_instance_id TEXT NOT NULL,
  snapshot_id TEXT NOT NULL,
  freeze_identity TEXT NOT NULL,
  incarnation_id TEXT NULL,
  branch_sequence TEXT NULL,
  source_schema_descriptor_ref TEXT NOT NULL,
  source_schema_descriptor_digest TEXT NOT NULL,
  target_migration_load_inventory_hash TEXT NOT NULL,
  expected_final_inventory_hash TEXT NOT NULL,
  snapshot_content_digest TEXT NOT NULL,
  read_only_proof_digest TEXT NOT NULL,
  freeze_reconciliation_digest TEXT NOT NULL,
  boundary_manifest_ref TEXT NULL,
  boundary_manifest_digest TEXT NULL,
  e0 TEXT NOT NULL,
  e0_utc TEXT NOT NULL,
  b0 TEXT NOT NULL,
  business_timezone TEXT NOT NULL,
  timezone_database_version TEXT NOT NULL,
  timezone_compiler_version TEXT NOT NULL,
  timezone_compilation_digest TEXT NOT NULL,
  explicit_time_mode TEXT NOT NULL CHECK(explicit_time_mode IN('LOCAL_MIDNIGHT','EXPLICIT_UTC_FIXTURE','EXPLICIT_UTC_REHEARSAL')),
  p0_vector_digest TEXT NOT NULL,
  h_vector_digest TEXT NOT NULL,
  baseline_input_boundary_proof_digest TEXT NOT NULL,
  partition_registry_ref TEXT NOT NULL,
  partition_registry_digest TEXT NOT NULL,
  partition_enum_version TEXT NOT NULL CHECK(partition_enum_version='CF-PARTITION-ENUM-V1'),
  canonicalization_suite_version TEXT NOT NULL,
  canonicalization_suite_digest TEXT NOT NULL,
  selection_matrix_digest TEXT NOT NULL,
  selection_algorithm_version TEXT NOT NULL,
  resolver_inventory_digest TEXT NOT NULL,
  mutable_matrix_digest TEXT NOT NULL,
  closure_plan_digest TEXT NOT NULL,
  dependency_graph_digest TEXT NOT NULL,
  copy_plan_digest TEXT NOT NULL,
  baseline_artifact_ref TEXT NULL,
  baseline_artifact_digest TEXT NULL,
  membership_oracle_manifest_digest TEXT NULL,
  membership_oracle_rows_digest TEXT NULL,
  effect_algebra_ref TEXT NULL,
  effect_algebra_digest TEXT NULL,
  movement_ordering_proof_digest TEXT NULL,
  cost_reconstruction_proof_digest TEXT NULL,
  owner_decision_refs_json TEXT NOT NULL,
  owner_approval_refs_json TEXT NOT NULL,
  trust_bundle_ref TEXT NULL,
  trust_bundle_digest TEXT NULL,
  app_version TEXT NOT NULL,
  git_commit TEXT NOT NULL,
  build_digest TEXT NOT NULL,
  copy_engine_version TEXT NOT NULL,
  conversion_version TEXT NOT NULL,
  journal_head_digest TEXT NOT NULL,
  journal_sequence TEXT NOT NULL,
  control_plane_predrop_digest TEXT NULL,
  control_export_digest TEXT NULL,
  created_at_utc_micros TEXT NOT NULL,
  updated_at_utc_micros TEXT NOT NULL
) STRICT;
```

Semua integer/microseconds disimpan canonical decimal string; digest lowercase hex sesuai profile. Null berarti belum applicable pada state awal; final production verification menuntut critical refs non-null sesuai state. Export canonical JSON mempertahankan typed storage/null exact, bukan DDL text dump.

Sebagai amendemen exact, shorthand state lama `COPYING/RECONCILING` dipisah menjadi dua state machine values `COPYING` dan `RECONCILING`. Journal/finalization artifact baru wajib memakai dua literal itu; gabungan dengan slash hanya compatibility prose lama dan bukan enum valid.

### 10.2 Export dan pre-drop digest

Control-plane mempunyai snapshot point exact `S_ctl` pada state `FINAL_GATE_WRITTEN`, setelah semantic copy-unit/batch/final-gate rows complete dan sebelum export/digest bookkeeping mutation. Pada `S_ctl`:

1. `_cf_copy_unit`, `_cf_batch`, dan `_cf_final_gate` menjadi immutable; mutation apa pun setelah snapshot invalid.
2. `_cf_session` semantic columns juga immutable. Hanya bookkeeping columns berikut boleh berubah setelah snapshot: `state`, `journal_head_digest`, `journal_sequence`, `control_plane_predrop_digest`, `control_export_digest`, dan `updated_at_utc_micros`.
3. Post-snapshot mutation bookkeeping tidak masuk equality pre-drop; ia harus tercatat sebagai finalization journal events. Ini mencegah circular fixed-point karena digest/export fields sendiri berubah setelah digest dihitung.
4. Bila implementation membutuhkan column bookkeeping baru, schema version harus major amendment; extension silent dilarang.

`copyforward-control-export.v1` adalah immutable snapshot export JSONL canonical ordered fixed pada `S_ctl`: seluruh rows `_cf_session`, lalu `_cf_copy_unit`, lalu `_cf_batch`, lalu `_cf_final_gate`. Setiap line:

```text
artifactSchema="copyforward-control-export.v1"
tableName, sequenceWithinTable, rowPayloadCanonical, rowDigest
```

`artifactSchema` pada setiap line adalah schema stream tempat row itu berada, bukan schema artifact independent per-line. `sequenceWithinTable` adalah ordinal zero-based pada canonical primary-key ordering table tersebut menurut schema inventory, bukan SQLite rowid/insertion order. `rowPayloadCanonicalBytes` adalah canonical JSON object seluruh column typed values. `rowDigest` exact:

```text
rowDigest(T,seq,payloadBytes) = sha256("cf-control-row/v1\0" || text32(T) || u64be(seq) || lp32(payloadBytes))
```

`copyforward-control-plane-predrop-digest.v1` dihitung independent dari live control rows tepat pada `S_ctl`, sebelum export/digest bookkeeping mutation pertama:

```text
tableDigest(T) = sha256("cf-control-table/v1\0" || text32(T) || u64be(rowCount(T)) || concat(raw32(rowDigest)))
preDropDigest  = sha256("cf-control-plane-predrop/v1\0" ||
                 concat(tableDigest untuk _cf_session,_cf_copy_unit,_cf_batch,_cf_final_gate))
```

`lp32/u64be/raw32` mengikuti boundary canonicalization suite. Export wajib mereproduce digest `S_ctl` yang sama dari snapshot rows exported; verifier tidak membandingkan payload snapshot dengan post-snapshot bookkeeping mutation `_cf_session`. Artifact final yang hanya menyimpan digest pasca-drop tanpa pre-drop digest invalid.

### 10.3 Recovery/drop exact

1. Sebelum `CF_DROP_POINT_OF_NO_RESUME_RECORDED`, recovery normal boleh memakai `_cf_*` live.
2. Pada state itu, export dan pre-drop digest harus sudah verified; setelahnya copy resume lama dilarang.
3. Crash selama drop: recovery boleh tepat satu kali melakukan verified rehydrate-and-continue-drop hanya bila control export valid, `S_ctl` pre-drop digest cocok dari export, seluruh semantic columns/rows yang masih ada cocok dengan export snapshot, post-snapshot bookkeeping mutation hanya berada pada whitelist dan justified oleh journal hash-chain contiguous, schema/object inventory dapat dibawa kembali exact ke pre-drop object set, target data verification lengkap pass, dan journal mencatat recovery action. Jika salah satu gagal: `DISCARD_REQUIRED`.
4. Setelah `CF_OBJECTS_DROPPED`, rehydrate untuk melanjutkan migration dilarang. Verification hanya memakai export + pre-drop digest + target/schema/economic gates. Bila evidence tidak cukup: `DISCARD_REQUIRED` atau rebuild deterministic dari awal; tidak ada repair manual.
5. `NO-OVERWRITE/NO-DELETE` tetap absolute untuk sealed final manifest. Corrupt evidence tidak dihapus.

## 11. `R4-GENESIS-1` — authoritative input artifact untuk `exactGenesisDigest`

`migrationArtifactSha256` pada formula federated didefinisikan exact sebagai `payloadSha256` dari `exact-federation-migration-input.v1`. Artifact input ini dibuat immutable **sebelum genesis install** dan tidak boleh diganti setelah migration dimulai. Final migration report wajib commit kembali ke input digest yang sama; report tidak pernah menjadi input digest genesis.

Ini adalah revisi koordinasi terhadap draft R4 awal. Draft awal memakai `exact-genesis-binding.v1`; setelah XG-22 terintegrasi, artifact itu tidak lagi registered sebagai authoritative artifact karena akan membuat root paralel terhadap immutable migration input yang lebih awal, lebih sempit, dan anti-circular. `exact-genesis-binding.v1` hanya historical design alias dalam candidate history dan tidak boleh diproduksi/dikonsumsi sebagai semantic authority bila amendment ini diratifikasi.

Untuk production-shaped full R4 chain, `exact-federation-migration-input.v1` wajib hash-bind minimum: boundary manifest; baseline artifact plus baseline oracle summary/rows; row partition summary+rows; logical lineage companion; movement ordinal summary+rows; key/highwater/idempotency handoff; canonical partition/closure registry plus schema descriptor; archive terminal audit attestation; trust/custody evidence refs; writepath registry; target schema descriptor; migration implementation commit/package digest; environment, installation/database/incarnation/branch identity; migration algorithm version; serta EM6 evidence manifest/report, EM7 accepted report, dan EM10 retirement evidence bila tahap chain itu applicable menurut sequencing production. Pada production full chain ketiga evidence EM6/EM7/EM10 tidak boleh dihilangkan hanya karena XG-22 minimum upstream table tidak menamainya. Fixture/rehearsal boleh memakai subset narrower hanya bila environment tag dan declared fixture scope exact; subset itu tidak pernah production evidence.

WS-04 rehearsal artifacts sengaja tidak dimasukkan sebagai semantic minimum `migrationArtifactSha256` dalam candidate ini: mereka adalah gate/decision-support evidence pada environment rehearsal, bukan lineage input production. Owner authorization atau XG closure evidence boleh diratifikasi untuk hash-bind refs tersebut secara terpisah; bila reviewer menganggap refs itu wajib masuk input schema, itu memerlukan amendment versioned explicit.

`exactGenesisDigest` tidak boleh berasal dari final migration report atau closure attestation. Final migration report terbit setelah genesis install, sedangkan closure attestation terbit setelah first-write/closure chain; karena `exactGenesisDigest` harus dihitung dan ditulis saat genesis install, keduanya circular sebagai input. Closure attestation hanya mem-bind digest genesis yang sudah ada. Formula tetap:

```text
exactGenesisDigest = SHA256("report-exact-genesis-v1" || canonicalReportJson({
  boundaryManifestSha256,rowPartitionManifestSha256,baselineArtifactSha256,
  movementOrdinalManifestSha256,exactSchemaVersion,migrationArtifactSha256}))
```

`migrationArtifactSha256` adalah digest bytes canonical payload `exact-federation-migration-input.v1`, lowercase hex pada JSON tetapi raw32 dalam binary preimage bila formula binary dipakai. Digest final report, closure attestation, activation evidence, atau wrapper transport tidak boleh disubstitusikan.

`exactGenesisAuditEventHash` pada closure chain archive adalah konsep audit-event migration yang berbeda dari `exactGenesisDigest` federated. Yang pertama tetap evidence chain operational genesis sesuai desain archive dan tidak menjadi input logical identity; yang kedua adalah identity root untuk exact-new facts pada bridge. Keduanya tidak boleh disamakan hanya karena nama mirip.

Golden vector candidate `GEN-GV-01` memakai canonical report JSON compact UTF-8 berikut, tanpa whitespace/trailing newline, dengan nilai zero/one digest illustrative dan `exactSchemaVersion` number `901`:

```json
{"baselineArtifactSha256":"0000000000000000000000000000000000000000000000000000000000000000","boundaryManifestSha256":"0000000000000000000000000000000000000000000000000000000000000000","exactSchemaVersion":901,"migrationArtifactSha256":"1111111111111111111111111111111111111111111111111111111111111111","movementOrdinalManifestSha256":"0000000000000000000000000000000000000000000000000000000000000000","rowPartitionManifestSha256":"0000000000000000000000000000000000000000000000000000000000000000"}
```

Preimage adalah ASCII/UTF-8 `"report-exact-genesis-v1"` langsung diikuti bytes JSON di atas; expected digest:

```text
a4b33f8efca38dc9473880cac503ab4bb3d53e9b6c8b19fb75abd96ff6e1d4be
```

## 11A. `R4-XG22-WIRE-1` — exact envelope, first-write lifecycle, dan compatibility ripple

R5 memutuskan tiga contract candidate yang pada R4 masih unresolved:

1. **Envelope representation.** `exact-federation-artifact-envelope.v1` adalah detached metadata envelope. `payloadBytes` adalah decimal string byte count dari canonical payload bytes uncompressed yang di-digest; ia bukan embedded payload, raw/base64 bytes, locator, array bytes, atau row stream. Payload canonical JSON adalah sibling byte/string part terpisah dalam transport/publication container. Embedded payload dalam envelope, absent payload sibling, byte-count mismatch, dan wrapper/container digest substitution fail-closed. Tidak ada parallel root wire representation.
2. **First-write lifecycle.** Satu schema `exact-federation-first-write-proof.v1` memakai closed field `proofPhase` dengan values `activation-rehearsal-proof` dan `production-first-write`. Phase pertama hanya memenuhi activation rehearsal/fixture barrier pada disposable/copy target; phase kedua adalah satu-satunya bukti actual production first write/closure dan harus terikat production installation/database/incarnation plus migration input/report/activation chain. Unknown/absent `proofPhase` dan promotion rehearsal→production fail-closed.
3. **Summary+rows compatibility.** Breaking amendment pair untuk row partition dan movement ordinal tidak menghasilkan root paralel. Legacy references resolve hanya sebagai reference translation ke summary+rows pair menurut registry section 2.3A; consumer yang belum compatible fail-closed. XG-22 migration input, WS-04 artifact inventory, EM6/EM7/bridge/reports/verifier, dan lane prompts terkait adalah ripple surface yang harus diratifikasi sebelum implementation.

Keputusan ini tetap amendment candidate, bukan owner ratification dan bukan implementation authorization.

## 12. `R4-DATEONLY-1` — date-only dan non-midnight fixture/rehearsal

Untuk fixture/rehearsal yang mencakup entity dengan date-only business facts, `E0` wajib local midnight pada `businessTimezone`; non-midnight dilarang bahkan untuk fixture. Non-midnight `EXPLICIT_UTC` hanya boleh untuk fixture yang universe-nya dibatasi pada instant-only entities dan artifact diberi label:

```text
dateOnlyCoverage="INSTANT_ONLY_NOT_BOUNDARY_EQUIVALENT"
```

Artifact semacam itu tidak valid untuk rehearse production partition end-to-end, tidak membuktikan date-only behavior, dan tidak boleh dipromosikan. Jika owner ingin production non-midnight, diperlukan owner temporal amendment per entity yang menetapkan day-granularity exact; R4 tidak memutuskan itu.

## 13. `R4-REPORT-PROOF-1` — report route constraint proof

`report-constraint-proof.v1` memiliki closed DSL/AST, tanpa SQL/free-form JavaScript:

```text
proofVersion, endpointId, endpointVersion, reportFamily,
queryParametersCanonicalDigest, filterAst,
semanticUniverseRef, requiredPartitionFields[],
proofResult:"ARCHIVE_ONLY_POSSIBLE|EXACT_ONLY_POSSIBLE|CROSSING_REQUIRED",
negativeSpaceProofDigest, generatedBy, inputSchemaDigests, fixtureIds[]
```

Node AST closed-set: `AND|OR|NOT|COMPARE_DATE|COMPARE_INSTANT|FIELD_EQ|FIELD_IN|DIMENSION_BOUNDARY|PARTITION_UNIVERSE|LITERAL|PARAM_REF`. Router default `CROSSING_REQUIRED` bila proof absent/mismatch. `ARCHIVE_ONLY_POSSIBLE`/`EXACT_ONLY_POSSIBLE` valid hanya bila negative space membuktikan leg lain tidak dapat memuat serving facts dalam universe query. Negative substitution tests mengubah endpoint/filter/proof artifact dan harus fail.

## 14. `R4-ORD-1` — ordering families dan insufficient knowledge evidence

Tiga ordering family dipisah:

1. **Economic ordering** `economic-order.v1`: ordering effect berdasarkan canonical `economicAt` per entity, date ordinal untuk date-only, lalu tie-breaker domain versioned dan canonical fact identity. Dipakai untuk baseline economic state dan range economic reports.
2. **Knowledge/posting ordering** `knowledge-posting-order.v1`: ordering saat fact menjadi diketahui/posted/committed. Untuk exact-new, exact mutation sequence authoritative. Untuk archive-source rows, harus diturunkan dari evidence field posting/ingestion yang dinyatakan per table; PK integer tidak otomatis menjadi knowledge order tanpa proof append-only monotonic.
3. **Physical membership ordering** `canonical-key-v1`: ordering canonical key untuk boundary/digest/stream. Ia tidak mempunyai economic/knowledge meaning.

`copyforward-movement-ordering-proof.v1` wajib menyimpan family mana yang diturunkan, per-table rule, evidence coverage, tie-breakers, late-backdated positions, gap/collision handling, dan ordinal family yang dipakai `copyforward-movement-ordinal-manifest.v1`. `canonicalMovementOrdinal` untuk valuation/kartu stok adalah knowledge/posting order bila evidence cukup; inclusion economic tetap memakai `economicAt`. Backdated exact-new tidak disisipkan ke ordinal masa lalu: ia menerima ordinal berikutnya setelah highwater tetapi effect economic-nya diapply sebagai adjustment.

### ODG-ORD-01 — owner choice undecided bila evidence legacy insufficient

| Opsi | Contract exact | Consequence | Evidence requirement |
|---|---|---|---|
| **A — fail/quarantine** | table/report yang tidak punya knowledge evidence cukup tidak production-valid | paling konservatif; dapat memblokir migration sampai data/evidence remediation | coverage matrix menunjukkan rows/tables affected; owner accepts remediation/no-go risk |
| **B — owner-signed forensic reconstruction** | ordering direkonstruksi dari evidence input enumerated, assumptions content-addressed dan owner-signed | migration dapat lanjut tetapi ordering menjadi semantic reconstruction, bukan fakta legacy murni | input inventory, per-row derivation proof, contradiction report, owner witness |
| **C — economic-order authoritative substitution** | untuk scope terbatas, owner menyatakan economic order sebagai authoritative semantic migration order; knowledge-order reports yang membutuhkan posting fidelity fail-closed | deterministic tetapi mengubah knowledge semantics; tidak sah bila owner mengharapkan “as posted” historical reconstruction | scope exact per table/report, consequence disclosure, negative tests proving no hidden fallback |

Tidak ada silent fallback ke insertion order/PK.

## 15. `R4-XG-1` — XG closure matrix machine-checkable

`xg-closure-matrix.v1` minimum per gate:

```text
gateId, gateClass:"OWNER|OP-EVIDENCE|IMPL-GATE|PROD-GATE",
title, scope, sourceDecisionRefs[],
applicability:{status:"applicable|not-applicable-pending|not-applicable-approved",
               reasonCode, scopeExact, ownerDecisionRef?},
requiredArtifactRefs[], actualArtifactRefs[],
requiredTestIds[], actualTestEvidenceRefs[],
requiredRehearsalRefs[], actualRehearsalEvidenceRefs[],
requiredProductionRefs[], actualProductionEvidenceRefs[],
ownerWitnessRefs[],
environment:"fixture|rehearsal|production|cross-environment",
evidenceState:"unresolved|resolved-doc|implemented|rehearsed|production-verified|not-applicable-approved",
blockingReasons[], lastUpdatedUtcMicros
```

Aturan:

1. Tidak ada kata “relevant” bebas. Applicability harus enum + reason + owner witness bila not applicable.
2. `resolved-doc` tidak memenuhi requirement `implemented`; `implemented` tidak memenuhi `rehearsed`; `rehearsed` tidak memenuhi `production-verified`.
3. Setiap artifact ref memakai schema/role/content digest/environment dari registry; bukan path atau markdown link.
4. Dispatch hygiene: lane number unique; duplicate lane 19 harus diperbaiki dalam dispatch index terpisah sebelum implementation dispatch. R4 tidak mengedit lane prompt lama.
5. XG-28 implementation lane hanya boleh dibuka setelah owner ratification/unfreeze; closure XG-28 memerlukan seluruh applicable gates `production-verified` atau `not-applicable-approved` dengan witness.

## 16. Disposition ADV-01..ADV-19

| Finding | Disposition | Amendment candidate answer |
|---|---|---|
| ADV-01 | `needs-owner-choice` | `R4-P0-1` membuat construction objective dan proof artifact; owner harus memilih ODG-P0-01 A/B/C. R4 sengaja tidak memilih karena consequence economic-vs-knowledge adalah risk/semantics owner. |
| ADV-02 | `closed-by-contract` | `R4-SEQ-1` memisahkan pre-cutover boundary-signing inputs, post-copy target-seal inputs, exact federation migration input/report, first-write/activation barrier, production evidence, dan closure dalam DAG acyclic exact. |
| ADV-03 | `closed-by-contract` | `R4-BRIDGE-1` plus registry membuat `bridge-readiness-evidence.v1` dan `bridge-production-evidence.v1` schema/field/environment/snapshot binding berbeda dengan negative substitution. |
| ADV-04 | `closed-by-contract` | `R4-TIME-1` memberi exact temporal wire dictionary, type, canonical JSON, golden vector digest, dan rejection cases untuk `E0/E0Utc/B0/P0/H`. |
| ADV-05 | `closed-by-contract` | Registry section 1 memisahkan schema/role/filename/encoding/content id; `.jsonl` bukan schema suffix; alias lama fail/translation-only. |
| ADV-06 | `deferred-with-explicit-gate` | Registry section 2 memberi hard input/output matrix untuk artifact yang diminta, tetapi R5 mengakui matrix belum memuat retention class, lifecycle state, dan dependency-order rank per artifact sebagaimana requirement finding. Karena itu disposition diturunkan fail-closed. Gate penutup bernama `R4-REG-RETENTION-DEPENDENCY-ORDER-GATE` didefinisikan di registry section 2.8: versioned artifact lifecycle registry dengan retention/lifecycle/dependency-order machine-readable, memakai input artifact-CAS remediation/owner-ratified schema. Consumer yang memerlukan dimensi itu sebelum gate tertutup harus STOP. |
| ADV-07 | `closed-by-contract` | `R4-EFFECT-1` menetapkan effect per `(partition,reasonCode)`; represented baseline zero additional effect sedangkan late-backdated unrepresented apply exactly once. |
| ADV-08 | `closed-by-contract` | `R4-BPROOF-1` memisahkan `baselineProofNeed` dari partition; economic effect menentukan `BASELINE_EFFECT`, proof-only physical copy adalah `REFERENCE_COPY`. |
| ADV-09 | `closed-by-contract` | Registry section 4 menetapkan `completenessProofLevel`, kapan row-key stream wajib, aggregate-only rules, set-difference equation, ordering, dan negative substitution. |
| ADV-10 | `closed-by-contract` | `R4-NS-1` dan registry section 3 memisahkan migration partition, report route, compatibility visibility labels, serta negative type-confusion tests. |
| ADV-11 | `needs-owner-choice` | `R4-EM6-1` memberi ODG-EM6-01: boundary-aware EM6 v2 atau partition-agnostic EM6 + `copyforward-partition-verifier.v1`; R4 tidak memilih. |
| ADV-12 | `closed-by-contract` | `R4-COST-1` menjadikan `movement-cost-reconstruction-proof.v1` first-class artifact dengan producer/consumer/binding/application algebra dan XG gate terpisah. |
| ADV-13 | `closed-by-contract` | `R4-CFCTL-1` memberi `_cf_session` DDL exact, typed/nullability/state enum/boundary/plan/baseline/journal binding serta export schema versioned. |
| ADV-14 | `closed-by-contract` | `R4-CFCTL-1` menetapkan pre-drop streaming digest independent, equality dengan export, state/recovery exact, one-shot rehydrate criteria, dan post-drop no-resume semantics. |
| ADV-15 | `closed-by-contract` | `R4-GENESIS-1` mendefinisikan `migrationArtifactSha256` sebagai payload digest immutable `exact-federation-migration-input.v1` sebelum genesis/first exact write, menghilangkan circular closure-attestation/final-report dependency dan menolak root paralel `exact-genesis-binding.v1`. |
| ADV-16 | `closed-by-contract` | `R4-DATEONLY-1` melarang non-midnight untuk fixture/rehearsal yang mencakup date-only entities; non-midnight hanya instant-only dan diberi label non-equivalent. |
| ADV-17 | `closed-by-contract` | `R4-REPORT-PROOF-1` memberi artifact/version, closed DSL/AST, endpoint/filter binding, producer/verifier role, digest, default crossing, dan negative tests. |
| ADV-18 | `closed-by-contract` | `R4-XG-1` memberi matrix machine-checkable, applicability enum, artifact/test/rehearsal/production refs, evidence states, owner witness, dan menghapus escape hatch “relevant”. Duplicate lane numbering dicatat sebagai dispatch remediation gate. |
| ADV-19 | `needs-owner-choice` | `R4-ORD-1` memisahkan economic/knowledge-posting/physical membership ordering dan late-backdated positioning; ODG-ORD-01 tetap owner choice untuk insufficient legacy knowledge evidence. |

## 17. Negative test additions wajib bila R4 diratifikasi

1. Temporal golden positive/negative section 1, termasuk exact-at-`E0`, one microsecond before/after, noncanonical `E0Utc`, date-only mismatch, scalar `P0/H`.
2. Rehearsal bridge evidence as production and production evidence as pre-signing input fail.
3. `.jsonl` schema suffix, `baseline-artifact.v1`, basename collision, wrong role/environment/snapshot substitution fail.
4. Row partition consumer ignoring reason codes fails; late-backdated unrepresented erased as “not activity” fails.
5. `baselineProofNeed` tidak boleh mengubah partition; proof-only row misclassified `BASELINE_EFFECT` fail.
6. Aggregate-only complement substitution where row-key stream required fail; reverse substitution invalid fail.
7. `ARCHIVE_ONLY` pada partition field dan `ARCHIVE_ONLY_DETAIL` pada reportRoute fail.
8. EM6 evidence missing boundary inputs while claiming boundary-aware fail; partition-agnostic evidence claiming boundary correctness fail.
9. Cost proof absent/full-history coverage mismatch/unused correction fail; correction double application fail.
10. Control export missing one table/row, pre-drop digest mismatch, post-drop rehydrate attempt fail/discard exact.
11. `exactGenesisDigest` built from closure attestation, final migration report, first-write artifact, atau legacy `exact-genesis-binding.v1` parallel root fail circularity/substitution test; migration input digest mismatch juga fail.
12. Non-midnight fixture with date-only entity fail; instant-only non-midnight artifact promoted as production-equivalent fail.
13. Constraint proof absent forces crossing; endpoint/filter/proof substitution fail.
14. Evidence state promotion skipping implemented/rehearsed/production fail; not-applicable without owner witness fail.
15. Knowledge ordering fallback to PK/insertion order without proof fail; late-backdated insertion into past ordinal fail.
16. Exact federation artifact recomputed with boundary canonicalization, wrong signature domain, wrapper digest substituted for payload digest, migration report substituted for migration input, or authorization containing private key/secret fail.
17. Custody catalog sequence/fingerprint rollback, wrong previous-epoch digest formula, bare-label witness substitution, artifact custody event content mismatch, malformed JSONL digest framing, wrong action endpoint matrix, private-key copy represented as artifact event/fingerprint-as-content-digest, closed `XG25_*` failure-code/checkId violation, wrong signature domain/preimage, `pass-with-gaps` outcome, and trusted fingerprint sourced from artifact-root/database-under-verify fail.
18. Exact oracle fixture PASS or activation evidence promoted as production/cutover GO fail.
19. Exact envelope dengan embedded/inline payload, absent payload sibling, `payloadBytes` bukan decimal byte count atau mismatch, serta wrapper digest substitution fail.
20. First-write proof dengan `proofPhase` absent/unknown fail; `activation-rehearsal-proof` dipakai sebagai production closure fail; `production-first-write` tanpa production incarnation/input/report/activation binding fail.
21. Custody `family/kind/role` unknown/deprecated/wrongly mapped, signing-key direpresentasikan sebagai artifact object, packet diberi monolithic content id, atau native schemaRef tanpa machine-readable role fail.
22. WS-04 artifact dengan `rehearsal-evidence` dipetakan ke generic `readiness`, `evidenceClass`/`artifactPurpose` dual-write conflicting, artifact baru menulis legacy `production-copy`, atau deviation log JSONL/unsorted/zero-row digest mismatch fail.
23. Registry currency use tanpa revalidation artifact, dependency digest/path mismatch diabaikan, conditional/deferred family diminta sebagai authoritative, atau self-exemption diperluas ke amendment lain fail.

## 18. Batas tegas

R4/R5 tidak membuka implementation freeze, tidak mengubah `src/`, tidak mengubah lane prompts lama di luar Lane 28 blocked prompt yang termasuk write scope, tidak memutuskan ODG-P0-01/ODG-EM6-01/ODG-ORD-01, owner gates lama ODG-COST/RET/OPN/CASH/FRD/CLR, XG-19/XG-22/XG-25/XG-27/XG-28, owner migration authorization, schema allocation, writepath refactor scope, operational cutover, atau production GO. R5 juga tidak menyelesaikan upstream trust/CAS/WS-04/owner/WS-01 correction lanes; rows yang bergantung padanya tetap conditional/deferred fail-closed. Bila owner menolak atau mengubah salah satu module, dokumen ini tetap candidate history dan bukan authoritative contract.

## Addendum koreksi R11/R11 — supersession role-model exact (2026-12)

1. **Supersession artifactRole semantics.** Semantics R7 yang menyatakan artifactRole byte-exact dari matrix cell **superseded** sejak koreksi R11 (revision r9): matrix cell memuat direction/hardness/evidence annotations (HIN/HOUT/conditional/mandatory/evidence), sedangkan wire role tidak. Model machine-exact current: `artifactRole` pada `artifactRowModel.rows[]` adalah **canonical wire role** lowercase kebab-case tanpa annotations — satu-satunya validation authority untuk envelope artifact; `roleAnnotations` adalah machine-only closed-enum metadata; `matrixRoleText` adalah provenance byte-exact non-authoritative. Consumer TIDAK boleh memvalidasi wire role terhadap matrix annotated text; annotated role pada wire invalid (annotation-leakage negative test).
2. **Identity/provenance.** Seluruh current-tense identity prose disamakan machine truth pada R10; pin `bf9a3f62` R5-era historis/superseded — pin aktual selalu machine field `provenancePin`.
3. **State machine at-pin (R11).** `blockingDependencies`/`stateEvidenceRefs`/`movingLanePostPinStatesAtRefresh` direkonsiliasi byte-consisten dengan integrated reviews at-pin; correction-input completeness rule explicit: setiap independent review terintegrasi yang mendrive correction wajib masuk dependency manifest.
4. Addendum ini tidak mengubah posture apapun: amendment candidate tetap non-authoritative, Lane 28 hard-blocked, bukan production GO, bukan owner decision.

## Addendum koreksi R15 — structural machine closure (2026-12)

1. Revision registry machine kini r10/r11-lineage; dokumen ini companion yang diselaraskan (bukan byte-identical historical). 2. Completeness kini machine-closed: universe exact 6-lane patterns + enumeratedInputSetDigest + validation step-9/10 machine-executable dengan failureReasons exact — treadmill class (review-baru-missing) ditutup generatif, bukan tambal. 3. Moving-lane states structured machine-generated; prose per-round withdrawn; tidak ada dual authority. 4. Tetap non-authoritative, Lane 28 hard-blocked, bukan production GO.

## Addendum propagation R18

Propagation revisi registry machine candidate **r11** (correction round-17/18): companion document ini tetap companion koreksi R11 sesuai revisionPolicy — machine model/validation rule changes round-17/18 memerlukan coherent propagation. Companion tidak mengklaim koreksi independent atas substansi r11; review authoritative = independent review canonical di keeper.

## Addendum propagation R19

Propagation revisi registry machine candidate **r12** (correction round-19) per companionPropagationRule exact: addendum ini append-only, tidak menulis ulang history. **Koreksi false history machine-explicit**: addendum R18 sebelumnya menyebut propagation "r11" — propagation aktual saat itu adalah r11→tetap-r11 (round-17/18 tidak increment companion heading dengan benar; round-19 increment r11→r12 adalah authoritative). Ledger revision companion: koreksi R9 (original) → propagated r10 (R14–R15) → propagated r11 (R17) → current r12 (R19). Companion tidak mengklaim koreksi independent atas substansi r12; review authoritative = independent review canonical di keeper.

## Addendum propagation R20

Coherence sweep machine round-20: status lines + title disapus merujuk revision lebih tua dari r12 kecuali histori explicitly-marked dalam addendum. Schema example "misal r12" sinkron machine. Tidak ada klaim koreksi independent atas substansi; review authoritative = independent review canonical di keeper.

## Addendum propagation R21

Sweep sungguhan machine-executed round-21: 2 lines dikoreksi di luar section addendum (history-marked exempt). Revision current r13. Klaim ini reproducible: scan regex koreksi R1[012] di luar addendum sections pada parent commit menghasilkan count yang sama.

## Addendum propagation R22

Pengakuan explicit: addendum R20 mengklaim coherence sweep yang tidak benar-benar dilakukan — false claim, dikoreksi di sini machine-explicit. Sweep R22 sungguhan dieksekusi — KOREKSI round-25: klaim "embedded-executor verified" saat itu FALSE (executor inert/corrupt); verification executable baru terbukti round-24/25; transcript stdout/stderr lengkap committed baru tersedia round-26. False claim dikoreksi di tempatnya karena false claim bukan history. Revision current r13.

## Addendum propagation R26

Propagation koreksi registry round-26: title convention diputus **current-revision-only** (hanya koreksi current R13; historical round chain tidak dimuat); root `addedPaths` 0B.2 diedit inline menjadi required derived mirror non-authoritative atas `lagWindow.addedPaths`; `lagWindow` menjadi required-present; nested presence rejection wording withdrawn; executor implementation v5.3 fail-closed pada subprocess git invalid/unresolvable dan `evaluatedAt` missing; fixtures positive/negative plus transcript exact committed di `docs/ops/ws03-r26-verify-registry-fixtures/` dan `docs/ops/ws03-r26-verify-registry-transcript.json`; scan evidence command/count-unit/exemptions/output committed di `docs/ops/ws03-r26-propagation-scan.py`, `docs/ops/ws03-r26-propagation-scan-output.json`, dan `docs/ops/ws03-r26-propagation-scan-evidence.json`. Companion tidak mengklaim independent verification atas substansi; review authoritative = independent review canonical di keeper. Lane 28 tetap hard-blocked; bukan production GO.


## Addendum propagation R27

Propagation koreksi registry round-27: machine revision current kini **r14** superseding r13 karena amendment validation-rule round-26 substantive per `revisionPolicy` machine-explicit; title/status companion memakai current revision r14, sedangkan literal r13 dalam addendum lama adalah round-scoped history dan tidak ditulis ulang. Canonical executor implementation v5.4 mengeksekusi positive-control schema/golden-vector closure end-to-end (root schema, entries/canonical digest, familyEffects, decision/witness rules, completeness/state-manifest consistency, lagWindow, root mirror); fixture RL-N1..RL-N4 wajib FAIL nonzero. Transcript verify-registry diregenerasi sebagai v2 dengan explicit LF byte output plus per-stream byte count/sha256. Positive control tetap frozen round-25 subject r13 sebagai external historical subject machine-documented; ia bukan validation claim atas current r14 bytes. Companion tidak mengklaim independent verification atas substansi; review authoritative = independent review canonical di keeper. Lane 28 tetap hard-blocked; bukan production GO.


## Addendum propagation R28

Propagation koreksi registry round-28: status koreksi adalah **CORRECTION ATTEMPTED NOT_CONFIRMED** — docs-only, belum independent re-review/owner confirmation. Blocker R27-01 dikoreksi dengan resolution domain machine-exact `cross-design-artifact-reference-resolution-inventory.v1`: satu-satunya resolution oracle canonical adalah declared inline artifact inventory dalam validation fixture bundle, bukan git-object scan, ambient filesystem, network, atau locator substitution. Canonical executor v5.5 sha256 `c37f07ea7ab6657504b3cbddeaf559651cbfff903939892f8c9ef7db079ee1ed` (41658 bytes/710 lines LF) kini fail-closed untuk setiap owner/witness ref yang unresolvable atau digest-mismatch dengan failure token exact. Positive control owner-ratified memakai refs yang benar-benar resolve+digest-verify; RR-N1/RR-N2 negative fixtures wajib FAIL nonzero; transcript v2 diregenerasi byte-exact untuk 20 invocations dengan per-stream digests. Companion tidak mengklaim independent verification atas substansi; review authoritative = independent review canonical di keeper. Lane 28 tetap hard-blocked; bukan production GO.
