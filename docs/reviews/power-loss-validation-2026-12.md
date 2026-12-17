# Validasi Power-Loss Drill End-to-End — 2026-12

- Lane: `validate-power-loss-drill`
- Branch kerja: `x/validate-power-loss-drill`
- Tanggal evidence: 2026-12-17 UTC
- HEAD saat validasi: `748586d6c42868c5ba478ea02358ccbc11a1ce26`
- Sifat lane: validation-only; implementation surface **tidak diubah**.

## Ringkasan eksekutif

**Verdict keseluruhan: PASS untuk recovery software crash-shaped yang divalidasi pada fixture disposable lokal, dengan deviasi/limitasi terdokumentasi. Ini bukan bukti kesiapan UPS, listrik, atau hardware POS nyata.**

Validasi mengeksekusi empat kelas crash/interruption:

1. **Mid-write power-loss drill resmi** lewat wrapper operator `scripts\ops\power-loss-drill.cmd`: `prepare` PASS, writer eksternal dibunuh paksa dengan `taskkill /PID /T /F`, lalu `verify` PASS untuk recovery SQLite, atomicity batch committed, rollback batch in-flight, dan kelengkapan form attestation. Label attestation sengaja menyatakan `NOT-A-PHYSICAL-UPS-SIMULATION`; PASS ini hanya membuktikan jalur software dan format evidence, bukan tindakan fisik cabut listrik.
2. **Canonical software drill** `node scripts/drill/run-drills.ts --drill power-loss ...`: PASS. Writer dibunuh saat burst; WAL recovery berjalan; process lock dapat diambil ulang; `integrity_check=ok`; foreign-key violations `0`; 24 batch committed lengkap; batch in-flight 25 tidak terlihat; stock projection konsisten; production tidak disentuh dan activation tidak dicoba.
3. **EM-10 retirement crash matrix** yang embedded pada canonical artifact: PASS pada enam checkpoint. Semua checkpoint sebelum commit kembali ke `pre-retirement`; checkpoint `after-commit` menjadi `post-retirement`; tidak ada mixed/partial state; seluruh termination eksternal.
4. **Mid-backup interruption** pada pembuatan protected backup: kill nyata saat plaintext snapshot sedang membesar membuat control-plane tetap konsisten dan tidak menghasilkan evidence sukses palsu. Retry `backup create` setelah kill exit 0. Namun kill meninggalkan plaintext snapshot `.sqlite` yang tidak tereferensikan inventory/catalog; dokumentasi operasional backup belum punya prosedur inspeksi/rekonsiliasi orphan semacam itu.

