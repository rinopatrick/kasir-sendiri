# Artifact CAS/retention/evidence-storage contract — 2026-12

Tanggal: 2026-12
Lane: `plan-artifact-cas-retention-contract`
Status: **docs-only design contract untuk XG-16/XG-17/XG-23; berisi opsi dan consequence exact; BUKAN keputusan owner; BUKAN implementation-ready claim; BUKAN production GO**
Freeze: dipatuhi. Dokumen ini tidak mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

## 0. Authority dan cara membaca

1. Dokumen ini adalah design contract untuk tiga owner/operational gates pada register lintas desain `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` §6:
   - **XG-16** — approved artifact root/path ceiling/filesystem behavior untuk evidence/copy packages (sumber: copy-forward owner decision 3);
   - **XG-17** — retention/encryption/destruction policy untuk production copies/evidence (sumber: copy-forward owner decision 4; EM6 G-R3-D);
   - **XG-23** — CAS/backup operational acceptance: replication quorum, degraded policy, verification interval, owner-chosen restore window, drill evidence (sumber: federated OG-FB-07).
2. Cross-design authority tetap `ws03-cross-design-reconciliation-2026-12.md`. Dokumen ini tidak mengubah vocabulary, artifact matrix, sequencing, atau gate register di sana. Bila teks di sini bertentangan dengan dokumen itu, dokumen itu menang dan lane berikutnya wajib minta amendment, bukan silent alias.
3. Dokumen integrasi yang menjadi konteks authoritative tambahan lane ini (wajib dibaca bersama dokumen ini):
   - `docs/reviews/ws03-reconciliation-adversarial-2026-12.md` — audit adversarial R3; khususnya ADV-06 (hard inputs/outputs registry incomplete), ADV-14 (pre-drop control-plane faithfulness/recovery unresolved), dan closure C-16 *not closed as implementable contract*;
   - `docs/ops/em7plus-scale-redesign-2026-12.md` — inventory artifact exact-money chain current per slice dan proposal artifact versioned EM7+ (§2.3/§5.3);
   - `docs/reviews/owner-packet-r4-2026-12.md` — **canonical owner routing** untuk XG-16/XG-17/XG-23; worksheet ini menggantikan worksheet D1–D6 lama untuk migration;
   - `docs/reviews/migration-test-contract-coverage-2026-12.md` — coverage contract-vs-tests; khususnya status XG-16/XG-17/XG-23 sebagai EXEC-PARTIAL(+MISLEADING) — evidence backup-domain tidak boleh diperlakukan sebagai evidence artifact-family migration.
4. **Dokumen ini tidak memilih policy final.** Setiap owner-open parameter disajikan sebagai opsi dengan consequence exact. Keputusan hanya boleh dibuat owner melalui owner-packet R4 canonical (lihat section 14).
5. Istilah **design floor** berarti batas minimum yang sudah ditetapkan dokumen desain authoritative yang ada (federated R3 §11, copy-forward R2/R3, EM6 R3, production-copy governance). Owner dapat menguatkan floor; owner tidak dapat melemahkannya tanpa amendment versioned pada desain upstream tersebut — melemahkan floor bukan opsi bebas, melainkan perubahan desain yang harus melewati lane desain lagi.
6. Istilah **owner-open** berarti parameter yang memang belum punya nilai dan secara eksplisit diserahkan ke owner. Tidak ada default desain untuk parameter owner-open; absence of decision berarti gate belum terpenuhi.
7. Tidak ada bagian dokumen ini yang membuka implementation freeze, mengklaim contract sudah executable, atau memberi production migration GO. Semua implementation tetap mengikuti sequencing §5 dokumen rekonsiliasi.

## 1. Artifact family inventory dan trust model

Kontrak storage/CAS/retention tidak boleh mencampur trust model. Inventory di bawah ini direkonsiliasi terhadap tiga sumber yang sebelumnya tidak ter-cover: (a) exact-money per-slice operator evidence packages pada runbook frozen HEAD, (b) artifact inventory chain EM7+ (`em7plus-scale-redesign-2026-12.md` §2.3/§5.3), dan (c) hard inputs/outputs copy-forward yang dituntut ADV-06. Enam family:

| Family | Isi | Trust anchor authoritative | Identity | Mutability pasca-seal | Sumber contract |
|---|---|---|---|---|---|
| **F-EM6** — EM6 streaming evidence package internals | `em6-row-evidence/` chunks (`jsonl-gzip-chunked-v1`), sidecars canonical `input-inventory.json`, `conversion-spec.json`, `execution-contract.json`, `relocation-events.jsonl` bila ada, `manifest.json` | immutable DB metadata hash-lock + manifest hash + logical/artifact chains + whole-payload hash. **Bukan owner-signed artifact.** | content hash/chains; locator path bukan identity dan tidak masuk data binding | immutable; mismatch setelah seal fail-closed; tidak ada overwrite silent | `em6-streaming-redesign-2026-12.md` R3-02/04/09/11/12, §4 |
| **F-XM** — exact-money per-slice operator evidence packages (EM6–EM10) | canonical artifact files pada root per slice (`artifacts-em6`…`artifacts-em10`): core package `semantic_snapshot`, `maintenance_window_attestation`, `stopped_process_list`, `two_process_writer_rehearsal`, `continuity_procedure`, `owner_downtime_acceptance`, `serial_integration_lock`, `sale_split_owner_corrections`/`movement_cost_owner_corrections` bila ada; per-slice tambahan — EM8: `active_policy_rules_export`, `pending_approvals_export`, `customer_credit_export_review`, `customer_credit_digit_preservation_certification`; EM9: `drill_evidence_bundle`; EM10: `owner_read_retirement_approval`, `no_supported_consumer_evidence`, `audit_export_archive`, `migration_report_archive`, `strict_static_guard_evidence`; migration report chain. EM8/EM10 export artifacts memakai contract `streaming-row-digest` — commitment count/hash/bytes, bukan embedded rows | database-durable audit anchor (migrationActor/approvedBy/ownerDecisionRef/execution window/backup+restore-drill binding/hash seluruh artifact bytes) + Ed25519 evidence signature diverifikasi terhadap `--trusted-evidence-signing-key-fingerprint` yang dibaca dari custody owner eksternal. Boundary same-host **tamper-evident, not tamper-proof** — diakui eksplisit runbook | audit anchor rows + artifact byte hashes + signature; locator path bukan identity | canonical names no-overwrite; perubahan pasca-seal mismatch terhadap audit anchor — no-overwrite di sini bukan OS immutability melainkan coherence terhadap anchor | `exact-money-production-migration-runbook.md` threat boundary/artifact root rules/evidence signing; `em7plus-scale-redesign-2026-12.md` §2.3 |
| **F-BND** — signed boundary/copy-forward artifacts | boundary manifest, `copyforward-baseline-artifact.v1`, membership oracle manifest+rows, `copyforward-selection-matrix.v1`, `copyforward-row-partition-manifest.v1.jsonl`, `copyforward-archive-only-complement.v1`, `copyforward-movement-ordinal-manifest.v1`, `copyforward-logical-lineage-companion.v1`, `copyforward-resolver-inventory.v1`, `copyforward-key-highwater-manifest.v1`+idempotency registry, `copyforward-schema-inventory.v1`, `copyforward-attachment-manifest.v1`, `copyforward-scale-profile.v1`, `copyforward-finalization-journal.v1.jsonl`, `_cf_*` control export evidence, closure attestation | per-artifact sesuai registry section 1.2: canonical content id + Ed25519 domain-separated signature + witness terhadap `archive-cutoff-trust-bundle.v1` untuk artifact envelope-signed (`copyforward-artifact-envelope.v1`); digest binding ke signed artifacts untuk evidence files append-only/hash-chained | content id + signature envelope; environment tag `production/rehearsal/fixture` wajib | immutable; rotation key epoch hanya sah melalui trust bundle monotonic custody catalog | `archive-cutoff-boundary-baseline-design-2026-12.md` §6/§9; `copy-forward-engine-design-2026-12.md` §20/§21; reconciliation matrix §3 |
| **F-PROJ** — federated projection/export artifacts | projection artifact+manifest typed tables, export generation directories `exports/tmp`/`sealed`, export registry rows | content-addressed SHA-256; registry compare-and-swap publish authority; CAS replication state machine | content hash; generation immutable | immutable per generation; publish hanya `SEALED→PUBLISHED` CAS | `federated-reporting-bridge-design-2026-12.md` §6/§9/§11 |
| **F-BKP** — protected backup packages | `.ksbrpkg` payload terenkripsi, `.manifest.v2.json`, `.sig`, evidence external-byte coverage bila ada | payload encryption + signature + verify `pass`; catalog/custody owner | backup id + hash evidence | immutable; rotation USB copy protected-only | `backup-operations-runbook.md`; `production-copy-governance-2026-12.md` |
| **C-CTL** — control/workspace diagnostic classes | `_cf_session` live rows, copy-forward workspace SQLite, EM6 workspace sidecar (`*.em6-workspace.sqlite`), fence sidecar `em6-write-fence.sqlite`, `em7plus-stage-workspace/v1` (proposal) migration-only workspace, temp/scratch files | **bukan trust anchor** — live mutable selama run; trust anchor hanya export final hash-bound (dengan dependency unresolved ADV-14, lihat section 2.5/13) | diagnostic binding only | mutable selama run; export final immutable | copy-forward §4/§11; EM6 R3-02; EM7+ §5.1/§5.3; reconciliation §4/C-16 |

### 1.1 Relasi F-XM terhadap family lain

1. F-XM adalah lapisan operator evidence packaging per slice, **bukan** pengganti trust anchor internal family lain. Untuk slice EM6, package F-XM memuat/mereferensikan archive F-EM6; verification duty berlapis — hash-lock internal F-EM6 diverifikasi dengan aturan F-EM6, anchor/signature packaging diverifikasi dengan aturan F-XM. Satu tidak mensubstitusi yang lain.
2. Audit anchor berada di dalam database (database-durable). Konsekuensi storage exact: anchor ikut ter-replicate/ter-backup bersama database itu sendiri, tetapi artifact bytes yang ia bind berada di artifact root — separation ini berarti kehilangan artifact root tanpa kehilangan database meninggalkan anchor yang menunjuk hash artifact yang tidak lagi dapat diverifikasi ulang (fail-closed pada re-verification, bukan silent pass), dan kehilangan database tanpa kehilangan artifact root meninggalkan artifact tanpa anchor authoritative-nya. Retention/replication contract section 5/10 harus memperlakukan pasangan ini sebagai satu availability unit per slice.
3. Evidence signing key adalah Ed25519 owner-held key yang berbeda dari recovery key backup; private key tidak pernah masuk database/artifact/log/backup root. Storage contract tidak pernah menyimpan private key material di artifact root mana pun — keberadaan key material pada artifact root adalah incident, bukan opsi.

### 1.2 Registry hard inputs/outputs per artifact (rekonsiliasi ADV-06)

ADV-06 menetapkan bahwa matrix artifact harus lengkap untuk semua hard inputs/outputs. Tabel berikut adalah inventory storage-contract-level: setiap artifact/class yang harus dilayani storage layer, trust anchor class-nya, status schema authority-nya, dan verification duty yang mengikutinya. **Relocation, replication, retention, dan verification mengikuti trust anchor class per baris — bukan family label saja.**

Status schema authority exact:

