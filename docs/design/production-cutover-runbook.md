# Production Cutover Runbook — Toko Pertama KasirSendiri

> **Status superseded untuk exact-money production migration:** dokumen ini design/cutover plan historis, bukan operator runbook current. `docs/ops/exact-money-production-migration-runbook.md` yang semula controlling kini juga `superseded / pending-r2-program` untuk execution monolitik karena scaling evidence membuktikan chain current tidak feasible pada produksi ±2,9 juta sales. Open-items register di sini jangan dibaca sebagai status current tanpa regenerasi arsitektur migration program-r2.

Status: **target runbook; belum executable untuk production sampai semua gate di §1 dan open-items di §6 tertutup dengan evidence**. Dokumen ini tidak mengaktifkan apa pun. Ia mengubah keputusan owner dan rencana yang sudah ada menjadi urutan operasional yang dapat dijalankan operator non-developer.

Audiens: operator toko/owner-operator. Operator tidak boleh mengedit database, menulis SQL, menyalin file database aktif, atau mengubah kode. Setiap langkah memiliki hasil biner: **PASS** dengan artifact evidence, atau **STOP**.

## 0. Aturan keselamatan yang tidak boleh dilanggar

1. Backup yang belum diverifikasi bukan backup; restore yang tidak teraudit bukan recovery (`docs/design/backup-restore-operational-readiness.md:659-661`).
2. Tidak ada production activation hanya karena keputusan owner ada. Activation memerlukan implementation evidence, drill evidence, dan maintenance window orchestrator (`docs/decisions/0019-backup-restore-owner-decisions-consolidated.md:24-28`).
3. Exact schema migration hanya dalam maintenance window eksplisit: POS writes, reminder scheduler/CLI, backup scheduler/copy jobs, restore operations, dan writer lain berhenti; satu writer process; rehearsal two-process wajib (`docs/decisions/0017-exact-money-migration-execution-owner-decisions.md:30-32`).
4. Tidak ada reverse SQL/downgrade terhadap immutable evidence. Setelah commit, rollback adalah restore backup pre-slice yang sudah diverifikasi plus continuity/replay procedure (`docs/design/exact-money-migration-execution-plan.md:181-189`; `docs/decisions/0017-exact-money-migration-execution-owner-decisions.md:34-36`).
5. Semua restore masuk continuity mode. Counter sales hanya boleh lanjut setelah smoke test dan continuity marker; admin sensitif diblokir; release hanya owner/owner-approved dan teraudit (`docs/decisions/0019-backup-restore-owner-decisions-consolidated.md:16`).
6. Production restore diblokir bila authenticity backup tidak terverifikasi; tampered manifest/hash harus ditolak dalam drill (`docs/decisions/0019-backup-restore-owner-decisions-consolidated.md:10`).
7. Operator wajib berhenti dan eskalasi bila salah satu stop condition exact-money terjadi, termasuk cleansing report belum direview, mapping policy aktif hilang, proses eksklusif tidak terbukti, checksum tidak reconcile, backup/restore drill gagal, atau parallel lane aktif (`docs/design/exact-money-migration-execution-plan.md:538-551`).

## 0.1 Evidence packet wajib

Sebelum window dibuat, owner menyiapkan folder evidence di luar database dan di luar PC kasir bila memungkinkan, misalnya USB/offsite owner-controlled:

```text
cutover-evidence/<store-id>/<YYYYMMDD-HHmm>/
  00-owner-go-no-go.txt
  01-preconditions-checklist.txt
  02-process-inventory-before.txt
  03-two-process-rehearsal.txt
  04-preslice-backup-verification.txt
  05-preslice-restore-drill.txt
  06-semantic-counts-before.txt
  07-migration-console-log.txt
  08-migration-report.txt
  09-semantic-counts-after.txt
  10-postslice-backup-verification.txt
  11-smoke-test.txt
  12-continuity-release-or-rollback.txt
  13-first-reconciliation-cycle.txt
  14-open-exceptions.txt
```

Setiap file minimal berisi: tanggal/jam, nama operator, owner approver, store/installation id, app version, schema version, action yang dilakukan, hasil PASS/FAIL, hash/id artifact terkait, dan alasan bila exception. Artifact implementation-generated boleh disalin ke folder ini, tetapi tidak boleh menggantikan owner sign-off.

## 1. Pre-conditions checklist per domain

Operator mencentang hanya bila artifact benar-benar ada dan dapat dibuka. “Sudah dibahas”, “harusnya sudah”, atau screenshot tanpa hash/id tidak dihitung.

### 1.1 Exact-money readiness

