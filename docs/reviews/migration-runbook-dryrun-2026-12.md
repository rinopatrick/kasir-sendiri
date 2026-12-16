# Validasi Dry-Run Exact-Money Production Migration Runbook — 2026-12

- Lane awal: `validate-migration-runbook-dry`; final follow-up: `migration-dryrun-r2`
- Branch kerja final: `x/migration-dryrun-r2`
- Tanggal evidence: 2026-12-16 UTC
- Sifat lane: validation-only; implementation surface **tidak diubah**.
- Runbook yang divalidasi: `docs/ops/exact-money-production-migration-runbook.md` (`sha256` tercatat di evidence JSON).

## Ringkasan eksekutif

**Verdict akhir: FAIL-CLOSED — PRODUCTION BLOCKER / NO-GO.** Follow-up r2 membuktikan kegagalan EM-9 drill chain reproducible di environment isolated bersih, jadi kegagalan ini **bukan** environmental interference dari lane parallel. Root cause yang dibuktikan adalah kegagalan continuity drill pada path protected-backup snapshot yang terlalu panjang untuk `VACUUM INTO` SQLite di Windows, ditambah error adapter yang kosong dan tidak adanya guard/preflight path-length pada runbook. Runbook current tidak boleh dipakai untuk production window sampai blocker operasional ini diperbaiki atau dicegah secara eksplisit.

Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

> **Catatan supersession r3 (2026-12-16):** dokumen ini tetap evidence historis r1/r2 yang valid. Lane lanjutan `migration-dryrun-r3` mengamendemen runbook dengan short-root path constraint/preflight, dokumentasi empty-stderr adapter, dan explicit final-backup command, lalu mengeksekusi ulang full chain dari root `C:\KasirOps\mrd-r3-*` sampai exit `0` (schema `905`, integrity `ok`, EM-10 `retired`). Verdict operational terbaru untuk blocker path-length adalah **PASS/CLOSED** dan production runbook software lane menjadi **CONDITIONAL GO**, bukan production authorization tanpa gate owner/fisik/window. Lihat `docs/reviews/migration-runbook-dryrun-r3-2026-12.md` dan evidence `ops/migration-runbook-dryrun-r3-2026-12/migration-runbook-dryrun-r3-final-evidence.json`.

## Evidence artifact

Evidence berada di `ops/migration-runbook-dryrun-2026-12/`:

- `migration-runbook-dryrun-evidence.json` — evidence final machine-readable;
- `run-validation.mjs` — harness validation-only;
- `transcripts/` — generated PowerShell script plus stdout/stderr scrubbed per langkah;
- `verify-log-preservation.txt` — ringkasan preservasi untuk `npm-run-verify.log`, `npm-test.log`, dan `npm-run-verify-final.log`; raw `.log` r1 tidak committed karena `*.log` di-ignore dan tidak dapat dipulihkan dari worktree r2;
- `preliminary-*.json` — evidence iterasi harness/gagal yang menunjukkan ordering harness, interference `E:`, dan interference writer lane parallel; ini bukan verdict implementation.

## Metodologi validasi

Validasi mengikuti pola `docs/reviews/key-custody-validation-2026-12.md`: block PowerShell runbook diekstrak apa adanya, disimpan sebagai transcript `.ps1`, dan dieksekusi dengan `powershell -NoProfile -ExecutionPolicy Bypass -File`. Scaffolding dibatasi pada fixture disposable, assignment operator-value yang memang diperintahkan runbook untuk diganti, secret non-interaktif melalui environment, penanda exit, serta cleanup. Helper dan sequence 6.2 digabung dalam satu scope PowerShell karena keduanya adalah dua fenced block yang saling bergantung.

Environment disposable memakai SQLite fixture schema-25 sintetis, credential owner/device ephemeral, installation id sintetis, drive `E:` temporary via `subst` ke NTFS ephemeral, signing key Ed25519 ephemeral, recovery key RSA-3072 ephemeral, catalog/backup/scratch/artifact root ephemeral. Tidak ada data produksi atau media owner nyata yang disentuh.

