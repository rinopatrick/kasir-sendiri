# Runbook Automasi Owner — Migration Window Exact-Money

**Untuk siapa:** owner/operator toko non-teknis yang menjalankan kontrol backup/drill/smoke di mesin Windows toko. Dokumen ini bukan izin menjalankan migration window monolitik.
**Tujuan:** meminimalkan langkah manual. Empat script otomatis menggantikan checklist manual yang rawan salah.
**Aturan utama:** bila satu output `FAIL`, **STOP**. Jangan patch manual, jangan copy file database dengan Explorer, jangan lanjutkan window. Ikuti kolom "Tindakan" pada output atau hubungi teknisi dengan file evidence JSON yang dihasilkan script.

> **STATUS: sebagian superseded / pending-r2-program.** Script pre-flight, rotasi USB, power-loss drill, dan smoke tetap reusable sebagai kontrol umum, tetapi dokumen ini tidak boleh dipakai untuk membuka atau menjalankan window migration monolitik EM-6..EM-10. Scaling evidence membuktikan chain itu tidak feasible pada produksi ±2,9 juta sales. Tunggu runbook arsitektur pengganti dari program-r2.

## 0. Empat alat otomatis

| Alat | File yang dijalankan | Kapan dipakai |
| --- | --- | --- |
| Pre-flight check | `scripts\ops\preflight-check.cmd` | Sebelum window dibuka — memastikan mesin siap (backup valid, disk cukup, tidak ada proses penulis aktif, artifact siap) |
| Rotasi USB backup | `scripts\ops\usb-rotate.cmd` | Menyalin backup protected terbaru ke USB dengan verifikasi checksum |
| Power-loss hardware drill | `scripts\ops\power-loss-drill.cmd` | Drill fisik cabut listrik di hardware nyata, dua fase: `prepare` dan `verify` |
| Post-migration smoke check | `scripts\ops\post-migration-smoke.cmd` | Setelah migration selesai, sebelum traffic POS dibuka kembali |

Semua script:
- berjalan di Windows (double-click dari `cmd` atau ketik di terminal);
- memberi output per item: `PASS` atau `FAIL` dalam bahasa Indonesia, plus tindakan yang harus dilakukan;
- exit code `0` = semua PASS, `1` = ada FAIL, `2` = script sendiri gagal jalan.

Evidence JSON tidak disamaratakan:
- **Pre-flight check, rotasi USB, dan post-migration smoke** dapat menulis evidence JSON bila diberi `--report <path\file.json>` — **selalu pakai `--report`** untuk tiga script itu agar bukti tersimpan untuk gate migration. Evidence bersifat immutable: bila path yang diminta sudah ada, script menulis file baru dengan suffix `-2`, `-3`, dan seterusnya lalu mencetak path aktual; jangan mengedit atau menghapus evidence lama.
- **Power-loss hardware drill** tidak memakai `--report` untuk evidence akhir. Fase `verify` selalu menulis file tetap `power-loss-physical-evidence.json` di dalam `--work-dir`. File itu juga no-overwrite; gunakan work-dir baru untuk drill baru atau arsipkan evidence lama melalui custody sebelum mengulang di workdir yang sama.

## 1. Persiapan satu kali (sebelum hari-H)

1. Tentukan folder kerja ops, misalnya `D:\KasirOps\exact-money\NAMA-KOMPUTER`. Script memakai default ini; nama komputer diisi otomatis.
2. Pastikan database produksi ada di `D:\KasirSendiriData\kasir.sqlite` (atau catat path sebenarnya untuk dipakai sebagai `--db`).
3. Siapkan satu USB khusus backup, kosong atau berisi rotasi backup sebelumnya. Jangan pakai USB yang sama untuk file lain.
4. Siapkan UPS, catat **model UPS** dan **umur baterai dalam bulan** — wajib diisi saat drill power-loss.
5. Latihan sekali di luar jam operasional: jalankan pre-flight (bagian 2). Bila FAIL, selesaikan jauh sebelum window.