| Gate | Evidence artifact yang harus ada | PASS berarti | Sumber requirement |
|---|---|---|---|
| Owner decisions final | Salinan/ringkasan D1-D8 approved | D1 freeze wire names; D2 compatibility window; D3 idempotency; D4 mapping; D5 XG-6; D6 cleansing; D7 maintenance; D8 rollback | `docs/decisions/0017-exact-money-migration-execution-owner-decisions.md:6-36` |
| EM-0 rehearsal packet | fixture manifest, baseline semantic snapshot/hash, restore rehearsal result, orchestrator schema lock/no-parallel-lane note | fixture bersih bermigrasi/fail sesuai desain; restore drill pass; tidak ada lane runtime/schema paralel | `docs/design/exact-money-migration-execution-plan.md:191-204` |
| EM-1 exact foundation | exact-values test report, static guard report, typecheck/verify report | parser/canonical/hash/static guard lulus; endpoint belum berubah | `docs/design/exact-money-migration-execution-plan.md:206-217` |
| EM-2 API expansion P1/P2 | API contract test report berisi legacy-only, exact-only, both-agree, both-conflict, malformed/overscale | exact response additive, exact input route-by-route, conflict fail-closed | `docs/design/exact-money-migration-execution-plan.md:219-232`; phases di `docs/design/exact-money-migration-execution-plan.md:364-366` |
| EM-3 domain arithmetic | invariant harness + multiprocess/idempotency test report | keputusan bisnis tidak memakai epsilon/float; sale/payment/drawer/transfer/reversal exact | `docs/design/exact-money-migration-execution-plan.md:234-247` |
| EM-4 client cutover | client test report + browser QA evidence sale, drawer variance, fractional transfer, piutang, policy preview, approval rendering | client production mengirim exact fields dan tidak mengirim legacy mutation fields | `docs/design/exact-money-migration-execution-plan.md:249-262` |
| EM-5 rehearsal production-like | deterministic cleansing report, dirty fixture rejection report, repeated-run hash match, two-process rehearsal, pre/post restore drill evidence, owner go/no-go | conversion repeatable, actionable, fail-closed; restore ke app yang cocok pass | `docs/design/exact-money-migration-execution-plan.md:264-278` |
| Policy threshold mapping | export active policy rules + owner-certified mapping table per active rule: rule id, legacy text/interpretation, exact minor value, actor, evidence hash, approval ref | tidak ada active amount-based rule tanpa mapping; inactive unmapped tidak dapat aktif | `docs/decisions/0017-exact-money-migration-execution-owner-decisions.md:18-20`; detail artifact di `docs/design/exact-money-migration-execution-plan.md:312-325` |
| XG-6 customer-credit provenance | export artifact v13 customer-credit + owner certification record | digit preservation disertifikasi sebagai scale-2 sen setelah export review; representation INTEGER | `docs/decisions/0017-exact-money-migration-execution-owner-decisions.md:22-24` |
| REAL cleansing readiness | cleansing report keyed table/column/row id dengan scanned/converted/rejected counts dan hash | non-representable REAL default block; koreksi manual evidence-backed; rounding hanya exception sempit owner-approved | `docs/decisions/0017-exact-money-migration-execution-owner-decisions.md:26-28`; rules di `docs/design/exact-money-migration-execution-plan.md:429-449` |
| Idempotency boundary | drained-writes note + exact namespace/version activation plan | old numeric-shape records tidak hash-translated; cross-shape retry fail closed untuk reconciliation; cutover hanya saat writers stopped | `docs/decisions/0017-exact-money-migration-execution-owner-decisions.md:14-16`; `docs/design/exact-money-migration-execution-plan.md:392-394` |

Fase compatibility yang harus terlihat dalam evidence, bukan dianggap:

- P0 inventory/fixtures frozen; P1 exact response additive; P2 dual-accept/dual-response dengan conflict matrix; P3 exact client normal + usage evidence; P4 write cutoff; P5 read retirement (`docs/design/exact-money-migration-execution-plan.md:360-369`).
- Untuk go-live pertama, **P4/P5/EM-10 tidak dieksekusi dalam window yang sama**. Retire legacy field hanya setelah exact replacement production-like verified, tidak ada supported consumer, audit/export evidence preserved, static guards aktif, dan owner menyetujui timing setelah melihat usage evidence (`docs/design/exact-money-migration-execution-plan.md:388-390`).

### 1.2 Backup/restore substrate readiness