- `schema-defined` — schema/version/producer-consumer terdefinisi pada dokumen authoritative yang dinamai;
- `proposal-pending-ratification` — nama/format proposal versioned yang belum diratifikasi (EM7+ §5.3 eksplisit: "proposal dan harus diratifikasi/amendemen sebelum implementation"); storage class dicadangkan, tetapi binding mengikuti content hash, bukan nama — bila ratifikasi/amendment mengubah nama/version/fields, rows inventory berpindah mengikuti artifact final, bukan sebaliknya;
- `absent-pending-amendment` — schema/version/producer-consumer row **belum ada** pada matrix authoritative (finding ADV-06); storage layer **dilarang** menginventarisasi schema untuk class ini, dilarang mengklaim coverage-nya, dan wajib mencatatnya sebagai pending class pada inventory agar tidak silently keluar scope. Authority untuk mengisi class ini adalah amendment lane upstream, bukan lane storage/owner storage decision.

| # | Artifact/class | Family | Trust anchor class | Schema authority | Verification duty storage-layer |
|---|---|---|---|---|---|
| 1 | boundary manifest | F-BND | signature envelope + trust bundle witness | schema-defined (archive §6/§9) | verify content id + signature + witness refs; fingerprint dari custody external |
| 2 | `copyforward-baseline-artifact.v1` | F-BND | signature envelope | schema-defined (copy-forward §21.5 item 2 + R2 fields) | envelope verify + reader-contract field presence |
| 3 | membership oracle manifest+rows | F-BND | signature envelope | schema-defined (WS-03c oracle contract) | envelope verify; rows binding ke manifest |
| 4 | `copyforward-selection-matrix.v1` | F-BND | signature envelope | schema-defined (§21.5 item 1) | envelope verify; digest konsisten dengan consumer refs |
| 5 | `copyforward-row-partition-manifest.v1.jsonl` | F-BND | signature envelope | schema-defined (§21.5 item 3) | envelope verify; row count/digest reconcile terhadap lineage companion |
| 6 | `copyforward-archive-only-complement.v1` | F-BND | signature envelope | schema-defined (§21.5 item 4) | envelope verify; completeness equation recompute adalah verifier duty upstream, bukan storage |
| 7 | `copyforward-movement-ordinal-manifest.v1` | F-BND | signature envelope | schema-defined (§21.5 item 11); consumer contract untuk valuation/kartu stok/opname | envelope verify; ordinal count/highwater/digest coherence |
| 8 | `copyforward-logical-lineage-companion.v1` | F-BND | signature envelope | schema-defined (§21.5 item 10); residual semantics ADV-15 (`exactGenesisDigest` input) adalah upstream issue, storage tidak dapat menutupnya | envelope verify; reconcile exact terhadap row partition manifest |
| 9 | `copyforward-resolver-inventory.v1` | F-BND | signature envelope / digest binding sesuai envelope final | schema-defined (§21.4/§21.5) — generated machine artifact dari static scan HEAD + distinct values snapshot | envelope/digest verify; generation/version + resolver rule digest presence |
| 10 | `copyforward-key-highwater-manifest.v1` + idempotency registry | F-BND | signature envelope untuk manifest; registry JSONL entries typed digest-bound | schema-defined (§21.5 item 5) | envelope verify; enforcement handoff digest presence; composite key `CfKey` shape |
| 11 | `copyforward-finalization-journal.v1.jsonl` | F-BND (evidence file) | **append-only hash-chained journal**, head digest ter-bind ke signed artifacts/anchor; journal sendiri bukan envelope-signed object | schema-defined (§21.5 item 6/§21.6) | chain continuity + monotonic sequence + no-rewrite; storage wajib mempertahankan ordering dan tidak pernah menulis ulang; correction hanya terminal state baru |
| 12 | `copyforward-schema-inventory.v1` | F-BND | signature envelope | schema-defined (§21.5 item 7/§21.9) | envelope verify; dua hash berbeda (`migration_load_inventory_hash` vs `expected_final_inventory_hash`) tidak boleh tertukar |
| 13 | `copyforward-attachment-manifest.v1` | F-BND | signature envelope | schema-defined (§21.5 item 8/§21.7) | envelope verify; freeze proof refs presence |
| 14 | `copyforward-scale-profile.v1` | F-BND | signature envelope / digest binding | schema-defined (§21.5 item 9/§21.8) | envelope/digest verify; fixture profile input/output coherence |
| 15 | `_cf_*` final control export | F-BND (dengan dependency) | export final hash-bound — **tetapi faithfulness proof pre-drop unresolved** (ADV-13/ADV-14; C-16 *not closed as implementable contract*) | partially-defined; binding canonical `_cf_session` tidak implementable sebagai satu schema exact (ADV-13) | storage melayani retention/verification bytes, tetapi **tidak ada storage duty yang dapat membuktikan export faithful**; class ini membawa dependency marker pada setiap drill/cleanup/verification evidence (section 2.5/13) |
| 16 | movement-ordering proof (WS-03c) | F-BND | signature envelope bila schema ada | **absent-pending-amendment** — tidak ada schema/version/producer-consumer row pada matrix (ADV-06); diwajibkan archive §0A/lane 20 | placeholder: tidak ada verification duty storage sampai amendment; inventory mencatat pending class |
| 17 | dependency graph artifact | F-BND | digest binding (R3 §4 mensyaratkan digest-nya) | **absent-pending-amendment** — digest disyaratkan tetapi tidak ada artifact row | placeholder seperti row 16 |
| 18 | mutable matrix artifact | F-BND | digest binding (R3 §4) | **absent-pending-amendment** | placeholder seperti row 16 |
| 19 | copy/closure plan artifacts (plan digest direferensikan journal) | F-BND | digest binding | **absent-pending-amendment** — plan digest ada di journal tetapi tidak ada schema row untuk plan itu sendiri | placeholder seperti row 16 |
| 20 | closure attestation | F-BND | signature envelope + witness | schema-defined (boundary closure contract) | envelope verify + witness transcript presence |
| 21 | per-slice operator evidence package EM6–EM10 (isi sesuai baris F-XM di atas) | F-XM | database-durable audit anchor + Ed25519 evidence signature (custody fingerprint external) | defined-executable pada frozen HEAD runbook (machine-verified positive chain) | anchor recompute + artifact byte hash equality + signature verify terhadap fingerprint custody; actor/approvedBy/window/backup-drill binding coherence |
| 22 | migration report chain EM6–EM10 | F-XM | durable chained evidence — report lama divalidasi sebagai chained evidence, bukan live recomputation | defined-executable pada frozen HEAD | chain continuity per slice; hash/count/source/target coherence pada EM6; predecessor links pada EM7+ |
| 23 | `streaming-row-digest` export artifacts (EM8/EM10) | F-XM | commitment count/hash/bytes ter-bind audit anchor | defined contract (EM7+ §2.3); embedded rows besar dilarang kembali ke artifact root | commitment verify; absence of embedded rows adalah conformance check |
| 24 | `em7plus-input-inventory/v1`, `em7plus-execution-contract/v1` | F-XM (turunan) | anchor/signature mengikuti packaging slice | **proposal-pending-ratification** (EM7+ §5.3) | placeholder reserved class; binding by content hash; tidak ada implementation claim sebelum ratifikasi |
| 25 | `em7plus-stage-archive/v1` + `em7plus-stage-archive-manifest/v1` | F-XM (turunan, struktur menyerupai F-EM6 chunked archive) | byte hash/logical hash dipisah + chain sesuai proposal | **proposal-pending-ratification** (EM7+ §5.3) | placeholder seperti row 24 |
| 26 | `exact-money-chain-evidence-manifest/v1` | F-XM | chain binding ordered slice EM6–EM10 | **proposal-pending-ratification** (EM7+ §5.3) | placeholder seperti row 24 |
| 27 | `em7plus-scale-measurement/v1` | F-XM / operational evidence | measurement evidence binding | **proposal-pending-ratification** (EM7+ §5.3) | placeholder seperti row 24 |
| 28 | `em7plus-stage-workspace/v1` | C-CTL | **bukan trust anchor** — migration-only workspace, diagnostic pasca-commit | **proposal-pending-ratification** (EM7+ §5.3) | mutable workspace class; retention mengikuti section 10; tidak pernah menjadi verification authority |
| 29 | EM6 chunks/sidecars/manifest internals | F-EM6 | hash-lock + chains + whole-payload hash | schema-defined (EM6 R3 §4) | verify manifest/count/digest + chain continuity per EM6 contract |
| 30 | projection artifact+manifest, export generations, registry rows | F-PROJ | content-addressed + compare-and-swap publish authority | schema-defined (federated §6/§9/§11) | content hash verify + publish state coherence + CAS replication state |
| 31 | backup packages `.ksbrpkg`/manifest/sig | F-BKP | payload encryption + signature + verify `pass` | schema-defined executable (backup runbook) | verify pass evidence; custody catalog coherence |
| 32 | relocation events, inventory rows, access logs, cleanup evidence (semua family) | operational evidence | **bukan trust anchor** — operational evidence saja | schema-level mengikuti family masing-masing/section 11/13 | preserved append-only; tidak pernah dapat mengesahkan content mismatch |

### 1.3 Aturan non-konflasi (menguatkan C-17 pada contradiction register)

1. Hash-lock F-EM6, audit-anchor+evidence-signature F-XM, signature envelope F-BND, content addressing F-PROJ, dan encryption+signature F-BKP adalah **lima mekanisme trust berbeda**. Satu artifact tidak menjadi "lebih terpercaya" karena disimpan bersebelahan; verification duty tiap consumer mengikuti trust anchor class baris registry-nya.
2. Storage, replication, retention, dan cleanup dalam dokumen ini adalah lapisan operasional bersama. Ia tidak mengubah trust semantics family/artifact mana pun, dan tidak pernah dapat menutup dependency upstream yang unresolved (ADV-14/ADV-15, proposal EM7+ pending ratification, placeholder absent-pending-amendment).
3. Relocation event, inventory row, access log, dan cleanup evidence adalah operational evidence, bukan trust anchor. Ia tidak dapat mengesahkan content mismatch; content/hash mismatch tetap fail-closed (EM6 R3-09).
4. Environment tag (`production`/`rehearsal`/`fixture`) mengikat seluruh family. Fixture tidak pernah boleh disajikan sebagai production artifact walau byte layout identik. Catatan adversarial (§4 audit): taxonomy environment/artifact-role belum machine-consistent lintas desain (`synthetic`/`production-shaped`/`rehearsal`/`production`); storage layer wajib memakai enum exact `production/rehearsal/fixture` dari boundary §6 dan tidak menginventarisasi label baru.
5. Coverage audit menetapkan evidence backup-domain **bukan** evidence artifact-family migration (XG-16/17/23 berstatus EXEC-PARTIAL, dan XG-23/XG-25 ditandai MISLEADING): backup restore/CAS-adjacent tests yang kuat tidak membuktikan federated projection CAS quorum/rebuild, artifact root owner-approved archive, ataupun destruction-copy approval. Storage contract tidak boleh memakai evidence backup-domain sebagai substitusi acceptance evidence XG-16/17/23.

## 2. Storage invariants yang bukan owner-optional

Invariant berikut sudah ditetapkan dokumen authoritative dan dirangkum di sini sebagai floor kontrak. Ia berlaku apa pun opsi owner yang dipilih pada section 3–13.

### 2.1 Identity dan locator

1. Locator/path bukan identity. Artifact root tidak masuk data binding, report checksum, logical chain, atau manifest content identity (EM6 §4.1.1). Desain lintas program sudah memilih **content-hash portability, bukan hard-pin path**.
2. Relative locator wajib dinormalisasi: Unicode NFC; forward slash `/` sebagai separator logical; tanpa absolute drive/UNC/root `/`; tanpa komponen `..`; tanpa symlink escape dari artifact root; case tidak di-fold dan collision-case pada filesystem case-insensitive ditolak.
3. Fingerprint/key epoch dibaca dari custody record write-protected/offsite owner, **bukan** dari artifact root atau database yang sedang diverifikasi (boundary §9).

