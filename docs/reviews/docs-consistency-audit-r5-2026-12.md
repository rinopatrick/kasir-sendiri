# Audit konsistensi dokumentasi round 5 — 2026-12

**Lane:** `x/audit-docs-consistency-r5`  
**Base operasional:** `origin/main` = `dd5224338f7416b63f4f00fee223da366b70af14`  
**Koreksi docs-only sebelum report:** `564ff5771b539ca781bf6c2c8135b556083395fa` (`docs(ops): tandai migration monolitik superseded`)  
**Tanggal audit:** 2026-12-17 UTC  
**Sifat lane:** docs-only. `src/`, `scripts/`, `package.json`, dan `package-lock.json` tidak diubah. Tidak ada push.

## 1. Ringkasan eksekutif

Verdict: **FIXED docs-only untuk kontradiksi owner-facing utama; production migration monolitik tetap NO-GO dan seluruh execution path monolitik sekarang ditandai `superseded / pending-r2-program`.**

Evidence baru yang mengubah audit adalah `docs/reviews/migration-scaling-curve-2026-12.md`:

- produksi nyata sekitar **2,9 juta sales**;
- EM-6 gagal deterministic `RangeError: Invalid string length` pada fixture **100k dan 250k sales**;
- EM-6 fatal heap out-of-memory / exit 134 pada fixture **500k sales**;
- lower-bound evidence-only pada 2,9M sekitar **81–84 menit**, sebelum migration EM-6..EM-10 dan pekerjaan downstream, sedangkan budget chain monolitik T+10→T+68 hanya **58 menit**;
- root cause adalah materialisasi seluruh row evidence dan canonical report JSON monolitik, sehingga ini defect implementasi/arsitektur, bukan noise timing.

Jawaban langsung round 5:

1. **Kontradiksi D2 owner sudah diperbaiki docs-only.** `owner-decision-packet-2026-12.md` dan `owner-execution-playbook.md` tidak lagi menawarkan production-scale rehearsal atau accepted-risk untuk chain monolitik sebagai jalur sah. D2 sekarang keputusan arsitektur `pending-r2-program`: archive-cutoff setelah proof, chunked/streaming full migration setelah implementation baru terbukti, atau tunda migration.
2. **Runbook operator dan minute-by-minute monolitik sudah diberi status keras.** Keduanya masih menyimpan command/timeline historis sebagai evidence, tetapi bagian atas, pengukuran window, urutan literal, prerequisites D2, dan prinsip akhir sekarang menyatakan tidak boleh dieksekusi untuk produksi.
3. **Final report tidak lagi misleading.** Verdict awal sekarang NO-GO untuk chain monolitik independent dari owner/fisik/window gates; dry-run end-to-end diturunkan menjadi PASS historis pada fixture, bukan conditional production GO.
4. **Hub/reading order sudah dipropagasi.** `docs/ops/README.md` dan `docs/reviews/README.md` sekarang menempatkan scaling curve sebagai blocker canonical dan archive-cutoff sebagai desain kontingensi yang belum GO.
5. **Tidak ada implementation fix yang diklaim.** EM-6 streaming/chunked redesign, evidence architecture, measurement produksi, baseline/bridge proof archive-cutoff, dan regenerasi runbook adalah pekerjaan program-r2.

## 2. Scope dan metode

Audit memeriksa owner-facing/current operational docs yang masih dapat mengarahkan owner/operator menjadwalkan migration monolitik:

- `docs/ops/owner-decision-packet-2026-12.md`
- `docs/ops/owner-execution-playbook.md`
- `docs/ops/exact-money-production-migration-runbook.md`
- `docs/ops/migration-window-minute-by-minute.md`
- `docs/ops/production-readiness-final-report-2026-12.md`
- `docs/ops/incident-response-runbook.md`
- `docs/ops/post-migration-sequencing-plan.md`
- `docs/ops/README.md`
- `docs/runbooks/owner-migration-automation.md`
- `docs/design/exact-money-migration-execution-plan.md`
- `docs/design/production-cutover-runbook.md`

Dokumen pendukung ikut ditriase: `docs/ops/backup-operations-runbook.md`, `docs/ops/shift-operations-runbook.md`, `docs/panduan-operator/*.md`, `docs/design/migrasi-cutover-plan.md`, `docs/ops/archive-cutoff-migration-design-2026-12.md`, dan index review/historical consistency rounds.

Pemeriksaan yang dilakukan:

1. Scan frasa execution/timing: `production-scale rehearsal`, `accepted-risk`, `window 90 menit`, `T+68`, `T+94`, `migration window`, `window produksi`, `monolitik`, `EM-6`, `chain completion`.
2. Membandingkan wording aktif dengan status `superseded/pending-r2` dan konteks historis.
3. Mengecek command anti-drift guard `baseline-validation-v1`, `preflight-command-v1`, dan `post-migration-smoke-command-v1` antara runbook dan playbook.
4. Scan markdown local links di repo: **257 total link, 185 local, 0 broken**.
5. Scan referensi `npm run`: **648 referensi, 12 script unik, 0 invalid** terhadap `package.json`.
6. Mengecek implementation freeze: diff terhadap base pada `src/`, `scripts/`, `package.json`, `package-lock.json` = **0 file**.
7. Menjalankan fresh verification di worktree ini; detail di §7.