| Gate | Evidence artifact yang harus ada | PASS berarti | Sumber requirement |
|---|---|---|---|
| Durability posture | durability verification report pada Windows/runtime target: WAL readback, synchronous=FULL, checkpoint policy, busy retry, process-lock child-process test, shutdown closure, power-loss rehearsal | durability floor implemented dan terbukti | `docs/design/backup-restore-substrate-implementation-plan.md:31`; DoD `docs/design/backup-restore-substrate-implementation-plan.md:600-602` |
| Schema substrate | migration/schema test evidence untuk substrate tables, immutability/CHECK negative tests | schema additive, transactional, fail-closed; nomor lane-local bukan final sampai orchestrator lock | `docs/design/backup-restore-substrate-implementation-plan.md:416-496` |
| Capability matrix | matrix export/printout service actor dan permission names; denial tests | restore owner-level/approved, automation tidak anonim, remote restore impossible | `docs/design/backup-restore-substrate-implementation-plan.md:606-713`; keputusan `docs/decisions/0019-backup-restore-owner-decisions-consolidated.md:12` |
| Recovery-key custody | owner note bahwa minimal dua copy recovery key terpisah ada; public key fingerprint recorded; key tidak muncul di log/manifest/database | host encrypt-only; plaintext private key tidak ada di host | `docs/decisions/0019-backup-restore-owner-decisions-consolidated.md:13`; boundary `docs/design/backup-restore-substrate-implementation-plan.md:30` |
| Envelope encryption | tamper/wrong-key negative test report | random DEK per backup wrapped ke owner public key; decrypt hanya explicit owner key input | `docs/design/backup-restore-substrate-implementation-plan.md:717-852` |
| Protected manifest/catalog | sample manifest v2, Ed25519 signature verification evidence, catalog anchor path/status, tampered manifest/hash negative drill rejected | authenticity floor terbukti sebelum restore selection | `docs/design/backup-restore-substrate-implementation-plan.md:32`; DoD `docs/design/backup-restore-substrate-implementation-plan.md:856-1038` |
| Scheduler | scheduler config export + one-shot due tick evidence | default disabled sampai activation; interval 60 menit floor, dapat turun maksimal 15 menit hanya tested; tidak membuat plaintext backup | `docs/design/backup-restore-substrate-implementation-plan.md:33`; DoD `docs/design/backup-restore-substrate-implementation-plan.md:1132-1206` |
| Media/copy/retention | inventory disk internal + minimal dua USB rotation + satu copy offline/write-protected/versioned/offsite encrypted; copy hash/custody chain evidence | internal-only ditolak; copy automated mengikuti RPO; manual/offsite <=24h/close-of-business | `docs/decisions/0019-backup-restore-owner-decisions-consolidated.md:14-15`; copy DoD `docs/design/backup-restore-substrate-implementation-plan.md:1210-1327` |
| Staleness monitoring | screenshot/export alert states fresh/stale per tier | alert pada missed automated interval pertama atau daily copy lewat target+grace | `docs/decisions/0019-backup-restore-owner-decisions-consolidated.md:14` |
| Restore drill harness | drill report: authenticity checked before decrypt/open, integrity/foreign key/semantic checks, tamper negative cases rejected | drill black-box/non-production; production activation masih impossible | `docs/design/backup-restore-substrate-implementation-plan.md:1331-1404` |
| Continuity/security primitives | integration report for force re-login, enrollment/approval invalidation, throttle evidence preservation, device review, continuity route blocks, first trusted device ceremony | security-state floor implemented; continuity enforcement fail-closed | `docs/design/backup-restore-substrate-implementation-plan.md:34-35`; DoD `docs/design/backup-restore-substrate-implementation-plan.md:1408-1529` |
| End-to-end substrate integration | `npm run verify`, `node --test tests/backup-substrate-integration.test.ts`, `git diff --check` evidence plus no-secret-leak review | seluruh substrate interoperates; activation tetap butuh lane operasional terpisah | `docs/design/backup-restore-substrate-implementation-plan.md:1533-1586` |

Minimum production backup juga harus menjawab apa/when/how/where/who/leakage/restore visibility/security effect/degraded mode/installation identity/retention/durability/service actor/time trust (`docs/design/backup-restore-operational-readiness.md:94-112`). Bila salah satu tidak dapat ditunjukkan operator di UI/report, gate FAIL.

### 1.3 Attachment activation gates

Attachment bukti pembayaran hanya boleh masuk activation scope bila artifact evidence lengkap. Bila tidak lengkap, attachment harus tetap non-active/pilot-only dan tidak boleh diklaim covered by backup.

| Gate | Evidence artifact | PASS berarti | Sumber |
|---|---|---|---|
| ATT-G1/G2/G4 | owner decision tertulis storage root+ACL, file classes/max size, exact role matrix | implementation activation dan role seeding legal | `docs/design/payment-attachment-evidence-spec.md:686-694` |
| ATT-G3/G7 | owner decision enforcement/quota | production activation sah; quota fail-closed, no silent eviction | `docs/design/payment-attachment-evidence-spec.md:692-697` |
| ATT-G8/final G13 | owner decision backup artifact scope + manifest v2 attachment section + copy/custody evidence + drill cadence | database + blob manifest + object bytes/content-addressed equivalent masuk backup sebelum production evidence activation | `docs/design/payment-attachment-evidence-spec.md:600-610`; `docs/design/payment-attachment-evidence-spec.md:697` |
| Restore coverage | drill report full-scan/default: semua active/tombstoned rows punya metadata, blobs ada, hash+size match, missing/corrupt masuk exception report | attachment restore bukan klaim; tamper/missing blob gagal drill | `docs/design/payment-attachment-evidence-spec.md:610`; `docs/design/payment-attachment-evidence-spec.md:678-684` |
| Activation evidence package | `npm run verify`, screenshot upload/review, security review, docs parity statement evidence-of-claim | acceptance criteria attachment implementation slice terpenuhi | `docs/design/payment-attachment-evidence-spec.md:716-726` |