### 2.2 Write semantics

1. Setiap file artifact immutable ditulis ke temporary file, flush/fsync, rename atomic dalam volume sama, fsync parent directory. Tidak ada overwrite silent; recovery hanya `verify-then-adopt` atau `quarantine` (EM6 §4.1.2, federated §9).
2. Write order EM6 exact: `input-inventory.json` + `conversion-spec.json` segera setelah preflight/binding seal; `execution-contract.json` setelah staging projection/cross validation dan sebelum manifest; chunks selama archive phase; `manifest.json` selalu terakhir.
3. F-PROJ export publish hanya melalui immutable generation directory + registry compare-and-swap; dua independent rename bukan publish authority.
4. Failure evidence immutable, tidak boleh ditimpa, ikut evidence package bila diminta audit; cleanup-nya manual dan mempertahankan audit minimum (EM6 R3-10, copy-forward §20.17.6).

### 2.3 Filesystem behavior floor

1. Preflight wajib probe create/write/read/rename/delete pada setiap root yang dipakai (runtime, target, workspace, evidence, attachment) sebelum evidence pertama (copy-forward §14).
2. Worst-case full path dihitung untuk file SQLite, `-wal`, `-shm`, temp rename, evidence chunk, dan deepest attachment `storage_key`. Pada Windows, probe harus `<240` karakter kecuali long-path mode terbukti aktif end-to-end untuk Node/sqlite/filesystem operations; tidak boleh mengandalkan `\\?\` tanpa test aktual.
3. Symlink/junction/reparse point refusal, regular-file proof, Unicode/case collision detection mengikuti copy-forward §20.10 untuk setiap root artifact.
4. Root tidak boleh berada pada Desktop, Documents, Downloads, OneDrive, folder profil panjang, temporary deeply nested, atau path cloud-sync (governance §5).
5. Artifact root migration slice memakai root berbeda per slice (`artifacts-em6` … `artifacts-em10` pada runbook exact-money); satu root tidak boleh dipakai ulang antar-slice; canonical file names tetap dan no-overwrite.

### 2.4 Verification/replication floor (federated §11)

1. Build/seal: streaming hash saat write, reread full bytes, verify manifest/count/digest.
2. Availability minimal **dua copy independent** untuk production availability claim. Write quorum: dua copy verified. Satu copy => `DEGRADED` dengan provenance degraded; nol copy => fail-closed. Repair full hash sebelum rejoin.
3. Startup/open cache: full content hash first open per artifact epoch; replacement full verify sebelum activation; cache invalidation atomic.
4. Periodic verification maksimum 24 jam atau restart, mana lebih dulu. Export job verify artifact sebelum archive streaming.
5. Replication health state machine exact: `UNVERIFIED→VERIFYING→AVAILABLE|DEGRADED|UNAVAILABLE`; copy corrupt masuk `REPAIRING` hanya setelah quarantined, lalu full-hash verified sebelum kembali `AVAILABLE`.
6. Restore order: archive digest/manifest → projection CAS/rebuild → boundary/baseline/partition artifacts → exact DB snapshot → audit/verification chain → enable crossing.

### 2.5 Copy/evidence governance floor

1. Production copies mengikuti lifecycle `production-copy-governance-2026-12.md` §4.2 penuh; tidak ada status "arsipkan dulu" untuk plaintext copy.
2. Archive read-only tidak pernah dihapus oleh cleanup (copy-forward §15.3).
3. `_cf_*` control evidence diekspor dan diverifikasi **sebelum** cleanup; cleanup sebelum verified export menginvalidasi seal. **Namun C-16 tidak boleh diperlakukan sebagai settled:** audit adversarial menetapkan C-16 *not closed as implementable contract* (ADV-13/ADV-14) — (a) tidak ada canonical pre-drop streaming digest per control table maupun combined control-plane digest yang di-journal sebelum drop, sehingga equality live-vs-export tidak dapat diverifikasi ulang setelah state `CF_OBJECTS_DROPPED`; (b) recovery semantics contradictory antara `CF_DROP_POINT_OF_NO_RESUME_RECORDED` dan crash matrix yang masih mengizinkan rehydrate control objects dari pre-drop state. Konsekuensi exact untuk storage layer: export yang hash-bound sekalipun **tidak terbukti faithful**; storage/retention/verification duty atas export bytes tetap berlaku, tetapi tidak ada storage mechanism yang dapat menutup gap faithfulness/recovery ini — ia adalah dependency amendment upstream. Sampai amendment itu ada: (i) drill/verification/cleanup evidence yang menyentuh control export wajib membawa dependency marker ini; (ii) opsi retention/destruction untuk control export tidak boleh diasumsikan final-auditable; (iii) storage layer dilarang mengklaim seal validity berdasar export semata.
4. Inventory, hash custody, access log adalah tiga register terpisah yang saling menunjuk melalui `copyId`; ketiganya wajib untuk setiap copy produksi.
5. AI/LLM minimization: raw production rows tidak boleh masuk prompt/tools eksternal; hanya schema, error class, counts, hashes, timings, excerpt ter-review (governance §10.6).

## 3. XG-16 — approved artifact root, path ceiling, filesystem behavior

### 3.1 Yang sudah floor (bukan opsi)

Seluruh invariant section 2.1–2.3. Keputusan owner yang tersisa adalah **bentuk root layout, pemilihan drive/volume, dan kebijakan long-path**, bukan apakah probe/ceiling/per-family separation dilakukan.

### 3.2 Opsi O16-A — root layout: satu root artifact terpadu vs root per workstream vs root per slice/run

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O16-A1 — satu root terpadu** misalnya `<OpsRoot>\artifacts\` dengan subdirektori per family/run | Semua family F-EM6/F-XM/F-BND/F-PROJ berbagi satu artifact root logical; runbook slice tetap wajib subdirektori berbeda per slice karena no-overwrite canonical names | Positif: satu preflight probe chain; satu relocation domain; satu retention sweep surface; inventory lebih sederhana. Negatif: satu volume/filesystem failure menimpa semua family sekaligus; worst-case path bertambah panjang karena kedalaman subdirektori; kesalahan cleanup scope dapat menyapu lintas family; tidak memenuhi syarat "independent copy" bila kedua replica CAS berada pada volume yang sama (lihat section 5). Operasional: root tunggal harus tetap memisahkan subdirektori per slice/run persis seperti runbook (`artifacts-em6`…`artifacts-em10` tidak boleh digabung). |
| **O16-A2 — root per workstream** misalnya `<OpsRoot>\em6\`, `<OpsRoot>\boundary\`, `<OpsRoot>\projection\` | Setiap family punya root sendiri pada volume yang sama atau berbeda | Positif: failure/cleanup domain per family; retention schedule per family lebih mudah diverifikasi; attachment/evidence besar EM6 tidak berbagi ceiling dengan small signed artifacts. Negatif: preflight probe berulang per root; relocation events tersebar; operator harus menjaga consistency binding lintas root melalui digest, bukan path. Operasional: cross-root references wajib content-addressed; tidak ada reference by relative path lintas root. |
| **O16-A3 — root per slice/run** (pola runbook exact-money saat ini, diperluas ke semua family) | Setiap run/slice mendapat root sendiri; root lama ditutup read-only setelah seal | Positif: isolation maksimum; forensic per run bersih; cocok dengan pola artifact root per slice yang sudah terbukti pada runbook EM6–EM10; closure evidence per run lengkap. Negatif: jumlah root dan inventory rows paling banyak; dedupe/CAS sharing lintas run tidak mungkin dalam satu root — membutuhkan CAS store terpisah atau copy tambahan (byte cost nyata untuk evidence gigabytes); operator path management paling berat. Operasional: tetap memerlukan satu index/catalog logical di luar root run agar verifier menemukan artifact final tanpa scanning seluruh disk. |

Tidak ada opsi yang dipilih. Interaksi: pilihan layout menentukan bentuk CAS store section 4 dan replication independence section 5. Opsi apa pun wajib membuktikan worst-case path `<240` untuk konfigurasi konkretnya pada preflight production, bukan asumsi fixture.

### 3.3 Opsi O16-B — drive/volume placement

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O16-B1 — drive data terpisah terenkripsi** (misalnya `D:\KasirOps\...` mengikuti governance §5) | Artifact/copy roots berada pada drive berbeda dari drive OS/aplikasi, full-volume encrypted | Positif: OS reinstall/upgrade tidak menyentuh evidence; volume dapat dijaminkan terpisah; path pendek mudah dicapai; co-location plaintext roots pada satu volume terenkripsi memenuhi governance §5.6. Negatif: tergantung hardware host; drive failure tunggal tetap single point untuk copy pertama — quorum copy kedua harus device/media lain; bila `D:` tidak ada pada mesin produksi, opsi ini tidak tersedia dan tidak boleh dipaksakan. |
| **O16-B2 — drive sistem terenkripsi** (`C:\KasirOps\...`) | Hanya drive `C:` yang tersedia/dipilih, full-disk encryption aktif | Positif: selalu tersedia; tidak ada dependency drive tambahan. Negatif: reinstall/reimage OS menghapus evidence kecuali replica kedua sudah verified; risiko operator salah scope cleanup OS tooling; kompetisi IO dengan database/aplikasi saat migration window dapat memperpanjang wall time — berinteraksi dengan XG-18 freeze budget. |
| **O16-B3 — removable/NAS terpisah sebagai copy pertama** | Copy pertama artifact langsung pada media terpisah | Positif: independence fisik sejak write pertama. Negatif: write quorum wall time meningkat; rename atomic/fsync semantics pada beberapa filesystem removable/NAS tidak sama dengan NTFS lokal — invariant section 2.2 harus dibuktikan ulang end-to-end pada media itu sebelum production, dan bila tidak dapat dibuktikan opsi ini fail; FAT/exFAT dilarang untuk plaintext working copy/key (governance §6.1). |

Constraint non-opsi: semua root yang dapat menampung plaintext harus berada pada volume/device terenkripsi dengan kontrol setara (governance §5.6). Opsi B1/B2/B3 mengatur placement copy pertama; replication copy kedua mengikuti section 5 dan tidak boleh berada pada failure domain yang sama.

### 3.4 Opsi O16-C — long-path policy Windows

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O16-C1 — strict `<240` tanpa long-path mode** (floor runbook saat ini) | Seluruh worst-case path harus `<240`; long-path mode tidak diasumsikan | Positif: sudah terbukti pada probe historis (210 chars fixture); tidak bergantung pada manifest/OS flags Node/sqlite yang belum terbukti end-to-end; paling konservatif. Negatif: membatasi kedalaman layout — berinteraksi dengan O16-A; deepest attachment `storage_key` user-controlled dapat memaksa root sangat pendek (`D:\ks` kelas). |
| **O16-C2 — long-path mode wajib dibuktikan, lalu ceiling dinaikkan** | Owner mengizinkan rely pada long-path mode setelah bukti end-to-end pada Node+sqlite+filesystem production host | Positif: layout lebih fleksibel. Negatif: bukti harus dihasilkan untuk exact production host/build, bukan dokumen umum; bila satu komponen toolchain tidak long-path-safe, failure muncul saat window migrasi — waktu paling buruk untuk menemukannya; evidence preflight menjadi lebih berat. Sampai bukti itu ada, ceiling efektif tetap `<240` dan migration tidak boleh menganggap C2 sudah dipilih. |

### 3.5 Opsi O16-D — filesystem type dan fitur yang disyaratkan

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O16-D1 — NTFS-only untuk semua root artifact/copy** | Semua root production/rehearsal pada NTFS lokal | Positif: ACL, rename atomic, fsync semantics, case behavior sudah menjadi asumsi seluruh dokumen; konsisten governance §6.1 (FAT/exFAT dilarang untuk plaintext/key). Negatif: membatasi media replica; exFAT USB besar tidak boleh menjadi replica root meski nyaman. |
| **O16-D2 — mengizinkan filesystem non-NTFS yang lulus contract probe** | Filesystem lain boleh bila probe section 2.3 plus Unicode/case/sparse/hardlink matrix lulus di atasnya | Positif: opsi media/NAS lebih luas. Negatif: matrix pembuktian besar (rename atomic, fsync directory, reparse semantics, sparse behavior, Unicode normalization, case collision); setiap filesystem baru menambah evidence burden permanen; kegagalan probe berarti root itu invalid, bukan negosiasi. |

### 3.6 Evidence wajib XG-16 apa pun opsinya (OP-EVIDENCE)

1. Output preflight probe per root: create/write/read/rename/delete pass, exact path, filesystem type, worst-case path length measured, long-path mode status aktual.
2. Matrix root yang disetujui owner: logical name, physical volume, encryption proof, family yang boleh menulis di situ.
3. Daftar negative test: symlink escape, junction, reparse, case-collision, `..` component, absolute path injection, deepest attachment path — semua fail-closed.
4. Keputusan owner tertulis dengan digest opsi yang dipilih, masuk `ownerDecisionRefs[]` boundary manifest sebelum production signing.

## 4. Content-addressed layout

### 4.1 Floor

1. Seluruh artifact immutable di-address oleh content hash SHA-256 lowercase hex; referensi lintas artifact memakai content id/digest, bukan path.
2. Sharding/fanout directory CAS, bila dipakai, adalah detail layout yang tidak mengubah identity; locator normalization section 2.1 berlaku.
3. Setiap object CAS write-once: temp write → fsync → atomic rename → verify reread → publish ke index/registry. Tidak ada overwrite; dua object byte-identical boleh share satu physical copy hanya dalam satu replica domain — sharing lintas replica domain merusak independence quorum.
4. Garbage collection object CAS hanya setelah retention decision section 10 dan hanya dengan cleanup evidence section 13.

### 4.2 Opsi O-CAS — bentuk store

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O-CAS1 — satu unified CAS store per replica domain untuk semua family** | F-EM6/F-XM/F-BND/F-PROJ large objects berbagi satu store content-addressed dengan index per family | Positif: dedupe byte-identical objects (misalnya chunk yang sama muncul di rehearsal ulang) menghemat disk nyata pada evidence orde gigabytes; satu verification sweep surface; satu replication unit. Negatif: blast radius corruption/retention mistake lintas family; retention schedule berbeda per family harus diimplementasikan sebagai refcount/policy di atas store bersama — kompleksitas implementation naik; small signed artifacts tidak mendapat benefit apa pun dari sharing tetapi ikut menanggung risiko. |
| **O-CAS2 — CAS store per family, satu per replica domain** | Setiap family punya store/index sendiri | Positif: trust-model separation sejajar physical separation — memperkuat C-17; retention per family sederhana dan auditable; failure domain per family. Negatif: dedupe lintas family hilang; total byte cost lebih tinggi; lebih banyak sweep/verification jobs untuk dijadwalkan dalam interval 24 jam yang sama — berinteraksi dengan section 7. |
| **O-CAS3 — layout direktori manifest-centric tanpa dedupe** (pola EM6 saat ini: setiap evidence package direktori self-contained) | Tidak ada store global; setiap package membawa chunks+sidecars+manifest sendiri; references by digest | Positif: sudah proven pada EM6 R3; package portable/relocatable sebagai unit — chain-of-custody section 11 paling sederhana; tidak ada refcount/gc complexity; verification scope per package jelas. Negatif: duplikasi byte penuh antar package/run; evidence 10-tahun orde gigabytes dapat berlipat signifikan pada rehearsal iterations — storage measurement section 12 menjadi constraint keras; tidak ada single sweep surface sehingga verification scheduling harus enumerasi packages. |

Catatan exact: O-CAS3 adalah posture authoritative EM6 saat ini. Memilih O-CAS1/O-CAS2 untuk EM6 berarti amendemen desain EM6 — consequence-nya versioning document + golden vectors baru sesuai R3 versioning rules, bukan sekadar keputusan storage. Untuk F-PROJ, federated §11 sudah menamai "projection CAS refs" sehingga projection artifact memang dimodelkan content-addressed; bentuk physical store-nya tetap owner-open di antara ketiga opsi.

### 4.3 Opsi fanout (informatif, non-blocking)

Sharding `cas/ab/abcdef…` dua level vs flat directory adalah parameter implementation detail selama: (a) locator normalization section 2.1 dipatuhi; (b) jumlah entries per directory terukur pada rehearsal dan tidak mendegradasi filesystem enumeration dalam verification sweep 24 jam; (c) tidak menjadi identity. Tidak perlu keputusan owner terpisah; cukup dibuktikan pada scale rehearsal WS-04.

## 5. XG-23a — replication quorum

### 5.1 Floor (federated §11, bukan opsi)

Dua copy independent verified untuk availability claim; write quorum dua; satu copy `DEGRADED`; nol copy fail-closed; repair full-hash sebelum rejoin; state machine exact section 2.4.5. Owner tidak dapat menurunkan quorum di bawah dua tanpa amendment federated R3.

### 5.2 Yang owner-open

**Definisi "independent"** dan **jumlah replica di atas floor**.

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O23-A1 — quorum 2: host-internal copy + satu copy pada device/media berbeda di lokasi sama** | Independence = physical media berbeda, lokasi sama | Positif: menutup disk failure tunggal; wall time replication rendah; drill murah. Negatif: tidak menutup fire/theft/flood satu lokasi; bila host compromise, kedua copy berada dalam reach attacker yang sama walau media berbeda — berinteraksi dengan D1 single-host residual risk yang owner sudah hadapi; tidak memenuhi posture RPO offsite backup runbook. |
| **O23-A2 — quorum 2 dengan satu copy offsite** | Copy kedua pada media yang dibawa ke lokasi berbeda (selaras pola USB-A/USB-B backup) | Positif: menutup disaster satu lokasi; konsisten dengan custody harian yang sudah berjalan — incremental burden kecil. Negatif: copy offsite paling baru pun dapat tertinggal hingga 24 jam/close-of-business mengikuti irama rotasi; restore dari copy offsite menambah wall time restore — berinteraksi langsung dengan `restoreWindowMinutes` section 8; USB flash wear/write endurance untuk evidence gigabytes harus diukur, bukan diasumsikan. |
| **O23-A3 — quorum 3: host + onsite-media + offsite** | Tiga copy independent verified | Positif: degraded tolerance lebih baik — satu copy hilang tidak langsung `DEGRADED` borderline; repair source redundancy. Negatif: write quorum definition harus diputuskan (2-of-3 write + async third, atau 3-of-3 blocking); 3-of-3 blocking memperpanjang migration window sebab copy offsite tidak real-time — pada praktiknya memaksa async third dengan provenance lag, yang harus dinyatakan jujur dalam backup manifest `casReplicationStatus`; biaya media dan drill naik. |

**Catatan interaction penting:** rotasi USB-A/USB-B backup runbook saat ini menolak `database_plus_external_bytes` karena external artifact bytes belum portable sebagai paket USB pada HEAD (governance §4.3.3). Konsekuensinya: selama gap implementasi itu ada, copy artifact migration/evidence **tidak boleh mengklaim** ikut terlindungi oleh rotasi USB backup. Opsi O23-A2/A3 mensyaratkan mekanisme transport artifact sendiri (packaging replication CAS) dengan evidence verify; menganggap USB backup sudah mencakup artifact adalah klaim palsu.

### 5.2a Rekonsiliasi exact: content seal vs availability quorum

Sebelum memilih write model, dua properti berbeda pada federated §11 harus dipisah exact — mencampurnya adalah cara quorum diam-diam dilemahkan:

1. **Content seal adalah operasi per-copy** (federated §11.1): streaming hash saat write, reread full bytes, verify manifest/count/digest. Seal membuktikan satu copy content-valid. Seal tidak pernah melibatkan copy kedua dan tidak menghasilkan availability apa pun.
2. **Availability adalah properti quorum** (federated §11.2): dua copy independent verified. Satu copy — walau sealed sempurna — adalah `DEGRADED`; query hanya boleh memakai copy verified dengan provenance degraded; nol copy fail-closed.
3. Konsekuensi exact: **tidak ada write model yang dapat mengubah quorum.** Yang owner-open hanya (a) kapan write pipeline dianggap selesai, dan (b) bagaimana lag window menuju quorum dicatat, dibatasi, dan dieskalasi. Artifact single-copy tidak pernah boleh diklaim available, tidak peduli opsi mana yang dipilih.
4. Yang **bukan opsi** dan memerlukan amendment versioned pada federated R3: availability claim dengan kurang dari dua copy verified; memperlakukan `DEGRADED` sebagai steady-state acceptable untuk production availability; write path yang menghapus kewajiban copy kedua; mengubah state machine section 2.4.5.

| Opsi tambahan — write blocking | Arti exact | Consequence exact |
|---|---|---|
| **O23-W1 — write quorum blocking synchronous** | Write operation tidak return success sampai dua copy independent verified. Lag window menuju quorum nol by construction: tidak pernah ada artifact baru yang exist pada state single-copy di luar transisi write itu sendiri | Positif: tidak pernah ada artifact single-copy yang dapat terbaca pipeline downstream sebagai input sah; degraded window minimal; drill evidence paling sederhana. Negatif: replication failure mem-block migration pipeline pada titik seal — freeze window inflation; media lambat/offsite memperpanjang window secara langsung — berinteraksi XG-18 freeze budget; write amplification synchronous harus diukur rehearsal. |
| **O23-W2 — degraded-seal: per-copy seal + replication asynchronous berbatas waktu, tanpa availability claim sebelum quorum** | Content seal completes pada copy pertama (federated §11.1 murni). Artifact langsung tercatat inventory dengan replication state `UNVERIFIED→VERIFYING`; selama copy kedua belum verified artifact berada pada posture satu-copy sehingga availability state-nya `DEGRADED` **by definition, bukan by incident**. Selama window itu: seluruh consumption yang bergantung availability claim — crossing production, rehearsal acceptance, `casReplicationStatus` selain degraded dalam backup manifest, production availability evidence — **dilarang**; reads artifact hanya dengan provenance degraded sesuai floor. Copy kedua wajib verified dalam deadline owner-chosen; deadline lewat => state tetap `DEGRADED` + escalation duty harian operator; artifact tidak pernah menjadi "sealed and available" pada satu copy. Quorum dua copy verified tidak berubah sedikit pun | Positif: migration pipeline tidak ter-block media lambat; konsisten dengan state machine federated yang memang mengenal `DEGRADED` sebagai state sah transisi. Negatif: lag window adalah periode object-single-copy yang harus diawasi — satu corruption pada copy pertama selama window berarti artifact tidak recoverable dari replication domain itu; deadline numeric baru memerlukan measurement rehearsal; operator wajib memantau lag sebagai duty harian dengan escalation tertulis; drill harus membuktikan tidak ada consumption availability-dependent selama window — bila drill tidak dapat membuktikan enforcement itu, opsi ini tidak implementable dan owner harus memilih W1. |

Tidak ada opsi yang dipilih. Nilai deadline replication lag pada O23-W2 adalah owner-open numeric yang memerlukan measurement rehearsal, seperti pola XG-07/XG-18. Bila suatu hari owner menginginkan artifact terklaim available pada satu copy, atau `DEGRADED` sebagai steady-state production, itu **bukan** keputusan owner pada packet R4 — itu amendment federated R3 melalui lane desain, dengan consequence versioning document + acceptance evidence baru.

## 6. XG-23b — degraded mode policy

Floor: state machine section 2.4.5; copy corrupt tidak pernah dipakai lagi tanpa quarantine + full-hash repair.

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O23-B1 — degraded read-only serving dengan provenance label** (posture federated §11 saat ini) | Satu copy verified tersisa: query/report boleh berjalan dengan provenance degraded; tidak ada availability claim; repair segera | Positif: toko tetap bisa membaca laporan saat satu media gagal; tidak ada false sense of safety karena provenance degraded eksplisit. Negatif: selama degraded tidak ada redundancy — corruption tunggal berikutnya berarti fail-closed total; operator dapat menormalisasi kondisi degraded ("masih bisa baca, jadi tidak urgent") sehingga repair tertunda; memerlukan duty/escalation tertulis agar tidak terjadi. |
| **O23-B2 — degraded fail-closed untuk crossing, exact-only tetap jalan** | Satu copy hilang: crossing/archive-backed reports fail-closed; exact post-cutover operational reports tetap berjalan karena tidak bergantung artifact archive | Positif: tidak ada pembacaan evidence yang redundancy-nya hilang; sesuai prinsip konservatif quarantine. Negatif: reporting capability toko terpotong sebagian besar selama repair; pressure operasional untuk "sementara dibuka" tanpa amendment — risiko shadow exception; hanya meaningful bila exact operational path memang terbukti tidak bergantung pada copy yang hilang. |
| **O23-B3 — time-boxed degraded dengan auto-escalation** | Degraded boleh untuk maksimum X jam/hari owner-chosen; lewat itu fail-closed otomatis sampai repair verified | Positif: degradation tidak bisa dinormalisasi; deadline eksplisit. Negatif: parameter numeric baru yang hanya bisa dipilih dengan data repair-time rehearsal; auto-fail-closed dapat memukul operasional pada saat buruk (misalnya akhir bulan); memerlukan implementasi escalation timer yang belum ada. |

Evidence wajib apa pun opsinya: durasi setiap episode degraded, penyebab, waktu repair, verification proof repair, dan siapa yang mengetahui — masuk operational log dan rehearsal report. Degraded **bukan** steady-state yang sah untuk production GO; XG-23 acceptance memerlukan bukti sistem kembali ke dua copy verified.

## 7. XG-23c — verification interval

Floor: maksimum 24 jam atau restart, mana lebih dulu (federated §11.4); export job verify artifact sebelum streaming; first-open full content hash per epoch.

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O23-C1 — menerima floor 24 jam/restart** | Sweep full-bytes harian + restart verification | Positif: tidak ada pekerjaan implementasi tambahan di luar desain; seirama rotasi backup harian sehingga satu round operator duty. Negatif: corruption window worst-case mendekati 24 jam plus waktu repair; untuk artifact gigabytes, sweep full-bytes harian adalah IO cost nyata yang harus diukur — bila sweep sendiri memakan waktu signifikan, ia berkompetisi dengan operasional toko. |
| **O23-C2 — interval lebih ketat per family** misalnya small signed artifacts 1 jam, large evidence 24 jam | Small artifacts diverifikasi sering; large artifacts tetap floor | Positif: trust-anchor artifacts paling critical (boundary manifest, baseline, partition manifests — byte kecil) mendapat detection latency rendah dengan cost murah; large chunks tetap pada floor yang realistis. Negatif: dua jadwal, dua evidence streams; complexity scheduling; salah konfigurasi dapat membuat family besar terlewat tanpa disadari — memerlukan inventory-driven scheduler, bukan hardcoded list. |
| **O23-C3 — verification depth bertingkat** manifest/chain check sering + full-bytes berkala | Cheap structural verification (manifest/sidecar/chains/counts) sering; full-bytes sweep tetap 24 jam atau lebih jarang | Positif: structural corruption/renaming/detachment terdeteksi cepat dengan cost kecil; full-bytes cost diturunkan frekuensinya. Negatif: bit-rot di dalam chunk payload tidak terdeteksi oleh structural check — detection latency untuk payload corruption memanjang; depth mix harus dicatat exact dalam evidence (`verificationDepth` field sudah ada pada backup manifest schema); owner harus sadar bahwa "verified" menjadi dua arti berbeda dan drill harus membuktikan keduanya. |

Catatan non-opsi: `verificationDepth:"FULL_BYTES"` adalah nilai pada backup manifest v-next federated §11.7 untuk backup crossing. Memilih depth bertingkat untuk artifact families lain tidak mengubah requirement FULL_BYTES pada backup crossing manifest.

## 8. XG-23d — owner-chosen restore window (`restoreWindowMinutes`)

**Tidak ada default desain.** Owner harus memilih angka eksplisit dalam menit. Yang dapat diberikan desain adalah measurement inputs dan consequence exact:

1. Restore order fixed (section 2.4.6): archive digest/manifest → projection CAS/rebuild → boundary/baseline/partition artifacts → exact DB snapshot → audit/verification chain → enable crossing. Angka restore window berlaku untuk chain penuh ini, bukan salah satu tahap.
2. Measurement inputs wajib sebelum owner memilih angka: rehearsal drill wall time per tahap, byte counts per family, verification depth cost, rebuild time projection versus restore time projection bytes (federated §11.5: restore drill membuktikan bytes tersedia **atau deterministic rebuild**).
3. Interaksi RPO: backup posture owner lama adalah copy offline/offsite maksimal 24 jam/close-of-business. Restore window yang lebih pendek dari waktu mengambil copy offsite secara fisik tidak dapat dipenuhi — konsekuensi opsi offsite section 5.2 harus diperhitungkan jujur.

| Kelas opsi | Arti exact | Consequence exact |
|---|---|---|
| **O23-D1 — window pendek** (orde menit sampai ~2 jam) | Toko menargetkan crossing reports kembali cepat setelah kehilangan artifact | Mensyaratkan: copy kedua onsite-hot dan verified; projection bytes restore (bukan rebuild); drill membuktikan wall time; hardware performance headroom. Consequence: storage cost dan replication synchronous cost naik; kemungkinan memaksa O23-A1/A3 dan O23-W1; bila rehearsal tidak mencapai angka, owner harus menaikkan angka atau menurunkan scope — tidak boleh klaim angka yang tidak dibuktikan drill. |
| **O23-D2 — window sedang** (orde setengah hari sampai close-of-business berikutnya) | Restore selesai dalam hari operasi yang sama atau sebelum tutup berikutnya | Positif: realistis dengan copy onsite + sebagian rebuild; seirama RPO 24 jam. Negatif: reporting gap lintas hari untuk beberapa report family; harus dinyatakan dalam continuity posture toko — owner menyadari laporan lintas archive tidak tersedia selama itu walau exact operations jalan. |
| **O23-D3 — window panjang** (multi-hari, rebuild-allowed) | Projection boleh deterministic rebuild penuh; evidence restore dari copy offsite | Positif: storage/replication cost paling rendah; rebuild membuktikan determinisme end-to-end. Negatif: rebuild 10-tahun data adalah wall time besar yang harus diukur pada rehearsal scale production — belum ada angka hari ini; crossing reports tidak tersedia multi-hari; bergantung pada determinisme builder yang harus dibuktikan byte-equal, bukan diasumsikan. |

Evidence wajib: angka yang dipilih owner, measurement method, drill wall time aktual per tahap, margin antara angka dan aktual, dan tanggal review ulang. Angka tanpa drill bukti tidak memenuhi XG-23.

## 9. XG-23e — restore/rebuild drills

Floor drill artifact (federated OG-FB-07): berisi restore order, wall time, byte counts, verification depth, failure/repair matrix.

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O23-E1 — drill artifact-only digabung dengan drill backup mingguan yang sudah ada** | Satu sesi drill mingguan meng-cover backup restore-file drill + artifact restore spot-check | Positif: beban operator minimal; cadence mingguan sudah established pada runbook backup. Negatif: drill artifact full-chain tidak mungkin mingguan untuk data 10 tahun — scope harus didefinisikan jujur (spot check vs full); risiko drill menjadi ceremonial bila scope tidak exact. |
| **O23-E2 — drill bertingkat: spot-check mingguan + full-chain drill berkala** | Mingguan: sample artifact verify+restore kecil; bulanan/quarterly: full restore order chain pada scratch | Positif: detection cepat untuk corruption umum + pembuktian end-to-end berkala; sejalan pola owner lama (bulanan awal lalu quarterly setelah stabil). Negatif: full-chain drill berkala tetap mahal waktu; quarterly berarti regression builder/system dapat bersembunyi sampai 3 bulan; memerlukan kalender dan penanggung jawab tertulis seperti isian D6. |
| **O23-E3 — drill mengikuti event-driven triggers saja** | Drill wajib setelah setiap perubahan besar (update aplikasi, migration window, penggantian mesin, perbaikan storage) tanpa cadence rutin | Positif: beban minimum. Negatif: tidak memenuhi semangat OG-FB-07 sebagai operational acceptance berkelanjutan; corruption pasif tidak terdeteksi; opsi ini di bawah floor implicit "drill evidence" berkala dan sebaiknya hanya dipilih sebagai *tambahan* cadence, bukan pengganti. |

Drill scope matrix minimum yang harus dibuktikan (tidak owner-optional): single artifact restore byte-equal; full restore order chain; rebuild deterministic projection byte-equal terhadap manifest digest; repair flow copy corrupt → quarantine → full-hash verify → `AVAILABLE`; degraded-mode behavior sesuai opsi section 6. Drill tidak pernah menyentuh production data — boundary `productionActivationAttempted=false`/`productionDataTouched=false` mengikuti restore drill backup yang ada.

## 10. XG-17 — retention, encryption, destruction

### 10.1 Dua sumbu retention yang tidak boleh digabung

Kesalahan yang harus dihindari contract ini — dan yang membedakan tiap baris keputusan owner — adalah menggabungkan dua sumbu yang arahnya berlawanan:

1. **MIN-R — minimum forensic retention** (arah: *jangan dihancurkan sebelum*). Kebutuhan audit/re-verification: artifact harus bertahan cukup lama agar chain dapat diverifikasi ulang, drill dapat berjalan, dispute/audit masa depan dapat dilayani. Melanggar MIN-R = evidence chain putus; closure attestation kehilangan objek yang ia referensikan.
2. **MAX-R — maximum permitted retention / destruction deadline** (arah: *harus dihancurkan paling lambat*). Kebutuhan privacy/data-protection: plaintext production data tidak boleh hidup lebih lama dari yang dijustifikasi. Melanggar MAX-R = pelanggaran data-protection; plaintext bocor pada media yang seharusnya sudah bersih.

Interaksi exact dengan sumber authoritative:

1. **Governance §11.1 adalah tabel DEFAULT MAKSIMUM** untuk copy types T-A/T-B/T-C/T-D — ia privacy ceiling, bukan minimum forensic floor. Teksnya sendiri: "Owner boleh memilih lebih ketat. Owner tidak boleh memperlonggar tanpa menulis alasan, risiko, dan tanggal review." Sebagian bahkan hard maximum tanpa extension (T-B tidak boleh survive sampai production migration GO; orphan/quarantined 72 jam disposition awal). Menyebut angka-angka ini "floor yang tidak boleh dikurangi" adalah inversion exact terhadap maknanya — itu yang contract ini perbaiki.
2. **Design floor MIN-R yang sudah ada sifatnya struktural, bukan durasi:** archive read-only tidak pernah dihapus cleanup (copy-forward §15.3) — MIN-R tak berhingga untuk object dalam class itu; `_cf_*` control export sebelum cleanup (dengan dependency ADV-14 section 2.5); EM6 workspace diretain sampai evidence package final verified (R3-02); failure evidence immutable tidak pernah auto-cleanup (R3-10). Tidak ada dokumen authoritative yang menetapkan **durasi** MIN-R untuk evidence/artifact families — durasi MIN-R adalah owner-open.
3. **Konflik MIN-R vs MAX-R harus diselesaikan eksplisit.** Bila owner menetapkan MAX-R lebih pendek dari MIN-R untuk class yang sama, desain menjadi inconsistent-by-construction: forensic chain putus sebelum waktunya atas nama privacy, atau privacy dilanggar atas nama forensic. Contract ini mewajibkan kedua angka ditulis terpisah per class sehingga konflik terlihat; menyelesaikannya adalah keputusan owner dengan consequence tertulis (misalnya: plaintext dihancurkan sesuai MAX-R, tetapi bentuk terenkripsi/hash-bound non-plaintext diretain lebih lama — lihat opsi encryption depth 10.4).
4. **Deviation/approval binding:** memperpanjang MIN-R tidak pernah melanggar privacy dengan sendirinya tetapi menambah disk cost dan memperbesar surface data bila object mengandung plaintext; memperpendek MIN-R merusak audit dan harus ditulis sebagai accepted-risk owner; memperketat MAX-R memperkuat privacy; memperlonggar MAX-R governance mengikuti aturan governance sendiri (alasan+risiko+tanggal review tertulis; sebagian hard maximum tidak bisa diperlonggar sama sekali).

### 10.2 Matrix dua sumbu per class

Floor design yang sudah ada ditulis sebagai floor; kolom owner-open **belum diisi** — mengisi angka adalah keputusan owner pada owner-packet R4 XG-17, dan tidak ada default desain.

| Class | MIN-R — floor design struktural | MIN-R — durasi owner-open | MAX-R — floor/default existing | MAX-R — owner-open | Konflik/dependency exact |
|---|---|---|---|---|---|
| **F-EM6 evidence packages** (chunks+sidecars+manifest) | immutable pasca-seal; tidak ada auto-delete; archive read-only tidak pernah cleanup | belum ada angka desain — owner mengisi (G-R3-D). Consequence memperpendek: forensic migration tidak dapat diaudit ulang byte-level; consequence memperpanjang: disk cost evidence gigabytes menetap + destruction nanti butuh prosedur besar | tidak ada ceiling privacy fixed untuk bentuk chunks ter-gzip; tetapi chunks memuat raw rows — exposure plaintext-nya nyata bila volume encryption satu-satunya lindungan | owner mengisi deadline destruction bila ada; bila tidak diisi, object hidup indefinite — harus keputusan sadar, bukan default diam | bila MAX-R < MIN-R: plaintext rows dihancurkan sementara chain masih dibutuhkan — mitigasi hanya lewat encryption-per-package + key destruction sebagai destruction equivalent (consequence di 10.4) |
| **F-XM operator evidence packages + migration report chain** | satu availability unit dengan database audit anchor (section 1.1.2) — menghancurkan artifact tanpa anchor context memutus re-verification; no-overwrite canonical per slice | owner mengisi per slice/per chain. Consequence memperpendek: positive-chain proof production tidak dapat diaudit ulang; lane verification shape runbook (report lama sebagai durable chained evidence) kehilangan objek | export artifacts EM8 mengandung data credit/customer (personal/ekonomi) — exposure privacy exact; EM10 retirement archives memuat audit/report data | owner wajib mengisi MAX-R untuk plaintext-bearing exports walau memilih retain-long untuk sisanya; `streaming-row-digest` forms (commitment only) menurunkan exposure dan dapat punya MAX-R berbeda dari raw exports | chain continuity: menghancurkan slice tengah memutus predecessor-link verification untuk slice berikutnya — destruction harus chain-aware, bukan per-file |
| **F-BND signed trust anchors** (boundary manifest, baseline, oracle, partition/ordinal/lineage manifests, resolver/key-highwater/schema/attachment/scale artifacts, closure attestation) | immutable; re-verification independence adalah tujuan keberadaan mereka — MIN-R structural tak berhingga kecuali owner secara eksplisit menerima closure chain tidak dapat diverifikasi ulang | owner mengisi: permanent sebagai bagian closure record, atau durasi. Consequence menghapus: independent re-verification putus — closure attestation menjadi tidak dapat dibuktikan ulang penuh; ini bertentangan dengan spirit tamper-evidence dan harus owner-sadar | byte cost kecil; exposure privacy tidak nol — oracle rows/partition rows memuat key material referensi row (dapat mengidentifikasi entitas); bukan plaintext economic rows | MAX-R umumnya tidak binding untuk class ini, tetapi bila owner menginginkan destruction pasca-closeout, consequence MIN-R di kolom sebelumnya berlaku penuh | final control export `_cf_*` ikut class ini dengan dependency ADV-14: retention sempurna tidak membuktikan faithfulness — destruction decision atas export harus sadar bahwa re-verification live-vs-export sudah tidak mungkin pasca-drop dalam contract current |
| **F-PROJ projection generations + export directories** | derivable by deterministic rebuild — MIN-R secara teknis optional; restore window pendek menaikkan kebutuhan retain (section 8) | owner mengisi per generation policy (latest-only vs N generations vs all) | projection tables memuat business data plaintext teragregasi — exposure privacy nyata pada media copy | owner mengisi; destruction generations lama adalah operasi rutin yang aman bila rebuild terbukti byte-equal — kalau rebuild belum terbukti, destruction berarti kehilangan satu-satunya copy | interaksi quorum: destruction generation pada satu replica domain sementara domain lain belum verified merusak independence — cleanup harus replication-aware |
| **F-BKP protected backup packages** | retention backup existing authoritative: 7 daily + 4 weekly + 12 monthly (dry-run/execute pattern) | tidak owner-open di sini — mengikuti backup policy resmi; perubahan lewat lane backup | payload terenkripsi — exposure privacy terkontrol by construction | mengikuti backup policy | artifact external bytes belum ikut paket USB (governance §4.3.3) — retention backup tidak meng-cover artifact families lain |
| **C-CTL workspaces/fence/sidecars** (EM6 workspace, copy-forward workspace, `em7plus-stage-workspace/v1` proposal) | R3-02: retained sampai evidence final verified; setelah itu diagnostic-only; deletion hanya manual owner/operator-approved; audit minimum dipertahankan | owner mengisi berapa lama diagnostic diretain pasca-committed. Consequence memperpendek: forensic incident/resume hilang; memperpanjang: disk cost besar | workspace memuat row data plaintext skala besar — exposure tinggi | owner wajib mengisi MAX-R; indefinite retention workspace plaintext tanpa keputusan adalah violation-by-omission | proposal-pending-ratification: retention final mengikuti ratifikasi EM7+; binding by content hash |
| **Rehearsal copies T-A/T-B/T-C/T-D** | — (privacy class, bukan forensic artifact) | tidak owner-open sebagai MIN-R | **governance §11.1 default maksimum exact:** T-A sampai rehearsal closure+7 hari; T-B closure+24 jam, hard max 14 hari kalender +extension tertulis maksimal 7 hari, tidak boleh survive sampai production migration GO; T-C selama defect reproduction aktif, hard max 14 hari; T-D sampai final migration closeout+12 bulan kecuali owner/legal lebih lama, tidak boleh memuat raw personal data/secret | owner boleh memperketat bebas; memperlonggar hanya dengan alasan+risiko+tanggal review tertulis; hard maximum tidak dapat diperlonggar | T-D adalah satu-satunya yang secara eksplisit dapat diperpanjang owner/legal — ia bukan ceiling mutlak melainkan default yang adjustable dengan binding tertulis |
| **Orphan/quarantined plaintext** | — | — | tidak punya retention normal; incident review segera; **maksimal 72 jam disposition awal**; destruction butuh owner approval+evidence | tidak owner-open | quarantine artifact corrupt (bukan plaintext copy) mengikuti repair flow section 5/6, bukan baris ini |

### 10.3 Yang owner-open pada XG-17 exact

**Pertama — satu policy global vs per-family** (dedupe register XG-17: satu global boleh, tetapi artifact family tetap dicatat terpisah — dan dua sumbu 10.1 tidak boleh digabungkan dalam satu angka):

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O17-A1 — satu global policy structure untuk semua artifact/copy migration evidence** | Satu kerangka MIN-R/MAX-R/encryption/destruction berlaku untuk semua family; angka per sumbu tetap harus diisi per class dalam matrix (class recording tidak bisa dihilangkan — register XG-17) | Positif: satu dokumen prosedur; audit sederhana; tidak ada gap definisional antar family. Negatif: kebutuhan family berbeda dipaksa ke struktur sama — trust anchors kecil non-plaintext tertarik ke MAX-R privacy yang tidak relevan untuknya, atau evidence plaintext besar tertahan lama memakan disk; destruction global salah scope dapat menghapus trust anchor yang masih dibutuhkan verifier downstream; exception clauses mengikis kesederhanaan. |
| **O17-A2 — policy per family dengan satu envelope governance** | Setiap family/copy-type punya baris MIN-R/MAX-R/encryption/destruction sendiri dalam satu dokumen envelope | Positif: retention mengikuti fungsi dan exposure masing-masing class — trust anchors dapat permanent, workspace plaintext dapat pendek; destruction evidence per class exact. Negatif: operator harus memahami matrix dua sumbu × family; risiko salah klasifikasi object — memerlukan inventory-driven enforcement; lebih banyak evidence rows untuk direview owner. |

**Kedua — angka MIN-R dan MAX-R per class.** Mengisi kolom owner-open pada matrix 10.2. Aturan binding exact:

1. Angka MIN-R yang lebih pendek dari kebutuhan drill/closure re-verification harus ditulis owner sebagai accepted-risk eksplisit, bukan kelalaian.
2. Angka MAX-R tidak boleh lebih longgar dari hard maximum governance untuk class yang tercakup governance §11.1; untuk class di luar itu (artifact families), MAX-R indefinite hanya sah sebagai keputusan sadar tertulis.
3. Setiap angka memerlukan kolom measurement/justification ref bila ia bergantung pada ukuran data (disk cost), mengikuti pola section 12.

**Ketiga — encryption at-rest depth** (memisahkan plaintext exposure dari retention duration):

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O17-B1 — volume/device encryption saja** (floor governance) | Artifact plaintext di dalam volume terenkripsi; tidak ada per-object encryption | Positif: sudah floor terbukti; tidak ada key management tambahan; destruction cukup delete-in-encrypted-volume. Negatif: siapa pun dengan akses OS/backup volume terbuka membaca plaintext artifact; evidence berisi row-level data ekonomi/personal terekspos pada privilege host; media copy kedua yang bukan volume terenkripsi tidak sah; **destruction equivalent lewat key tidak tersedia** — delete fisik satu-satunya cara, dengan batasan SSD/CoW yang sudah diakui governance. |
| **O17-B2 — per-package encryption untuk artifact yang mengandung raw rows, di atas volume encryption** | Evidence packages/large artifacts dienkapsulasi encrypted dengan key custody mengikuti backup-key-custody | Positif: defense-in-depth; media copy kedua/offsite aman walau lepas custody; selaras posture backup `.ksbrpkg`; **membuka destruction equivalent crypto-erase** — menghancurkan key memenuhi MAX-R privacy tanpa delete fisik, sementara MIN-R forensic dapat tetap dilayani bentuk terenkripsi selama key ada; ini satu-satunya jalan bersih menyelesaikan konflik MIN-R vs MAX-R untuk evidence raw-rows besar. Negatif: key custody surface baru — rotation/compromise/owner-death procedures harus diperluas (`docs/runbooks/backup-key-custody.md` scope bertambah); verification sweep memerlukan decrypt capability — complexity dan failure modes baru; salah kelola key berarti artifact tidak dapat diverified/restored sama sekali — kehilangan key adalah destruction tidak terencana. |

**Keempat — destruction method menu** (floor exact governance §11.2.5; owner memilih default per media class): delete-in-encrypted-volume / crypto-erase / secure wipe sesuai media / physical destruction / media-retained-quarantine. Consequence tiap method sudah tertulis di governance dan tidak diulang di sini; kontrak ini mewajibkan mapping class→method ditulis owner, termasuk secure-delete limitation SSD/copy-on-write yang menjadikan volume-encryption-only posture sebagai kontrol utama bila O17-B1 dipilih.

### 10.4 Evidence wajib XG-17 apa pun opsinya

1. Matrix retention final per class dengan **kedua** angka MIN-R/MAX-R terpisah, owner decision ref, tanggal review, dan justification/measurement ref.
2. Encryption proof per volume/media + mechanism decision ref governance §6.2; bila O17-B2 dipilih: key custody amendment refs dan key-destruction procedure.
3. Destruction evidence minimum fields governance §11.3 untuk setiap object yang dihancurkan, plus axis yang dipenuhi (MAX-R deadline enforcement vs MIN-R expiry vs incident quarantine).
4. Data-protection inventory copy-forward §20.14 lengkap: archive copy, workspace, shadow target, temp files, extracted attachment copies, evidence plaintext/encrypted forms, rehearsal copies, rollback copies — per item encryption-at-rest, ACL/owner, retention deadline, destruction method, secure-delete limitation, witness signature owner, final disposition evidence.
5. Deviation log: setiap perpanjangan MIN-R/MAX-R di luar matrix dengan approval binding tertulis.

## 11. Chain-of-custody relocation

### 11.1 Floor (EM6 R3-09/§4.1.1, diperluas)

1. Relocation adalah packaging operation eksternal; immutable metadata/content identity tidak berubah.
2. Event canonical append-only: `formatVersion` versioned, sequence monotonic, old/new logical locator, manifest/content hash, whole-payload hash bila ada, artifact chain, actor/reason/timestamp, verification result.
3. Event **bukan trust anchor** dan tidak dapat mengesahkan content mismatch; verification tetap content-hash-only.
4. Sidecar relocation ikut evidence package/backup.

### 11.2 Opsi — unifikasi lintas family

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O-REL1 — satu unified relocation sidecar schema lintas semua family** | F-EM6/F-XM/F-BND/F-PROJ memakai satu format `artifact-relocation-event/v1` turunan dari `em6-relocation-event/v1` dengan field family discriminant | Positif: satu parser/verifier; audit trail lintas family coherent; relocation multi-artifact (misalnya pindah volume total) tercatat sekali sebagai satu operation group. Negatif: EM6 sudah frozen pada `em6-relocation-event/v1` — unifikasi berarti versioning document baru + compatibility matrix + golden vectors untuk EM6 (cost amendment nyata); atau dual-write dua format selama transisi yang menambah surface. |
| **O-REL2 — format per family, envelope custody bersama** | EM6 tetap `em6-relocation-event/v1`; family lain format sendiri; satu custody event log operational (governance §8.2 style) menyatukan audit | Positif: tidak ada amendment EM6; setiap family exact terhadap desainnya; custody operational log memang sudah diwajibkan governance untuk copies. Negatif: dua lapis evidence (per-family + operational) harus reconcile; verifier perlu memahami tiap format; drift risk antar format seiring waktu. |

### 11.3 Opsi — approval model relocation

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O-REL-A — setiap relocation production artifact memerlukan owner approval tertulis sebelumnya** | Owner sign per relocation event | Positif: custody control maksimum; tidak ada perpindahan diam-diam. Negatif: operasional kaku — relocation teknis darurat (disk penuh, media gagal) tertunda menunggu owner; downtime memanjang tepat saat incident. |
| **O-REL-B — operator boleh relocate dalam approved media set dengan post-facto evidence + owner review berkala** | Owner pre-approves media/locations set; operator bebas di dalam set; event wajib verify pass; review harian/mingguan | Positif: incident response cepat; tetap bounded. Negatif: pre-approved set yang terlalu luas melemahkan custody; memerlukan disiplin review — event yang tidak direview berarti relocation tidak terkonfirmasi; harassment risk pada operator saat incident. |

Evidence wajib apa pun opsinya: relocation events append-only lengkap, verification result per event, reconciliation bahwa artifact chain final tetap valid pada locator baru, dan absence of gaps pada sequence.

## 12. Storage measurement contract

Floor measurement (copy-forward §13.2/§20.12, EM6 disk notes):

1. Estimasi fixture bukan budget. Preflight production/rehearsal wajib measured worst-case: closure inflation, index amplification, WAL peak per wave, temp artifact peak, sparse/compressed behavior, rollback retention. Peak diukur selama rehearsal, bukan final size saja.
2. Formula disk minimum adalah formula authoritative copy-forward §20.12 **verbatim** — contract ini tidak menggantinya dengan formula lebih lemah; ia mengadopsinya sebagai floor dan hanya menambah term artifact-family di atasnya (strict superset):

```text
required_free =
  archive_or_snapshot_bytes