## Temuan utama

1. `USB-ROOT-DIRECTORY-NOT-SPECIFIED`: runbook memakai `E:\KasirProtectedBackup` tetapi tidak pernah memerintahkan pembuatan direktori itu; implementation `usb-rotate` fail-closed bila root belum ada. Validation membuat direktori kosong disposable sebagai adaptation eksplisit.
2. `USB-EXPECTED-CASING-MISMATCH`: output aktual memakai lowercase `manifest=true payload=true signature=true`, bukan `manifest=True payload=True signature=True` seperti expected text runbook.
3. `PREWINDOW-BACKUP-COMMAND-MISSING`: preflight menuntut backup protected fresh/valid sebelum evidence pertama, dan section 5.2 mengasumsikan backup terbaru valid, tetapi migration runbook tidak memberi command eksplisit untuk membuat backup pre-window. Validation membuatnya melalui packaged `node src/backup/cli.ts create` sebagai adaptation.
4. `RECOVERY-AND-CATALOG-SEQUENCE-IMPLICIT`: recovery-key registration dan catalog configuration diperlukan agar protected backup/evidence berjalan, tetapi migration runbook hanya menunjuk custody runbook secara umum dan tidak memberi sequencing executable yang lengkap.
5. `TEST-COUNT-DRIFT`: runbook menyebut baseline `1847` tests; verification current HEAD pada lane ini PASS dengan `1870` tests. Ini drift dokumentasi pada surface non-frozen `tests/`, bukan perubahan implementation.
6. `FINAL-BACKUP-COMMAND-MISSING`: section 11 mewajibkan protected backup final dibuat/diverifikasi, tetapi tidak memberi command create/verify backup final setelah smoke check.
7. `WRITER-INVENTORY-HOST-WIDE`: preflight writer inventory fail-closed terhadap proses exact-money lane lain di host yang sama. Ini benar secara safety, tetapi validation parallel-host harus menunggu lane lain selesai; evidence interference disimpan di `preliminary-preflight-external-writer.json`.
8. `POWERLOSS-POWERWORK-LOST-AFTER-REBOOT`: verify command tidak executable di shell baru setelah boot ulang karena `$PowerWork` hanya di-assign pada block prepare; transcript `13-power-loss-verify` membuktikan exit 2 `argumen tidak valid dekat --work-dir` sebelum adaptation.
9. `POWERLOSS-DETACHED-WRITER-CLEANUP`: writer drill detached dapat survive abort/timeout dan membuat preflight berikutnya FAIL; writer fixture harus dibunuh manual. Runbook tidak memberi cleanup/incident command untuk abort sebelum verify.
10. `RESOLVED-EM9-DRILL-CHAIN-FAILURE-AS-REAL-BLOCKER`: follow-up r2 mereproduksi kegagalan yang sama di environment isolated bersih. Restore dan power-loss drill PASS, lalu continuity drill gagal sebelum artifact continuity ditulis. Controlled reproduction membuktikan chain-shaped continuity snapshot path sepanjang ±260 karakter gagal dengan `unable to open database`, sedangkan short-path continuity PASS; probe minimal `VACUUM INTO` pada host Windows ini PASS sampai path length 250 dan FAIL pada 252. Ini bukan interference lane lain; ini blocker operasional nyata pada kontrak path runbook/implementation.
11. `REPO-HELPER-FILES-CLEANUP-UNDOCUMENTED`: helper inventory/validation menulis `.owner-inventory.mjs`, `.em8-policy-inventory.mjs`, `.em8-approvals-inventory.mjs`, dan `.em8-validate-inputs.mjs` di root repo; runbook tidak menjelaskan cleanup/retention file sementara ini.

## Hasil eksekusi

