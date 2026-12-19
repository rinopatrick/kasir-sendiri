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
**Pertahanan:** section 10.1 item 3 mewajibkan konflik diselesaikan eksplisit; matrix 10.2 mewajibkan MAX-R owner untuk semua plaintext-bearing class (indefinite hanya sah sebagai keputusan sadar tertulis); O17-B2 crypto-erase ditawarkan exact sebagai resolusi konflik. MIN-R bukan license melanggar privacy — ia forensic need yang harus dipenuhi dengan bentuk exposure minimal.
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
7. Bila owner memilih opsi yang menyiratkan schema/versioning change (O-CAS1/2 untuk EM6, O-REL1), amendment lane tersendiri wajib sebelum implementation — section 14.2 item 5 mewajibkan dependency itu dicatat pada isian R4.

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

Tanggal remediation: 2026-12. Input canonical: `docs/reviews/artifact-cas-retention-adversarial-r1-2026-12.md` verdict **NEEDS-CHANGES** dengan 12 blocker. Ini adalah addendum docs-only round-2, bukan re-audit independent dan bukan ratification. Status round-2 lama `CLOSED-IN-CONTRACT-SCOPE` terlalu longgar dan **tidak lagi authoritative**. Round-4 memakai tiga label konservatif:

- **CLOSED-MACHINE-EXACT-IN-STORAGE-SCOPE** — contract schema/state/oracle dalam tiga file lane cukup exact untuk dua implementer/validator independen pada storage scope; tetap bukan implementation pass, owner closure, upstream ratification, atau production evidence.
- **CORRECT-STORAGE-FLOOR-ONLY** — arah/floor storage benar tetapi end-to-end semantic masih bergantung upstream atau belum machine-complete.
- **HONESTLY-BLOCKED-UPSTREAM** — dependency registry/schema/amendment/owner/measurement di luar file-scope tetap fail-closed dan tidak fake-closed.

### 7.1 Closure map per blocker canonical