## 2. Pre-flight check — sebelum window dibuka

Jalankan dari root repo di mesin POS:

```bat
scripts\ops\preflight-check.cmd --report D:\KasirOps\preflight-report.json
```

Bila path tidak standar:

```bat
scripts\ops\preflight-check.cmd --db D:\KasirSendiriData\kasir.sqlite --backup-root D:\KasirOps\exact-money\NAMA-KOMPUTER\backup --ops-root D:\KasirOps\exact-money\NAMA-KOMPUTER --report D:\KasirOps\preflight-report.json
```

Yang diperiksa otomatis (satu baris PASS/FAIL per item):

| Item | Artinya untuk owner |
| --- | --- |
| `database-file` | File database ada di path yang benar |
| `database-integrity` | Database tidak korup (`integrity_check` ok, tanpa pelanggaran foreign key) |
| `backup-package` | Backup protected terbaru lengkap: hash payload, signature, inventory, dan anchor catalog valid — **tanpa perlu password** |
| `backup-freshness` | Backup tidak basi (default maksimal 24 jam) |
| `disk-space` | Ruang disk bebas cukup (default minimal 5 GB, ubah dengan `--min-free-gb`) |
| `process-inventory` | Tidak ada proses POS/backup/restore/migration/scheduler lain yang masih berjalan — syarat quiet window |
| `artifact-readiness` | Folder artifact em6..em10 siap ditulis evidence baru (immutable, tidak tertimpa) |
| `drill-adapter` | Adapter drill resmi ada dan memanggil empat drill |
| `em8-input-files` | File mapping policy dan approval transition siap bila diperlukan |

**FAIL umum dan tindakan:**
- *backup basi/tidak ada* → buat backup protected lewat lane resmi sebelum window.
- *proses writer terdeteksi* → tutup aplikasi POS/backup/scheduler yang disebut, tunggu, ulangi.
- *disk penuh* → kosongkan disk; jangan lanjut dengan ruang minim.

## 3. Rotasi USB backup

Cabang ini menyalin backup protected terbaru (terenkripsi + manifest + signature) ke USB dan memverifikasi ulang setiap checksum di media USB. Snapshot `.sqlite` plaintext **tidak pernah** disalin.

```bat
scripts\ops\usb-rotate.cmd --backup-root D:\KasirOps\exact-money\NAMA-KOMPUTER\backup --usb-root E:\ --operator-label "usb-safe-1" --report D:\KasirOps\usb-rotation-report.json
```