| Area | Hasil evidence |
|---|---|
| Gate 0 implementation identity | exit 0 |
| command-surface probes `--help` / static guard | sesuai expected exit pada evidence probe |
| `npm ci` | exit 0 |
| `npm run verify` | exit 0; 1870/1870 tests PASS |
| adversarial round15 probe | exit 0 |
| backup custody/wiring tests | exit 0 |
| owner/EM-8 inventory dan parse validation | exit 0 |
| preflight | PASS pada run bersih (`preliminary-power-prepare-timeout.json`); FAIL berulang pada host parallel karena writer lane lain — fail-closed terbukti |
| USB rotation | exit 0; payload/manifest/signature hash pass |
| power-loss prepare | command sendiri exit 0, tetapi detached writer menahan pipe harness sampai timeout; cleanup abort-sensitive |
| power-loss verify word-for-word | exit 2 karena `$PowerWork` hilang di shell baru; dengan re-assignment adaptation exit 0 setelah process-kill crash adaptation |
| literal chain 6.2 | EM-6/7/8 evidence+migration pass; EM-9 control-DDL pass ke schema 904; EM-9 evidence gagal pada drill command; r2 mereproduksi kegagalan ini di isolasi dan menelusurinya ke continuity-drill path-length failure |

Evidence final r1: `migration-runbook-dryrun-evidence.json` status `fail` karena chain berhenti di EM-9. Evidence r2 di `ops/migration-runbook-dryrun-r2-2026-12/` mereproduksi failure itu di isolasi dan menambahkan controlled path-length experiments; lihat section follow-up r2 di bawah.


## Follow-up validasi r2 — EM-9 drill chain