| Audit blocker | Conservative status round-4 | Exact closure / residual dependency |
|---|---|---|
| **B1 — registry/inventory** | **CORRECT-STORAGE-FLOOR-ONLY + HONESTLY-BLOCKED-UPSTREAM** | R4 memperbaiki reconciliation exact: registry R5 immutable object dipakai, independent review R4 dipin sebagai blob immutable, invalidation/currency matrix mencakup ketiga pinned artifact (contract, self-review, lane prompt), dan schema-vs-filename/encoding stream artifacts dipisah. Tetap tidak ada closure central registry, artifact-CAS normalization, atau ADV-06 retention/dependency-order gate. |
| **B2 — composite availability/F-XM** | **CORRECT-STORAGE-FLOOR-ONLY + HONESTLY-BLOCKED-UPSTREAM** | `artifact-cas-replication-evidence.v1` kini lebih lengkap: copy-entry schema, quorum/owner-decision input, criticality typed input, blocker population rules, deterministic aggregation, dan crash-row tie-break. End-to-end composite F-XM masih bergantung `xm-anchor-binding-manifest`/validator/upstream registry, sehingga label machine-exact tidak dipakai. |
| **B3 — trust custody** | **CORRECT-STORAGE-FLOOR-ONLY + HONESTLY-BLOCKED-UPSTREAM** | Storage floor epoch/catalog-loss/fork/compromise dipertahankan dan drill rows dipisah. Lane-25/XG-25 remediation, owner disposition, executable verifier/vectors tetap upstream blocked. |
| **B4 — artifact-pair lifecycle** | **CORRECT-STORAGE-FLOOR-ONLY + HONESTLY-BLOCKED-UPSTREAM** | R4 menghapus stale token, memisahkan lifecycle-terminal/consumption-terminal/resealable/destruction-pending, menulis exhaustive-by-default transition table, actor/idempotency/interleaving rules, dan versioned evidence schemas. Consumption marker/final transaction schema tetap absent. |
| **B5 — replication/W1/W2** | **CORRECT-STORAGE-FLOOR-ONLY** | Enum dipisah, slash-state dihapus, simple-vs-extended mapping, cross-domain visibility W1/W2, exhaustive deadline transition table, deterministic precedence, copy evidence schema, quorum/criticality inputs, dan blocker population rules ditulis. Label machine-exact tidak dipakai karena belum ada implementation/fault-injection evidence dan composite inputs tetap upstream-dependent. |
| **B6 — taxonomy** | **CORRECT-STORAGE-FLOOR-ONLY + HONESTLY-BLOCKED-UPSTREAM** | Storage tetap memakai triplet WS-04 asli dan fail-closed. R5 taxonomy mapping dibaca sebagai conditional-deferred, bukan resolution; tidak ada label copyRole/mutationOverlay atau promotion yang dikarang. |
| **B7 — MIN-R/MAX-R** | **CORRECT-STORAGE-FLOOR-ONLY** | Invalid-by-construction, form splitting, axis amendment, dan dependency-graph cleanup adalah floor storage yang benar, tetapi belum machine-exact karena typed retention-policy object, unit normalization, infinity/indefinite ordering, dan comparison algorithm belum ada. Numeric owner values/measurement juga bukan bagian closure ini. |
| **B8 — legal hold** | **CORRECT-STORAGE-FLOOR-ONLY + HONESTLY-BLOCKED-UPSTREAM** | Enum v1 sekarang satu-satunya machine vocabulary; lowercase outcome lama dihapus, release-validation transition exhaustive, state-memory rule exact, propagation object typed/canonicalized, dan NOT_APPLICABLE reason enum ada. External legal/owner authority dan real media inventory tetap upstream/evidence dependency. |
| **B9 — measurement** | **CLOSED-NARROW-ALGEBRA-ONLY; MEASUREMENT-EVIDENCE-ABSENT untuk production numbers** | Recursive term lama dihapus dari additive inventory, precedence section 12.1 exact, negative validator vector `MEASUREMENT_FORMULA_RECURSIVE_TERM_REJECTED` ditambahkan, dan worked vector 4050/2200/6250 tetap. Production-copy measurement tetap dependency. |
| **B10 — control export** | **CORRECT-STORAGE-FLOOR-ONLY + HONESTLY-BLOCKED-UPSTREAM** | Required-on propagation matrix dan singleton `"UNRESOLVED-ADV14"` dipertahankan/diperluas. Registry rows candidate tidak menutup ADV-13/14/C-16; upstream amendment+validator/vectors wajib. |
| **B11 — drill oracle** | **CORRECT-STORAGE-FLOOR-ONLY** | CAS-DR-001..031 sekarang one-input-case/one-expected-outcome dengan closed outcome/fault/assertion catalogs, seed hex64 exact, fixture registry requirement, state-ref schema, verificationDepth enum, dan split anchor schema-vs-object cases. Label machine-exact tidak dipakai karena fixture registry/harness/execution evidence belum ada. |
| **B12 — hard dependency STOP** | **CORRECT-STORAGE-FLOOR-ONLY + HONESTLY-BLOCKED-UPSTREAM** | `artifact-cas-dependency-status.v1` sekarang strict/computable: tagged presence exact, canonical serialization, proof cardinality, acceptance requirement booleans, canonical transitive closure digest dengan golden digest, machine applicability matrix, fixture output strict, dan embedded pre-dispatch object semua `STILL_BLOCKED`. Ini menutup schema computability dalam docs scope, tetapi dependency aktual tetap blocked/upstream/owner/measurement. |

### 7.2 Lane-prompt synchronization exact

`lane-prompts/post-migration/26-artifact-cas-retention.md` disinkronkan sempit tetapi substantif:

