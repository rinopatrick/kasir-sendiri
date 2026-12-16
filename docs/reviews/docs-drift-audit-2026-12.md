# Audit drift dokumentasi-vs-kode — 2026-12

**Lane:** `audit/docs-drift-r2`  
**Base audit:** `origin/main` = `c702b638a5f1db1597d1753dad69669f5ff50b59`  
**Tanggal audit:** 2026-12-13  
**Sifat lane:** read-only terhadap kode produksi; satu-satunya deliverable repo adalah dokumen ini.

## 1. Ringkasan eksekutif

Verdict keseluruhan: **dokumentasi operasional belum aman dijadikan satu sumber kebenaran tanpa triase**. Dokumen developer-facing dasar (`README`, CI, `AGENTS.md`) dan runbook identity recovery masih akurat. Namun ada drift material pada dokumen high-stakes:

1. **Exact-money production migration runbook secara prosedural sebagian besar akurat, tetapi gate status “GO bersyarat” tidak konsisten dengan adversarial round 12 terbaru yang masih `NO-GO`; selain itu implementation surface HEAD sekarang sudah berubah dari target `96a9c52`, sehingga validity rule runbook sendiri tidak lagi pass.** Ini adalah STALE-major karena target validity dan gate production adalah bagian paling penting dokumen.
2. **Dokumen backup/restore readiness masih mendeskripsikan baseline lama** — tidak ada backup implementation, tidak ada accounting/piutang, runtime memakai fallback `artifacts/`, dan owner gates masih terbuka. Semua klaim itu sudah tidak benar pada HEAD.
3. **Runbook backup key custody akurat untuk invariant recovery-key registration, tetapi tidak executable end-to-end untuk rotation/loss/compromise dan belum mendokumentasikan signing-key custody produksi yang sekarang ada.**
4. **Conveyor/resume documents adalah snapshot operasional lama** dan berbahaya bila dibaca sebagai status current.
5. **Adversarial rounds 10–11 adalah evidence historis berharga, tetapi bukan current gate verdict.** Keduanya harus diarsipkan/diberi status superseded, bukan direwrite.

Tidak ditemukan drift pada command verifikasi utama: `npm run verify` ada dan pada lane audit ini exit 0 dengan **1596 pass / 0 fail**.

## 2. Metode dan batasan

Audit memakai verifikasi berbasis HEAD, bukan asumsi umur dokumen:

- membaca klaim faktual dokumen;
- membandingkan dengan `src/`, `scripts/`, `tests/`, `package.json`, `.github/workflows/ci.yml`;
- menjalankan probe command/CLI yang aman dan non-mutating;
- memakai ordering git sesuai praktik documentation-drift; dokumen yang lebih tua dari implementation change tidak otomatis stale, tetapi menjadi sinyal untuk verifikasi manual;
- membedakan **keputusan owner/ADR** (rekaman keputusan) dari **runbook operasional** (prosedur executable) dan **adversarial review** (evidence point-in-time).

Bukti baseline yang relevan:

- HEAD audit setelah sinkronisasi ulang adalah `c702b638a5f1db1597d1753dad69669f5ff50b59`. `origin/main` sempat maju selama audit; audit ini memakai HEAD baru tersebut, bukan baseline awal `dea8ba1`.
- Implementation commit target runbook adalah `96a9c52659ac601c7cf00072afbd746a2b49b2c5`.
- Diff implementation surface dari `96a9c52` ke HEAD untuk `src/`, `scripts/`, `package.json`, dan `package-lock.json` **tidak lagi kosong**: `scripts/exact-money-static-baseline.json`, `scripts/recover-owner.ts`, `src/client/format.ts`, `src/fraud/policy.ts`, `src/lib/exact-values.ts`, dan `src/server/refund-routes.ts` berubah. Validity rule runbook exact-money karena itu tidak lagi pass pada HEAD.
- `SCHEMA_VERSION` runtime baseline adalah 23 di `src/db/schema.ts`; exact lane memakai lane-local versions 901/902/903/904/905 sesuai implementation.
- `npm run verify` di lane audit ini exit 0; output test runner: `tests 1596`, `pass 1596`, `fail 0`.
- `node scripts/check-exact-money-static.ts` exit 0 dengan output current: 230 files scanned, 35 baselined legacy debt entries.
- Probe `--help` yang aman cocok dengan runbook untuk operator CLI, production migration CLI, drill runner, dan usage backup CLI sebagaimana didokumentasikan.