BR-G13A/ATT-G8 owner decision juga mensyaratkan manifest explicit version bump berisi installation id, store format version, non-secret root fingerprint/store identity, blob count/total bytes, per-blob hash/size/state atau hash-of-index, created-at, copy/custody, encryption/authenticity/provenance posture; missing/corrupt attachment setelah restore adalah integrity exception, bukan lisensi fabrikasi evidence (`docs/decisions/0019-backup-restore-owner-decisions-consolidated.md:18`).

### 1.4 Deployment/device readiness

| Gate | Evidence artifact | PASS berarti | Sumber |
|---|---|---|---|
| Topology process | process inventory sebelum window membedakan Electron main, backend child, renderer/UI, scheduler/copy service, reminder CLI/service | operator tahu proses mana writer dan mana non-writer; backend POS tetap service HTTP+SQLite di bawah supervisor Electron | `docs/design/deployment-arsitektur.md:61-83` |
| Installer rollback | installer versi target + minimal satu versi sebelumnya, version manifest, hash/signature verification evidence | rollback binary lama + snapshot pre-upgrade tersedia | `docs/design/deployment-arsitektur.md:99-114`; retention decision point `docs/design/deployment-arsitektur.md:122-127` |
| Update hygiene | tidak ada sale draft; sesi laci tutup atau mode “setelah tutup laci”; backup pre-update verified | update tidak dimulai saat operasional terbuka | `docs/design/deployment-arsitektur.md:99-106` |
| Backup operator visibility | status backup besar/jelas: success/failure/copy lag/unverified/storage hampir penuh | kasir/owner dapat melihat kegagalan tanpa copy file manual | `docs/design/deployment-arsitektur.md:135-164` |

## 2. Maintenance window procedure

### 2.1 Sebelum window — T-7 sampai T-1 hari

1. Owner memilih window saat toko tutup dan menandatangani `00-owner-go-no-go.txt` dengan scope slice: EM-6/7/8/9 saja, bukan EM-10.
2. Operator memastikan seluruh checklist §1 PASS. Satu FAIL berarti window dibatalkan.
3. Operator menyimpan installer target dan installer versi sebelumnya beserta hash/signature/version manifest.
4. Operator memastikan media backup rotation dan offline/offsite copy aktual ada, bukan hanya terkonfigurasi.
5. Operator menjalankan rehearsal two-process startup/writer pada copy production-like dan menyimpan `03-two-process-rehearsal.txt`. Rehearsal wajib karena `BEGIN IMMEDIATE` tidak cukup sebagai bukti operasional (`docs/design/exact-money-migration-execution-plan.md:183-185`).
6. Operator menjalankan restore-file drill backup pre-slice ke matching pre-slice app version dan menyimpan `05-preslice-restore-drill.txt`; D8 menjadikan ini precondition rollback (`docs/decisions/0017-exact-money-migration-execution-owner-decisions.md:34-36`).

### 2.2 H-H window — urutan operator

1. **Freeze operasional.** Umumkan window; pastikan tidak ada sale draft dan laci/operasional harian ditutup sesuai prosedur update (`docs/design/deployment-arsitektur.md:99-106`).
2. **Stop writers.** Hentikan dalam urutan berikut dan catat PID/nama proses/status di `02-process-inventory-before.txt`:
   - POS UI/client traffic dan backend POS writer;
   - reminder scheduler/CLI;
   - backup scheduler/copy jobs;
   - restore operations;
   - writer/maintenance job lain.
   Daftar ini persis posture exact-money (`docs/design/exact-money-migration-execution-plan.md:181-184`).