1. precondition **2A** hard dependencies: artifact-specific implementation untuk rows absent/partial/blocked STOP; hanya generic fixture synthetic `(environment=fixture,dataClass=synthetic,artifactPurpose=contract-fixture)` yang boleh, dan outputnya bukan rehearsal/readiness/production evidence;
2. reading list ditambah canonical audit, machine-check audit, WS-01 owner-correction/cost interface, WS-04 design+adversarial, copy-forward R3 amendments, signing custody runbook+R2 adversarial;
3. mission diperluas ke F-DB/F-TRC/F-OPS dan lifecycle families baru;
4. replication copy evidence/quorum/criticality, artifact-pair exhaustive transition/evidence schemas, drill CAS-DR-001..031 exactly-one-outcome catalogs, dependency-status canonical digest/applicability validation, legal-hold enum v1/propagation proof, measurement non-recursive algebra, environment triplet, custody boundary, controlExportFaithfulness, dan STOP matrix acceptance dimasukkan ke order implementasi/test plan/acceptance criteria.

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


## 8. Round-3 independent-review remediation record

Input round-3: independent review git object `8b111719a4394630145e7cc6e96c620a1db007c8:docs/reviews/artifact-cas-remediation-r2-independent-review-2026-12.md`, verdict **NEEDS-CHANGES** dengan tujuh blocker dan required correction order delapan langkah. Dokumen ini adalah self-remediation record, bukan pembatalan verdict itu. Independent re-review ulang wajib membaca git object final, bukan worktree/prose ini.

### 8.1 Required correction order coverage

| Required step | Round-3 disposition |
|---|---|
| 1 central registry R5 reconciliation | Contract section 1.2.2 membaca/disposisi registry object `2740b7a9e9a8d445e7d5df1993bea95955b8bbd8` dan independent R4; status absent dikoreksi; row-partition/cost-proof spelling diperbaiki; control-export overlap dinyatakan unresolved; digest invalidation/family fail-closed effect ditulis. Registry tetap upstream moving/non-authoritative. |
| 2 dependency-status/STOP machine-readable | Contract section 15.1 menambah `artifact-cas-dependency-status.v1`, closed enums, proof digest/version refs, transitive closure WS-04/ADV, final mapping, dan `artifact-cas-fixture-output.v1`. Artifact aktual belum ada; shape adalah prerequisite fail-closed. |
| 3 evidence/state normalization | Contract sections 1.6A dan 5.2c menutup pair entity/generation/reseal matrix, typed replication evidence, closed blockers, deterministic aggregation, simple/extended mapping, cross-domain visibility, deadline machine. |
| 4 legal-hold + measurement | Sections 10.5A dan 12.1 menutup overdue escalation, scan/fork outcomes, per-copy propagation, non-recursive formulas, unit/double-count rules, golden numeric vector. |
| 5 drill executable oracle | Section 9 diganti menjadi one-fault CAS-DR-001..030 plus output schema, exact guards, canonical missing scenarios, quantitative evidence. |
| 6 taxonomy/control-export conditional propagation | Sections 1.2.2 dan 13.2 mempertahankan fail-closed serta menambah conditional/versioned propagation tanpa mengarang upstream resolution. |
| 7 conservative closure map | Section 7.1 ditulis ulang dengan tiga label konservatif; label lama `CLOSED-IN-CONTRACT-SCOPE` tidak authoritative. |
| 8 independent re-review | Belum dilakukan oleh lane ini. Re-review harus menilai final commit/object baru, diff exact, schema consistency, dan apakah machine-exact claims bertahan. |

### 8.2 Hal yang sengaja tidak diklaim

Tidak ada klaim implementation pass, validator pass, owner acceptance, registry ratification, WS-04 dispatchability, custody closure, control-export faithfulness, atau production readiness. Central registry R5 tetap upstream moving; bila registry berubah, dependency-status artifact wajib membandingkan revision/digest dan default `STILL_BLOCKED`. Semua blocked dependencies pada section 15 tetap berlaku; perubahan spelling cost proof/row partition adalah conditional candidate reconciliation, bukan ratification upstream.



## 9. Round-4 independent-review remediation record