Batasan: audit ini tidak mengeksekusi migration production-like, tidak membuat backup production, tidak mengubah database, dan tidak membuktikan/menolak positive chain end-to-end baru. Audit ini menilai kesesuaian dokumen terhadap kode HEAD dan evidence review yang sudah ada.

## 3. Definisi klasifikasi

| Klasifikasi | Arti dalam audit ini |
|---|---|
| **ACCURATE** | Klaim operasional/faktual material cocok dengan HEAD; bila dokumen historical, framing historical tidak menyesatkan. |
| **STALE-minor** | Sebagian besar isi masih benar, tetapi metadata/status/count/base/commit atau detail non-blocking sudah berubah. |
| **STALE-major** | Gate status, readiness, open/closed blocker, schema/command/procedure, atau executable path material sudah berubah sehingga operator dapat mengambil keputusan salah. |
| **WRONG** | Klaim pusat dokumen salah pada HEAD atau instruksi utama akan mengeksekusi hal yang salah. Tidak ada dokumen yang diberi label ini tanpa bukti langsung. |

Catatan penting: label diberikan untuk **kegunaan dokumen sebagai referensi operasional current**, bukan penilaian apakah dokumen historically accurate pada tanggal penulisannya.

## 4. Tabel klasifikasi per dokumen

### 4.1 Agent, developer, dan CI instructions

| Dokumen | Klasifikasi | Evidence HEAD | Tindakan |
|---|---|---|---|
| `AGENTS.md` | **ACCURATE** | `npm run verify` ada dan pass. Lifecycle/review/ownership adalah instruksi proses, bukan klaim implementasi. Skill availability bersifat harness-dependent; dokumen sendiri sudah mewajibkan pelaporan bila skill tidak dapat dipanggil. | Pertahankan. Bila harness project berubah permanen, update lifecycle mapping di change terpisah. |
| `README.md` | **ACCURATE** | Node `>=26 <27` cocok dengan `package.json` dan `src/runtime/environment.ts`; `npm run verify` pass; runtime data root tidak lagi silent fallback ke `<repo>/artifacts` dalam production/dev; browser QA script ada dan sengaja di luar verify. | Pertahankan. Opsional: sebut `npm ci` untuk clone/CI, tetapi `npm install` tidak salah untuk setup lokal. |
| `.github/workflows/ci.yml` | **ACCURATE** | CI Ubuntu+Windows memakai Node 26, `npm ci`, `npm run verify`, dan `npm audit --audit-level=high`, konsisten dengan package engine dan script. | Pertahankan. |
| `scripts/scale/README.md` | **ACCURATE** | Klaim bahwa `npm test` hanya `tests/*.test.ts` dan scale suite perlu `node --test tests/scale/` cocok dengan `package.json`. | Pertahankan. |

| `docs/ci.md` | **ACCURATE** | Dokumen CI baru di HEAD. Klaim workflow cocok dengan `.github/workflows/ci.yml`: trigger push/PR main, matrix Ubuntu+Windows, Node 26, `npm ci`, typecheck, `npm test` via node runner, verify, audit, timeout. Panduan diagnosis (`✖` lines, ringkasan pass/fail bukan diagnosis) sesuai format output node:test yang teramati pada verify lane ini. | Pertahankan. Tambahkan catatan count test bila ingin baseline numerik, tetapi generated, bukan hardcoded. |
| `docs/design/exact-money-static-debt-burn-down.md` | **ACCURATE** | Klaim konsisten dengan output aktual `node scripts/check-exact-money-static.ts`: 230 files scanned, 35 baselined legacy debt entries. Penjelasan scope type-safety slice dan alasan target 50% tidak tercapai bersifat evidence-backed, bukan aspirasional. | Pertahankan; regenerate count bila baseline berubah lagi. |