Lane follow-up: `migration-dryrun-r2`, branch `x/migration-dryrun-r2`, evidence baru di `ops/migration-runbook-dryrun-r2-2026-12/`. Implementation surface tetap frozen; tidak ada perubahan `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

### Isolasi dan reproduksi

Environment r2 bersih: drive `E:` absent sebelum harness, tidak ada writer exact-money lane lain yang aktif, dan preflight isolated PASS. HEAD r2 `11eab4e09aeae74f15b63e052c7bc4369350be74` tidak memiliki diff pada `src/`, `scripts/`, `package.json`, atau `package-lock.json` terhadap commit evidence r1 `cda1bab7543972058387e7589a914d3402a0e0d8`; jadi perbedaan hasil tidak dapat dijelaskan oleh perubahan implementation.

Hasil rerun isolated memakai root temporary yang sama panjangnya dengan r1:

1. Gate/owner/EM-8 validation, preflight, USB rotation, power-loss prepare/verify: PASS sesuai transcript.
2. Chain literal 6.2: EM-6/EM-7/EM-8 evidence+migration PASS; `em9-control-ddl` PASS ke schema 904.
3. `evidence em9` gagal lagi dengan stderr produksi yang sama-sama kosong: `exact-money operator entrypoint failed: drill artifact command failed:`.
4. Evidence utama: `migration-runbook-dryrun-evidence-long-path.json` dan `long-path-transcripts/14-exact-money-literal-chain.*`.

Ini adalah reproduksi isolated deterministic dari failure r1, bukan interference `E:` atau writer lane parallel. Evidence interference r1 (`preliminary-leaked-power-writer.json`, `preliminary-verify-edrive-interference.json`, `preliminary-preflight-external-writer.json`) tetap valid sebagai bukti bahwa host parallel memang fail-closed, tetapi evidence itu bukan root cause kegagalan EM-9.

### Root cause yang dibuktikan r2

Artifact drill yang berhasil diselamatkan sebelum cleanup menunjukkan:

- restore drill: PASS (`live-drill-artifacts/*restore.evidence.json`);
- power-loss drill, termasuk EM-10 crash atomicity matrix: PASS (`live-drill-artifacts/*power-loss.evidence.json`);
- continuity artifact tidak pernah ditulis dalam chain karena adapter berhenti saat continuity drill nonzero.

Controlled experiment kemudian membuktikan mekanisme failure:

| Experiment | Hasil |
|---|---|
| continuity dengan chain-shaped scratch path r2 | exit 1; artifact status `error`; `unable to open database: ...work-continuity\protected-backup\<internal-installation-uuid>\<backup-uuid>.sqlite`; observed snapshot path length 260 |
| continuity dengan short workdir | exit 0; artifact status `pass`; observed snapshot path length 114 |
| probe minimal `VACUUM INTO` | PASS pada actual path length 250; FAIL pada actual path length 252 dengan `unable to open database file` |

Evidence machine-readable: `em9-path-length-analysis.json`; artifact controlled: `drill-diagnostic/continuity-chain-shaped-path.evidence.json`, `drill-diagnostic/continuity-short.evidence.json`, dan probe `drill-diagnostic/vacuum-path-threshold.mjs`.

Root cause: continuity drill membuat protected backup fixture di bawah `$ScratchRoot/drill-<backup uuid>/work-continuity/protected-backup/<internal installation uuid>/<backup uuid>.sqlite`. Pada root temporary r1/r2 path ini sekitar 260 karakter, melampaui batas empiris SQLite/Windows host untuk `VACUUM INTO`. Runbook hanya mensyaratkan path absolute dan tidak memberi batas panjang, rekomendasi kedalaman, atau preflight check; adapter juga tidak meneruskan artifact/error drill sehingga operator hanya melihat stderr kosong. Karena itu production window dapat gagal sangat larut setelah berjam-jam evidence/control-DDL pada path yang menurut runbook sah.

### Follow-up short-root yang tidak dipakai sebagai acquittal

Satu follow-up harness dengan root `C:\Temp\kasir-mrd-*` dicoba untuk melihat apakah chain dapat lanjut pada bentuk path pendek. Run itu inconclusive: harness timeout sebelum slice evidence pertama selesai, tanpa product-level error, dan cleanup meninggalkan root yang kemudian dibersihkan manual. Evidence disimpan sebagai `migration-runbook-dryrun-evidence-short-root-timeout.json` tetapi **tidak** dipakai sebagai bukti PASS maupun sebagai bukti failure produk. Positive chain proof sebelumnya menunjukkan chain implementation pernah PASS pada root/installation shape yang lebih pendek; itu konteks berguna, tetapi tidak menutup blocker kontrak path pada production runbook current.

### Keputusan final r2

`UNRESOLVED-EM9-DRILL-CHAIN-FAILURE` sekarang resolved sebagai **real operational/production readiness blocker**, bukan environmental interference. Production GO tetap dilarang sampai salah satu perbaikan sah dilakukan dan divalidasi ulang:

1. implementation drill/backup membuat snapshot melalui path pendek/path-safe secara internal; atau
2. runbook + preflight secara eksplisit membatasi dan memeriksa panjang/kedalaman `$Ops`/`$ScratchRoot` pada Windows, dengan pesan error yang actionable; dan
3. adapter/runner menyebut drill yang gagal serta path artifact/errornya, bukan stderr kosong.

## Batas klaim

Lane ini tidak mengklaim power pull fisik, UPS/hardware readiness, USB custody fisik owner, approval owner nyata, smoke POS operator nyata, atau production GO. Semua klaim tersebut tetap gate owner/fisik di luar software validation.

## Verifikasi lane

`npm run verify` final lane r1 dilaporkan exit `0`, typecheck PASS, exact-money static guard PASS, `1870/1870` tests PASS. Raw `npm-run-verify.log`, `npm-test.log`, dan `npm-run-verify-final.log` tidak committed karena rule `*.log`; ringkasan yang jujur tentang keterbatasan ini disimpan di `ops/migration-runbook-dryrun-2026-12/verify-log-preservation.txt`. Pada r2, probe `repo-verify` di dalam harness isolated long-path exit `0` sebelum chain drill reproduction, dan verification fresh terhadap deliverable r2 ini juga exit `0` dengan `1885/1885` tests PASS (`ops/migration-runbook-dryrun-r2-2026-12/final-verify-output.txt`). Secret scan transcript/evidence tidak menemukan private key atau validation secret plaintext.
