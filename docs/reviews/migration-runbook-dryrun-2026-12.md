# Validasi Dry-Run Exact-Money Production Migration Runbook — 2026-12

- Lane: `validate-migration-runbook-dry`
- Branch kerja: `x/validate-migration-runbook-dry`
- Tanggal evidence: 2026-12-16 UTC
- Sifat lane: validation-only; implementation surface **tidak diubah**.
- Runbook yang divalidasi: `docs/ops/exact-money-production-migration-runbook.md` (`sha256` tercatat di evidence JSON).

## Ringkasan eksekutif

**Verdict akhir: PENDING-FINAL-CHAIN** — section ini akan diganti dengan verdict final setelah chain 6.2 selesai.

Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

## Evidence artifact

Evidence berada di `ops/migration-runbook-dryrun-2026-12/`:

- `migration-runbook-dryrun-evidence.json` — evidence final machine-readable;
- `run-validation.mjs` — harness validation-only;
- `transcripts/` — generated PowerShell script plus stdout/stderr scrubbed per langkah;
- `npm-run-verify.log` dan `npm-test.log` — bukti verification repo independen;
- `preliminary-*.json` — evidence iterasi harness/gagal yang menunjukkan ordering harness, interference `E:`, dan interference writer lane parallel; ini bukan verdict implementation.

## Metodologi validasi

Validasi mengikuti pola `docs/reviews/key-custody-validation-2026-12.md`: block PowerShell runbook diekstrak apa adanya, disimpan sebagai transcript `.ps1`, dan dieksekusi dengan `powershell -NoProfile -ExecutionPolicy Bypass -File`. Scaffolding dibatasi pada fixture disposable, assignment operator-value yang memang diperintahkan runbook untuk diganti, secret non-interaktif melalui environment, penanda exit, serta cleanup. Helper dan sequence 6.2 digabung dalam satu scope PowerShell karena keduanya adalah dua fenced block yang saling bergantung.

Environment disposable memakai SQLite fixture schema-25 sintetis, credential owner/device ephemeral, installation id sintetis, drive `E:` temporary via `subst` ke NTFS ephemeral, signing key Ed25519 ephemeral, recovery key RSA-3072 ephemeral, catalog/backup/scratch/artifact root ephemeral. Tidak ada data produksi atau media owner nyata yang disentuh.

## Temuan utama sementara

1. `USB-ROOT-DIRECTORY-NOT-SPECIFIED`: runbook memakai `E:\KasirProtectedBackup` tetapi tidak pernah memerintahkan pembuatan direktori itu; implementation `usb-rotate` fail-closed bila root belum ada. Validation membuat direktori kosong disposable sebagai adaptation eksplisit.
2. `USB-EXPECTED-CASING-MISMATCH`: output aktual memakai lowercase `manifest=true payload=true signature=true`, bukan `manifest=True payload=True signature=True` seperti expected text runbook.
3. `PREWINDOW-BACKUP-COMMAND-MISSING`: preflight menuntut backup protected fresh/valid sebelum evidence pertama, dan section 5.2 mengasumsikan backup terbaru valid, tetapi migration runbook tidak memberi command eksplisit untuk membuat backup pre-window. Validation membuatnya melalui packaged `node src/backup/cli.ts create` sebagai adaptation.
4. `RECOVERY-AND-CATALOG-SEQUENCE-IMPLICIT`: recovery-key registration dan catalog configuration diperlukan agar protected backup/evidence berjalan, tetapi migration runbook hanya menunjuk custody runbook secara umum dan tidak memberi sequencing executable yang lengkap.
5. `TEST-COUNT-DRIFT`: runbook menyebut baseline `1847` tests; verification current HEAD pada lane ini PASS dengan `1870` tests. Ini drift dokumentasi pada surface non-frozen `tests/`, bukan perubahan implementation.
6. `FINAL-BACKUP-COMMAND-MISSING`: section 11 mewajibkan protected backup final dibuat/diverifikasi, tetapi tidak memberi command create/verify backup final setelah smoke check.
7. `WRITER-INVENTORY-HOST-WIDE`: preflight writer inventory fail-closed terhadap proses exact-money lane lain di host yang sama. Ini benar secara safety, tetapi validation parallel-host harus menunggu lane lain selesai; evidence interference disimpan di `preliminary-preflight-external-writer.json`.
8. `POWERLOSS-POWERWORK-LOST-AFTER-REBOOT`: verify command tidak executable di shell baru setelah boot ulang karena `$PowerWork` hanya di-assign pada block prepare; transcript `13-power-loss-verify` membuktikan exit 2 `argumen tidak valid dekat --work-dir` sebelum adaptation.
9. `POWERLOSS-DETACHED-WRITER-CLEANUP`: writer drill detached dapat survive abort/timeout dan membuat preflight berikutnya FAIL; writer fixture harus dibunuh manual. Runbook tidak memberi cleanup/incident command untuk abort sebelum verify.
10. `UNRESOLVED-EM9-DRILL-CHAIN-FAILURE`: adapter standalone PASS untuk keempat drill, tetapi di chain evidence EM-9 drill command gagal dengan stderr kosong setelah EM-9 control-DDL pass. Perlu lane debugging lanjutan; jangan klaim chain end-to-end PASS.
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
| preflight | PASS pada run bersih (`preliminary-power-prepare-timeout.json`); FAIL berulang pada host parallel karena writer lane lain � fail-closed terbukti |
| USB rotation | exit 0; payload/manifest/signature hash pass |
| power-loss prepare | command sendiri exit 0, tetapi detached writer menahan pipe harness sampai timeout; cleanup abort-sensitive |
| power-loss verify word-for-word | exit 2 karena `$PowerWork` hilang di shell baru; dengan re-assignment adaptation exit 0 setelah process-kill crash adaptation |
| literal chain 6.2 | EM-6/7/8 evidence+migration pass; EM-9 control-DDL pass ke schema 904; EM-9 evidence gagal pada drill command; chain stop sesuai helper |

Evidence final: `migration-runbook-dryrun-evidence.json` status `fail` karena chain berhenti di EM-9. Ini adalah hasil validasi yang berguna, bukan kegagalan harness semata.

## Batas klaim

Lane ini tidak mengklaim power pull fisik, UPS/hardware readiness, USB custody fisik owner, approval owner nyata, smoke POS operator nyata, atau production GO. Semua klaim tersebut tetap gate owner/fisik di luar software validation.

## Verifikasi lane

`npm run verify` final lane: exit `0`, typecheck PASS, exact-money static guard PASS, `1870/1870` tests PASS (`ops/migration-runbook-dryrun-2026-12/npm-run-verify-final.log`; log independen awal juga disimpan sebagai `npm-run-verify.log`). Secret scan transcript/evidence tidak menemukan private key atau validation secret plaintext.
