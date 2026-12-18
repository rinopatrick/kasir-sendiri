# Artifact CAS/retention contract — self-review R1 (revisi integration-correction) — 2026-12

Tanggal: 2026-12
Lane: `plan-artifact-cas-retention-contract`
Base/anchor terverifikasi: `5c9cc5f7d8c181d621c17f584081702105c21aa3`
Status: **docs-only design lane review; implementation freeze tetap tertutup; bukan owner approval; bukan implementation-ready claim; bukan production GO**
Freeze: dipatuhi. Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`. Write scope tetap persis tiga file deliverable:

1. `docs/ops/artifact-cas-retention-contract-2026-12.md` — design contract XG-16/XG-17/XG-23 dengan opsi dan consequence exact;
2. `lane-prompts/post-migration/26-artifact-cas-retention.md` — dispatch implementation lane masa depan, gated pada owner decisions;
3. dokumen ini — self-review, traceability, adversarial self-check, dan verifikasi.

## 0. Ringkasan verdict dan riwayat koreksi

- **R1 awal (commit `75cfdb2`):** contract dinilai lengkap terhadap instruksi lane asli oleh self-review — coverage topik lengkap, policy neutrality terjaga, non-claims terjaga.
- **Independent integration review: NEEDS-CHANGES** dengan empat blocker. Dokumen ini revisi R1 yang mendokumentasikan exact changes per blocker. Empat blocker dan status penyelesaiannya:

| Blocker | Inti temuan | Status |
|---|---|---|
| 1 | Artifact-family inventory incomplete/misclassified — exact-money operator evidence packages, EM7+ per-slice packages/proposals, dan adversarial hard inputs/outputs tidak ter-cover | diperbaiki (section 1) |
| 2 | Retention menggabung minimum forensic retention dengan maximum privacy/destruction deadline | diperbaiki (section 10 ditulis ulang dua sumbu) |
| 3 | Owner routing stale — worksheet D6/D7-D9a bukan canonical route | diperbaiki (section 14 rebase ke owner-packet R4) |
| 4 | Storage measurement formula lebih lemah dari copy-forward §20.12 | diperbaiki (section 12 verbatim+superset) |

- **Non-claims tetap:** tidak ada opsi final yang dipilih; tidak ada angka owner-open yang diisi; tidak ada gate yang ditutup lane ini.

## 1. Exact changes per blocker

### Blocker 1 — artifact-family inventory (contract section 1, ditulis ulang)

Sumber baru yang dibaca dari integration tip (`integrate/keeper`, dokumen tidak ada pada anchor lane sehingga dibaca read-only dari object store): `owner-packet-r4-2026-12.md`, `ws03-reconciliation-adversarial-2026-12.md`, `em7plus-scale-redesign-2026-12.md`, `migration-test-contract-coverage-2026-12.md`, plus versi integration dari copy-forward/federated/governance/runbook/reconciliation untuk memastikan referensi tidak stale. Changes exact:

1. Family inventory diperluas dari lima menjadi **enam** family: **F-XM** (exact-money per-slice operator evidence packages EM6–EM10) ditambahkan dengan trust anchor exact — database-durable audit anchor (actor/approvedBy/ownerDecisionRef/window/backup+restore-drill binding/artifact byte hashes) + Ed25519 evidence signature terhadap fingerprint custody eksternal, termasuk pengakuan boundary same-host tamper-evident-not-proof. Isi per-slice mengikuti EM7+ §2.3: core package (`semantic_snapshot`, `maintenance_window_attestation`, `stopped_process_list`, `two_process_writer_rehearsal`, `continuity_procedure`, `owner_downtime_acceptance`, `serial_integration_lock`, owner corrections) + per-slice additions EM8/EM9/EM10 dengan contract `streaming-row-digest`.
2. **Section 1.1** baru: relasi F-XM terhadap family lain — verification berlapis, availability unit artifact-root↔database-anchor, larangan key material pada artifact root.
3. **Section 1.2** baru: registry 32 rows hard inputs/outputs per artifact merekonsiliasi ADV-06 — resolver inventory, key-highwater/idempotency registry, finalization journal, schema inventory, attachment manifest, final control export, scale profile masuk sebagai rows schema-defined; **dependency graph, mutable matrix, copy/closure plans, movement-ordering proof** direpresentasikan sebagai `absent-pending-amendment` placeholders dengan authority/amendment dependency eksplisit (storage dilarang menginventarisasi schema atau mengklaim coverage); proposal EM7+ (`em7plus-input-inventory/v1` dst.) sebagai `proposal-pending-ratification` dengan binding by content hash.
4. **Section 1.3** diperbarui: lima mekanisme trust berbeda (bukan tiga); environment taxonomy warning dari audit §4; coverage-audit rule bahwa evidence backup-domain bukan substitusi evidence artifact-family (XG-23/XG-25 MISLEADING).
5. Aturan exact: relocation/replication/retention/verification mengikuti trust anchor class per baris registry, bukan family label.
6. Referensi family di sections 3/4/10/11 dan lane 26 diperbarui menyertakan F-XM.

### Blocker 2 — retention dua sumbu (contract section 10, ditulis ulang penuh)

1. **Section 10.1** baru: model dua sumbu — MIN-R (minimum forensic, arah jangan-hapus-sebelum) vs MAX-R (maximum privacy/destruction deadline, arah harus-hancur-paling-lambat). Governance §11.1 dinyatakan exact sebagai tabel **default maksimum** (privacy ceiling: owner boleh memperketat, tidak boleh memperlonggar tanpa alasan+risiko+tanggal review; hard maximum T-B/orphan tidak dapat diperlonggar) — bukan minimum floor. Kesalahan framing lama ("floor tidak boleh dikurangi" terhadap angka maksimum) diakui dan diperbaiki.
2. **Section 10.2** baru: matrix dua sumbu per class (F-EM6, F-XM, F-BND, F-PROJ, F-BKP, C-CTL, rehearsal copies T-A..T-D, orphan/quarantined) — masing-masing memisahkan floor MIN-R struktural, durasi MIN-R owner-open, floor/default MAX-R, MAX-R owner-open, dan konflik/dependency exact (chain-awareness F-XM, availability unit anchor, replication-aware cleanup F-PROJ, exposure privacy oracle/partition rows, ADV-14 pada control export).
3. **Section 10.3**: owner-open exact — global-vs-per-family (O17-A) dalam istilah dua sumbu, aturan binding angka, encryption depth (O17-B) dengan consequence crypto-erase sebagai satu-satunya resolusi bersih konflik MIN-R vs MAX-R, destruction method mapping.
4. **Section 10.4**: evidence wajib termasuk deviation log dan axis-per-destruction record.

### Blocker 3 — owner routing canonical (contract section 14, ditulis ulang penuh; lane 26 preconditions)

1. Klaim lama "worksheet berhenti di D6" dan usulan entries D7/D7a/D8/D9/D9a **ditarik eksplisit**; label itu hanya historical alias non-canonical untuk entries R4.
2. Canonical routing: `docs/reviews/owner-packet-r4-2026-12.md` entries XG-16/XG-17/XG-23 (+XG-06 untuk relocation/cleanup EM6 — kepemilikan gate tidak diambil). R4 menggantikan worksheet D1–D6 sebagai ratification path.
3. Peran contract dinyatakan sebagai decision-support reference: sub-opsi O16/O-CAS/O17/O23/O-REL/O-CLN berada **di dalam** pilihan A R4 masing-masing entry; pilihan B = amendment upstream; pilihan C = no-go consequence.
4. Lane 26 precondition 1 dan reading list di-rebase ke R4; reading list ditambah adversarial audit, EM7+ scale contract, owner packet R4, coverage audit sesuai instruksi koreksi.

### Blocker 4 — measurement formula + klarifikasi quorum + C-16 (contract sections 12/5.2a/2.5/13)

1. **Section 12**: formula lama (`…+ workspace_bytes + evidence_bytes + …`) **diganti** dengan formula authoritative copy-forward §20.12 verbatim (`target_wal_peak_per_wave`, `workspace_peak_bytes_including_indexes_and_wal`, `sqlite_temp_btree_peak`, `evidence_logical_bytes_peak` vs `evidence_compressed_or_uncompressed_peak` terpisah, `attachment_temp_rename_peak`, `rollback_retention_or_disposable_copy_bytes`, `filesystem_allocation_granularity_slack`) plus term tambahan artifact-family sebagai strict superset eksplisit (per-family bytes, replication multiplier per domain, sweep IO headroom, drill scratch, retention accumulation projection). Complexity matrix per-phase §20.12 diadopsi sebagai input sizing.
2. **Section 5.2a baru** — rekonsiliasi exact content-seal vs availability-quorum: seal adalah operasi per-copy (federated §11.1), availability adalah properti quorum dua copy verified (§11.2); tidak ada write model yang mengubah quorum. **O23-W2 didefinisikan ulang sebagai degraded-seal** — per-copy seal + async replication dengan availability state `DEGRADED` by definition selama lag window, larangan availability-dependent consumption sampai quorum, deadline sebagai escalation bound bukan quorum relaxation; enforcement drill menjadi syarat implementability, bila tidak terbukti owner harus memilih W1. Yang memerlukan amendment federated R3 dinyatakan eksplisit (availability claim satu copy; DEGRADED sebagai steady-state production; penghapusan kewajiban copy kedua).
3. **Section 2.5 item 3 + section 13**: C-16 tidak lagi diperlakukan settled — ADV-13/ADV-14 dimasukkan: tidak ada pre-drop canonical streaming digest per control table/combined control-plane digest; recovery semantics contradictory (point-of-no-resume vs rehydrate). Cleanup evidence wajib membawa dependency marker (`controlExportFaithfulness: "UNRESOLVED-ADV14"` atau naming final amendment); storage dilarang mengklaim seal validity berdasar export semata; drop `_cf_*` bukan auditable-final.

## 2. Traceability sumber authoritative (diperbarui)

| Sumber | Bagian yang dipakai | Untuk contract section |
|---|---|---|
| `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` | §0, §3 matrix, §4, §5 sequencing, §6 register, §7 C-16/C-17 | 0, 1, 15, 16 |
| `docs/reviews/ws03-reconciliation-adversarial-2026-12.md` (integration) | ADV-06 hard inputs/outputs, ADV-13/14/15, closure C-16 not-closed, §4 environment taxonomy, §3 dedupe gaps | 0, 1.2, 1.3, 2.5, 13 |
| `docs/ops/em7plus-scale-redesign-2026-12.md` (integration) | §2.3 artifact inventory chain, §5.1 workspace principle, §5.3 proposals | 1, 10.2, 12 |
| `docs/reviews/owner-packet-r4-2026-12.md` (integration) | entries canonical XG-06/16/17/23, cara pakai, isian/paraf structure | 0, 14; lane 26 preconditions |
| `docs/reviews/migration-test-contract-coverage-2026-12.md` (integration) | status XG-16/17/23 EXEC-PARTIAL(+MISLEADING) | 1.3.5; lane 26 reading |
| `docs/ops/federated-reporting-bridge-design-2026-12.md` | §9 publish authority, §11 availability/CAS/backup exact items 1–8 | 2.2, 2.4, 4, 5, 5.2a, 6–9 |
| `docs/ops/copy-forward-engine-design-2026-12.md` | §13/§14/§15/§19/§20.12 verbatim formula+complexity matrix/§20.14/§21.4-21.6 artifact schemas/envelope | 1.2, 2.3, 2.5, 3, 10, 12, 13 |
| `docs/ops/em6-streaming-redesign-2026-12.md` | R3-02/04/09/10, §4 layout/write-order/path portability | 1, 2.1, 2.2, 4, 10, 11, 13 |
| `docs/ops/production-copy-governance-2026-12.md` | §4.2/§4.3.3/§5/§6/§10.6/§11.1-11.3 (default maksimum + destruction evidence) | 2.3, 2.5, 3, 5, 10, 13 |
| `docs/ops/backup-operations-runbook.md` | USB rotation, drill cadence, retention dry-run/execute | 5, 7, 9, 13 |
| `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` | §6/§9 trust bundle/custody | 1, 2.1 |
| `docs/ops/exact-money-production-migration-runbook.md` | threat boundary Ed25519/custody, audit anchor binding, artifact root per slice, no-overwrite canonical, report chain verification shape | 1, 1.1, 2.3, 3.2 |

## 3. Adversarial self-check (diperbarui pasca-koreksi)

Serangan A-01 s.d. A-06 pada R1 awal tetap berlaku dan tidak diulang di sini (policy neutrality, EM6 layout conflict, USB gap, restore window tanpa data, sweep risk, lane-26 precedence). A-07/A-08 lama **tidak lagi valid** karena objek serangannya berubah; penggantinya:

### A-07r "Routing R4 vs contract options bertabrakan"

**Serangan:** contract menyajikan sub-opsi detail sedangkan R4 punya pilihan A/B/C sendiri — owner bisa bingung level mana yang diputuskan.
**Pertahanan:** section 14.1 memetakan exact: sub-opsi contract hidup di dalam pilihan A R4 sebagai detail konfigurasi; pilihan B/C R4 berada di luar sub-opsi (amendment/no-go). Contract tidak menambah atau mengubah mekanik ratification R4.
**Residual:** owner tetap membaca dua dokumen; tidak dihilangkan karena consequence detail memang tidak muat di packet.

### A-08r "Dua sumbu retention dipakai untuk memperlemah privacy"

**Serangan:** pemisahan MIN-R/MAX-R bisa disalahgunakan — forensic minimum dipakai membenarkan plaintext retention indefinite.
**Pertahanan:** section 10.1.3 mewajibkan konflik diselesaikan eksplisit; matrix 10.2 mewajibkan MAX-R owner untuk semua plaintext-bearing class (indefinite hanya sah sebagai keputusan sadar tertulis); O17-B2 crypto-erase ditawarkan exact sebagai resolusi konflik. MIN-R bukan license melanggar privacy — ia forensic need yang harus dipenuhi dengan bentuk exposure minimal.
**Residual:** enforcement tetap menunggu owner decision + implementation lane; tidak ada mekanisme desain yang bisa memaksa owner mengisi MAX-R.

### A-09 "Degraded-seal O23-W2 diam-diam melemahkan quorum"

**Serangan:** menyebut W2 opsi sah berarti menerima artifact single-copy dalam operasi normal.
**Pertahanan:** section 5.2a memisahkan seal vs availability exact; W2 melarang seluruh availability-dependent consumption selama window dan menjadikan enforcement drill syarat implementability — bila drill gagal membuktikan, W2 gugur dan owner harus memilih W1. Quorum tidak berubah; yang owner-open hanya kapan pipeline selesai dan bagaimana lag dieskalasi.
**Residual:** risiko operator menormalisasi window lag panjang tetap ada; mitigation escalation duty + measurement deadline, sama seperti risiko degraded-normalization section 6.

### A-10 "Placeholder absent-pending-amendment mengundang implementasi premature"

**Serangan:** mencantumkan dependency graph/mutable matrix/copy-closure plans/movement-ordering proof di inventory dapat dibaca sebagai scope implementation lane 26.
**Pertahanan:** section 1.2 mendefinisikan status exact: storage **dilarang** menginventarisasi schema, dilarang mengklaim coverage; inventory mencatat pending class agar tidak silently keluar scope — justru ini pertahanan terhadap serangan ADV-06 asli (artifact "out of scope" de-facto). Lane 26 out-of-scope mengulang larangan schema invention.

### A-11 "MIN-R/MAX-R matrix terlalu besar untuk owner"

**Serangan:** matrix dua sumbu × 8 class terlalu teknis untuk diisi owner non-teknis.
**Pertahanan:** R4 XG-17 hanya meminta pilihan A/B/C + ringkasan policy dalam bahasa sederhana; matrix contract adalah struktur yang dipakai lane/operator untuk menyusun ringkasan itu bersama owner — bukan form yang owner isi mentah. Ini sesuai pola packet: agent menyiapkan, owner memutuskan.
**Residual:** beban penyusunan bertambah; diterima karena alternatifnya (satu angka ambigu) terbukti menyesatkan — temuan blocker 2.

## 4. Residual risks / open items

1. Seluruh opsi tetap terbuka; tidak ada keputusan owner. Entries XG-16/17/23 (dan XG-06) pada owner-packet R4 belum diisi.
2. Tidak ada measurement production/rehearsal baru dari lane ini; numeric owner-open menunggu WS-04.
3. Implementation storage layer belum ada; freeze tertutup; lane 26 belum dispatchable.
4. Rows `absent-pending-amendment` (movement-ordering proof, dependency graph, mutable matrix, copy/closure plans) dan `proposal-pending-ratification` (EM7+ artifacts) menunggu amendment/ratifikasi upstream — storage contract tidak menutupnya.
5. ADV-14/C-16 unresolved: amendment upstream untuk pre-drop faithfulness digest + recovery semantics adalah precondition faithfulness control export; contract hanya membawa dependency marker.
6. Interaksi XG-06/XG-18/XG-25 dicatat sebagai interaction; ownership gates itu tetap pada register aslinya.
7. Bila owner memilih opsi yang menyiratkan schema/versioning change (O-CAS1/2 untuk EM6, O-REL1), amendment lane tersendiri wajib sebelum implementation — section 14.2.5 mewajibkan dependency itu dicatat pada isian R4.

## 5. Konsistensi lintas-dokumen yang dicek

| Cek | Hasil |
|---|---|
| Vocabulary partition/temporal tidak disentuh | pass |
| Trust model separation konsisten C-17 — diperluas lima mekanisme tanpa mencampur | pass |
| Register entries XG-16/17/23/06 pada reconciliation (dicek ulang versi integration) tidak berubah — sitasi contract tetap akurat | pass |
| R4 entries XG-16/17/23 dibaca verbatim; mapping contract tidak mengubah mekanik isian/paraf | pass |
| Formula §20.12 disalin verbatim dari integration copy-forward — divergence check manual per term | pass |
| Tidak ada klaim line-number upstream | pass |
| Lane 26 format tetap mengikuti pola lane 19/20/21 | pass |
| Write scope: hanya tiga file deliverable berubah | pass — verifikasi `git status` section 6 |

## 6. Verifikasi lane docs-only

`npm ci --ignore-scripts` sudah ada dari lane awal (27 packages, 0 vulnerabilities; hanya `node_modules/` lokal, gitignored).

Run verify pada revisi integration-correction ini:

```text
> npm run typecheck && npm run check:exact-money-static && npm test
typecheck: PASS
exact-money static guard: ok (249 files scanned, 66 baselined legacy debt entries — baselined debt only, no new entries)
tests: 1941 pass / 1941 total, fail 0, cancelled 0, skipped 0, todo 0
duration_ms 52918.7231
exit code: 0
```

`git diff --check` dan `git status` final dicatat di bawah setelah commit preparation.

Karena lane ini docs-only, verify membuktikan baseline repo/test suite tetap hijau pada worktree ini; ia **bukan** bukti implementation WS-01/WS-02/WS-03 mana pun, bukan bukti storage contract executable, dan bukan production readiness evidence.


## 7. Round-2 adversarial remediation record — canonical audit NEEDS-CHANGES

Tanggal remediation: 2026-12. Input canonical: `docs/reviews/artifact-cas-retention-adversarial-r1-2026-12.md` verdict **NEEDS-CHANGES** dengan 12 blocker. Ini adalah addendum docs-only round-2, bukan re-audit independent dan bukan ratification. Status di bawah memakai dua nilai exact:

- **CLOSED-IN-CONTRACT-SCOPE** — object model/semantics/evidence obligation yang dituduhkan sudah ditulis executable-enough pada contract/lane dalam batas tiga file lane ini. Ini tetap bukan bukti implementation dan bukan closure owner/upstream.
- **HONESTLY-BLOCKED-UPSTREAM** — bagian blocker yang memerlukan artifact registry/schema/amendment/owner measurement di luar file-scope tidak dipalsukan sebagai closed. Contract memperbaiki boundary fail-closed dan STOP output exact, sementara closure semantic tetap dependency.

### 7.1 Closure map per blocker canonical

| Audit blocker | Status round-2 | Exact closure / residual dependency |
|---|---|---|
| **B1 — registry tidak lengkap untuk object hard lifecycle seal/restore** | **CLOSED-IN-CONTRACT-SCOPE untuk storage inventory coverage; machine registry tetap HONESTLY-BLOCKED-UPSTREAM** | Contract section 1 kini memuat sembilan family termasuk **F-DB** migration database/file lifecycle artifacts, **F-TRC** signing/trust custody public evidence, dan **F-OPS** rehearsal/operational evidence. Section 1.2/1.2.1 menambah status schema authority, metadata minimum machine rows, invalidation/dependency refs, lifecycle state, `availabilityUnitKind`, dan fail-closed behavior. Batas honest dipertegas: ini bukan `crossdesign-artifact-registry.v1`; DEP-REG-01/ADV-05/06 tetap `STOP_MISSING_CROSSDESIGN_ARTIFACT_REGISTRY`. |
| **B2 — availability quorum mengabaikan composite trust unit F-XM/database anchor** | **CLOSED-IN-CONTRACT-SCOPE; exact anchor-binding schema tetap HONESTLY-BLOCKED-UPSTREAM** | Section 1.4 mendefinisikan composite availability unit F-XM: artifact bytes + database-durable audit anchor/binding + signature/fingerprint validity input + predecessor context. `casReplicationStatus` kini wajib dekomposisi `bytesAvailable`, `anchorAvailable`, `trustInputAvailable`, `availabilityUnitState`, `compositeBlockers[]`; byte-copy quorum saja tidak cukup. Section 5.2b/6.1 melarang availability-dependent consumption selama composite blockers. Design floor memilih `xm-anchor-binding-manifest`, tetapi schema/validator upstream absent sehingga DEP-XM-ANCHOR-01 tetap `STOP_XM_ANCHOR_BINDING_SCHEMA_ABSENT`. |
| **B3 — trust custody lifecycle tidak survive rotation/compromise/catalog loss** | **CLOSED-IN-CONTRACT-SCOPE untuk storage/retention/replication floor; Lane-25/XG-25 semantic closure tetap HONESTLY-BLOCKED-UPSTREAM** | Family F-TRC ditambahkan. Section 1.5 menetapkan custody public evidence diretain/direplikasi minimal selama dependents, epoch-validity-at-signing, catalog rollback/fork/loss/current-head absence = fail-closed/no newest-wins, retirement/compromise/key destruction tidak menghapus public verification metadata, dan mapping drill negative custody. Section 9 menambah CAS-DR-09/CAS-DR-10. Batas honest tertulis: Lane-25 R2-B01..B10 dan XG-25 belum ditutup; DEP-XG25-01 tetap `STOP_XG25_CUSTODY_CONTRACT_OR_DECISION_ABSENT`. |
| **B4 — lifecycle migration artifact-pair/exact digest invalidation tidak ada** | **CLOSED-IN-CONTRACT-SCOPE untuk pair lifecycle; consumption binding tetap HONESTLY-BLOCKED-UPSTREAM** | Section 1.6 menambah state machine `UNSEALED_PREPARE → PRESEAL_VERIFYING → SEALED → CONSUMED_OR_ACTIVATED`, terminal `FAILED_CLOSED/QUARANTINED/DISCARD_REQUIRED`, dan `RESEALED_GENERATION` hanya generation baru. Post-hash write/checkpoint/truncate/vacuum/restore-sidecar mutation menginvalidasi manifest; SQLite sendirian tidak pernah authority; clone pasca-consumption tidak otomatis sah; overwrite/delete final/manual repair dilarang. Drill CAS-DR-06/07 menutup oracle negative. Schema consumption marker/final transaction absent sehingga DEP-CONSUME-01 tetap `STOP_CONSUMPTION_BINDING_SCHEMA_ABSENT`. |
| **B5 — replication/degraded state machine prose-level; W1/W2 tidak executable; klaim lag zero salah** | **CLOSED-IN-CONTRACT-SCOPE** | Section 5.2a memisahkan per-copy content seal dari quorum availability dan menyatakan tidak ada write model yang mengubah quorum. Section 5.2b menambah per-copy states (`UNVERIFIED/VERIFYING/VERIFIED/CORRUPT/QUARANTINED/REPAIRING/AVAILABLE_COPY/UNAVAILABLE_COPY`), aggregate states (`UNVERIFIED/DEGRADED/AVAILABLE/UNAVAILABLE/FAIL_CLOSED/BLOCKED_UPSTREAM`), publish atomicity, crash matrix copy1/copy2/rename unknown/registry pending, deadline timer/escalation/deviation exact. Klaim “zero lag” dilarang; W1 hanya tidak mengekspos single-copy setelah success return, crash window tetap harus fault-injection-proven. Lane 26 test plan kini mewajibkan publish/crash matrix dan deadline enforcement. |
| **B6 — environment taxonomy bertentangan dengan WS-04 evidence model** | **CLOSED-IN-CONTRACT-SCOPE untuk storage-facing triplet; cross-design taxonomy tetap HONESTLY-BLOCKED-UPSTREAM** | Section 1.3 item 4 mengganti tag tunggal menjadi triplet exact `(environment,dataClass,artifactPurpose)` dengan enum WS-04 `fixture/rehearsal/production`, `synthetic/production-copy/production-live`, `contract-fixture/readiness-evidence/rehearsal-evidence/production-evidence/diagnostic`. Triplet diwajibkan pada inventory/verification/replication/cleanup/destruction/relocation/drill/WS-04 artifacts; substitution fixture/rehearsal-as-production fail-closed (CAS-DR-12). Uppercase/four-value owner closure surface dan `copyRole`/`mutationOverlay` tetap taxonomy unresolved; DEP-TAX-01 `STOP_UNRESOLVED_ENVIRONMENT_TAXONOMY_MAPPING`. |
| **B7 — MIN-R/MAX-R conflict-resolution belum executable; retention assumptions unsupported** | **CLOSED-IN-CONTRACT-SCOPE** | Section 10.1 kini menyatakan `MAX-R < MIN-R` untuk object/form sama invalid-by-construction dan tidak dapat ditutup accepted-risk. Resolusi sah exact: ubah axis sampai `MAX-R >= MIN-R`, pisah forms (plaintext/hash-only/reduced metadata/encrypted), atau amend upstream. Matrix section 10.2 diperluas F-DB/F-TRC/F-OPS; section 10.2A menambah retention dependency graph sehingga F-PROJ rebuildability, F-XM chain, pair composite, custody dependency, dan run-evidence graph tidak dinilai per file. Cleanup tanpa graph proof = no-cleanup. |
| **B8 — legal-hold/delete semantics tidak ada** | **CLOSED-IN-CONTRACT-SCOPE** | Section 10.5 menambah lifecycle fields hold (`holdState`, scope/authority/review/release/witness/evidence refs) dan precedence exact: HOLD_ACTIVE mendahului MAX-R destruction deadline, MIN-R expiry, sweep, orphan cleanup, crypto-erase/key destruction, media disposal, relocation-copy removal, backup/replica/derived deletion. Missed deadline tercatat, release tidak mengubah artifact validity, dan expired MAX-R setelah release immediately due/deviation sah. Cleanup evidence section 13 mewajibkan `holdCheck`; drill CAS-DR-11 menutup propagation negative. |
| **B9 — measurement salah dimensi/per-domain dan incomplete** | **CLOSED-IN-CONTRACT-SCOPE** | Section 12 tetap mengadopsi formula copy-forward §20.12 verbatim dan memperluasnya per independent replica domain: migration pair/generation bytes, custody evidence, rehearsal operational evidence, control/interface bytes, CAS index/refcount/inventory, quarantine/repair/reseal headroom, relocation temp, drill scratch. Retention projection menjadi time-series `initial + growth − valid destruction` per `(domain,class,form)`; capacity bytes, verification IO throughput, dan wall-time feasibility tidak boleh dijumlahkan. Replication tidak lagi `bytes × copy` pada satu root, melainkan required-free per independent domain. Measurement table menambah pair generation, custody object/bytes, per-domain capacity, IO/wall-time feasibility, projection graph. |
| **B10 — `controlExportFaithfulness` masih prose marker** | **CLOSED-IN-CONTRACT-SCOPE sebagai field/propagation contract; semantic ADV-13/14/C-16 tetap HONESTLY-BLOCKED-UPSTREAM** | Section 13.1 mendefinisikan serialization name exact, required-on matrix, closed enum v1 satu-satunya `"UNRESOLVED-ADV14"`, fail-closed pada missing/null/typo/unknown token, dan larangan melaporkan export faithfulness/drop recovery sebagai true. Cleanup evidence wajib field ini; drill CAS-DR-13 menutup marker missing/unknown. Amendment upstream tetap DEP-ADV1314-01 `STOP_ADV1314_CONTROL_EXPORT_FAITHFULNESS_UNRESOLVED`; token resolved masa depan hanya sah lewat schema amendment versioned. |
| **B11 — restore/corruption/loss drills tidak mencakup failure matrix storage** | **CLOSED-IN-CONTRACT-SCOPE** | Section 9 kini matrix CAS-DR-01..CAS-DR-14: restore byte/chain, rebuild drift, corrupt repair, degraded consumption prevention, artifact-pair post-hash mutation/missing half, F-XM anchor missing/stale, custody catalog rollback/fork/loss, retired/compromised epoch, legal-hold, environment substitution, control-export dependency, restore semantic insufficiency. Setiap row memerlukan setup/fault/state transition/evidence/recovery/forbidden actions dan pass hanya bila negative assertions pass; drill artifact harus membawa composite trust inputs. |
| **B12 — hard-dependency STOP semantics tidak exact** | **CLOSED-IN-CONTRACT-SCOPE sebagai fail-closed boundary; upstream dependencies themselves tetap HONESTLY-BLOCKED-UPSTREAM** | Section 15 baru hard-dependency STOP matrix dengan per-activity columns (schema implementation, semantic drill, WS-04 rehearsal, production signing, production GO), permissible fixture scope, dan exact outputs: `STOP_MISSING_CROSSDESIGN_ARTIFACT_REGISTRY`, `STOP_UNRESOLVED_DETACHED_ENVELOPE_TRANSPORT`, `STOP_UNRESOLVED_ENVIRONMENT_TAXONOMY_MAPPING`, `STOP_ADV12_COST_RECONSTRUCTION_INTERFACE_ABSENT`, `STOP_ADV1314_CONTROL_EXPORT_FAITHFULNESS_UNRESOLVED`, `STOP_XG25_CUSTODY_CONTRACT_OR_DECISION_ABSENT`, `STOP_XM_ANCHOR_BINDING_SCHEMA_ABSENT`, `STOP_CONSUMPTION_BINDING_SCHEMA_ABSENT`, `STOP_WS04_CONTRACT_NOT_DISPATCHABLE`, `STOP_OWNER_GATE_OR_MEASUREMENT_EVIDENCE_ABSENT` dan rows ADV/EM7+ terkait. Lane 26 precondition 2A dan acceptance criteria kini mewajibkan output matrix ini; final implementation report harus copy status `CLOSED`/`STILL_BLOCKED` exact. |

### 7.2 Lane-prompt synchronization exact

`lane-prompts/post-migration/26-artifact-cas-retention.md` disinkronkan sempit tetapi substantif:

1. precondition **2A** hard dependencies: artifact-specific implementation untuk rows absent/partial/blocked STOP; hanya generic fixture synthetic `(environment=fixture,dataClass=synthetic,artifactPurpose=contract-fixture)` yang boleh, dan outputnya bukan rehearsal/readiness/production evidence;
2. reading list ditambah canonical audit, machine-check audit, WS-01 owner-correction/cost interface, WS-04 design+adversarial, copy-forward R3 amendments, signing custody runbook+R2 adversarial;
3. mission diperluas ke F-DB/F-TRC/F-OPS dan lifecycle families baru;
4. replication/state machine drill, composite availability, artifact-pair lifecycle, environment triplet, custody boundary, legal-hold/dependency graph, controlExportFaithfulness, measurement per-domain, STOP matrix acceptance dimasukkan ke order implementasi/test plan/acceptance criteria.

### 7.3 Upstream evidence read cross-check round-2

Dokumen upstream yang dibaca/ digunakan sebagai evidence untuk remediation ini:

- `docs/reviews/crossdesign-machine-checkability-r1-2026-12.md` — central artifact registry/envelope/taxonomy blocked; `payloadBytes`/detached transport ambiguity; enum mismatch.
- `docs/reviews/signing-trust-custody-crypto-adversarial-r2-2026-12.md` — Lane-25 NEEDS-CHANGES, R2-B01..R2-B10; XG-25 tidak machine-hard-gated.
- `docs/reviews/ws04-rehearsal-adversarial-r1-2026-12.md` dan `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md` — WS-04 NEEDS-CHANGES/NOT_DISPATCHABLE, rehearsal theater risks, pending R4 registry/owner gates.
- `docs/reviews/copy-forward-amendments-r3-2026-12.md` — copy-forward R3 contract-pack status dan owner gates terbuka.
- `docs/ops/ws01-scale-cost-fix-design-2026-12.md` — owner-correction artifact contracts/canonical bytes dan cost reconstruction proof interface dependency.

### 7.4 Verifikasi round-2 docs-only

Round-2 ini sengaja **tidak** menjalankan `npm run verify` penuh karena instruksi lane melarangnya; parent integration melakukan verification serial setelah merge. Karena seluruh perubahan docs-only, verification lane terbatas pada:

1. exact write-scope check `git diff --name-only` terhadap base HEAD lane;
2. `git diff --check` harus kosong;
3. structural consistency check manual/code-assisted pada markdown table split, section numbering, cross-reference headings, dan closure map terhadap contract HEAD patched.

Hasil exact command dicatat pada final report lane di luar dokumen ini agar hash/commit tidak self-referential. Tidak ada implementation claim, tidak ada owner gate closure, tidak ada production GO, dan audit canonical belum dianggap ratified oleh dokumen ini sendiri — closure di atas adalah remediation record yang harus dinilai ulang independent.

### 7.5 Residual dependencies yang tidak fake-closed

Seluruh rows pada contract section 15 tetap dependency wajib. Ringkasnya, closure production/semantic masih menunggu: central cross-design artifact registry, detached envelope transport, taxonomy canonical mapping, ADV-11/12/13/14/15/17/19 amendments, Lane-25/XG-25 custody amendments+executable verifier, EM7+ proposal ratification, `xm-anchor-binding-manifest` schema/validator, consumption binding schema/final transaction atomicity, WS-04 corrections+dispatchability, owner-packet R4 XG-16/17/23 decisions, dan measurement production-copy evidence. Jika salah satu belum closed, lane implementation hanya boleh bekerja pada fixture-scope permissible yang dinyatakan exact, atau STOP.
