# Audit E2E Backup/Restore/Migration — 2026-12

Lane: `audit/backup-restore-e2e`  
Base: `origin/main` @ `6fd5a13` (schema production `v24`)  
Sifat audit: independen, read-only terhadap kode produksi; semua probe berada di `%TEMP%\kasir-audit-e2e`.

## Ringkasan eksekutif

**Kesimpulan utama: backup chain produksi saat ini kuat untuk backup schema-v24 yang dibuat oleh binary yang sama, tetapi belum memenuhi precondition disaster recovery untuk backup schema lama.** Restore resmi sengaja fail-closed pada schema berbeda. Migrasi database mentah dari snapshot v7/v11/v19/v23/v24 ke v24 berhasil mempertahankan inventory, money, row count, dan audit-event fingerprint dalam probe; jadi gap utamanya bukan ketidakmampuan migrasi SQLite, melainkan belum adanya jalur restore-backup-lama-ke-scratch-lalu-forward-migration yang teruji dan terintegrasi dengan authenticity/custody evidence.

| Skenario | Hasil | Evidence utama |
|---|---:|---|
| Restore drill v24 end-to-end, termasuk attachment bytes | **PASS** | `node scripts/drill/run-drills.ts --drill restore ...` exit 0; artifact `status=pass`, `protectedStatus=pass`, semua checksum DB/attachment match |
| Adapter owner drill resmi (`restore`, `power-loss`, `continuity`, `rollback`) | **PASS** | `scripts/exact-money-drill-command-adapter.mjs` exit 0; empat evidence JSON `pass` |
| Backup schema lama dapat direstore lewat jalur resmi lalu dimigrasikan ke v24 | **FAIL** | `assertBackupCompatibility` untuk backup v23 pada runtime v24 menolak: `restore requires the same schema version; forward migration is not tested in V1` |
| Snapshot mentah v7/v11/v19/v23/v24 dimigrasikan ke v24 | **PASS (probe isolasi)** | row count inventory sama; `movementQtySum=6.75` tetap; money `{total:100000.25,paid:100001,changeAmount:0.75}` tetap; audit fingerprint tetap; `integrity_check=ok`; FK violations 0 |
| Snapshot v1 dimigrasikan ke v24, data non-kolisional | **PASS TERBATAS** | inventory/locations/items/movements bertahan; tabel audit/sale memang belum ada di v1 sehingga tidak ada data lama yang bisa diverifikasi |
| Migrasi v1 dengan dua location yang prefix 3 hurufnya sama | **FAIL** | `UNIQUE constraint failed: locations.code` |
| Bitflip encrypted payload | **PASS — ditolak** | `payloadChecksumMatchesManifest=false` |
| Bitflip signed manifest | **PASS — ditolak** | manifest invalid/tidak cocok dengan inventory |
| Bitflip signature | **PASS — ditolak** | `signatureCryptographicallyValid=false` |
| Bitflip checksum file pada USB rotation receipt | **PASS — ditolak** | `checksum file USB tidak cocok dengan rotation receipt` |
| USB rotation untuk backup database-only | **PASS** | paket berisi `.ksbrpkg`, `.manifest.v2.json`, `.sig`; tidak ada plaintext `.sqlite`; payload USB dapat didekripsi ke SQLite v24 dengan `integrity_check=ok` |
| USB rotation untuk backup `database_plus_external_bytes` | **FAIL/BLOCKED** | script exit 1 dan menolak copy karena external artifact bytes belum portable/terenkripsi |

## Metode dan batas probe

1. Database probe dibuat di `%TEMP%` dengan `applyMigrations(db, targetVersion)` pada HEAD untuk merekonstruksi schema v1/v7/v11/v19/v23/v24. Ini menguji migrasi schema/data, bukan binary historis yang persis membuat backup produksi lama.
2. Probe raw migration sengaja memakai snapshot SQLite mentah untuk mengisolasi kemampuan forward migration dari policy restore resmi.
3. Data bermakna yang diseed: 2 locations, 2 items, 2 movements (`purchase +10`, `sale -3.25`), dan untuk schema yang mendukung: 1 cash session, 1 sale, 1 payment allocation, 1 audit event. Invariant yang dibandingkan: row counts, sum qty, money totals, audit-event fingerprint, `PRAGMA integrity_check`, dan `PRAGMA foreign_key_check`.
4. Probe corruption memakai protected backup aktual yang dibuat lewat service production, kemudian satu byte/digit diubah pada copy artifact di `%TEMP%`.
5. `power-loss` evidence adapter adalah software drill dalam harness, bukan pembuktian fisik cabut listrik. Runbook hardware tetap memerlukan attestation fisik owner di mesin nyata; lane ini tidak mengklaim evidence hardware.

## Temuan detail

### F1 — Restore resmi tidak mendukung backup schema lama (kritis)

Fakta:
- `src/backup/service.ts` menolak schema berbeda dengan pesan eksplisit: `restore requires the same schema version; forward migration is not tested in V1`.
- Probe executable terhadap `assertBackupCompatibility` untuk schema 23 pada runtime schema 24 menghasilkan `accepted=false` dengan pesan yang sama.
- `runProtectedRestoreDrill` juga membandingkan `user_version` scratch, manifest, dan schema database aktif; backup lama akan tetap gagal walaupun artifact valid.

Penilaian:
- Fail-closed lebih aman daripada restore liar, tetapi berarti jawaban terhadap pertanyaan audit utama adalah **FAIL**.
- Karena snapshot mentah v7+ berhasil migrasi ke v24 dalam probe, ini adalah gap integrasi/recovery-path, bukan bukti bahwa migrasi teknis mustahil.

### F2 — Migrasi v4 dapat gagal total pada data location nyata yang prefix-nya bertabrakan (tinggi)

