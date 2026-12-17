# Validasi Longitudinal Backup Chain — 2026-12

> **Catatan test-count:** exact count pada dokumen ini adalah **lane-time evidence** pada merge order/HEAD saat lane berjalan, bukan invariant current. Gate current adalah `npm run verify` exit 0 dan `fail 0`.


- Lane: `validate-backup-longitudinal`
- Branch kerja: `x/validate-backup-longitudinal`
- Base evidence: commit `8b3e52c2cdb80a75fe4bf5672e576d0363ed9afb`
- Tanggal evidence: 2026-12-17 UTC
- Sifat lane: validation-only; `src/`, `scripts/`, `package.json`, dan `package-lock.json` **tidak diubah**.

## Ringkasan eksekutif

**Verdict keseluruhan: PASS untuk kesehatan longitudinal backup chain pada fixture operasional disposable.**

Tujuh siklus backup-verify-restore yang merepresentasikan tujuh hari operasional berhasil dijalankan berurutan dengan data yang tumbuh setiap hari. Pada setiap siklus:

1. Protected backup database-only dibuat lewat CLI operator resmi.
2. Authenticity verification pass untuk payload hash, manifest hash, signature, dan catalog anchor.
3. Protected restore drill pass di scratch terisolasi, termasuk decrypt encrypted payload, plaintext SHA-256 match, SQLite `integrity_check`, semantic smoke, continuity enforcement, dan negative tamper case.
4. Tidak ada production activation dan tidak ada production data yang disentuh.
5. Catalog JSONL tetap continuous setelah setiap siklus.
6. Rotasi USB simulasi memakai script resmi `scripts/ops/usb-rotate.ts` pada hari 2, 3, 5, dan 7, bergantian USB-A/USB-B, tanpa plaintext `.sqlite` di media USB.

Pertumbuhan ukuran backup terprediksi dan sangat linear terhadap jumlah row bisnis: regresi payload terhadap cumulative business rows memiliki slope **195,169 byte/row** dengan **R² 0,999831**. Verify wall-time tidak menunjukkan ledakan: rentang **1.090,861–1.440,018 ms**, max/min **1,320×**, dan slope regresi terhadap ukuran snapshot tetap jauh di bawah batas runaway (**+94,958 ms/MiB**).

Ini bukan klaim kapasitas toko besar; ini adalah bukti longitudinal operational-smoke bahwa chain backup tidak terdegradasi ketika siklus diulang dan data tumbuh.

## Relasi dengan audit sebelumnya

Lane ini sengaja membangun di atas audit yang sudah ada dan tidak menduplikasi scope mereka:

- `docs/reviews/backup-restore-e2e-audit-2026-12.md` sudah membuktikan restore drill v24/v25-era, tamper rejection, legacy forward-migration, serta gap external attachment bytes pada USB.
- `docs/reviews/backup-retention-validation-2026-12.md` sudah memvalidasi retention/pruning, successor verification, TOCTOU, dan ENOSPC behavior.
- `docs/reviews/restore-drill-validation-2026-12.md` sudah memvalidasi restore drill backend end-to-end, boot server dari hasil restore, POS smoke, dan measured RTO.

Delta lane ini adalah **waktu dan repetisi**: chain backup-verify-restore dijalankan berulang selama tujuh simulated days pada satu installation disposable yang sama, dengan data bertumbuh dan rotasi USB intermittent, lalu diukur sebagai deret longitudinal.

## Evidence artifact

Evidence machine-readable dan transcript CLI:

- `ops/backup-longitudinal-2026-12/backup-longitudinal-evidence.json` — evidence utama per siklus, metrik growth, timing, catalog continuity, USB state, cleanup, dan deviations.
- `ops/backup-longitudinal-2026-12/run-validation.mjs` — harness validasi disposable di area `ops/`.
- `ops/backup-longitudinal-2026-12/transcripts/` — stdout/stderr untuk 25 command resmi: 7 create, 7 verify, 7 restore drill, dan 4 rotasi USB.

Reproduksi lokal dari root repo:

```sh
node ops/backup-longitudinal-2026-12/run-validation.mjs
```

Run final:

| Bukti | Nilai |
|---|---:|
| status harness | `pass` |
| jumlah siklus | **7** |
| full validation wall-clock | **32.433 ms** (± **32,4 detik**) |
| Node | `v26.12.1` |
| platform | `win32` |
| cleanup temporary workroot | `true` |
| final catalog head SHA-256 | `a43220a44798163072d4d2732370782cdb1ad626eabbc16a4eb36d308c658d5e` |

## Metodologi dan batas fixture

Environment dibuat disposable di `%TEMP%` dan dihapus setelah evidence ditulis. Tidak ada database production, key production, catalog production, atau USB fisik yang disentuh.

Yang nyata/end-to-end:

1. Database SQLite file-backed bermigrasi penuh ke schema production saat ini.
2. Owner user/device valid untuk CLI backup.
3. Production-style signing key custody dibuat pada disposable data root.
4. RSA recovery key dan Ed25519 signing key terdaftar melalui implementation primitives.
5. Catalog owner-controlled/write-protected/separated dikonfigurasi pada disposable path.
6. Backup dibuat lewat command resmi `node src/backup/cli.ts create`.
7. Verify dilakukan lewat command resmi `node src/backup/cli.ts verify`.
8. Restore drill dilakukan lewat command resmi `node src/backup/cli.ts drill` ke scratch root terpisah dengan recovery private key ephemeral.
9. USB rotation dilakukan lewat script resmi `node scripts/ops/usb-rotate.ts` ke dua direktori disposable yang merepresentasikan USB-A dan USB-B.
10. Catalog JSONL dibaca ulang setiap siklus dengan parser implementation yang menolak sequence gap, previous-hash mismatch, duplicate manifest anchor, dan non-monotonic backup sequence.

Data growth fixture:

- Setiap simulated day menambahkan **1.209 row bisnis** secara deterministic:
  - 4 item baru,
  - 4 purchase movements,
  - 1 cash session,
  - 400 sale documents,
  - 400 payment allocations,
  - 400 sale movements.
- Total akhir: **8.463 row bisnis**, termasuk **2.800 sale documents**.
- Fixture memakai SQL langsung ke tabel SQLite produksi agar growth deterministic dan repeatable. Ini menguji backup chain atas data operasional yang bertumbuh; bukan benchmark browser/POS workflow.

## Hasil per siklus

| Hari simulasi | Tanggal fixture | Rows bisnis kumulatif | Sales | Snapshot bytes | Payload bytes | Create wall ms | Verify wall ms | Restore internal ms | Restore status | Rotasi USB |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---|---|
| 1 | 2026-12-10 | 1.209 | 400 | 2.015.232 | 2.016.230 | 1.205,073 | 1.090,861 | 92 | pass | — |
| 2 | 2026-12-11 | 2.418 | 800 | 2.244.608 | 2.245.606 | 1.365,460 | 1.199,365 | 92 | pass | USB-A |
| 3 | 2026-12-12 | 3.627 | 1.200 | 2.469.888 | 2.470.886 | 1.270,095 | 1.406,503 | 127 | pass | USB-B |
| 4 | 2026-12-13 | 4.836 | 1.600 | 2.707.456 | 2.708.454 | 1.334,760 | 1.332,155 | 112 | pass | — |
| 5 | 2026-12-14 | 6.045 | 2.000 | 2.957.312 | 2.958.310 | 1.373,185 | 1.440,018 | 109 | pass | USB-A |
| 6 | 2026-12-15 | 7.254 | 2.400 | 3.190.784 | 3.191.782 | 1.243,870 | 1.239,375 | 148 | pass | — |
| 7 | 2026-12-16 | 8.463 | 2.800 | 3.424.256 | 3.425.254 | 1.635,368 | 1.255,854 | 126 | pass | USB-B |

Semua siklus juga memenuhi komponen berikut:

| Komponen restore/verify | Hasil lintas 7 siklus |
|---|---|---|
| verify `payloadHashMatch` | `true` pada 7/7 |
| verify `manifestHashMatch` | `true` pada 7/7 |
| verify `signatureValid` | `true` pada 7/7 |
| verify `catalogAnchorValid` | `true` pada 7/7 |
| restore `integrityCheckResult` | `pass` pada 7/7 |
| restore `semanticSmokeResult` | `pass` pada 7/7 |
| restore `continuityEnforcementResult` | `pass` pada 7/7 |
| restore `negativeTamperResult` | `pass` pada 7/7 |
| encrypted payload decryption | proved pada 7/7 |
| plaintext SHA-256 match | `true` pada 7/7 |
| production activation attempted | `false` pada 7/7 |
| production data touched | `false` pada 7/7 |

## Analisis longitudinal

### 1. Tidak ada degradation chain

Tidak ada indikasi degradasi lintas waktu:

- backup sequence inventory contiguous `1..7` pada akhir run;
- semua inventory rows berstatus `verified`;
- setiap backup memiliki package lengkap berisi plaintext snapshot internal `.sqlite`, encrypted payload `.ksbrpkg`, signed manifest `.manifest.v2.json`, dan signature `.sig` di protected backup root;
- setiap restore drill berakhir `pass`;
- negative tamper case tetap ditolak pada setiap siklus;
- tidak ada production activation atau production mutation.

### 2. Growth ukuran linear dan terprediksi

Snapshot bytes dan encrypted payload bytes naik ketat setiap hari:

| Increment antar-hari | Bytes |
|---|---:|
| day 1 → 2 | 229.376 |
| day 2 → 3 | 225.280 |
| day 3 → 4 | 237.568 |
| day 4 → 5 | 249.856 |
| day 5 → 6 | 233.472 |
| day 6 → 7 | 233.472 |

Regresi linear terhadap cumulative business rows:

| Metrik | Snapshot | Payload terenkripsi |
|---|---:|---:|
| slope | **195,169 byte/row** | **195,169 byte/row** |
| intercept | 1.771.812,571 byte | 1.772.810,571 byte |
| R² | **0,999831** | **0,999831** |

Variasi increment adalah granularity page SQLite, bukan penyimpangan chain: payload terenkripsi mengikuti snapshot byte-for-byte dengan overhead envelope konstan sekitar 998 byte.