3. **Buktikan tidak ada writer.** Buka process inventory kedua setelah 2 menit idle. Bila masih ada writer, STOP.
4. **Amankan draft/transaksi.** Ikuti pipeline deployment; jangan copy `.db`/sidecar mentah sebagai backup (`docs/design/backup-restore-operational-readiness.md:572-579`; `docs/design/deployment-arsitektur.md:135-138`).
5. **Buat pre-slice backup.** Harus SQLite-aware snapshot/protected backup, bukan copy file aktif. Catat backup id, schema version, app version, hash, actor/device, dan semantic counts di luar database (`docs/design/exact-money-migration-execution-plan.md:181`).
6. **Verifikasi pre-slice backup.** Pada copy/scratch read-only: authenticity/provenance, `PRAGMA integrity_check`, `PRAGMA foreign_key_check`, smoke query tabel kritis, count/hash bisnis, invariant semantik, hash manifest. Ini minimum verification backup (`docs/design/backup-restore-operational-readiness.md:96-102`).
7. **Copy/custody.** Replikasi encrypted package ke media kedua sesuai custody evidence; jangan plaintext USB/offsite (`docs/design/backup-restore-substrate-implementation-plan.md:27-33`).
8. **Semantic count export.** Simpan `06-semantic-counts-before.txt` berisi row counts dan checksums: movements, sale documents, payment allocations, sessions, receivable references, reminder/outbox, policy/pending approvals, customer-credit evaluation, attachment counts bila aktif.
9. **Owner go/no-go akhir.** Owner memeriksa artifact 01-06. Tanpa tanda tangan/approval eksplisit, STOP.
10. **Jalankan migration resmi satu writer.** Hanya process migration yang boleh menulis. Simpan console/log lengkap di `07-migration-console-log.txt`.
11. **Jangan sentuh database selama migration.** Bila tampak hang, operator tidak kill sembarangan; eskalasi teknis/owner sesuai contact tree.
12. **Setelah commit/success signal.** Jalankan verification lengkap sebelum service dibuka: migration report, FK check, counts, semantic checksums, sale/payment formulas, immutable triggers, reversal invariant, customer-credit/policy evidence, bigint/API smoke (`docs/design/exact-money-migration-execution-plan.md:292-310`; `docs/design/exact-money-migration-execution-plan.md:323-341`).
13. **Buat post-slice backup** dan simpan verification di `10-postslice-backup-verification.txt`.
14. **Start dalam posture terbatas.** Bila continuity/quarantine/start-control production belum diimplementasikan, service tidak boleh dibuka ke client/overlay traffic. Ini dependency nyata, bukan detail teknis (`docs/design/backup-restore-operational-readiness.md:581-596`).
15. **Smoke test non-produksi/operator lokal** tanpa transaksi produksi; simpan `11-smoke-test.txt`.
16. **Owner release.** Baru setelah owner menyetujui evidence, client POS dibuka. Continuity marker tetap aktif sampai replay/reconciliation posture selesai sesuai decision BR-G8.

## 3. Cutover sequencing dan dependency reasoning

Urutan berikut adalah urutan wajib. Jangan menukar hanya karena satu pekerjaan “sudah siap”.

| Urutan | Aktivasi | Mengapa harus lebih dulu / sesudah |
|---:|---|---|
| 1 | Owner decisions + serial lane freeze | Exact runtime/schema serial; orchestrator harus memastikan tidak ada parallel runtime/schema lane (`docs/decisions/0017-exact-money-migration-execution-owner-decisions.md:38-43`). |
| 2 | Durability posture: WAL + synchronous=FULL, checkpoint, busy retry, process lock, shutdown contract | Backup/restore dan migration tidak aman di atas durability yang belum terbukti; power-loss/process-lock adalah floor substrate (`docs/design/backup-restore-substrate-implementation-plan.md:31`). |
| 3 | Capability/service actor matrix | Scheduler/copy/restore tidak boleh anonim; audit attribution dan least privilege harus ada sebelum automation berjalan (`docs/decisions/0019-backup-restore-owner-decisions-consolidated.md:12`). |
| 4 | Recovery key + envelope encryption | Backup production harus encrypted/protected; host tidak boleh perlu plaintext owner private key (`docs/decisions/0019-backup-restore-owner-decisions-consolidated.md:13`). |
| 5 | Protected manifest/signing/catalog authenticity | Restore selection blocked tanpa authenticity; hash plaintext saja tidak cukup untuk malicious-restore (`docs/design/backup-restore-operational-readiness.md:528-540`). |
| 6 | Scheduler + copy orchestration + staleness monitoring | Hanya setelah encryption/signing/catalog ada; scheduler gagal closed bila prerequisite hilang, dan tidak boleh membuat plaintext backup (`docs/design/backup-restore-substrate-implementation-plan.md:1204-1206`). |
| 7 | Protected restore drill + continuity/security primitives | Rollback exact migration bergantung pada restore yang benar-benar teruji dan continuity posture yang dapat ditegakkan (`docs/decisions/0017-exact-money-migration-execution-owner-decisions.md:34-36`). |
| 8 | Exact foundation/API/client slices EM-1..EM-4 | Client exact harus lebih dulu supaya compatibility window evidence-based; write cutoff tidak boleh mendahului observasi pemakaian (`docs/decisions/0017-exact-money-migration-execution-owner-decisions.md:10-12`). |
| 9 | EM-5 rehearsal production-like + owner go/no-go | Tidak ada production mutation sebelum cleansing report deterministic, dirty fixture fail-closed, restore drills pass (`docs/design/exact-money-migration-execution-plan.md:264-278`). |
| 10 | EM-6 additive exact schema/backfill | Harus atomic, reversible by transaction pre-commit, dan tidak mengubah authority runtime dulu (`docs/design/exact-money-migration-execution-plan.md:280-294`). |
| 11 | EM-7 immutable evidence rebuild | Hanya setelah staging/backfill EM-6 valid; harus mempertahankan ids/reversal/device/idempotency/actor evidence dan checksum semantic (`docs/design/exact-money-migration-execution-plan.md:296-310`). |
| 12 | EM-8 policy/customer-credit exact conversion | Hanya setelah owner-certified mapping/provenance ada; unmapped active rules fail closed (`docs/design/exact-money-migration-execution-plan.md:312-325`). |
| 13 | EM-9 exact storage authority/integration cutover | Hanya setelah EM-6..8 verified. Sesudah ini exact columns/views satu-satunya business authority; legacy response hanya derived projection selama window (`docs/design/exact-money-migration-execution-plan.md:327-341`). |
| 14 | First operational reconciliation cycle | Evidence ini menjadi dasar owner untuk write cutoff sesuai D2; jangan langsung retire compatibility (`docs/decisions/0017-exact-money-migration-execution-owner-decisions.md:10-12`). |
| 15 | P4 write cutoff kemudian P5 read retirement/EM-10 | Terpisah dari go-live pertama; hanya setelah usage evidence dan owner approval (`docs/design/exact-money-migration-execution-plan.md:388-390`). |
| 16 | Attachment production activation | Paling akhir dan hanya setelah attachment bytes+manifest masuk backup coverage serta restore drill membuktikan referensi/hash; bila tidak, pilot-only (`docs/design/payment-attachment-evidence-spec.md:604-610`). |