Input round-4: independent review canonical git object `d7316978d2f844ca52a3852959f2344d402ac8de:docs/reviews/artifact-cas-round3-independent-review-2026-12.md`, verdict **NEEDS-CHANGES** dengan delapan blocker R3-B1..R3-B8 dan required correction order tujuh langkah. Dokumen ini adalah self-remediation record, bukan pembatalan verdict itu. Verdict round-3 **tidak** terbatalkan oleh update self-review atau lane prompt; independent re-review ulang wajib membaca final git object/commit range baru.

### 9.1 Required correction order coverage round-4

| Required step | Round-4 disposition |
|---|---|
| 1 registry reconciliation exact | Contract section 1.2.2 sekarang memakai immutable blob pin untuk independent review R4, invalidation/currency matrix per pinned artifact contract/self-review/lane prompt, serta schema-vs-filename/encoding exact untuk finalization journal dan stream artifacts. |
| 2 dependency-status computable | Contract section 15.1 ditulis ulang: strict data model, tagged presence exact, canonical serialization, proof cardinality, acceptance booleans, canonical closure digest algorithm dengan golden digest, machine applicability matrix, validation rules, dan embedded pre-dispatch object semua `STILL_BLOCKED`. |
| 3 replication/artifact-pair machine schemas | Contract sections 1.6A dan 5.2c diperbaiki: copyStates entry schema, quorum/owner-decision input, criticality typed, blocker population, crash tie-break, exhaustive deadline transitions, artifact-pair terminality/events/idempotency/interleaving/evidence schemas. |
| 4 legal-hold + measurement | Sections 10.5/10.5A menyatukan enum v1, typed propagation schema/canonicalization/state-memory; section 12/12.1 menghapus recursive term dan menambah precedence+negative vector. |
| 5 drill oracle residual | Section 9 sekarang closed outcome/fault/assertion catalogs, exact fixture/seed/state schemas, verificationDepth enum, exactly-one outcome rows CAS-DR-001..031, dan anchor schema/object split. |
| 6 closure map konservatif | Section 7.1 round-4 menurunkan B2/B4/B5/B8/B11/B12 dari label machine-exact; hanya B9 algebra yang tetap machine-exact dalam scope sempit; B7 precedence diturunkan ke correct-storage-floor-only pada round-5. Dead refs dan lane enum mismatch diperbaiki. |
| 7 independent re-review | Belum dilakukan dan memang tidak boleh dilakukan oleh lane remediation ini. Reviewer independent harus menilai final commit/range, evidence blob, schema consistency, closure digest recompute, drill catalog exactness, dan apakah label konservatif bertahan. |

### 9.2 Hal yang sengaja tidak diklaim round-4

Tidak ada klaim implementation pass, validator pass, owner acceptance, registry ratification, WS-04 dispatchability, custody closure, control-export faithfulness, production readiness, atau production GO. Dependency-status embedded object adalah negative golden pre-dispatch vector semua `STILL_BLOCKED`; ia bukan evidence runtime. XG-16/XG-17/XG-23/XG-25 tetap blocked/open sesuai contract. Semua upstream dependencies section 15 tetap fail-closed sampai proof exact ada.

## 10. Round-5 closure-map honesty correction

Round-5 menurunkan B7 dari `CLOSED-MACHINE-EXACT-IN-STORAGE-SCOPE` menjadi `CORRECT-STORAGE-FLOOR-ONLY` karena precedence prose tidak sama dengan typed machine algebra. Klaim dead-reference repair dibatasi pada references yang memang diperbaiki mechanical spot-check; independent reviewer tetap harus menjalankan audit referensi menyeluruh. Typo schema-versus-filename dan orphan replication rows diperbaiki pada contract round-5.

### 10.1 Independent re-review preparation round-5

Independent re-review ulang wajib dan belum dilakukan oleh lane ini. Reviewer berikut harus membaca final git objects/commit range round-5, recompute canonical/closure digest baru, parse fixture registry 31 entries dan drill bindings, memeriksa per-copy/artifact-pair consistency vectors, legal-hold equality/renewal vectors, serta memvalidasi bahwa closure map round-5 tidak lagi overclaim. Verdict round-4 `NEEDS-CHANGES` tidak terbatalkan oleh self-remediation record ini.

