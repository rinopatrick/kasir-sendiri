# Validasi Restore Drill End-to-End Penuh — 2026-12

- Lane: `validate-restore-drill-full`
- Branch kerja: `x/validate-restore-drill-full`
- Tanggal evidence: 2026-12-16 UTC
- Sifat lane: validation-only; implementation surface **tidak diubah**.

## Ringkasan eksekutif

**Verdict keseluruhan: PASS untuk restore drill backend end-to-end pada fixture validasi lokal.**

Measured RTO nyata pada run final:

| Metrik | Wall-clock terukur | Definisi |
|---|---:|---|
| **Service restore RTO** | **1.505,726 ms** (± **1,506 detik**) | protected restore drill + materialisasi database ke lokasi terpisah + boot server + login operator hasil restore + buka drawer + sale POS pertama berhasil |
| **Operational recovery RTO** | **1.581,348 ms** (± **1,581 detik**) | service restore RTO + replay idempoten sale + tutup drawer |
| Full validation wall-clock | **5.638 ms** (± **5,638 detik**) | owner drill script + setup controlled source + create/verify backup + restore + boot + smoke POS + shutdown |

Angka ini adalah **measured drill RTO**, bukan SLA produksi. Fixture database berukuran **1.761.280 byte**, berjalan lokal pada Windows/Node `v26.12.1`, dan tidak mewakili data toko produksi berskala besar, media USB lambat, atau prosedur manusia membaca runbook.

Yang terbukti pada run final:

1. Script drill owner `scripts/drill/run-drills.ts --drill restore` selesai `exitCode=0` dan artifact berstatus `pass`.
2. Protected backup format v2 terenkripsi dan bertanda tangan; authenticity verification pass pada payload hash, manifest hash, signature, dan catalog anchor.
3. Protected restore drill pass, termasuk scratch restore, integrity check, semantic smoke, continuity enforcement, negative tamper case, destination isolation, schema/app/installation compatibility, dan plaintext SHA-256 match.
4. Owner script juga membuktikan semantic equality database-wide: **111 tabel** dibandingkan, row count dan checksum cocok; exact minor probes cocok; dua attachment blob active/quarantined hash cocok.
5. Forward-restore matrix legacy owner script pass untuk schema **v7, v11, v19, v23 → v25**.
6. Database hasil decrypt protected package dimaterialisasi ke data root terpisah; server produksi-style `node src/server/index.ts` benar-benar boot dari file tersebut.
7. Operator yang ikut terestore login HTTP 200, membuka drawer HTTP 201, membuat sale exact HTTP 201, replay idempoten mengembalikan sale ref yang sama, dan menutup drawer dengan difference `0`.
8. Setelah smoke, database restored tetap `PRAGMA integrity_check = ok` dan sale smoke benar-benar ada.

Tidak ada production restore activation yang diuji atau diklaim: `productionActivationAttempted=false` dan `productionDataTouched=false`.

## Evidence artifact

Evidence machine-readable:

- `ops/restore-drill-validation-2026-12/restore-drill-validation-evidence.json` — phase timing, RTO, smoke POS, post-smoke database checks, findings.
- `ops/restore-drill-validation-2026-12/owner-restore-drill-artifact.json` — artifact resmi yang dihasilkan script drill owner.
- `ops/restore-drill-validation-2026-12/run-validation.mjs` — harness validasi di area `ops/` yang menjalankan owner script lalu mengukur fase boot/POS smoke tanpa mengubah implementation surface.

Reproduksi lokal dari root repo:

```sh
node ops/restore-drill-validation-2026-12/run-validation.mjs
```

Harness itu menjalankan owner drill command berikut sebagai fase pertama:

```sh
node scripts/drill/run-drills.ts --drill restore \
  --work-dir <temp-work-dir> \
  --artifact ops/restore-drill-validation-2026-12/owner-restore-drill-artifact.json
```

## Relasi dengan audit restore sebelumnya

`docs/reviews/legacy-restore-ui-validation-2026-12.md` sudah memvalidasi legacy forward-restore dari permukaan UI/CLI dan mendokumentasikan gap operator-facing di sana. Lane ini sengaja tidak menduplikasi browser UI click-through atau negative CLI exit-semantics tersebut.

Delta lane ini dibanding audit sebelumnya:

1. Menjalankan artifact drill owner terbaru secara langsung dan menyimpan artifact resmi di `ops/`.
2. Mengukur wall-clock per fase create/verify/restore/boot/smoke secara eksplisit.
3. Boot server nyata dari database hasil restore di data root terpisah.
4. Melakukan smoke POS nyata melalui HTTP API: login, drawer open, exact sale, idempotent replay, drawer close.
5. Melaporkan measured RTO numerik.

## Metodologi validasi

Ada dua lapis evidence.

### 1. Owner restore drill script

Script owner yang existing digunakan apa adanya. Script ini membuat fixture working copy, protected backup dengan attachment external bytes, verify, restore drill, tamper negative, destroy/readback comparison, dan forward-restore matrix legacy. Script tidak diubah.

Hasil owner drill final:

| Bukti | Nilai |
|---|---|
| owner script exit | `0` |
| owner script wall-clock | **3.214,171 ms** |
| artifact status | `pass` |
| protected drill status | `pass` |
| protected drill duration internal owner | **154 ms** pada owner script; controlled database-only restore drill melaporkan service `83 ms` dan wall-clock harness `96,593 ms` |
| production activation | tidak dicoba |
| production data touched | `false` |
| working copy destroyed before restore | `true` |
| destroyed working copy unusable | `true` (`file is not a database`) |
| restored path isolated from source | `true` |

Semantic equality owner drill:

| Dimension | Hasil |
|---|---|
| domain compared tables | 17, cocok |
| database-wide compared tables | **111**, cocok |
| exact minor probes | cocok |
| attachment byte hashes | cocok untuk active + quarantined blob |
| database-wide checksum mismatches | `[]` |

Legacy forward-restore matrix:

| Source schema | Target schema | Status | Duration |
|---:|---:|---|---:|
| 7 | 25 | pass | 179 ms |
| 11 | 25 | pass | 183 ms |
| 19 | 25 | pass | 143 ms |
| 23 | 25 | pass | 268 ms |

### 2. Controlled server-boot validation fixture

Owner script membuktikan restore correctness, tetapi tidak boot server POS dari hasil restore dan tidak memberi timing terpisah untuk setiap fase yang diminta lane. Karena implementation surface frozen, lane menambahkan harness validasi di `ops/` yang memakai primitives owner yang sama tanpa mengubah `src/` atau `scripts/`.

Controlled fixture:

- schema database **25**;
- owner/operator valid dibuat lewat bootstrap implementation;
- satu item dev seed dan satu purchase movement bernilai untuk stock;
- signing/recovery key epoch valid dengan custody attestation sandbox;
- catalog owner-approved/write-protected/separated sandbox;
- protected backup `kind=manual`;
- backup controlled ini database-only untuk byte attachment; coverage external attachment tidak diduplikasi karena owner script sudah membuktikannya pada fase pertama.

Credential dan private key sandbox bersifat ephemeral, tidak ditulis ke evidence, dan temporary workroot validation dihapus setelah evidence dikumpulkan (`temporaryWorkRootRemoved=true`).

## Wall-clock per fase — run final

| Fase | Wall-clock | Hasil |
|---|---:|---|
| Owner restore drill script | 3.214,171 ms | exit 0, artifact pass |
| Prepare controlled protected source | 488,571 ms | pass |
| Create protected backup | **141,335 ms** | backup `8b6f75aa-a072-4ffd-90da-d141fbb13e90` |
| Verify protected backup | **38,449 ms** | pass |
| Protected restore drill | **96,593 ms** | pass |
| Materialize restore ke lokasi terpisah | **12,653 ms** | pass |
| Boot server dari data hasil restore | **1.153,202 ms** | listening |
| Login operator hasil restore | **174,440 ms** | HTTP 200 |
| Smoke POS: open drawer | **9,047 ms** | HTTP 201 |
| Smoke POS: create exact sale | **59,791 ms** | HTTP 201, exact |
| Smoke POS: idempotent sale replay | **36,740 ms** | HTTP 201, sale ref sama |
| Smoke POS: close drawer | **38,882 ms** | HTTP 201, difference `0` |
| Shutdown server | 20,056 ms | SIGTERM observed |

Backup verification detail:

| Check | Hasil |
|---|---|
| payload hash | match |
| manifest hash | match |
| Ed25519 signature | valid |
| catalog anchor | valid |
| verification result | pass |

Protected restore drill detail:

| Gate | Hasil |
|---|---|
| authenticity | pass |
| scratch restore | pass |
| integrity check | pass |
| semantic smoke | pass |
| artifact scan | pass dalam scope database-only controlled backup |
| continuity enforcement | pass |
| schema compatibility | pass |
| app compatibility | pass |
| installation match | pass |
| destination isolation | true |
| manifest format v2 proved | true |
| package format proved | true |
| negative tamper | pass |
| encryption proved | true |
| plaintext SHA-256 match | true |
| production activation attempted | false |
| production data touched | false |

## Smoke POS dari server hasil restore

Server diboot sebagai proses implementation yang sebenarnya:

```sh
node src/server/index.ts
```

dengan `KASIR_DATA_ROOT` menunjuk ke restored server root terpisah dan loopback `127.0.0.1`.

Operasi smoke:

| Operasi | Status | Evidence |
|---|---|---|
| login restored operator | HTTP 200 | user/device restored dikenali |
| open drawer | HTTP 201 | `cashSessionId=1` |
| create exact sale | HTTP 201 | saleRef `1/JL/UTM/1226` |
| exact money response | pass | totalMinor/totalTenderedMinor/totalFinancedMinor/changeMinor semuanya `exact` |
| idempotent replay | HTTP 201 | `sameSaleRef=true` |
| close drawer | HTTP 201 | expected `11200000`, counted `11200000`, difference `0` minor |

Post-smoke database check:

| Check | Nilai |
|---|---|
| `PRAGMA integrity_check` | `ok` |
| sale documents | 1 |
| payment allocations | 1 |
| cash sessions | 1 |
| smoke sale present | true |

## Interpretasi RTO

RTO dihitung dari pekerjaan restore setelah backup tersedia, bukan dari pembuatan backup. Karena itu `createProtectedBackup` dan `verifyProtectedBackup` tidak dimasukkan ke service restore RTO; keduanya tetap diukur dan dilaporkan sebagai fase validation.

Komposisi service restore RTO **1.505,726 ms**:

| Komponen | Kontribusi |
|---|---:|
| protected restore drill | 96,593 ms |
| materialize database ke lokasi terpisah | 12,653 ms |
| boot server | 1.153,202 ms |
| login operator | 174,440 ms |
| open drawer | 9,047 ms |
| first successful POS sale | 59,791 ms |

Boot server adalah kontributor dominan, sekitar **76,6%** dari service restore RTO. Angka ini mencakup startup implementation nyata pada mesin validasi; ia bukan optimasi ataupun estimasi teoritis.

## Temuan implementation / gap

### 1. `RTO-MEASUREMENT-SPLIT` — implementation/validation gap

Severity: **implementation-gap**

Status: **didokumentasikan, tidak diperbaiki sesuai freeze**

Owner script memvalidasi restore end-to-end dengan kuat, tetapi tidak mengekspos wall-clock terpisah untuk create backup, verify backup, restore, boot server, dan POS smoke; script juga tidak boot server POS dari hasil restore. Untuk memenuhi lane tanpa mengubah implementation surface, timing fase diukur oleh harness `ops/restore-drill-validation-2026-12/run-validation.mjs` yang memakai primitives owner yang sama.

Ini bukan bukti bug correctness backup/restore, tetapi gap observability/operational evidence bila owner mengharapkan satu artifact drill tunggal yang sudah memuat seluruh RTO breakdown.

### 2. `PRODUCTION-RESTORE-NOT-ACTIVE` — scope boundary

Severity: **scope**

Status: **sesuai desain fail-closed saat ini**

Semua restore berada di scratch/separate-location validation. Tidak ada production activation, replacement database produksi, copy off-device produksi, ataupun continuity activation yang diuji. Klaim lane terbatas pada restorability teknis dan operability POS dari restored copy.

### 3. Shutdown server pada Windows

Pada run final shutdown dicatat sebagai `exitCode=null`, `signal=SIGTERM` dalam **20,056 ms**. Ini adalah semantics proses Windows/Node untuk termination signal dan berada di luar perhitungan RTO. Tidak ditemukan dampak pada integrity database post-smoke.

## Batasan dan non-klaim

1. Fixture kecil dan sintetis; RTO tidak boleh digeneralisasi ke database produksi besar.
2. Controlled server fixture tidak menduplikasi external attachment restore; owner script adalah evidence untuk attachment bytes.
3. Lane tidak menguji UI browser; audit UI/CLI sebelumnya tetap menjadi referensi untuk operator surface.
4. Lane tidak menguji media USB fisik, power loss, restore ke mesin berbeda, atau prosedur manusia membaca runbook.
5. Lane tidak mengaktifkan production restore dan tidak membuktikan continuity production.
6. Credential sandbox ephemeral; tidak ada credential produksi atau private key yang ditulis ke evidence.

## Verifikasi repository lane

Verifikasi structural/behavioral implementation dijalankan dengan command canonical repo:

| Command | Hasil |
|---|---|
| `npm run verify` | pass; typecheck pass, exact-money static check selesai dengan baseline debt yang sudah ada, dan **1847/1847 test pass** pada run idle |
| `node --check ops/restore-drill-validation-2026-12/run-validation.mjs` | pass |

Run verify non-final sempat menunjukkan kegagalan timing-sensitive: dua accounting performance smoke pada run pertama, serta satu accounting performance smoke dan satu identity timing test pada run kedua yang beririsan dengan harness restore. Test performance file yang sama pass saat dijalankan terpisah, dan full `npm run verify` idle final pass tanpa kegagalan. Kegagalan non-final itu tidak berkaitan dengan perubahan lane karena lane hanya menambah `docs/` dan `ops/`.

## Kesimpulan

Restore drill backend implementation **lolos validasi end-to-end penuh dalam scope lane**. Protected backup dapat dibuat dan diverifikasi, package terenkripsi dapat direstore ke lokasi terpisah, server implementation nyata boot dari hasil restore, dan operator dapat menjalankan smoke POS lengkap sampai sale exact serta drawer close yang balanced.

Measured RTO yang sah untuk kondisi drill ini adalah:

- **service restore RTO: 1.505,726 ms**
- **operational recovery RTO: 1.581,348 ms**

Tidak ada bug correctness implementation baru yang ditemukan pada jalur backup/restore/boot/POS smoke selama run final. Gap utama yang perlu tetap didokumentasikan adalah belum adanya satu artifact owner-drill tunggal yang mengukur seluruh fase RTO sampai server boot dan POS smoke.