### 4.2 Exact-money operational documentation

| Dokumen | Klasifikasi | Evidence HEAD | Tindakan |
|---|---|---|---|
| `docs/ops/exact-money-production-migration-runbook.md` | **STALE-major** | Banyak klaim teknis akurat: implementation target `96a9c52` **tidak lagi valid pada HEAD** karena implementation-surface diff tidak kosong; schema matrix 23/901/902/903/904/905 dan command usage masih cocok, tetapi static-guard output sekarang 35 baselined entries, bukan 41 seperti runbook. Tetapi heading gate adalah “GO bersyarat”, sedangkan adversarial round 12 pada implementation surface yang sama masih `NO-GO`. Round 12 menunjukkan audit-trigger/schema/payload-hash tidak diverifikasi pada migration path, replay artifact di clone byte-identical berhasil, dan positive chain end-to-end belum terbukti pada anchor HEAD. File implementation memang berubah sejak round 12, tetapi diff tidak menyentuh `src/db`/exact migration trust-anchor path; finding code-level round 12 karena itu masih applicable sambil menunggu round 13. | **Regenerate sebelum dipakai sebagai production gate.** Minimal ubah status menjadi NO-GO/conditional pending evidence, atau lampirkan owner accepted-risk eksplisit plus bukti penutup round 12. Jangan hanya menambal tanggal. |
| `docs/design/exact-money-migration-execution-plan.md` | **STALE-major** | Baseline plan masih schema v14 dan pre-owner-decision, sementara runtime baseline HEAD v23 dan implementation exact slices sudah ada. Beberapa design invariant masih berguna, tetapi open gates dan execution state tidak current. | Arsipkan sebagai historical design/plan; jangan jadikan runbook current. Pertahankan referensi dari dokumen lain hanya sebagai rationale historis. |
| `docs/design/exact-money-migration-plan.md` | **STALE-major** | Dokumen lebih tua lagi; baseline commit/schema dan state owner decisions sudah superseded oleh execution plan, ADR 0014/0017, dan production runbook. | Arsipkan sebagai historical/superseded. |
| `docs/design/production-cutover-runbook.md` | **STALE-major** | Dokumen dengan jujur menyatakan target/non-executable, tetapi open-items register sudah drift: exact-money EM implementation evidence dan backup/attachment substrate telah maju jauh; scope window masih EM-6..EM-9 saja sedangkan production exact lane sekarang mencakup EM-10 retirement. Prosedur konservatifnya masih berguna, tetapi register blocker tidak current. | Regenerate dari current exact production runbook + backup substrate status. Jangan dipakai sebagai current executable runbook sebelum register OI diverifikasi ulang. |
| `docs/design/migrasi-cutover-plan.md` | **ACCURATE** | Dokumen ini explicitly draft runbook/decision-points, bukan klaim implementation. Referensi evidence utama yang dikutip masih ada; prinsip dependency, dry-run, freeze, rollback, dan owner gates tidak kontradiksi dengan HEAD. Modul piutang/hutang yang semula menjadi prasyarat kini memang sudah lebih maju, tetapi itu mengubah readiness eksternal, bukan membuat prosedur dokumen salah. | Pertahankan sebagai draft cutover legacy. Saat lane import/cutover aktif, buat addendum readiness current; jangan campur dengan exact-money migration runbook. |

### 4.3 Adversarial review rounds