### 3. Verify time tidak meledak

Verify CLI wall-time per hari:

`1.090,861 / 1.199,365 / 1.406,503 / 1.332,155 / 1.440,018 / 1.239,375 / 1.255,854 ms`

Ringkasan:

| Metrik | Nilai |
|---|---:|
| minimum | 1.090,861 ms |
| maksimum | 1.440,018 ms |
| max/min | **1,320×** |
| slope regresi terhadap MiB snapshot | **+94,958 ms/MiB** |
| batas runaway harness | `< 5.000 ms` dan slope `< 1.000 ms/MiB` |
| verdict | tidak ada runaway |

Restore internal duration berada pada rentang **92–148 ms** dengan slope **+30,964 ms/MiB**. Ini konsisten dengan biaya decrypt/write/validate yang mendekati linear pada rentang fixture, bukan pertumbuhan eksplosif.

Catatan penting: wall-time CLI verify/restore pada fixture beberapa MiB didominasi startup Node/process. Angka ini valid sebagai operational smoke signal longitudinal, tetapi bukan benchmark kapasitas besar.

### 4. Catalog konsisten lintas waktu

Catalog diperiksa setelah setiap siklus, bukan hanya di akhir.

| Bukti | Nilai akhir |
|---|---:|
| total anchors | **21** |
| manifest anchors | **7** |
| verification anchors | **14** |
| manifest anchor per backup | 1/1 untuk 7 backup |
| verification anchor coverage | semua backup tercakup |
| sequence contiguous | true setiap siklus |
| previous-anchor hash chain | valid setiap siklus |
| catalog head SHA-256 | `a43220a44798163072d4d2732370782cdb1ad626eabbc16a4eb36d308c658d5e` |

Jumlah 21 anchor sesuai mekanisme lane: setiap hari menambahkan 1 manifest anchor, 1 verification anchor dari verify eksplisit, dan 1 verification anchor dari authenticity gate di dalam restore drill.

### 5. Rotasi USB intermittent sehat

Rotasi dilakukan pada hari 2, 3, 5, dan 7:

| Hari | Media | Delta file | Delta bytes |
|---:|---|---:|---:|
| 2 | USB-A | 4 | 2.248.416 |
| 3 | USB-B | 4 | 2.473.696 |
| 5 | USB-A | 4 | 2.961.120 |
| 7 | USB-B | 4 | 3.428.064 |

Delta 4 file per rotasi adalah 3 file package portable (`.ksbrpkg`, `.manifest.v2.json`, `.sig`) plus 1 rotation receipt. Hasil akhir:

| Media | File count | Encrypted payload | Manifest | Signature | Receipt | Plaintext `.sqlite` |
|---|---:|---:|---:|---:|---:|---:|
| USB-A | 8 | 2 | 2 | 2 | 2 | **0** |
| USB-B | 8 | 2 | 2 | 2 | 2 | **0** |

Digest tree media yang sedang tidak dipakai tidak berubah selama rotasi media lain. Ini menunjukkan rotation tidak menulis lintas media dan tidak ada overwrite package lama.

## Deviasi dan batas validasi

1. `LONGITUDINAL-SMALL-FIXTURE-TIMING-BOUNDARY` — fixture tumbuh dari sekitar 2 MiB menjadi sekitar 3,4 MiB selama tujuh hari dense simulation. Verify wall-clock membuktikan tidak ada runaway pada operational smoke range ini, tetapi bukan capacity benchmark untuk database toko besar.
2. `LONGITUDINAL-SQL-FIXTURE-BOUNDARY` — growth harian dibuat sebagai deterministic SQL fixture pada tabel inventory/sale/payment nyata, bukan browser-driven POS shift. POS end-to-end restore behavior sudah divalidasi di `restore-drill-validation-2026-12.md` dan tidak diduplikasi di lane ini.
3. `LONGITUDINAL-DATABASE-ONLY-COVERAGE-BOUNDARY` — chain longitudinal ini memakai protected backup database-only. External attachment-byte portability over USB tetap di luar scope lane ini karena audit backup/restore sebelumnya sudah mendokumentasikan gap implementation tersebut.
4. USB-A/USB-B adalah direktori disposable yang mensimulasikan removable media, sesuai mandat lane. Tidak ada klaim behavior USB fisik, flush hardware, atau media removal safety.

Tidak ada implementation regression baru yang ditemukan dalam lane ini.

## Kesimpulan

Pada boundary fixture ini, backup chain KasirSendiri sehat secara longitudinal:

- **integrity/authenticity tidak terdegradasi** setelah tujuh siklus;
- **restore tetap pass** pada setiap generasi backup;
- **growth ukuran sangat linear** terhadap row bisnis;
- **verify/restore timing tetap bounded** tanpa sinyal eksplosif;
- **catalog continuity konsisten** dari awal sampai akhir;
- **rotasi USB intermittent** menghasilkan package portable terenkripsi yang konsisten tanpa plaintext database.

Lane ini tidak mengubah implementation surface dan tidak menutup gap eksternal attachment bytes yang sudah didokumentasikan pada audit sebelumnya.