+ target_peak_bytes
+ target_wal_peak_per_wave
+ workspace_peak_bytes_including_indexes_and_wal
+ sqlite_temp_btree_peak
+ evidence_logical_bytes_peak
+ evidence_compressed_or_uncompressed_peak
+ attachment_copy_bytes
+ attachment_temp_rename_peak
+ rollback_retention_or_disposable_copy_bytes
+ filesystem_allocation_granularity_slack
+ safety_margin
```

   dengan safety margin engineering minimum 25% dari subtotal dan hard minimum owner setelah measuring production copy. Term yang sebelumnya hilang dari ringkasan lane ini dan sekarang wajib: `sqlite_temp_btree_peak` (temp b-tree SQLite per phase), `workspace_peak_bytes_including_indexes_and_wal` (bukan workspace bytes polos), `attachment_temp_rename_peak` (temp+rename window attachment copy), `filesystem_allocation_granularity_slack` (cluster/allocation rounding pada filesystem target — byte kecil menjadi cost disk nyata untuk ratusan ribu small files), dan pemisahan `evidence_logical_bytes_peak` vs `evidence_compressed_or_uncompressed_peak` (logical uncompressed size dan compressed size adalah dua angka berbeda yang keduanya dapat menjadi constraint — logical untuk sweep/verification IO, compressed untuk disk).
3. Term tambahan artifact-family/storage-layer di atas floor §20.12 (superset, tidak menggantikan term mana pun):

```text
+ artifact_family_bytes_per_run         (chunks/sidecars/manifests/control exports/operator evidence packages per slice — F-EM6/F-XM/F-BND logical+compressed terpisah)
+ replication_copies_multiplier         (× jumlah copy sesuai opsi quorum section 5, dihitung per replica domain pada root/media masing-masing — replication tidak menambah kebutuhan satu root tetapi mengalikannya antar domain)
+ verification_sweep_io_headroom        (bukan bytes melainkan IO/wall-time budget: sweep full-bytes harian tidak boleh berkompetisi melebihi headroom operasional — diukur, bukan diasumsikan)
+ drill_scratch_bytes                   (restore/rebuild drill pada scratch memerlukan ruang penuh chain restore order section 2.4.6 tanpa menyentuh production)
+ retention_accumulation_projection     (bytes × durasi MIN-R/MAX-R owner per class section 10 — retention decision mengubah steady-state requirement, bukan hanya peak)
```

4. Failure measurement menghasilkan machine-readable reason: exact path, phase, required/available bytes, filesystem type, missing measurement. Klaim "environment tidak mendukung" tanpa angka ini tidak valid.
5. EM6 row evidence production dapat mencapai orde gigabytes bahkan terkompresi; retention artifact harus eksplisit (EM6 catatan disk besar). Small-file amplification: canonical artifact per slice berjumlah banyak file kecil (inventory/sidecar/manifest/report) — `filesystem_allocation_granularity_slack` tidak boleh dianggap nol pada media non-NTFS dengan cluster besar; diukur pada rehearsal per filesystem.
6. Memory invariant copy-forward §20.12 tetap berlaku untuk engine-side measurement: heap/RSS tidak linear terhadap total rows; complexity matrix per phase (schema inventory, hot seed/key materialization, closure fixpoint, batched copy, attachment copy, verification/hash, evidence compression/write, finalization) adalah bagian dari measurement evidence rehearsal — storage layer tidak mengulang engine measurement, tetapi wajib mengkonsumsi outputnya sebagai input sizing.

Yang ditambahkan kontrak ini sebagai measurement surface untuk XG-16/17/23 (bukan owner-optional, karena tanpanya opsi tidak dapat dipilih dengan data):

| Measurement | Isi exact | Kapan |
|---|---|---|
| per-family byte accounting | bytes per family per run: chunks, sidecars, manifests, workspace, control exports, projection generations, export directories | setiap rehearsal run |
| replication byte cost | total bytes × jumlah copy sesuai opsi quorum; write amplification media | setiap rehearsal |
| verification sweep cost | wall time/IO full-bytes sweep per family pada scale rehearsal; projected ke production scale | rehearsal WS-04 |
| restore/rebuild wall time per tahap | sesuai restore order section 2.4.6 | drill |
| growth rate | bytes per hari/minggu untuk families yang tumbuh pasca-cutover (projection generations, audit/export) | rehearsal + post-cutover review |
| ceiling headroom | free space pada tiap approved root saat peak simulated, dengan margin computation | preflight + rehearsal |

Opsi owner yang bergantung pada measurement (restore window, quorum async deadline, degraded time-box, retention durations) tidak boleh diisi sebelum measurement rehearsal ada — sama dengan pola XG-07/XG-18 bahwa numeric thresholds lahir dari rehearsal, bukan desain.

## 13. Cleanup evidence contract

Floor (copy-forward §15.3, EM6 R3-02/R3-10):

1. Export `_cf_session`/`_cf_copy_unit`/`_cf_batch`/`_cf_final_gate` ke evidence sebelum `_cf_*` cleanup; cleanup sebelum verified export menginvalidasi seal.
2. Workspace/temp yang tidak masuk retention dibersihkan hanya setelah evidence final verified; tidak ada auto-delete; failure evidence immutable tidak pernah di-cleanup otomatis.
3. Archive read-only tidak pernah dihapus.
4. Residual scan pada root yang dideklarasikan setelah destruction/cleanup (governance §11.2.7).

**Dependency unresolved yang mengikat seluruh section ini (ADV-14/C-16 — tidak boleh diperlakukan settled):** faithfulness export tidak dapat dibuktikan pasca-drop dalam contract current karena pre-drop canonical streaming digest per control table + combined control-plane digest belum ada sebagai artifact yang di-journal, dan recovery semantics drop contradictory (point-of-no-resume vs rehydratable). Konsekuensi exact untuk cleanup:

1. Field `preCleanupVerification` pada cleanup evidence **tidak dapat** berisi "proof export faithful" — ia hanya dapat berisi digest export bytes dan digest verification-yang-ada; cleanup evidence wajib membawa dependency marker `controlExportFaithfulness: "UNRESOLVED-ADV14"` (atau naming final amendment) untuk object class `_cf_*` sampai amendment upstream menutupnya.
2. Drop `_cf_*` tidak boleh diajukan sebagai auditable-final dalam drill/acceptance evidence; ia operational necessity dengan accepted-risk yang belum tertutup.
3. Retention export bytes (section 10 class F-BND/control export) tetap wajib — tetapi retention sempurna tidak menambah kepercayaan terhadap faithfulness; ia hanya mempertahankan apa yang ada.
4. Bila amendment upstream mengubah drop/recovery semantics, cleanup contract untuk class ini berubah mengikuti amendment — bukan lewat owner storage decision.

Kontrak cleanup evidence minimum yang berlaku untuk semua family (bukan owner-optional):

| Field | Isi exact |
|---|---|
| `cleanupId` / scope refs | ID event + daftar exact object/copy/root yang dibersihkan (content refs, bukan hanya path) |
| `authorizedBy` / `ownerDecisionRef` | persetujuan owner/operator sesuai class |
| `preCleanupVerification` | bukti export/verification final yang menjadi precondition (digests) |
| `retentionClassCheck` | pembuktian object tidak termasuk class yang dilarang cleanup (archive read-only, trust anchors dalam retention window) |
| `method` / `toolVersion` | cara persis |
| `residualScanSummary` | hasil scan tanpa raw data |
| `exceptions` / witness | unresolved items dan witness bila critical |

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O-CLN1 — cleanup manual saja dengan checklist** | Tidak ada otomasi; setiap cleanup event manual ter-evidence | Positif: tidak ada automation bug yang menghapus evidence; sesuai posture EM6/copy-forward saat ini. Negatif: beban operator permanen; retention deadlines dapat terlewat tanpa enforcement — artifact/copy hidup lebih lama dari policy (risiko data-protection); bergantung disiplin manusia. |
| **O-CLN2 — automated retention sweep dry-run default + owner/operator `--execute`** (pola backup retention existing) | Tool mengenumerasi candidates berdasarkan inventory/retention decision; dry-run review wajib; execute hanya dengan approval eksplisit; revalidation sebelum prune | Positif: retention policy benar-benar enforced; precedented pada backup retention (7 daily + 4 weekly + 12 monthly, floor 48 jam); audit trail konsisten. Negatif: memerlukan implementation baru dengan negative tests ketat (wrong object, wrong family, trust-anchor protection); bug sweep adalah destructive incident — blast radius besar bila salah; scope awal harus kecil dan terbukti sebelum diperluas. |

## 14. Owner routing canonical — owner-packet R4

**Routing canonical untuk keputusan XG-16/XG-17/XG-23 adalah entries pada `docs/reviews/owner-packet-r4-2026-12.md`.** Packet itu menyatakan eksplisit: "Worksheet ini menggantikan worksheet D1–D6 lama untuk migration. Jangan mengisi worksheet lama sebagai ratification R4." Konsekuensinya:

1. Worksheet legacy `docs/ops/owner-decision-worksheet-2026-12.md` (D1–D6) **bukan** ratification path untuk gate-gate ini; tidak ada entry baru yang perlu ditambahkan di sana.
2. Revisi awal contract ini pernah mengusulkan entries "D7/D7a/D8/D9/D9a" pada worksheet legacy — **usulan itu ditarik**. Label-label itu, bila masih muncul pada dokumen/thread lama, hanya boleh dibaca sebagai **historical alias non-canonical** untuk entries XG-16/XG-17/XG-23 pada owner-packet R4; ia bukan worksheet terpisah dan tidak boleh diisi sebagai ratification.
3. Kontrak ini tidak mengedit owner-packet R4 (di luar scope lane). R4 sudah memuat entries XG-16/XG-17/XG-23 lengkap dengan pilihan A/B/C, evidence required, isian owner, dan paraf. Peran contract ini adalah **decision-support reference**: detail sub-opsi dan consequence exact yang owner baca saat mengisi isian free-text R4.

### 14.1 Mapping contract section → canonical R4 entries

| Contract section | Canonical R4 entry | Isian owner exact pada R4 | Peran sub-opsi contract ini |
|---|---|---|---|
| 3 (root layout/drive/long-path/filesystem) | **XG-16** | pilihan `A/B/C`; `Approved roots exact: ____`; `Path ceiling owner: ____` | O16-A/O16-B/O16-C/O16-D adalah detail konfigurasi **di dalam** pilihan A R4 (approve exact roots + ceiling). Pilihan B R4 berarti kembali ke desain (amendment), pilihan C berarti storage tidak sah — keduanya di luar jangkauan sub-opsi contract ini |
| 4 (bentuk CAS store) | **XG-16** (detail implementation dalam evidence/catatan) | bagian dari approved roots/catatan/evidence refs | O-CAS1/2/3 — dengan catatan cost amendment exact section 4.2: memilih O-CAS1/2 untuk EM6 adalah amendment desain EM6, bukan pilihan storage bebas |
| 10 (retention/encryption/destruction) | **XG-17** | pilihan `A/B/C`; `Matrix/ringkasan policy owner: ____` | O17-A1/A2 memetakan langsung ke pilihan A/B R4 (satu global vs per-family); matrix dua sumbu section 10.2 adalah struktur exact yang harus diisi pada ringkasan policy; O17-B1/B2 encryption depth; destruction method mapping per media class |
| 5–9 (quorum/degraded/verification/restore window/drills) | **XG-23** | pilihan `A/B/C`; `restoreWindowMinutes owner: ____`; `verification interval owner: ____` | O23-A (independence/replica count), O23-W (write model — dengan semantik degraded-seal section 5.2a), O23-B (degraded policy), O23-C (interval/depth), O23-D (window classes), O23-E (drill cadence) adalah detail di dalam pilihan A R4; pilihan B R4 = amendment upstream; pilihan C = federation/bridge tidak GO |
| 11/13 (relocation/cleanup authority) | **XG-06** untuk scope EM6 chain-of-custody/cleanup; **XG-17** untuk scope copy/evidence destruction | isian XG-06 (`Retention workspace/archive/evidence owner`, `cleanup boleh terjadi`); isian XG-17 | O-REL-A/B dan O-CLN1/2 adalah decision-support detail. Contract ini tidak mengambil ownership XG-06 — ia hanya menyediakan opsi; ratifikasi tetap pada entry R4 masing-masing |

### 14.2 Aturan pengisian yang berlaku pada R4 entries

1. Angka numeric (`restoreWindowMinutes`, replication lag deadline, degraded time-box, retention MIN-R/MAX-R durations) hanya boleh diisi setelah measurement rehearsal production-copy ada. R4 tidak memuat kolom measurement ref per angka — evidence refs pada isian owner harus menunjuk measurement rehearsal; lane verification berikutnya wajib menolak angka tanpa ref itu (pola XG-07/XG-18).
2. Setiap keputusan dicatat dengan digest opsi dan masuk `ownerDecisionRefs[]` pada boundary manifest sebelum production signing, mengikuti pola OG-FB-01 evidence exact.
3. Rekomendasi desain pada R4 bersifat non-binding; consequence exact untuk tiap sub-opsi ada pada contract ini — owner tidak boleh diarahkan memilih tanpa membaca consequence column yang relevan.
4. Mekanik paraf/witness/decision-ref/tanggal mengikuti struktur R4 apa adanya; tidak ada private key/secret/path internal operator-facing pada isian.
5. Bila owner memilih opsi yang menyiratkan schema/versioning change (O-CAS1/2 untuk EM6, O-REL1 unified relocation format), ratification R4 **tidak cukup** — amendment lane upstream dengan versioning document + golden vectors wajib sebelum implementation, dan isian R4 harus mencatat dependency itu pada kolom catatan.

## 15. Gate traceability matrix

| Kontrak section | Gate register | Sumber authoritative asli | Apa yang ditutup di sini | Apa yang tetap open |
|---|---|---|---|---|
| 3 | XG-16 | copy-forward owner decision 3; copy-forward §14; governance §5; EM6 §4.1.1; runbook artifact-root rules | struktur opsi lengkap + consequence + evidence wajib | pilihan owner + preflight production actual |
| 4 | XG-16 (impl) | EM6 §4; federated §9/§11 | opsi bentuk CAS + catatan amendment cost | pilihan owner + measurement dedupe |
| 5 | XG-23 | federated §11.2/§11.6; OG-FB-07; backup runbook §7; governance §4.3.3 | opsi independence/quorum/write model + interaction USB gap | pilihan owner + replication implementation |
| 6 | XG-23 | federated §11.2 | opsi degraded exact | pilihan owner + escalation implementation |
| 7 | XG-23 | federated §11.4/§11.7 | opsi interval/depth + cost model | pilihan owner + measurement sweep |
| 8 | XG-23 | OG-FB-07 (`restoreWindowMinutes`); federated §11.5/§11.8 | measurement inputs + consequence per kelas window | angka owner + drill proof |
| 9 | XG-23 | OG-FB-07 drill artifact; backup runbook §8/§9 | drill scope matrix + cadence options | pilihan owner + drill execution |
| 10 | XG-17 | copy-forward owner decision 4/§15.3/§20.14; governance §6/§11 (termasuk §11.1 sebagai default **maksimum**); EM6 R3-02/G-R3-D; EM7+ §2.3/§5.3 | model dua sumbu MIN-R/MAX-R exact per class; dedupe global-vs-per-family; encryption depth options; destruction binding | semua angka MIN-R/MAX-R/pilihan owner |
| 11 | XG-06 (relocation/cleanup EM6); XG-17 (copy destruction) | EM6 R3-09/§4.1.1; governance §8 | unified vs per-family + approval model options | pilihan owner pada R4 entries masing-masing (+possible EM6 versioning lane) |
| 12 | XG-16/17/23 | copy-forward §13/§20.12 verbatim + complexity matrix; EM6 disk notes | formula §20.12 diadopsi strict + superset artifact-family terms | measurement rehearsal actual |
| 13 | XG-17/XG-06 | copy-forward §15.3; EM6 R3-02/R3-10; ADV-14/C-16 unresolved; backup retention precedent | cleanup evidence fields + sweep options + dependency marker exact | pilihan owner (+implementation bila sweep); amendment upstream untuk faithfulness/recovery |
| 1 | XG-16/17/23 (inventory dependency) | ADV-06 registry; EM7+ §2.3/§5.3; runbook frozen HEAD; reconciliation matrix §3 | family inventory lengkap + trust anchor per class + placeholder absent-pending-amendment | amendment upstream untuk rows absent/proposal |
| 14 | XG-16/17/23/06 | owner-packet R4 canonical entries | routing canonical + penarikan usulan D7-D9a + mapping decision-support | pengisian owner pada R4 |

## 16. Out of scope dan non-claims

1. Dokumen ini **bukan** keputusan owner. Tidak ada opsi yang dipilih; tidak ada angka owner-open yang diisi.
2. **Bukan implementation-ready claim.** Seluruh invariant dirangkum dari desain authoritative; belum ada implementation yang membuktikan storage contract ini executable. Implementation tetap frozen dan mengikuti sequencing rekonsiliasi §5.
3. **Bukan production GO** dan tidak menurunkan/menaikkan gate mana pun pada XG-01..XG-28.
4. Tidak merancang ulang backup encryption/key custody architecture; interaction dengan `docs/runbooks/backup-key-custody.md` dicatat sebagai consequence, bukan perubahan.
5. Tidak mengubah EM6/boundary/federated/copy-forward artifact schemas. Opsi yang menyiratkan perubahan schema (O-CAS1/2 untuk EM6, O-REL1) dinyatakan explicit memerlukan amendment/versioning lane tersendiri.
6. Tidak memutuskan owner gate lain (XG-06 workspace retention detail EM6, XG-18 freeze budget, XG-25 signing custody) walau berinteraksi; interaction dicatat, ownership tidak diambil.

## 17. Verifikasi lane docs-only

Verifikasi lane ini dicatat pada `docs/reviews/artifact-cas-retention-r1-2026-12.md` section verifikasi, termasuk output `npm run verify` exact. Karena lane docs-only, verify membuktikan baseline repo/test suite tetap hijau; ia bukan bukti implementation dan bukan production readiness evidence.