Batasan: audit tidak menjalankan migration rehearsal baru, backup fisik/USB, browser QA, atau power-loss drill. Historical review/audit evidence tidak di-rewrite karena dokumen tersebut evidence point-in-time.

## 3. Perbaikan docs-only yang dilakukan sekarang

| Dokumen | Perbaikan round 5 | Status residual |
|---|---|---|
| `docs/ops/exact-money-production-migration-runbook.md` | Banner atas menandai superseded/pending-r2; status dokumen diganti dari FINAL OPERATOR RUNBOOK menjadi historical frozen-HEAD runbook; measurement rehearsal dibatasi sebagai fixture historis; urutan literal diberi larangan eksekusi produksi. | Command teknis masih ada sebagai referensi invariant/historical evidence. Risiko misuse dimitigasi, bukan nol; program-r2 harus mengganti runbook. |
| `docs/ops/migration-window-minute-by-minute.md` | Banner atas; status eksekusi diganti superseded; prerequisite production-scale/accepted-risk dihapus sebagai jalur sah; timeline T+00→T+90 ditandai template historis; prinsip T+68 dikoreksi. | Tabel menit tetap ada untuk audit/evidence, tidak boleh dipakai sebagai window nyata. |
| `docs/ops/owner-decision-packet-2026-12.md` | D2 ditulis ulang menjadi keputusan arsitektur A/B/C; pilihan rehearsal/accepted-risk monolitik dinyatakan superseded; ringkasan signature dan final NO-GO diperbarui. | Owner masih harus mengambil keputusan program-r2 setelah evidence/desain final tersedia. |
| `docs/ops/owner-execution-playbook.md` | Ringkasan D2 dan form D2 ditulis ulang; field tanggal/jam monolitik dibuat tidak boleh diisi; section penjadwalan/H-7/hari-H diberi marker superseded; STOP card memblokir chain monolitik. | Bagian drill/backup/custody tetap reusable, tetapi checklist migration hari-H menunggu runbook pengganti. |
| `docs/ops/production-readiness-final-report-2026-12.md` | Verdict awal dikoreksi menjadi NO-GO monolitik independent dari owner gates; blocker 100k diganti hard scaling blocker; row dry-run menjadi PASS historis; aksi 11/14 diganti program-r2/no-window. | Agregasi tetap snapshot readiness saat ditulis; harus diregenerasi setelah program-r2. |
| `docs/ops/README.md` | Hub menyatakan runbook minute-by-minute/operator monolitik superseded; menambah scaling curve dan archive-cutoff sebagai canonical reading; urutan baca owner dinomori ulang; flowchart diberi blocker scaling. | Hub adalah peta baca, bukan gate enforcement otomatis. |
| `docs/reviews/README.md` | Aturan baca cepat sekarang memasukkan scaling curve sebagai hard blocker tambahan dan menyatakan runbook monolitik superseded. | Index adversarial tetap lifecycle review, bukan inventaris lengkap validation non-adversarial. |
| `docs/runbooks/owner-migration-automation.md` | Audience dan banner dikoreksi: reusable untuk backup/drill/smoke, bukan izin window monolitik; referensi lane resmi diganti program-r2. | Script otomatis belum divalidasi ulang untuk arsitektur pengganti. |
| `docs/ops/incident-response-runbook.md` | Skenario migration abort diberi status respons incident historis/pending-r2; hard checkpoint 90 menit dikontekskan sebagai window monolitik lama. | Prosedur restore-only/evidence-preserving sengaja dipertahankan karena tetap berguna bila incident lama terlanjur terjadi. |
| `docs/ops/post-migration-sequencing-plan.md` | Scaling boundary ditambahkan: sequencing pasca-migration pending-r2 dan Batch M bukan izin runbook monolitik. | Dependency lane teknis tetap berguna tetapi scope pre/post migration harus direkonsiliasi ulang. |
| `docs/design/production-cutover-runbook.md` | Pointer ke migration runbook current dikoreksi karena runbook itu sendiri superseded/pending-r2. | Dokumen tetap historical design/cutover plan. |
| `docs/design/exact-money-migration-execution-plan.md` | Status update ditambahkan: execution chain turunannya superseded untuk monolithic production use; jangan dipakai sendiri untuk menjadwalkan migration. | Tetap historical planning artifact; bukan approval implementasi. |

## 4. Dokumen yang ditriase tetapi tidak perlu perubahan