## 4. Rollback decision tree

Prinsip: kegagalan sebelum commit mengandalkan transaction rollback; kegagalan setelah commit menggunakan restore backup pre-slice plus continuity, bukan reverse SQL (`docs/design/exact-money-migration-execution-plan.md:181-189`).

| Titik failure | Keputusan segera | Restore path exact | Evidence preservation |
|---|---|---|---|
| Precondition FAIL sebelum freeze | Batalkan window; tidak ada perubahan | Tidak ada restore; jangan start | Simpan checklist FAIL di `14-open-exceptions.txt` |
| Writer masih aktif / two-process proof gagal | STOP sebelum backup final | Tidak ada migration; jangan paksa kill bila risiko data | Process list before/after, screenshot/log, owner escalation note |
| Pre-slice backup verification/authenticity FAIL | STOP; jangan migration | Pilih backup lain hanya bila authenticity/provenance valid dan owner approve; bila tidak ada, window batal | Manifest/hash/catalog failure evidence off-host; tamper evidence tidak ditimpa |
| Restore drill pre-slice FAIL | STOP | Perbaiki substrate/drill di lane implementation; window batal | Drill logs, backup id/hash, operator/owner sign-off |
| Migration crash/error sebelum commit | Transaction rollback otomatis; verifikasi schema/data masih pre-slice | Bila yakin rollback bersih dan verification pass, boleh batalkan window tanpa restore file; bila ragu, restore pre-slice backup | Console log, migration report partial, FK/count verification, crash/time evidence |
| Migration commit tetapi verification FAIL | Jangan buka service/traffic | Restore verified pre-slice backup menggunakan restore production procedure; masuk continuity mode | Post-migration database dipindahkan sebagai forensic artifact, tidak dihapus; semantic after/before exports |
| Post-slice backup gagal | Jangan buka service | Restore pre-slice backup atau tahan state dalam quarantine sampai owner memutuskan; default aman restore pre-slice | Failure media/storage evidence; post-slice state preserved read-only |
| Smoke test gagal | Jangan release traffic | Restore pre-slice backup; continuity mode | Smoke log, app/schema version, hash backup |
| Kesalahan ditemukan setelah traffic produksi dibuka | Tutup traffic segera; jangan edit rows | Restore pre-slice backup hanya setelah forensic/pre-restore evidence package dan owner decision; transaksi pasca-backup masuk replay/reconciliation, tidak ditulis seolah histori lama | Audit tail, receipts/manual forms, posting/idempotency evidence, restore incarnation, replay queue (`docs/design/backup-restore-operational-readiness.md:488-499`) |
| Restore sendiri gagal/ authenticity gagal | Full freeze; jangan pakai candidate | Candidate lain hanya setelah authenticity/integrity pass; owner-written exception hanya incident-specific/time-boxed sesuai G18 | Chain-of-custody manifest/catalog, tamper negative evidence, exception tertulis bila ada (`docs/design/backup-restore-operational-readiness.md:528-540`) |
| Original device/copy kembali online setelah replacement aktif | Jangan buka original sebagai system of record | Original hanya forensic read-only/donor evidence; tidak ada merge database otomatis | Isolation/decommission evidence, split-brain exception bila status tidak pasti (`docs/design/backup-restore-operational-readiness.md:475-486`) |