## 11. Round-6 honesty record dan re-review preparation

Round-6 memperbaiki validation-vector foundation, dependency closure derivation, replication/pair normalization, drill fixture executability, dan legal-hold ordering/scan machine dalam docs contract. Namun lane ini **tidak** mengklaim blocker independent round-5 tertutup final: concrete golden/vector artifacts masih berupa documentation vectors sampai independent reviewer/re-implementation validator merecompute dan menjalankannya. Closure map tidak memakai label computable/exhaustive untuk dependency, replication, drill, atau legal-hold end-to-end. Satu-satunya closure sempit yang dipertahankan adalah measurement arithmetic/golden vector (`CLOSED-NARROW-ALGEBRA-ONLY`), sesuai independent recomputation sebelumnya; production measurement tetap blocked. Schema-vs-filename rule kini menyatakan logical schema baru versus `.v1.jsonl` spelling lama/type-confusing tanpa alias; malformed suffix tidak pernah schema identity. XG-16/XG-17/XG-23/XG-25 tetap blocked.

Independent re-review ulang wajib membaca final objects range round-6, recompute canonical/closure vectors, validate dependency golden positive/mixed/bad objects, normalize per-copy machines, parse drill registry byte-generation/topology/union params, menilai mechanical minimal CAS-DR-004/005, dan memeriksa legal-hold lifecycle vectors. Verdict round-5 tidak terbatalkan oleh record ini.
## 12. Round-7 honesty record dan re-review preparation

Input round-7: independent review canonical blob `ab3f292fbb04db6afa52b5ec7b1469161ab6643c` pada path `docs/reviews/artifact-cas-round6-independent-review-2026-12.md`, verdict **NEEDS-CHANGES** dengan enam blocker machine-verification. Dokumen ini adalah self-remediation record, bukan pembatalan verdict. Independent re-review ulang tetap wajib.

### 12.1 Disposition jujur per blocker round-6

| Blocker round-6 | Round-7 disposition kandidat |
|---|---|
| R6-1 validation-vector digest ordering salah | **CORRECTED-DOCUMENTATION-CANDIDATE**. `ND-DIG-ORDER-001` direcompute dari byte mutation exact menjadi length `647`, digest `a319eef62613d2e1004cee795c472c188e510d03faa83b6aa1e14c2c21ee22b3`; blank/no-final-newline/CRLF vectors juga direcompute. Canonical-JSON valid/key-case/order/whitespace/newline vectors sekarang hex-byte exact. Ini masih documentation vector, bukan runtime validator pass. |
| R6-2 dependency golden/proof/applicability | **CORRECTED-DOCUMENTATION-CANDIDATE**. Synthetic `STOP_NONE_SYNTHETIC` dihapus; closed rows memakai exact token `"NONE"`; blocked rows memakai token section 15 valid; typed `upstreamProofCoverage[]` dibuat required dan konsisten untuk main/synthetic objects; positive/mixed/bad objects regenerate dengan proof canonical bytes embedded. Applicability selector diganti `ALL_ACTIVELY_BLOCKED_DEPENDENCIES` dan static-vs-active semantics dibuat explicit. Belum runtime validator execution. |
| R6-3 replication/artifact-pair machines | **CORRECTED-DOCUMENTATION-CANDIDATE**. Per-copy matrix sekarang concrete closed-enum rows tanpa meta-selector; holes `(VERIFIED,CORRUPTION_DETECTED)`, `(VERIFYING,VERIFY_START)`, `(AVAILABLE_COPY,CORRUPTION_DETECTED)`, verification failure, re-entry, dan quarantine paths diperbaiki. Artifact-pair inconsistency rows diexpand ke concrete single-state targets; deadline equality konsisten `at-or-before`. Machine tetap belum executable runtime runner. |
| R6-4 drill registry executable | **CORRECTED-DOCUMENTATION-CANDIDATE**. `sha256-stream-v1` byte-generation rule diubah dan seluruh 31 pinned object digest diregenerate; independent mechanical generation local mereproduce 31/31 pinned digest. Semua 31 rows mendapat row-specific `constructorKind`, closed-key params, constructor digest, dan materialized constructor artifacts dengan canonical bytes untuk digest-like params. `CAS-DR-004` dan `CAS-DR-005` diperiksa mechanical end-to-end pada level byte/parameter consistency. Belum fault-injection harness/runtime execution. |
| R6-5 legal-hold vectors/scan machine | **CORRECTED-DOCUMENTATION-CANDIDATE**. `LH-*` sekarang canonical JSON vector objects concrete decimal timestamps, tagged renewal/scan inputs, proofArtifacts canonical bytes, expected output/state/error exact. Scan machine diberi concrete transition table, event enum, retry/idempotency/fork-recovery precedence, dan illegal-transition default. Belum runtime lifecycle engine execution. |
| R6-6 schema-vs-filename malformed paragraph | **CORRECTED-DOCUMENTATION-CANDIDATE**. Paragraph malformed/contradictory dihapus; logical schema identity, filename/media shorthand, dan type-confusing `.jsonl` compatibility dipisah tanpa menyatakan malformed suffix sebagai schema identity. |