| Dokumen/area | Hasil triase |
|---|---|
| `docs/ops/archive-cutoff-migration-design-2026-12.md` | Sudah konsisten sebagai **desain kontingensi, belum GO**. Ia secara eksplisit menolak date cutoff sederhana, menuntut opening inventory/accounting/clearing baseline, state cutoff piutang/open financial lots, archive bridge, measurement, proof, dan owner decision. Tidak perlu dibuat GO oleh lane docs-only. |
| `docs/ops/shift-operations-runbook.md` | Scan menemukan 0 hit migration-window/monolitik/T+68/90 menit/EM-6. Tidak ada kontradiksi scaling. |
| `docs/panduan-operator/*.md` | Scan menemukan 0 hit migration-window/monolitik/T+68/90 menit/EM-6. Panduan harian tidak ikut mengarahkan migration. |
| `docs/ops/backup-operations-runbook.md` | Hanya dua referensi generik: rotasi tambahan sebelum migration window dan pengulangan drill setelah migration window. Tidak ada klaim feasibility monolitik; kontrol backup tetap valid untuk arsitektur apa pun. |
| `docs/design/migrasi-cutover-plan.md` | Ini rencana migrasi/cutover dari Ketoko ke KasirSendiri, bukan chain exact-money EM-6..EM-10. Tidak ada hit pola monolitik scaling yang diaudit. |
| Historical review/audit lama seperti `docs-consistency-audit-r4-2026-12.md`, `owner-packet-evidence-update-2026-12.md`, rehearsal/adversarial rounds | Tetap evidence point-in-time. Mereka boleh memuat rekomendasi lama karena konteks historis; yang diperbaiki adalah index/current reading path agar pembaca tidak menganggapnya current. |

## 5. Residual yang tidak bisa diperbaiki docs-only — inventory program-r2

1. **Redesign EM-6 report persistence streaming/chunked.** `src/db/exact-money-em6-migration.ts` dan `src/db/exact-money-conversion.ts` harus berhenti mematerialisasi seluruh row evidence/canonical JSON monolitik. Ini implementation blocker P0.
2. **Revalidasi full chain pada skala production-representative.** Setelah EM-6 diperbaiki, chain EM-6..EM-10, drill EM-9/EM-10, backup akhir, integrity, dan smoke harus diukur pada dataset mendekati 2,9M sales/hardware kelas produksi.
3. **Keputusan arsitektur owner D2.** Owner memilih archive-cutoff, chunked/streaming full migration, atau tunda migration hanya setelah evidence program-r2 tersedia. Tidak ada pilihan accepted-risk untuk defect deterministic.
4. **Proof wajib archive-cutoff.** Bila archive-cutoff dipilih: measurement distribusi produksi, open-state measurement, baseline correctness inventory/accounting/clearing, archive bridge correctness, signed evidence boundary proof, rollback drill, dan owner window decision harus PASS sesuai `docs/ops/archive-cutoff-migration-design-2026-12.md`.
5. **Evidence architecture/windowing.** Bahkan dengan EM-6 memory fix, evidence-only floor 81–84 menit melampaui budget monolitik 58 menit. Program-r2 harus mengubah evidence architecture, paralelisme/chunking, atau window shape; tidak cukup menggeser menit.
6. **Regenerasi operator artifacts.** Runbook produksi, minute-by-minute, playbook hari-H, preflight binding, final report, sequencing plan, dan incident playbook harus diregenerasi terhadap arsitektur pengganti; bukan sekadar amendemen prose.
7. **Rekonsiliasi lane pre/post migration.** Lane 11 cost-evidence dan sequencing post-migration harus dipetakan ulang terhadap arsitektur migration yang dipilih.
8. **Governance lifecycle non-adversarial.** Scaling curve, archive-cutoff design, dry-run historis, dan future validation program-r2 perlu lifecycle/disposition matrix agar evidence historis tidak dibaca sebagai gate current.

## 6. Command guard dan freeze check

- `baseline-validation-v1`: present di runbook + playbook, **byte-identical** (421 chars).
- `preflight-command-v1`: present di runbook + playbook, **byte-identical** (273 chars).
- `post-migration-smoke-command-v1`: present di runbook + playbook, **byte-identical** (125 chars).
- Diff implementation surface terhadap base pada `src/`, `scripts/`, `package.json`, `package-lock.json`: **0 file**.
- Diff lane sebelum audit report hanya menyentuh `docs/**`.

## 7. Verification fresh lane ini

Urutan aktual:

1. `npm run verify` pertama gagal environment karena worktree belum memiliki `node_modules`: `'tsc' is not recognized as an internal or external command`. Ini bukan failure kode/dokumen.
2. `npm ci --no-audit --no-fund` dijalankan untuk membuat dependency worktree; `package.json` dan `package-lock.json` tetap tidak berubah.
3. `npm run verify` ulang **PASS**:
   - typecheck `tsc --noEmit`: pass;
   - `check:exact-money-static`: pass dengan baseline debt yang memang sudah terdaftar;
   - tests: **1918 pass / 0 fail / 0 cancelled / 0 skipped**;
   - duration_ms: **81555.7945**.

## 8. Verdict akhir

**Dokumentasi owner-facing current sekarang konsisten pada hal paling penting: chain migration monolitik current tidak boleh dijadwalkan atau dijalankan untuk produksi.** Perbaikan ini tidak membuat migration menjadi feasible; ia hanya menghentikan dokumen lama memberi ilusi feasibility. Verdict production tetap **NO-GO / pending-r2-program** sampai arsitektur pengganti dipilih, diimplementasikan, dan terbukti completion finite pada skala produksi dengan evidence dan gate owner yang sah.