Satu percobaan tambahan untuk membunuh proses tepat setelah `.sig` muncul **kalah cepat** dengan implementasi: proses backup sudah exit 0 sebelum `taskkill` berdampak. Karena itu skenario tersebut hanya timing control, bukan bukti interruption pada jendela post-signature/catalog. Jendela akhir itu tetap tidak terbukti oleh lane ini.

Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`. Semua database, key custody, backup root, catalog, dan workdir drill berada di temporary disposable root yang dihapus setelah evidence dikumpulkan (`temporaryWorkRootRemoved=true`).

## Evidence artifact

Evidence machine-readable dan transcript CLI:

- `ops/power-loss-validation-2026-12/power-loss-validation-evidence.json` — evidence utama lintas skenario.
- `ops/power-loss-validation-2026-12/run-validation.mjs` — harness validasi disposable di area `ops/`.
- `ops/power-loss-validation-2026-12/software-power-loss-drill.evidence.json` — artifact schema-v1 canonical `run-drills`.
- `ops/power-loss-validation-2026-12/official-power-loss-physical-evidence.process-kill-simulation.json` — artifact fixed-name hasil `verify`, disalin keluar dari disposable workdir; nama file sengaja diberi suffix process-kill-simulation agar tidak terbaca sebagai hardware evidence.
- `ops/power-loss-validation-2026-12/transcripts/` — stdout/stderr CLI untuk prepare/verify, canonical drill, interrupted backup, dan retry backup.

Reproduksi lokal dari root repo:

```sh
node ops/power-loss-validation-2026-12/run-validation.mjs
```

Run final:

| Bukti | Nilai |
|---|---|
| status harness | `pass-with-documented-deviations` |
| full validation wall-clock | **56.577 ms** |
| Node | `v26.12.1` |
| platform | `win32` |
| app version | `0.1.0` |
| owner migration automation runbook SHA-256 | `20907029d921b4caa6f7acfbca9073463b4de841dd86c3db89b05e3b570133af` |
| production migration runbook SHA-256 | `b8e5bd1b02d20b3ce905a68ee0926d900dafa82f42dc46ca4390ced15d218dd1` |
| backup operations runbook SHA-256 | `c968a7df54c913d1eff1028f1c05f8da3e5c6c8dc00765f653e9467f781f1f54` |
| cleanup temporary workroot | `true` |

Assertion final harness:

| Assertion | Hasil |
|---|---|
| `officialPrepareVerifyPassedOnProcessKillSubstitution` | `true` |
| `canonicalSoftwareDrillPassed` | `true` |
| `migrationCrashMatrixPreOrPostOnly` | `true` |
| `midBackupControlPlaneIntact` | `true` |
| `midBackupNoFalseSuccessEvidenceInSnapshotKill` | `true` |
| `backupCreateRetryAfterKillPass` | `true` |

## Metodologi dan batas fixture

Validation menggunakan environment disposable yang dibuat dari implementation primitives tanpa mengubah implementation surface.

Yang nyata/end-to-end:

1. Official operator wrapper `.cmd` dipakai untuk `power-loss prepare` dan `verify`.
2. Database SQLite file-backed bermigrasi penuh dan writer burst nyata berjalan sebagai proses terpisah.
3. Writer resmi dibunuh eksternal memakai `taskkill /PID /T /F`, bukan sinyal kooperatif atau shutdown bersih.
4. Canonical `scripts/drill/run-drills.ts` dijalankan dengan artifact output nyata.
5. Enam child migration EM-10 dimatikan eksternal pada checkpoint yang memang disediakan implementation drill.
6. Protected backup fixture dibuat dengan production-style signing/recovery key registration, owner actor, dan catalog owner-approved pada path disposable.
7. `backup create` dijalankan melalui CLI implementation `node src/backup/cli.ts` dengan secret hanya lewat environment variable proses, bukan argumen command line.
8. Backup diperbesar memakai tabel padding disposable agar watcher dapat membunuh proses saat filesystem artifact sedang ditulis.

Batas penting:

- **Process kill bukan power loss fisik.** OS, filesystem cache, storage device, UPS, dan motherboard tetap hidup. Ini memvalidasi crash-shaped application recovery, bukan ketahanan listrik/hardware.
- Attestation fisik dalam official verify diisi label yang secara eksplisit menolak claim hardware (`validation-process-kill-not-pos-hardware`, `NOT-A-PHYSICAL-UPS-SIMULATION`). PASS pada item `physical-evidence` hanya berarti field form lengkap secara format; kebenaran fisik tetap tanggung jawab owner/saksi pada drill hardware nyata.
- Harness tidak menjalankan reboot Windows dan tidak menguji apakah shell operator perlu membuat ulang variabel PowerShell setelah reboot. Karena harness non-interaktif, `--work-dir` diberikan eksplisit pada kedua fase.
- Fixture backup padding memakai data `randomblob` dalam database disposable. Ini valid untuk memperlambat/menjadwalkan write, tetapi bukan ukuran database production.

## Skenario 1 — official `power-loss-drill.cmd prepare/verify`

| Fase | Exit | Wall-clock | Evidence transcript |
|---|---:|---:|---|
| `cmd.exe /c scripts\ops\power-loss-drill.cmd --command prepare --work-dir <disposable>` | 0 | 2.754 ms | `transcripts/official-powerloss-prepare.stdout.txt` |
| external writer termination `taskkill /PID 27916 /T /F` | taskkill exit 0 | — | evidence JSON |
| `cmd.exe /c scripts\ops\power-loss-drill.cmd --command verify ...` | 0 | 2.712 ms | `transcripts/official-powerloss-verify-after-writer-kill.stdout.txt` |

`prepare` mencetak instruksi fisik dalam Bahasa Indonesia sebagaimana runbook: owner diminta memakai mesin POS nyata, mencabut listrik di input UPS secara fisik, memulihkan listrik, boot, dan mencatat UPS/umur baterai/saksi/jam. Harness tidak mengikuti instruksi fisik itu; harness menggantinya dengan kill proses writer.

Pada artifact simulasi final, `--power-pulled-at` diisi timestamp aktual kill writer (`2026-12-17T01:20:37.162Z`) dan `--power-restored-at` diisi timestamp sesaat sebelum verify dimulai (`2026-12-17T01:20:37.417Z`). Keduanya hanya surrogate ordering untuk crash-shaped simulation, bukan waktu cabut/pulih listrik fisik.

State prepare:

| Field | Nilai |
|---|---|
| writer PID | `27916` |
| phase | `prepared` |
| database | `<disposable-workroot>\official-powerloss-workdir\power-loss.sqlite` |
| readiness artifact | `power-loss-writer-ready.json` |

`verify` menghasilkan empat item PASS:

| Item | Detail |
|---|---|
| Recovery SQLite setelah power-loss | `integrity_check=ok; foreign_key_violations=0; journal=wal; synchronous=2` |
| Batch committed tetap utuh | `24 batch committed lengkap 5 rows dan exact_minor cocok` |
| Batch in-flight rollback atomic | `partial_rows=0; partial_movements=0` |
| Evidence fisik owner/UPS | `attestation fisik lengkap; ini bukti owner, bukan simulasi software` |

Kesimpulan skenario: jalur software official prepare/verify berperilaku persis seperti kontrak software yang didokumentasikan ketika crash-shaped process kill menggantikan physical interruption. Namun output PASS **tidak boleh** dipakai sebagai Gate 5 hardware evidence. Gate tersebut tetap memerlukan drill fisik pada mesin POS nyata sesuai `docs/runbooks/owner-migration-automation.md` bagian 4.

## Skenario 2 — canonical software power-loss drill

Command:

```sh
node scripts/drill/run-drills.ts --drill power-loss --work-dir <disposable> --artifact ops/power-loss-validation-2026-12/software-power-loss-drill.evidence.json
```

Hasil:

| Bukti | Nilai |
|---|---|
| artifact status | `pass` |
| command exit | 0 |
| command wall-clock | 25.360 ms |
| production activation attempted | `false` |
| production data touched | `false` |
| committed batches before kill | **24** |
| rows per committed batch | **5** |
| in-flight batch | **25** |
| partial batch visible after recovery | `false` |
| process lock reacquired | `true` |
| journal mode | `wal` |
| synchronous | **2 / FULL** |
| WAL present after kill | `true` |
| WAL bytes after kill | **964.112** |
| integrity check | `ok` |
| foreign-key violations | **0** |
| all committed batches complete | `true` |
| exact-minor totals consistent | `true` |
| stock projection consistent | `true` |

Stock projection dan recompute sama persis: item `1`, location `1`, qty `360`, movement highwater `120`. Ini cocok dengan klaim `docs/architecture.md` §6.4 untuk power-loss: child writer dibunuh paksa saat write burst, WAL recovery berjalan, process lock dapat diambil ulang, integrity check ok, dan partial batch tidak terlihat.

## Skenario 3 — EM-10 retirement crash matrix

Canonical artifact yang sama memuat enam checkpoint crash EM-10. Semua child termination eksternal (`forcedTerminationAllExternal=true`), semua marker checkpoint tercapai, dan semua child benar-benar mati.

| Checkpoint | Expected | Observed | Integrity | FK violations | Exact rows preserved |
|---|---|---|---|---:|---|
| `after-legacy-drop` | `pre-retirement` | `pre-retirement` | `ok` | 0 | `true` |
| `during-copy-back` | `pre-retirement` | `pre-retirement` | `ok` | 0 | `true` |
| `before-report-insert` | `pre-retirement` | `pre-retirement` | `ok` | 0 | `true` |
| `after-report-insert` | `pre-retirement` | `pre-retirement` | `ok` | 0 | `true` |
| `before-commit` | `pre-retirement` | `pre-retirement` | `ok` | 0 | `true` |
| `after-commit` | `post-retirement` | `post-retirement` | `ok` | 0 | `true` |

Agregat matrix: status `pass`, partial state count **0**, wrong outcome count **0**, pre/post state only `true`, forced termination all external `true`.

Ini membuktikan crash recovery migration retirement pada fixture drill: sebelum commit tidak ada mixed state; setelah commit state post-retirement utuh. Ini tidak membuktikan bahwa migration production boleh diaktifkan; artifact sendiri menyatakan activation tidak dicoba dan production tidak disentuh.

## Skenario 4 — kill nyata saat snapshot backup sedang ditulis

Fixture memakai padding **134.217.728 byte** agar plaintext snapshot cukup lama berada dalam fase write. Watcher membunuh proses setelah file generated `.sqlite` melampaui 8 MiB dan sebelum `backup create` selesai.

| Bukti | Nilai |
|---|---|
| outcome class | `interrupted-before-backup-evidence-commit` |
| byte saat trigger | **10.674.176** |
| termination | `taskkill /PID 23004 /T /F` |
| interrupted child exit | **1** |
| plaintext snapshot setelah kill | **136.114.176 byte** |
| sidecar journal setelah kill | tidak ada pada run final |
| encrypted package `.ksbrpkg` | tidak ada |
| signed manifest | tidak ada |
| signature `.sig` | tidak ada |

File snapshot tumbuh dari 10,2 MiB saat watcher firing menjadi sekitar 129,8 MiB ketika kill selesai; ini menunjukkan watcher benar-benar menangkap fase write aktif. Tidak adanya journal pada run final berarti proses kemungkinan sudah melewati close/commit snapshot lokal, tetapi tetap sebelum encrypted package/evidence commit karena `.ksbrpkg`, manifest, `.sig`, inventory, custody, dan audit semuanya belum ada.

Control-plane source database setelah kill:

| Check | Nilai |
|---|---:|
| `backup_inventory` rows | **0** |
| payload-protection rows | **0** |
| catalog-anchor mirror rows | **0** |
| custody event rows | **0** |
| `backup_create` audit rows | **0** |
| integrity check | `ok` |
| foreign-key violations | **0** |
| journal mode | `wal` |
| synchronous | **2** |

Kesimpulan positif:

1. Tidak ada inventory/custody/audit/catalog evidence yang salah mengklaim backup sukses.
2. Database sumber tetap valid menurut SQLite integrity/foreign-key check.
3. Retry `backup create` setelah kill exit 0 dan menghasilkan backup baru `4bcadb1f-94bd-4fbe-849b-b1305fa839a2` dalam 4.274 ms.

Deviasi/hygiene finding:

- Satu plaintext snapshot `.sqlite` berukuran 136.114.176 byte tetap ada di backup root disposable tanpa inventory/catalog/custody context.
- Ini bukan false-success evidence dan tidak merusak control-plane. Namun file tersebut adalah plaintext database snapshot yang tidak terikat pada backup identity, sehingga operator tidak punya prosedur terdokumentasi untuk membedakannya dari artifact sah, memutuskan apakah boleh dihapus, atau mencatat rekonsiliasinya.
- Pada backup yang sukses, plaintext `.sqlite` memang tetap ada sebagai anggota protected backup lokal. Jadi exposure ini tidak sepenuhnya baru; masalah utamanya adalah **orphan/unreferenced artifact** dan tidak adanya runbook cleanup/reconciliation pasca-interruption.
- Implementation mempunyai cleanup best-effort pada exception kooperatif (`catch` menghapus written paths/artifact root), tetapi process kill/power crash memang tidak memberi kesempatan cleanup tersebut berjalan. Karena itu orphan ini adalah residual crash-window yang harus diurus prosedur operasional, bukan bug transaksi database.

Finding ini dicatat sebagai `BACKUP-INTERRUPT-ORPHAN-PLAINTEXT-SNAPSHOT` severity `medium`. Tidak ada implementation fix yang dilakukan karena implementation surface frozen.

## Skenario 5 — percobaan kill di signed artifact stage

Fixture kedua memakai padding **25.165.824 byte** dan watcher membunuh proses segera ketika `.sig` terlihat. Hasilnya bukan interruption valid:

| Bukti | Nilai |
|---|---|
| outcome class | `watcher-too-late-backup-create-completed-before-kill` |
| `.sig` observed | 88 byte |
| child exit | **0** |
| inventory rows | **1** |
| payload-protection rows | **1** |
| catalog-anchor mirror rows | **1** |
| custody rows | **1** |
| backup-create audit rows | **1** |
| `.sqlite` / `.ksbrpkg` / manifest / `.sig` | semua ada dan lengkap sebagai paket sukses |

Dengan kata lain, implementasi menyelesaikan commit evidence sangat cepat setelah `.sig` terlihat; `taskkill` tidak sempat memotong jendela post-signature/catalog. Retry `backup create` tetap exit 0 dan database tetap konsisten, tetapi skenario ini tidak dapat dipakai untuk menyimpulkan perilaku bila crash benar-benar terjadi di antara signature, catalog append, dan inventory commit.

Karena adversarial review sebelumnya memang menandai kemungkinan orphan catalog anchor/control-plane inconsistency pada jendela tersebut, lane ini membiarkan pertanyaan itu **terbuka**. Tidak ada bukti baru yang mengkonfirmasi atau menyangkal bug implementation pada jendela akhir itu. Validation lanjutan memerlukan fault-injection seam yang deterministic atau interposisi filesystem/process scheduling; lane ini tidak menambah seam ke `src/` karena freeze.

## Matriks keputusan akhir

| Area | Kontrak terdokumentasi | Evidence lane | Keputusan |
|---|---|---|---|
| Official power-loss software path | prepare membuat drill DB/writer; verify menguji integrity + atomicity + attestation | PASS setelah external writer kill | **PASS software-only** |
| Physical UPS/hardware readiness | owner harus cabut listrik fisik dan mengisi attestation jujur | tidak dieksekusi | **TIDAK TERBUKTI / tetap wajib drill hardware** |
| Canonical power-loss drill | kill writer during burst, WAL recovery, lock reacquired, partial batch invisible | semua evidence pass | **PASS** |
| EM-10 crash matrix | pre-commit selalu pre-retirement; after-commit post-retirement; no partial/mixed | enam checkpoint pass | **PASS** |
| Mid-backup interruption | tidak ada kontrak eksplisit rinci; expectation aman: no corruption/no false success | control-plane intact; no false success; retry pass; orphan plaintext remains | **PASS dengan deviasi dokumentasi/hygiene** |
| Post-signature/catalog backup crash window | perlu dibuktikan bila ingin mengklaim seluruh mid-backup matrix | watcher terlambat; tidak ada interruption valid | **TIDAK TERBUKTI** |

## Deviasi dan rekomendasi

### 1. `BACKUP-INTERRUPT-ORPHAN-PLAINTEXT-SNAPSHOT` — medium

Kill nyata sebelum evidence commit meninggalkan plaintext snapshot orphan. Control-plane benar tidak mencatat sukses, tetapi `docs/ops/backup-operations-runbook.md` belum memberi prosedur owner/operator untuk:

1. mendeteksi file backup yang tidak punya inventory/catalog linkage;
2. memutuskan apakah file itu artifact partial dari interrupted create;
3. menangani plaintext snapshot tanpa membuka/menyalin isinya;
4. mencatat keputusan cleanup dalam custody/audit lane yang sah.

Rekomendasi dokumentasi lanjutan: tambahkan prosedur rekonsiliasi orphan backup artifacts yang owner-approved. Jangan mengubah implementation dalam lane ini.

### 2. `BACKUP-LATE-STAGE-KILL-WINDOW-NOT-PROVEN` — info/coverage limitation

Window antara signature/package finalization, catalog append, dan inventory commit terlalu cepat untuk dipotong oleh watcher `.sig` + `taskkill`. Klaim “mid-backup” di lane ini valid untuk early snapshot/write stage, bukan seluruh pipeline backup.

Rekomendasi validation lanjutan: rancang fault-injection deterministic yang tidak melanggar freeze, misalnya controlled test seam yang sudah ada, interposisi filesystem pada harness terpisah, atau crash matrix backup eksplisit. Jika seam implementation baru dibutuhkan, itu harus menjadi lane implementation terpisah dengan owner approval, bukan diubah diam-diam di sini.

### 3. `PHYSICAL-POWER-BOUNDARY-NOT-VALIDATED` — info/scope boundary

Semua termination adalah process kill dalam OS yang tetap hidup. Ini tidak menguji kehilangan power saat filesystem cache/device flush belum selesai, behavior UPS/battery, reboot Windows dan reacquisition process lock setelah boot nyata, atau kebenaran attestation owner/saksi.

Rekomendasi operasional: tetap jalankan drill hardware dua fase persis di `docs/runbooks/owner-migration-automation.md` bagian 4 pada mesin POS nyata sebelum migration production. Software PASS di lane ini hanya precondition evidence, bukan substitusi hardware drill.

## Verifikasi repo lane

Dependensi diinstal dengan `npm ci --ignore-scripts`: 27 packages, 0 vulnerabilities, tanpa perubahan `package.json`/`package-lock.json`.

`npm run verify` dijalankan dua kali:

| Run | Hasil | Catatan |
|---|---|---|
| 1 | **gagal**, 1882 pass / 3 fail, duration 223.157 ms | performance smoke timing-sensitive `scoped list p95 294.2218ms > 250ms`, multi-process barrier timeout pada concurrency test, dan preflight process-inventory JSON parse transien `Bad control character in string literal` |
| 2 | **pass**, 1885 pass / 0 fail, duration 140.775 ms, exit 0 | typecheck dan exact-money static check juga pass |

Ketiga file yang gagal pada run pertama juga dijalankan isolated setelah itu dan pass:

- `node --test tests/ops-owner-cli.test.ts` — 5/5 pass.
- `node --test tests/edge-idempotency-concurrent-conflict.test.ts` — 1/1 pass.
- `node --test tests/accounting-performance.test.ts` — 2/2 pass.

Interpretasi verification: baseline akhir hijau pada run full fresh kedua. Namun failure pertama bukan disembunyikan: performance wall-clock flake serupa sudah pernah didokumentasikan sebagai R6-11; barrier timeout juga timing-sensitive; sedangkan preflight JSON parse gagal hanya pada full-suite run pertama dan tidak tereproduksi isolated maupun pada full run kedua, jadi akar pastinya belum dibuktikan oleh lane ini. Tidak ada implementation fix yang dilakukan karena freeze.

## Kesimpulan

Perilaku software yang terdokumentasi untuk writer crash, WAL recovery, transaction atomicity, process-lock reacquisition, dan EM-10 crash matrix **terbukti sesuai** pada fixture disposable. Backup interruption pada early snapshot stage juga aman dalam arti tidak ada corruption control-plane, tidak ada false-success evidence, dan retry berhasil.

Namun lane ini secara eksplisit **tidak** membuktikan kesiapan hardware/UPS dan **tidak** membuktikan crash window post-signature/catalog backup. Temuan implementasi/operasional yang perlu ditindaklanjuti adalah dokumentasi rekonsiliasi orphan plaintext snapshot setelah backup interruption. Implementation surface tetap beku dan tidak diubah.