Fakta probe:
- Database v1 berisi dua lokasi bermakna dengan nama yang sama-sama diawali `AUD` (`audit utama`, `audit cabang`).
- Saat migrasi maju, error: `UNIQUE constraint failed: locations.code`.

Penyebab static yang cocok dengan evidence: migration v4 mengisi `locations.code` dengan `UPPER(SUBSTR(name,1,3))` lalu membuat unique index. Data lama yang sah dapat memiliki prefix sama. Karena migration berjalan transaksional, database tidak setengah bermigrasi, tetapi upgrade tetap terblokir.

### F3 — USB rotation aman untuk database-only, tetapi belum restore-compatible untuk backup lengkap dengan attachment external bytes (tinggi operasional)

Fakta:
- Database-only USB package berisi tepat tiga file: encrypted payload, signed manifest, signature. Tidak ada plaintext SQLite. Payload hasil copy USB berhasil didekripsi menjadi SQLite schema v24 dengan `integrity_check=ok`.
- Backup drill yang memiliki attachment external bytes (`database_plus_external_bytes`) ditolak oleh `usb-rotate` dengan exit 1: external artifact bytes masih plaintext internal-protected-root dan belum boleh disalin sebagai paket portable.

Penilaian:
- Penolakan ini fail-closed dan lebih baik daripada copy plaintext. Namun operasionalnya rotation USB belum mencakup backup lengkap yang paling realistis bila attachment dipakai.
- Struktur USB database-only restore-compatible pada probe, tetapi claim USB hanya berlaku untuk coverage itu.

### F4 — Integrity/authenticity verification menolak corruption artifact (pass)

Evidence probe:
- Payload bitflip: verification `fail`, check false `payloadChecksumMatchesManifest`, reason checksum/ukuran encrypted payload tidak cocok.
- Manifest bitflip: verification `fail`, manifest tidak valid/tidak cocok dengan inventory.
- Signature bitflip: verification `fail`, check false `signatureCryptographicallyValid`.
- Targeted mutation satu hex digit pada checksum payload di USB rotation receipt: verification copy package `fail`, reason `checksum file USB tidak cocok dengan rotation receipt`.

Catatan batas: bitflip manifest yang menghasilkan JSON invalid memang ditolak. Audit ini tidak menyimpulkan semua bentuk malicious rewrite aman; receipt rotation sendiri bukan artifact authenticated. Namun payload tetap diikat ke signed manifest, sehingga mengubah payload plus receipt tidak cukup untuk lolos.

### F5 — Restore drill automation saat ini executable dan evidence-nya kuat untuk same-schema v24 (pass)

Evidence:
- `node scripts/drill/run-drills.ts --drill restore --work-dir %TEMP%\kasir-audit-e2e\drill-restore --artifact %TEMP%\kasir-audit-e2e\restore-artifact.json` exit 0.
- Artifact: `status=pass`, `protectedStatus=pass`, `rowCountsMatch=true`, `tableChecksumsMatch=true`, `databaseWideChecksumsMatch=true`, `attachmentByteHashesMatch=true`.
- Adapter resmi exit 0 dan menghasilkan `continuity.evidence.json`, `power-loss.evidence.json`, `restore.evidence.json`, `rollback.evidence.json`, semuanya `pass`.

Batas penting: ini membuktikan same-schema protected backup v24, bukan forward migration backup lama.

## Ranked remediation

1. **P0 — Bangun jalur restore-forward resmi yang tetap fail-closed.** Restore backup lama hanya ke scratch terisolasi, verifikasi authenticity/integrity terlebih dahulu, buat pre-migration evidence, jalankan `applyMigrations` ke v24 di scratch, lalu validasi invariant bisnis (money, row counts, audit continuity, FK) sebelum candidate boleh masuk production-restore flow. Tambahkan matrix regression v7/v11/v19/v23 → v24 memakai fixture berdata.
2. **P0 — Perbaiki backfill `locations.code` agar collision-safe.** Gunakan deterministic unique derivation (misalnya prefix plus id/suffix) dan regression test yang memuat dua locations dengan prefix sama dari schema lama. Tanpa ini, restore-forward dari v1–v3 dapat tetap gagal pada data produksi nyata.
3. **P1 — Selesaikan portable encrypted packaging untuk external artifact bytes atau nyatakan USB rotation tidak sah untuk installation dengan attachments.** Jangan biarkan runbook memberi kesan semua protected backup bisa dirotasi; saat ini `database_plus_external_bytes` blocked.
4. **P1 — Pisahkan compatibility policy dari recovery exception yang teruji.** Strict same-schema boleh tetap default, tetapi sediakan owner-approved forward-migration exception yang evidence-bound, bukan bypass manual. Simpan schema before/after, migration report hash, invariant hash, dan custody chain.
5. **P2 — Perkuat receipt rotation metadata.** Validasi format/version receipt secara eksplisit dan pertimbangkan signature/hash receipt yang diikat ke signed manifest. Ini bukan blocker utama karena payload tetap diverifikasi terhadap signed manifest, tetapi mengurangi ambiguity forensic.
6. **P2 — Tambahkan audit automation lint/runbook check.** CI atau preflight harus mengecek bahwa perintah documented owner tetap executable dan artifact schema evidence tetap terbaca, agar dokumentasi tidak drift.

## Verdict akhir

- **Backup/restore same-schema v24: PASS dengan evidence kuat.**
- **Forward restore backup lama ke v24 melalui jalur produksi/documented restore: FAIL.**
- **Kesiapan backup sebagai precondition D8: BELUM CUKUP** sampai P0 restore-forward dan P0 collision migration ditutup. Backup v24 baru dapat dibuat sebelum migration, tetapi recovery dari backup operasional lama belum merupakan jalur resmi yang terbukti end-to-end.