| Dokumen | Klasifikasi | Evidence HEAD | Tindakan |
|---|---|---|---|
| `docs/reviews/adversarial-review-round10-2026-12.md` | **STALE-major** | NO-GO round 10 bergantung pada RB-01 dan runbook target lama `1fc867c`; keduanya kemudian diperbaiki. Pada HEAD, klaim “runbook valid belum ada” dan RB-01 open tidak lagi benar. | Arsipkan sebagai historical adversarial evidence. Jangan direwrite; beri index/status superseded di luar file atau melalui dokumentasi arsip. |
| `docs/reviews/adversarial-review-round11-2026-12.md` | **STALE-major** | Serangan R11-01/02/03 kemudian fail-closed oleh trust-anchor fix `96a9c52`, diverifikasi ulang di round 12. Dokumentation defects D1–D5 juga sudah diperbaiki di runbook current. Positive-chain evidence tetap berharga sebagai historical probe, tetapi security verdict artifact-only tidak current. | Arsipkan sebagai historical/superseded by round 12. |
| `docs/reviews/adversarial-review-round12-2026-12.md` | **STALE-minor** | Base metadata `origin/main=96a9c52` tidak lagi current karena HEAD sekarang `c702b63`; defect dokumentasi tentang target runbook lama sudah diperbaiki. Implementation surface memang berubah sejak `96a9c52`, tetapi diff tidak menyentuh `src/db` exact migration/trust-anchor path, sehingga finding code-level utama tetap applicable: NO-GO, audit-trigger/payload-hash verification gap, clone replay, dan positive chain belum terbukti end-to-end. | Jadikan controlling latest adversarial input. Jangan arsipkan sebagai closed; buat round 13 hanya setelah fix/bukti baru. |

### 4.4 Backup, restore, dan recovery operations

| Dokumen | Klasifikasi | Evidence HEAD | Tindakan |
|---|---|---|---|
| `docs/runbooks/identity-recovery.md` | **ACCURATE** | `scripts/recover-owner.ts` cocok dengan prosedur: local TTY, hidden password prompts, exact confirmation phrase, denylist static passwords, larangan password dalam free text, canonical username collision handling, audit redaction, role owner, session revocation, dan failure strings troubleshooting. | Pertahankan. Opsional tambahkan catatan explicit data-root production agar operator tidak salah mengira `artifacts/` adalah fallback production. |
| `docs/runbooks/accounting-migration-rollback.md` | **ACCURATE** | Tidak ada reverse/down migration accounting; prosedur backup pre-migration, stop writes, restore backup, dan verify konsisten dengan arsitektur immutable/evidence dan `npm run verify` yang ada. | Pertahankan. Opsional referensikan protected-backup evidence sebagai preferred artifact bila tersedia. |
| `docs/runbooks/backup-key-custody.md` | **STALE-major** | Invariant recovery-key registration cocok: RSA SPKI >=3072-bit, signing Ed25519, minimal dua custody copies, distinct storage/custodian/label, physical separation, transaction atomic. Namun runbook tidak executable end-to-end pada CLI/API current untuk rotation/retirement/lost-copy/compromise: fungsi `rotateBackupPublicKey`/`retireBackupPublicKey` ada di library, tetapi backup CLI hanya mengekspos `register-recovery-key`/`provision-signing-key` untuk key operations; tidak ada command rotate/retire. Runbook juga belum mendokumentasikan production signing-key custody yang sekarang implemented (`provision-signing-key`, metadata custody, Windows DPAPI current-user protection). | **Regenerate** dengan command matrix aktual, boundary library-only, prosedur manual owner gate, dan signing-key custody. Sampai itu, jangan klaim operator non-developer dapat menjalankan rotation/incident lane. |
| `docs/design/backup-restore-operational-readiness.md` | **STALE-major** | Beberapa threat-model/requirement tetap berguna, tetapi baseline factual salah pada HEAD: accounting/piutang/customer-credit/hutang kini ada; backup snapshot/substrate protected backup kini ada; runtime tidak lagi silent fallback `artifacts/`; database kini WAL + `synchronous=FULL`; ADR 0019 sudah menjawab consolidated owner gates yang dokumen ini masih tampilkan sebagai open. Empat referensi outline juga menunjuk path lama/nonexistent (`docs/deployment-architecture`, `docs/migration-cutover-plan`, `docs/anti-fraud-threat-model`, `docs/operations-readiness-final`). | **Regenerate sebagai readiness v2** atau split threat-model timeless vs implementation-status matrix. Jangan pakai section “arsitektur current” tanpa koreksi. |
| `docs/design/backup-restore-v1-implementation-plan.md` | **STALE-major** | Plan menyatakan owner blockers final G8/G13/G16/G18 open dan banyak primitive not implemented. ADR 0019 dan backup substrate implementation telah superseded sebagian besar state itu. | Arsipkan sebagai historical implementation plan. |
| `docs/design/backup-restore-v1-owner-blockers.md` | **STALE-major** | Owner blocker list tidak current setelah ADR 0018/0019 dan substrate implementation. | Arsipkan sebagai historical evidence; jangan gunakan untuk menilai gate open saat ini. |
| `docs/design/backup-restore-substrate-implementation-plan.md` | **STALE-minor** | Design invariants dan warning “substrate implemented/rehearsed bukan production activation” masih berguna, tetapi checklist/progress tidak lagi reliable sebagai live status karena banyak task/substrates kini ada di `src/backup/` sementara copy orchestration/production activation masih reserved/unimplemented. | Bukan runbook operator. Tambahkan status final/index terpisah atau arsipkan setelah lane substrate ditutup. |