- `--usb-root` adalah drive USB (misal `E:\`). Paket ditulis ke `E:\kasir-backups\<backup-id>\`.
- Setiap file disalin lewat staging lalu diverifikasi byte-per-byte (sha256). Receipt checksum ditulis di samping paket.
- Bila output `FAIL`, jangan pakai copy manual lewat Explorer — itu melanggar custody. Perbaiki media lalu ulangi.
- Setelah PASS: catat di log custody sesuai `docs\runbooks\backup-key-custody.md` (siapa membawa USB, kapan, ke mana).

## 4. Power-loss hardware drill — hardware nyata

Drill ini dua fase dan **wajib dilakukan di mesin POS nyata di luar jam operasional**. Software tidak bisa dan tidak boleh mensimulasikan cabut listrik; `verify` adalah attestation owner atas tindakan fisik yang benar-benar terjadi.

### Fase A — prepare (sebelum cabut listrik)

```bat
scripts\ops\power-loss-drill.cmd --command prepare --work-dir D:\KasirOps\drill-power-loss-01
```

Script akan: membuat database drill terpisah (bukan database produksi), menyalakan writer burst, dan mencetak instruksi fisik bahasa Indonesia. **Baca instruksi itu, lalu benar-benar cabut listrik mesin saat writer berjalan.** Catat jam cabut dan jam nyala lagi.

### Fase B — verify (setelah mesin boot ulang)

```bat
scripts\ops\power-loss-drill.cmd --command verify --work-dir D:\KasirOps\drill-power-loss-01 --machine-label "kasir-depan-01" --ups-model "APC BX950" --battery-age-months 18 --witness "Nama Saksi" --power-pulled-at "2026-01-10T21:05:00+07:00" --power-restored-at "2026-01-10T21:11:00+07:00" --smoke-passed yes
```

Semua parameter evidence wajib diisi jujur. Script memverifikasi:
- database drill selamat dari power-loss (`integrity_check` ok);
- hanya batch yang committed yang terlihat; batch in-flight yang setengah jalan harus **tidak terlihat** (atomisitas SQLite);
- evidence fisik owner lengkap (UPS, umur baterai, saksi, jam cabut/pulih, smoke test sesudahnya).

Output PASS/FAIL per item plus file `power-loss-physical-evidence.json` di workdir — lampirkan sebagai hardware evidence untuk Gate 5 runbook produksi. Bila FAIL, drill harus diulang dengan media/UPS yang diperbaiki; jangan klaim kesiapan hardware tanpa PASS.

## 5. Post-migration smoke check — sebelum POS dibuka

Jalankan **setelah** migration selesai dan **sebelum** traffic POS dibuka:

```bat
scripts\ops\post-migration-smoke.cmd --db D:\KasirSendiriData\kasir.sqlite --report D:\KasirOps\post-smoke-report.json
```

Yang diperiksa: schema final 905, integritas database, marker retirement EM-10 `retired` dengan immutable report yang cocok, bentuk exact-only (tidak ada kolom uang legacy mutable), report migration em6/em7/em8/em10 lengkap dengan rejected rows nol, dan evidence backup final.

**Bila ada satu FAIL: STOP — jangan buka service POS.** Serahkan `post-smoke-report.json` ke teknisi.

## 6. Kumpulan perintah cepat (urutan hari-H)

```bat
REM 1. Sebelum window
scripts\ops\preflight-check.cmd --report D:\KasirOps\01-preflight.json

REM 2. Rotasi USB backup pre-migration
scripts\ops\usb-rotate.cmd --backup-root D:\KasirOps\exact-money\NAMA-KOMPUTER\backup --usb-root E:\ --operator-label "usb-safe-1" --report D:\KasirOps\02-usb.json

REM 3. Drill power-loss (jauh sebelum window, di luar jam operasional)
scripts\ops\power-loss-drill.cmd --command prepare --work-dir D:\KasirOps\drill-power-loss-01
REM    ... cabut listrik, boot ulang ...
scripts\ops\power-loss-drill.cmd --command verify --work-dir D:\KasirOps\drill-power-loss-01 --machine-label "kasir-depan-01" --ups-model "APC BX950" --battery-age-months 18 --witness "Saksi" --power-pulled-at "2026-01-10T21:05:00+07:00" --power-restored-at "2026-01-10T21:11:00+07:00" --smoke-passed yes

REM 4. Setelah migration, sebelum POS dibuka
scripts\ops\post-migration-smoke.cmd --db D:\KasirSendiriData\kasir.sqlite --report D:\KasirOps\04-post-smoke.json
```

## 7. Batasan yang tidak boleh dilanggar

- Script ini **membaca dan menyalin**, tidak mengubah database produksi; migration itu sendiri harus menunggu lane/runbook resmi program-r2. Runbook monolitik lama (`docs\ops\exact-money-production-migration-runbook.md`) hanya referensi historis.
- Jangan copy file `.sqlite` atau folder backup dengan Explorer/robocopy manual — hanya `usb-rotate.cmd` yang sah karena memverifikasi checksum dan tidak membawa plaintext.
- Evidence JSON output script adalah bukti gate; jangan diedit. Bila salah, ulangi script — file baru ditulis, bukan ditambal.
- Semua FAIL berarti STOP, bukan "coba lagi sampai berhasil" tanpa memperbaiki penyebab.