Restore produksi bila benar-benar diperlukan mengikuti prosedur 14 langkah readiness: freeze/quarantine, stop backend, identifikasi backup+authenticity+version, forensic copy file-set termasuk sidecar, pre-restore snapshot/audit tail, precheck scratch, verify candidate, owner approve continuity/replay, pindahkan file-set lama, activate single checkpointed database, start non-mutating/no-seed mode, security reconciliation+continuity, smoke test, lalu reconcile manual/external transactions sebelum owner sign-off (`docs/design/backup-restore-operational-readiness.md:581-598`).

## 5. Post-cutover operations

### 5.1 First operational reconciliation cycle

Jalankan cycle pertama setelah toko beroperasi normal minimal satu siklus tutup laci/end-of-day. Ini adalah exit evidence awal D2 sebelum write cutoff: exact client ships first, one full operational reconciliation cycle observed, then write cutoff (`docs/decisions/0017-exact-money-migration-execution-owner-decisions.md:10-12`).

Isi `13-first-reconciliation-cycle.txt`:

1. total penjualan per hari/channel menurut UI, API exact, dan accounting invariant;
2. tender/financing/change formula per sale sample;
3. drawer expected/counted/difference exact;
4. stock movement fractional quantity/reversal sample;
5. receivable/reminder/open-item totals exact across projection/API/UI/durable evidence;
6. policy threshold/approval boundary sample satu sen bawah/atas;
7. posting/idempotency retry/reconciliation exception count;
8. legacy-field usage report per client/scheduler/CLI;
9. semua exception, owner decision, dan tanggal review berikutnya.

Migration/cleansing tidak complete sampai seluruh exit criteria terpenuhi: setiap row punya outcome, zero unreviewed unconvertible, tidak ada runtime legacy authority, tidak ada path baru legacy REAL, counts/checksums reconcile, journal balance tanpa plug rows, reminder/open-item/outbox agree exact, backup/restore drill pre/post pass, static guards pass, owner menerima final report (`docs/design/exact-money-migration-execution-plan.md:458-471`).

### 5.2 Staleness monitoring harian

Operator memeriksa status backup setiap hari: sukses/gagal/belum diverifikasi/media tidak tersedia/storage hampir penuh/authenticity gagal/copy lag melewati tier RPO (`docs/design/backup-restore-operational-readiness.md:548-554`). Kegagalan berulang menjadi incident; tidak ada copy manual `.db`/sidecar sebagai pengganti backup resmi.

### 5.3 Drill cadence

Cadence minimum awal mengikuti readiness: verification backup harian; restore-file drill mingguan ke file sementara bila fitur tersedia; guided restore non-produksi bulanan awal lalu quarterly setelah stabil, dengan evidence backup id/hash, authenticity/provenance, start/end, integrity result, sampel count bisnis, operator, masalah, owner decision, tanggal drill berikutnya, dan sign-off (`docs/design/backup-restore-operational-readiness.md:449-453`). Negative case tampered manifest/hash wajib bagian drill berkala (`docs/design/backup-restore-operational-readiness.md:564-570`).

### 5.4 Kapan compatibility boleh dimatikan

1. Kumpulkan usage evidence P3: field/consumer legacy yang masih dipakai.
2. Owner melihat first reconciliation cycle dan usage evidence.
3. Baru jadwalkan P4 write cutoff dalam maintenance window terpisah.
4. Setelah tidak ada supported consumer, audit/export evidence preserved, static guards aktif, dan owner approval, jadwalkan P5/EM-10 (`docs/design/exact-money-migration-execution-plan.md:388-390`).
5. EM-10 membawa backup fresh pre-cleanup, exact-only contract tests, restore drill, browser/runtime verification, dan final owner handoff (`docs/design/exact-money-migration-execution-plan.md:343-356`).

## 6. Open-items register sebelum runbook executable

Runbook ini sengaja menolak eksekusi production sampai item berikut punya implementasi + evidence. Ini bukan daftar pekerjaan developer lengkap; ini register blocker operator-facing.