### 12.2 Mechanical self-validation round-7

Self-validation mechanical docs-level menghasilkan **42/42 checks pass**, mencakup markdown structure/fences, closure digest recompute, semua digest mutation vectors, positive/mixed synthetic closure digest, main coverage exactness, replication closed-enum/pair coverage, drill 31-entry digest reproduction, constructor digest/artifact integrity, `CAS-DR-004`/`CAS-DR-005` byte-parameter consistency, legal vector parse/proof digests, dan schema-filename structural correction. Ini **bukan** independent review, reference-validator execution, runtime implementation proof, fault-injection run, atau production evidence.

### 12.3 Residual honesty

Tidak ada klaim bahwa blocker round-6 tertutup final. Semua disposition di atas hanya kandidat sampai independent re-review merecompute byte vectors, parse/replay machines, validate constructor semantics row-by-row, dan menilai apakah docs-level canonical artifacts cukup independently constructible. XG-16/XG-17/XG-23/XG-25 tetap blocked; tidak ada implementation, owner decision, registry ratification, production readiness, atau production GO.

Independent reviewer berikut wajib membaca final commit range round-7, bukan hanya record ini; recompute semua digest/length; parse registry/vector JSON; memeriksa constructor artifacts dan state/event matrices; serta memutuskan apakah documentation-vector doctrine round-6 terpenuhi substantif.

## 13. Round-8 honesty record dan re-review preparation

Input round-8: independent review canonical blob `41a9a1926561597fba6ddda7ff99259e3e3b9e7a` pada path `docs/reviews/artifact-cas-round7-independent-review-2026-12.md`, verdict **NEEDS-CHANGES** dengan dua blocker residual replication/deadline machine-vector foundation dan legal-hold lifecycle normalization. Record ini bukan pembatalan verdict.

### 13.1 Disposition jujur round-8

| Area | Round-8 disposition kandidat |
|---|---|
| Replication/deadline machine + negative-vector union | **CORRECTED-DOCUMENTATION-CANDIDATE**. Deadline machine sekarang memakai closed event enum dan concrete expanded rows tanpa multi-state selector; count-vector copy entries sekarang lengkap dengan evidence refs yang resolve ke embedded canonical proof artifacts; union menambah scalar too-low, missing publish proof, verified-count mismatch, dan omitted-copy-key schema rejection di samping scalar too-high/duplicate domain/transition/deadline vectors. `NV-REP-007` memakai scalar derived-count konsisten agar mengisolasi missing publish proof. Belum runtime validator execution. |
| Legal-hold lifecycle normalization | **CORRECTED-DOCUMENTATION-CANDIDATE**. Lifecycle table sekarang enum-only concrete rows dengan closed event enum; comma/slash expansion dan dynamic `recorded priorBlockingState` target dihapus; precedence state-memory-over-release-proof ditulis exact; negative vectors untuk missing/corrupt/unknown state memory embedded. Belum runtime lifecycle engine execution. |
| Residual exactness note `GV-DEP-BAD-001` | **CLEANED-DOCUMENTATION-CANDIDATE**. Embedded digest diregenerate ke recompute reviewer/self `8e9535e5db8d736667a376142a0ea4eab9c0d59d1e86dc5c5ffe92eea9d61a32`, sehingga vector mengisolasi invalid transitive namespace/schema tanpa undocumented digest mismatch tambahan. |