### 4.5 Conveyor/orchestration operations

| Dokumen | Klasifikasi | Evidence HEAD | Tindakan |
|---|---|---|---|
| `docs/ops/conveyor-resume-brief.md` | **STALE-major** | Snapshot menyebut main `b175aae+`, schema v19+, tests 1444/1444, wave berikutnya adversarial round 5/EM-8..10, dan VPS Node 22+. HEAD sekarang schema baseline 23, tests 1596/1596, exact EM-8..10 capability ada, adversarial round 12 selesai, dan package engine Node `>=26 <27`. | Arsipkan sebagai dated 2026-12-09 snapshot. Jangan gunakan untuk resume current; regenerate resume brief baru bila conveyor masih aktif. |
| `conveyor-status.md` | **STALE-minor** | Pada HEAD file ini adalah append-log berlabel waktu yang jujur: iteration 1–4 mencatat integrasi runbook-v4, kegagalan infrastruktur `Pi RPC new_session timed out`, dan dispatch replacement termasuk lane audit ini (`audit/docs-drift-r2`). Klaim per-iteration akurat sebagai snapshot bertanggal. Namun outcomes terbaru belum tercatat: `ci/verify-pipeline-r2`, `feat/identity-recovery-completion`, dan `chore/exact-static-debt` sudah merged ke `origin/main` (`c702b63`) tetapi tabel terakhir masih menandai mereka running. | Tetap dipakai sebagai living keeper log; keeper harus append iteration baru, bukan rewrite. Tidak perlu arsip. |

### 4.6 Active owner decisions / ADRs