| ID | Open item yang harus selesai | Blocker saat ini / evidence yang harus muncul |
|---|---|---|
| OI-1 | Backup substrate Tasks 1-11 implemented end-to-end | Plan sendiri menyatakan final status yang benar hanya “substrate implemented and rehearsed”; production activation masih memerlukan operational activation lane, owner-controlled maintenance window, runbooks, start-control/quarantine, media procurement, dan drill evidence (`docs/design/backup-restore-substrate-implementation-plan.md:1584`). Evidence wajib: integration test green + artifact per §1.2. |
| OI-2 | Durability/process-lock/power-loss proven on pinned Windows runtime | Gate-stop melarang klaim durability bila child-process lock atau power-loss rehearsal flaky (`docs/design/backup-restore-substrate-implementation-plan.md:600-602`). |
| OI-3 | Protected backup package, catalog authenticity, key custody operational | Plaintext portable copy forbidden; unattended signing-key custody adalah dependency activation operasional, bukan plaintext file default (`docs/design/backup-restore-substrate-implementation-plan.md:29-42`). |
| OI-4 | Scheduler/copy/retention/staleness operator surface | Gap readiness mencakup scheduler/copy orchestration, retention, status visibility, drill scheduling/evidence (`docs/design/backup-restore-operational-readiness.md:618-632`). |
| OI-5 | Non-mutating/no-seed maintenance/quarantine/start-control | Restore readiness menyatakan blocking traffic saja tidak cukup karena startup normal dapat migration/seed/top-up; mode ini dependency implementasi, bukan prosedur existing (`docs/design/backup-restore-operational-readiness.md:581-596`; gap `docs/design/backup-restore-operational-readiness.md:624`). |
| OI-6 | Production restore activation/decommission implementation | Activation release tetap unimplemented/fail-closed dalam substrate (`docs/design/backup-restore-substrate-implementation-plan.md:34`); production restore berpermission, pre/post marker, incarnation, activation/decommission, rollback artifact preservation masih gap (`docs/design/backup-restore-operational-readiness.md:625`). |
| OI-7 | Replay/anti-double-counting implementation | Diperlukan rollback `posting_requests`, original reference, restore-incarnation correlation, collision-free external reference, split-brain reconciliation, retry suppression (`docs/design/backup-restore-operational-readiness.md:626`). |
| OI-8 | Security-state reconciliation operational flow | Force re-login, device/enrollment/approval/throttle posture harus tersedia dan terbukti (`docs/design/backup-restore-operational-readiness.md:627`); continuity release evidence dan first trusted device procedure juga harus operational. |
| OI-9 | Exact-money EM-1..EM-5 implementation evidence lengkap | Runbook memerlukan test/verification artifacts per §1.1, termasuk static guard, contract matrix, invariant harness, browser QA, production-like rehearsal, cleansing report deterministic, two-process rehearsal, restore drills. Test matrix exact ada di `docs/design/exact-money-migration-execution-plan.md:505-522`. |
| OI-10 | Exact-money EM-6..EM-9 production implementation | Additive schema, immutable rebuild, policy/customer-credit conversion, exact authority cutover belum boleh diklaim sebelum verification/exit per slice masing-masing (`docs/design/exact-money-migration-execution-plan.md:280-341`). |
| OI-11 | Operator procedure untuk one-writer maintenance yang aman bagi non-developer | Requirement D7 final, tetapi operator memerlukan start/stop controls atau scripts resmi yang tidak menuntut edit manual; two-process rehearsal wajib sebelum production (`docs/decisions/0017-exact-money-migration-execution-owner-decisions.md:30-32`). |
| OI-12 | Attachment implementation + ATT-G8/final G13 backup bytes integration | External bytes tidak tercakup SQLite-only backup; production activation hard-blocked sampai backup scope implemented dan drill pass (`docs/design/payment-attachment-evidence-spec.md:600-610`; `docs/design/payment-attachment-evidence-spec.md:697`). |
| OI-13 | Artifact inventory/custodian + first trusted device procedure operational | Readiness menempatkan artifact inventory/custodian, encryption/authenticity key architecture, first trusted device re-enrollment, continuity-scoped lane, release implementation, forensic preservation sebagai gap (`docs/design/backup-restore-operational-readiness.md:632`). |
| OI-14 | Installer/version rollback packet | Strict same-version adalah default drill awal; restore dibatalkan/deferred bila binary kompatibel tidak tersedia kecuali owner exception (`docs/design/backup-restore-operational-readiness.md:514-525`). Operator perlu packet installer target+previous dengan hash/signature. |
| OI-15 | Migration/continuity operator UI copy | Operator non-developer memerlukan status yang jelas untuk backup/copy lag/restore/continuity; UI harus membedakan backup belum pernah berhasil, gagal, lag USB/offsite, belum diverifikasi, storage hampir penuh (`docs/design/deployment-arsitektur.md:154-164`). |

## 7. Operator quick card — bila ragu

- **Belum ada artifact? STOP.**
- **Hash/authenticity gagal? STOP.**
- **Writer masih hidup? STOP.**
- **Cleansing/checksum mismatch? STOP.**
- **Restore drill belum pass? STOP.**
- **Diminta copy database aktif atau edit SQL? STOP dan eskalasi.**
- **Setelah restore/migration, jangan buka traffic sebelum smoke test + continuity/security reconciliation + owner release.**