Semua regression wins round-7 yang diakui reviewer harus tetap dipertahankan: canonical digest vectors, dependency proof/applicability, 31/31 drill digest reproduction, CAS-DR-004/005 byte execution, replication utama, scan machine, legal canonical vectors, dan schema-filename coherence tidak boleh diregresikan. XG-16/XG-17/XG-23/XG-25 tetap blocked. Tidak ada implementation, owner decision, registry ratification, production readiness, atau production GO.

Independent re-review ulang wajib membaca final commit range round-8, reconstruct deadline/legal machines, parse semua negative vectors, validate evidence-ref resolution, recompute digests, dan memastikan tidak ada regression pada wins round-7. Disposition di atas hanya kandidat sampai review itu selesai.

## 14. Round-9 honesty record dan re-review preparation

Input round-9: independent review canonical blob `54d71fde56d4957e84fc27f53a729789f3adc96e` pada path `docs/reviews/artifact-cas-round8-independent-review-2026-12.md`, verdict **NEEDS-CHANGES** dengan dua blocker sempit replication negative-vector exactness dan legal-hold state-memory normalization. Record ini bukan pembatalan verdict.

### 14.1 Disposition jujur round-9

| Blocker round-8 | Round-9 disposition kandidat |
|---|---|
| R8-B1 replication negative-vector union bukan executable exact input shape | **CORRECTED-DOCUMENTATION-CANDIDATE**. Canonical union prose yang truncated diganti field-set exact per vectorKind; count/evidence vectors sekarang memakai `evaluatedArtifact.contentSha256` explicit sebagai target operand; validation precedence/error taxonomy ditulis exact; `NV-REP-007` didesain ulang menjadi copy-entry schema-valid dengan publish ref nonempty tetapi unresolvable secara semantic, sehingga mengisolasi `REPLICATION_PUBLISH_PROOF_MISSING` dari schema/count errors. Belum runtime validator execution. |
| R8-B2 legal-hold state-memory precedence tidak total / vectors tidak distinct | **CORRECTED-DOCUMENTATION-CANDIDATE**. Memory-validity predicate sekarang total atas `(taggedState,evidenceOutcome)` untuk valid active/overdue, missing, impossible enum values, malformed encoding, absent, unresolved, dan forked evidence. Corrupt memory direpresentasikan dengan encoding-valid impossible enum bytes untuk ketiga impossible states; unknown direpresentasikan oleh evidenceOutcome `UNRESOLVED` yang authoritative; vectors mencakup valid-release overlap dan branch resolved-false/absent. Belum runtime lifecycle engine execution. |

Regression wins round-7/8 harus tetap dipertahankan: deadline/per-copy/scan matrices, canonical digest/STOP/closure vectors, drill fixture reproduction/constructors, legal canonical vectors, measurement narrow closure, dan schema-filename coherence. XG-16/XG-17/XG-23/XG-25 tetap blocked. Tidak ada implementation, owner decision, registry ratification, production readiness, atau production GO.

Independent re-review ulang wajib membaca final commit range round-9, sweep negative-vector union tanpa implicit assumptions, evaluate memory predicate atas semua tagged shapes/enum values, recompute proof artifacts/digests, reconstruct matrices, dan regression sample. Disposition di atas hanya kandidat sampai review itu selesai.