| Dokumen | Klasifikasi | Evidence HEAD | Tindakan |
|---|---|---|---|
| `docs/decisions/0013-backup-restore-owner-decisions.md` | **STALE-minor** | Decision package partial dan scope-nya jujur, tetapi residual open items telah digantikan explicitly oleh ADR 0019. Sebagai independent current gate list bisa menyesatkan. | Arsipkan/index sebagai superseded-partial; pertahankan isi untuk rationale. |
| `docs/decisions/0014-exact-money-and-control-floor-owner-decisions.md` | **ACCURATE** | Canonical scales cocok dengan implementation: money minor scale 2, quantity scale 6, percent scale 6. Decision record tetap binding. | Pertahankan. |
| `docs/decisions/0017-exact-money-migration-execution-owner-decisions.md` | **ACCURATE** | D1–D8 masih cocok sebagai owner decision record: maintenance window, manual certified mapping, fail-closed cleansing, backup-restore-only rollback, serial implementation. Tidak ada klaim implementation-complete yang salah. | Pertahankan. |
| `docs/decisions/0018-backup-hardware-binding-owner-decision.md` | **ERRATA — NONEXISTENT CITATION** | File tersebut tidak ada di HEAD. Yang ada adalah `docs/decisions/0018-backup-restore-gate-consolidation-brief.md` (decision-prep, bukan owner decision) dan `docs/decisions/0019-backup-restore-owner-decisions-consolidated.md` (approved consolidated decisions). Ringkasan lama tentang penolakan TPM v1/hardware-token binding tidak terbukti sebagai ADR repo current, jadi baris ini tidak boleh dikutip sebagai owner decision binding. | Jangan gunakan citation lama. Untuk constraint backup/restore current gunakan ADR 0019; ADR 0018 hanya brief konsolidasi/decision-prep. |
| `docs/decisions/0019-backup-restore-owner-decisions-consolidated.md` | **ACCURATE** | Consolidated 13 decisions masih menjadi constraint aktif. Beberapa capability memang masih reserved/unimplemented (`backup.export`, remote restore rejected, copy orchestration limited), tetapi dokumen tidak mengklaim production activation complete. | Pertahankan. |
| `docs/decisions/0020-exact-money-serial-lock-owner-window-identity.md` | **ACCURATE** | Identity model dan addendum trust anchor cocok dengan implementation/current boundary: anchor bukan signature/key-binding terhadap same-host attacker dan bukan replay protection global lintas clone. | Pertahankan; jadikan referensi wajib saat regenerate exact production runbook. |

## 5. Finding utama dan bukti teknis

### F-01 — Exact-money runbook: technical procedure kuat, gate status salah arah

Yang terverifikasi akurat:

- Target implementation commit `96a9c52` tidak lagi valid pada HEAD karena implementation-surface diff tidak kosong.
- `EXPECTED_SCHEMA` implementation adalah EM-6: 23 → 901, EM-7: 901 → 902, EM-8: 902 → 903, EM-9 control/activation: 904, EM-10 control/retire: 905; final contract menolak schema lain selain 905 retired.
- Dua process name CLI (`exact-money-operator-cli`, `exact-money-production-migration-cli`) dan `assertExactMoneyProductionEvidenceProvenance` ada dan sesuai runbook.
- Probe CLI `--help` yang aman cocok dengan documented behavior.
- Static guard pass, tetapi output sekarang 35 baselined entries sehingga angka 41 di runbook sudah stale.
- `npm run verify` pass 1596/1596.

Masalahnya bukan command syntax, melainkan **current decision gate**. Round 12 adalah review adversarial terbaru pada implementation surface yang sama. Karena tidak ada perubahan pada `src/db` exact migration/trust-anchor path setelahnya, finding ini masih current walau implementation surface lain sudah berubah:

1. Migration path tidak memverifikasi presence/schema/payload hash audit trigger secara memadai; attacker file-level yang dapat menulis artifact root juga dapat menulis database anchor secara konsisten.
2. Artifact yang sama dapat replay pada clone byte-identical; ADR 0020 memang mendokumentasikan boundary ini, tetapi belum ada evidence bahwa owner menjadikannya accepted risk yang menutup gate production.
3. Positive chain end-to-end pada anchor HEAD belum terbukti; round 12 hanya membuktikan sampai `em10-control-ddl` karena probe harness berhenti sebelum `evidence-em10`. Itu bukan defect produk terbukti, tetapi tetap bukan sign-off end-to-end.
4. Runbook current menyatakan “GO bersyarat” sedangkan round 12 menyatakan `NO-GO`.

Kesimpulan audit: **runbook harus diregenerate, bukan diarsipkan.** Prosedur teknis dan Appendix bernilai tinggi; yang salah adalah status keputusan/closure evidence.

### F-02 — Backup/restore readiness current-state tidak lagi current

`backup-restore-operational-readiness.md` masih berguna sebagai canonical threat model, tetapi factual baselinenya berubah besar. Contoh drift yang terbukti:

- backup snapshot/protected substrate kini ada di `src/backup/` dengan manifest/catalog/signing/encryption/drill/retention/attachment artifact support;
- accounting, receivables/piutang, customer-credit, payables/hutang kini ada di `src/accounting/`, `src/receivables/`, `src/customer-credit/`, `src/payables/`;
- startup runtime kini menjalankan migration synchronous, memakai WAL dan `synchronous=FULL`, serta data root eksplisit/platform-specific;
- consolidated owner decisions ADR 0019 sudah ada.

Dokumen tersebut tidak boleh lagi dibaca sebagai implementation-status matrix. Ia perlu regeneration atau split menjadi threat-model timeless + status matrix generated.

### F-03 — Backup key custody: invariant benar, prosedur incident tidak executable

Implementation meng-enforce banyak hal yang dokumen klaim: RSA >=3072 untuk recovery, Ed25519 signing, minimal dua copies, distinct labels/custodian/storage, separation statement, atomic registration/custody/audit. Namun operator tidak punya documented executable command untuk lifecycle lanjutan:

- tidak ada backup CLI command `rotate-recovery-key` atau `retire-recovery-key`;
- function rotation/retirement ada sebagai library/internal capability, tetapi bukan operator command yang didokumentasikan;
- production signing-key provisioning/custody sudah ada tetapi tidak masuk runbook;
- backup CLI usage string sendiri hanya mencantumkan enam command lama walau parser mendukung sembilan command, sehingga discovery operator juga buruk. Ini adalah implementation/UX gap, tetapi dokumentasi harus mengakui boundary tersebut.

### F-04 — Historical adversarial documents harus dipertahankan, tetapi tidak boleh tampak current

Rounds 10–11 berisi evidence repro dan reasoning yang berharga. Masalahnya hanya status operasional: banyak finding mereka telah diperbaiki atau superseded. Solusi yang benar **bukan rewrite**. Rewriting akan merusak evidence historis. Solusinya adalah archival index/status eksternal.

### F-05 — Conveyor docs menyimpan fakta operasional lama

`conveyor-resume-brief.md` tidak hanya outdated dalam commit hash, tetapi juga dalam schema version, test count, runtime requirement, lane state, dan queue; dampaknya tinggi karena dimaksudkan agar agent baru melanjutkan operasi tanpa konteks. `conveyor-status.md` lebih sehat karena append-log bertanggal, tetapi tetap menunjukkan pola yang sama bila keeper berhenti append: snapshot terakhir cepat menjadi satu-satunya sumber kebenaran yang ditiru agent.

## 6. Daftar dokumen yang harus diregenerate

Prioritas regeneration:

1. **`docs/ops/exact-money-production-migration-runbook.md`** — critical. Regenerate setelah round-12 blockers ditutup atau setelah owner menandatangani accepted-risk eksplisit. Gate current harus konsisten dengan latest adversarial verdict.
2. **`docs/runbooks/backup-key-custody.md`** — critical untuk operasi key custody. Samakan dengan command surface actual dan production signing-key custody.
3. **`docs/design/backup-restore-operational-readiness.md`** — regenerate sebagai readiness v2 atau split timeless threat model vs current implementation matrix.
4. **`docs/design/production-cutover-runbook.md`** — regenerate open-items register berdasarkan current implementation/evidence.
5. **`conveyor-status.md`** — regenerate hanya bila keeper masih aktif; jika tidak, arsipkan.
6. **`docs/ops/conveyor-resume-brief.md`** — jangan update in-place tanpa label baru; lebih baik buat brief baru bertanggal current dan arsipkan brief lama.

## 7. Daftar dokumen yang layak diarsipkan sebagai historical/superseded

Jangan memindahkan file sebagai bagian dari audit ini. Rekomendasi non-destruktif:

- `docs/reviews/adversarial-review-round10-2026-12.md` — historical, superseded by later fixes/rounds.
- `docs/reviews/adversarial-review-round11-2026-12.md` — historical, superseded by round 12; retain positive-chain probe evidence.
- `docs/design/exact-money-migration-plan.md` — superseded by execution plan + ADRs + production runbook.
- `docs/design/exact-money-migration-execution-plan.md` — historical design/rationale; no longer current execution state.
- `docs/design/backup-restore-v1-implementation-plan.md` — historical implementation plan.
- `docs/design/backup-restore-v1-owner-blockers.md` — historical owner-blocker evidence superseded by ADR 0018/0019 and substrate progress.
- `docs/decisions/0013-backup-restore-owner-decisions.md` — do not delete; mark/index as partial historical package superseded for residuals by ADR 0019.
- `docs/ops/conveyor-resume-brief.md` — dated 2026-12-09 operational snapshot.
- `conveyor-status.md` — keeper baseline snapshot unless regenerated.

Dokumen yang **tidak** boleh diarsipkan: adversarial round 12, ADR 0014/0017/0018/0019/0020, identity recovery runbook, accounting rollback runbook, README/AGENTS/CI instructions.

## 8. Proposal arsip non-destruktif

Audit ini tidak memindahkan file. Proposal untuk lane dokumentasi terpisah:

1. Buat index arsip, misalnya `docs/archive/README.md`, yang memetakan dokumen historical → superseding document → alasan arsip → tanggal status.
2. Jangan rewrite isi review/ADR historis. Bila perlu penanda, tambahkan satu banner pendek di awal file melalui lane dokumentasi terpisah, misalnya: `Status arsip: historical/superseded; lihat docs/archive/README.md.`
3. Untuk adversarial reviews, pertahankan file asli byte-for-byte bila diperlukan evidence; status superseded dapat hidup sepenuhnya di index arsip tanpa menyentuh review.
4. Untuk design plans, arsipkan hanya setelah successor current jelas. Jangan menghapus rationale yang masih dirujuk ADR/runbook.
5. Untuk decisions, jangan “menutup” ADR dengan edit retroaktif. Gunakan ADR baru atau metadata index untuk supersession.
6. Untuk conveyor snapshots, simpan di `docs/ops/archive/` atau cukup index by date; buat file status baru daripada menimpa snapshot lama.

## 9. Rekomendasi anti-drift ke depan

1. **Pisahkan status generated dari rationale timeless.** Schema version, test count, HEAD, open/closed blocker, dan gate verdict harus generated atau minimal berada dalam satu status matrix kecil.
2. **Setiap runbook production harus punya validity rule machine-checkable** seperti exact runbook, plus field `latest adversarial verdict` dan `accepted-risk owner decision` bila verdict tidak GO.
3. **Setiap adversarial round harus diberi lifecycle state di luar file:** current / superseded / partially superseded / historical.
4. **Command inventory harus generated dari CLI parser atau test probe**, bukan disalin manual. Ini akan menangkap drift seperti backup CLI enam-vs-sembilan command.
5. **Conveyor status/resume brief harus selalu memiliki expiration** dan generated-at commit. Bila baseline berbeda dari `origin/main`, dokumen harus dianggap historical otomatis.
6. **Audit ulang dokumentasi setelah setiap production-gate change** (ADR baru, adversarial round baru, atau implementation commit pada exact/backup surface).

## 10. Validasi lane audit ini

Yang dijalankan pada lane ini:

- `npm run verify` — **PASS**, exit 0, 1596 pass / 0 fail.
- `node scripts/check-exact-money-static.ts` — **PASS**, exit 0, 230 files scanned, 35 baselined legacy debt entries.
- Probe aman CLI `--help` untuk exact operator CLI, production migration CLI, drill runner, backup CLI — output sesuai evidence yang dicatat di atas.
- Tidak ada perubahan intentional pada file produksi; satu-satunya file repo yang ditambahkan lane ini adalah dokumen audit ini.

## 11. Kesimpulan

Dokumentasi project memiliki fondasi kuat: ADR owner decisions banyak yang akurat, exact runbook sangat detail, dan identity recovery runbook cocok dengan implementation. Risiko utama bukan dokumentasi kosong, melainkan **status yang terlihat current padahal sudah superseded**. Prioritas tertinggi adalah menyelaraskan exact production gate dengan adversarial round 12, meregenerate backup key custody/readiness, dan memisahkan arsip historis dari referensi operasional current.
