# Validasi End-to-End Legacy Forward-Restore dari Permukaan Operator — 2026-12

Lane: `validate-legacy-restore-ui`  
Branch kerja: `x/validate-legacy-restore-ui-r2`  
Sifat lane: read-only terhadap kode produksi; semua artefak probe berada di luar repo.  
Tanggal evidence: 2026-12-15 UTC.

## Ringkasan eksekutif

**Verdict keseluruhan: GAP pada permukaan operator, walaupun inti backend legacy forward-restore PASS dalam sandbox.**

Yang terbukti bekerja:

1. Fixture protected backup legacy schema v23 dapat di-drill end-to-end melalui CLI operator.
2. Paket protected v2 terbukti bertanda tangan dan terenkripsi; plaintext hanya direstore ke scratch terkontrol; database legacy dimigrasikan maju 23 → 24; invariant row-count/fingerprint, konservasi uang, konservasi inventory, dan audit-event fingerprint semuanya cocok.
3. Evidence chain lengkap terbentuk: verifikasi authenticity, catalog/verification anchors, custody event, audit events, drill row, dan cleanup scratch.
4. Negative path backend menolak paket yang dimutasi sebelum scratch restore/migration/semantic validation berjalan, dengan reason exact `encrypted payload hash, byte size, or protection metadata mismatch`.
5. Browser UI benar-benar memiliki jalur operator: login owner → `#/admin/backup` → tombol `Uji restore file non-produksi` → `POST /api/backups/:id/drill`. Tombol itu berhasil memicu drill backend.

Gap utama yang ditemukan dan **tidak diperbaiki** sesuai instruksi lane:

1. **UI false-negative pada drill yang berhasil.** Backend merespons HTTP 200 dengan `verification.status: "pass"`, tetapi UI menampilkan `Uji restore file non-produksi gagal. Tidak ada data produksi yang diganti.` Akar masalah: response drill memakai field `status`, sedangkan model UI mengharapkan field `result`.
2. **UI tidak menampilkan reason exact kegagalan.** Pada negative browser probe, rejection backend benar, tetapi operator hanya melihat kalimat generik “gagal”; reason exact tetap ada di response API/database, tidak di UI.
3. **CLI drill yang gagal tetap exit 0.** Untuk negative path, stdout berisi `verification.status: "fail"` tetapi proses CLI selesai dengan `exitCode: 0`. Ini berbahaya untuk automasi operator yang mengandalkan exit code.

Batas scope:

- Probe end-to-end memakai fixture legacy schema **v23**. Existing drill matrix internal mencakup v7/v11/v19/v23, tetapi lane ini tidak mengulang seluruh matrix dari UI/CLI.
- Fixture bersifat `database_only_no_external_bytes_claimed`; validasi ini **tidak** membuktikan restore byte attachment eksternal.
- Production restore memang belum aktif. Tidak ada aktivasi produksi yang diuji atau diklaim.
- Screenshot dan JSON mentah probe berada di `%TEMP%`, bukan deliverable repo.

## 1. Permukaan operator yang benar-benar memicu restore

### Browser UI

`src/client/screens/admin/BackupScreen.tsx` adalah satu-satunya screen backup operator. Screen secara eksplisit fail-closed:

> `Restore produksi belum aktif.` Surface ini hanya untuk backup manual, inventaris, verifikasi snapshot/salinan, serta uji restore file non-produksi.

Tidak ada tombol aktivasi/restore produksi. Trigger drill adalah tombol **`Uji restore file non-produksi`**, tunduk permission `backup.drill`, yang memanggil `runBackupDrill(backup.id, csrfToken)` sekitar `BackupScreen.tsx:193-195`.

### HTTP API

Endpoint yang dipanggil UI adalah `POST /api/backups/:id/drill`, terdaftar di `src/server/http.ts` sekitar route line 2996 dengan auth, CSRF, dan permission `backup.drill`.

Handler `handleRunBackupDrill` sekitar `src/server/http.ts:582-597` fail-closed bila dependency berikut tidak ada:

- signer backup produksi,
- owner recovery private key/loader,
- tepat satu catalog owner-approved aktif.

Handler menjalankan `runProtectedRestoreDrill(..., runNegativeTamperCase: true)`.

### CLI operator

CLI produksi adalah `node src/backup/cli.ts` / `npm run backup:operator`. Perintah `drill` memakai login password + device session nyata dari credential env/CLI, lalu logout. Ini adalah operator surface valid untuk validasi end-to-end di sandbox.

### Internal drill script

`scripts/drill/run-drills.ts` adalah generator evidence internal, bukan permukaan operator. Lane ini tidak memperlakukannya sebagai bukti UI/CLI, hanya sebagai konteks coverage matrix legacy.

## 2. Sandbox dan provenance probe

Semua file probe ditulis di luar repo:

- probe CLI: `C:\Users\patri\AppData\Local\Temp\kasir-legacy-restore-ui-probe\probe-legacy-restore-cli.ts`
- evidence CLI: `C:\Users\patri\AppData\Local\Temp\kasir-legacy-restore-ui-probe\probe-evidence.json`
- probe browser: `C:\Users\patri\AppData\Local\Temp\kasir-legacy-restore-ui-probe\probe-legacy-restore-browser.ts`
- evidence positive UI: `C:\Users\patri\AppData\Local\Temp\kasir-legacy-restore-ui-probe\ui-probe-positive-evidence.json`
- evidence negative UI: `C:\Users\patri\AppData\Local\Temp\kasir-legacy-restore-ui-probe\ui-probe-negative-evidence.json`
- screenshot UI: `ui-before-drill.png`, `ui-after-drill-pass.png` pada direktori probe yang sama

Fixture dibuat dengan `tests/helpers/legacy-protected-backup-fixture.ts`, lalu database fixture dimaterialisasi sebagai control database sandbox. Production signing-key custody distage memakai DPAPI test protector dan owner recovery key file sandbox. Tidak ada kode produksi yang dimodifikasi.

## 3. Verdict per langkah

| Langkah validasi | Verdict | Bukti utama |
|---|---|---|
| Menemukan trigger operator nyata | PASS | UI button → API drill; CLI `drill`; production restore sengaja tidak ada |
| Positive legacy restore via CLI | PASS | `verification.status=pass`, semua gate pass, migration 23→24 |
| Evidence chain positive | PASS | verification rows, anchors, custody event, audit events, drill row |
| Invariant post-restore | PASS | row counts/fingerprints, money, inventory, audit fingerprints cocok |
| Positive browser click-through | GAP | backend pass, tetapi UI menampilkan “gagal” |
| Negative corrupt package via CLI | PASS enforcement / GAP exit semantics | rejection exact, tetapi process exit 0 |
| Negative corrupt package via browser | PASS enforcement / GAP pesan operator | backend fail exact; UI tidak menampilkan reason exact |
| Production-data isolation | PASS dalam scope drill | `productionActivationAttempted=false`, `productionDataTouched=false`, scratch cleanup pass |
| External attachment-byte restore coverage | GAP scope | fixture database-only; tidak ada klaim byte attachment |

## 4. Positive CLI evidence

Fixture CLI:

| Field | Nilai |
|---|---|
| backup id | `987129a3-bb9e-441c-8af8-75ab7cf4de85` |
| installation id | `legacy-install-v23-d0bfdb25-5886-466d-93b1-a9117834d163` |
| positive drill run | `bdr_ca9a4608-5fae-499a-861a-8c70a6e2430f` |
| sandbox root | `C:\Users\patri\AppData\Local\Temp\kasir-legacy-v23-q82OtZ` |

Command operator, dengan rahasia dipasok via env oleh harness probe:

```sh
node src/backup/cli.ts drill \
  --db <sandbox-control-db> \
  --username legacy-owner-v23-75259acf-3f34-4c19-b2e3-19fbb85e1ff0 \
  --backup-id 987129a3-bb9e-441c-8af8-75ab7cf4de85 \
  --scratch-root <sandbox-positive-scratch> \
  --recovery-key-file <sandbox-owner-recovery-key>
```

Hasil process/stdout:

- `exitCode: 0`
- `stderr: ""`
- `verification.drillRunId: bdr_ca9a4608-5fae-499a-861a-8c70a6e2430f`
- `verification.status: pass`
- `failureReason: null`
- `durationMs: 116`

Gate positive yang tercatat:

| Gate | Hasil |
|---|---|
| authenticity | pass |
| scratch restore | pass |
| integrity check | pass |
| semantic smoke | pass |
| artifact scan | pass |
| continuity enforcement | pass |
| negative tamper internal | pass |
| schema compatibility | pass |
| app compatibility | pass |
| installation match | pass |

Bukti format/keamanan paket:

- `manifestVersionProved: 2`
- `packageFormatProved: true`
- `encryptionProved: true`
- `destinationIsolationProved: true`
- `plaintextSha256Match: true`
- `productionActivationAttempted: false`
- `productionDataTouched: false`

Forward migration:

- source schema: **23**
- target schema: **24**
- `migrationApplied: true`
- `custodyChainVerified: true`
- `integrityOk: true`
- `foreignKeyOk: true`
- `installationMatch: true`

Invariant post-restore:

| Invariant | Hasil |
|---|---|
| row counts | match |
| table fingerprints | match |
| money conservation | match |
| inventory conservation | match |
| audit-event fingerprints | match |
| mismatches | `[]` |

Row-count evidence before/after:

| table | before | after |
|---|---:|---:|
| locations | 2 | 2 |
| banks | 0 | 0 |
| auth_users | 0 | 0 |
| items | 2 | 2 |
| movements | 2 | 2 |
| cash_sessions | 1 | 1 |
| sale_documents | 1 | 1 |
| payment_allocations | 1 | 1 |
| accounting_journal_entries | 0 | 0 |
| accounting_journal_lines | 0 | 0 |
| audit_events | 1 | 1 |

Catatan scope artifact: evidence positive berisi `attachmentArtifactRestore.status = not_applicable_database_only` dan `byteCoverage=false`. Ini sesuai fixture database-only; tidak boleh dibaca sebagai bukti restore attachment bytes.

## 5. Evidence chain positive

Evidence control database menunjukkan chain berikut.

### Protected verification rows

1. `catalog_anchor` pass:
   - `payload_hash_match=1`
   - `manifest_hash_match=1`
   - `signature_valid=1`
   - `catalog_anchor_valid=1`
   - verification anchor sequence 2, hash `3919712595c7dbc2f4878e17e58058f5226c9123dce15125f8db06e012a79bfa`
2. `restore_file_drill` pass:
   - drill run positive di atas
   - forward migration dan invariant evidence embedded
3. Setelah tamper negative, `catalog_anchor` fail:
   - `payload_hash_match=0`
   - reason exact `encrypted payload hash, byte size, or protection metadata mismatch`
4. `restore_file_drill` fail dengan reason yang sama.

### Catalog anchors

| seq | kind | status akhir | hash |
|---:|---|---|---|
| 1 | manifest | failed | `3d637189d6d391b4a00da30965d9c130fadf499e6989e661785908ab84b69017` |
| 2 | verification | written | `3919712595c7dbc2f4878e17e58058f5226c9123dce15125f8db06e012a79bfa` |
| 3 | verification | written | `336e173a7e56148f7f23c5dbcf1231559bc2fa820af1991f47c3fe47d3ee549e` |

Interpretasi status `failed` pada manifest anchor: ini **bukan** berarti positive verification awal gagal. `verifyProtectedBackupAuthenticity` memperbarui row manifest anchor yang sama mengikuti verification terbaru (`verified` untuk pass, `failed` untuk fail). Positive pass tetap dibuktikan oleh verification row dan append-only verification anchor seq 2. Setelah paket ditamper, row manifest anchor berpindah terminal ke `failed`; kode juga menolak reverification pass dengan reason `prior authenticity failure cannot be overridden by reverification...`. Ini adalah state machine fail-closed yang disengaja, bukan rantai evidence yang hilang.

### Custody event

Satu custody event `package_created` tercatat dengan:

- payload SHA-256 `b77d17bc26c6928a4b285e2ad421c6317fb9dd8fb9d67c10bf7058bb37971509`
- snapshot SHA-256 `e5a3ed7b05f0b22b96efd0525cdf12583d6b068efab0cd4bab87eb1e1e053e0c`
- payload bytes `1.713.126`
- snapshot bytes `1.712.128`
- artifact coverage `database_only_no_external_bytes_claimed`

### Audit events

Audit trail memuat, berurutan:

- `backup.key_registered` untuk key epoch recovery/signing,
- `backup.catalog_configured`,
- `backup.protected_verify` success,
- `backup.drill` success,
- setelah tamper: `backup.protected_verify` error dan `backup.drill` error, keduanya dengan reason exact `encrypted payload hash, byte size, or protection metadata mismatch`.

## 6. Positive browser click-through

Browser probe memakai fixture fresh yang belum pernah ditamper:

| Field | Nilai |
|---|---|
| backup id | `b1377851-333d-4f99-b4fe-da83ba14f84f` |
| drill run | `bdr_d72b3733-729a-4f2a-b5b2-e17d875d55cc` |
| HTTP drill | 200 |
| API `verification.status` | pass |
| database drill status | pass |

Interaksi yang dieksekusi benar-benar melalui browser:

1. Buka login shell.
2. Isi username/password owner fixture.
3. Submit `Masuk`.
4. Shell authenticated terbuka.
5. Navigasi hash `#/admin/backup`.
6. Verifikasi warning `Restore produksi belum aktif.` terlihat.
7. Klik tombol `Uji restore file non-produksi`.
8. Tunggu response drill dan visible outcome.

Response API exact membuktikan backend pass:

```json
{
  "verification": {
    "drillRunId": "bdr_d72b3733-729a-4f2a-b5b2-e17d875d55cc",
    "backupId": "b1377851-333d-4f99-b4fe-da83ba14f84f",
    "status": "pass",
    "authenticityResult": "pass",
    "scratchRestoreResult": "pass",
    "integrityCheckResult": "pass",
    "semanticSmokeResult": "pass",
    "artifactScanResult": "pass",
    "continuityEnforcementResult": "pass",
    "negativeTamperResult": "pass",
    "productionActivationAttempted": false,
    "productionDataTouched": false,
    "failureReason": null
  }
}
```

Namun visible UI outcome yang ditangkap adalah:

```text
Uji restore file non-produksi gagal. Tidak ada data produksi yang diganti.
```

CSS class outcome adalah `success-banner`, tetapi copy yang dirender adalah copy gagal. Ini membuat operator melihat hasil yang salah.

## 7. Defect UI-DRILL-RESULT-CONTRACT — repro exact

**Defect produk, tidak diperbaiki di lane ini.**

### Repro

1. Siapkan protected backup legacy valid dan dependency backup operator (signing key + owner recovery key + satu active owner-approved catalog).
2. Jalankan API dan client produksi.
3. Login sebagai owner dengan permission `backup.drill`.
4. Buka `#/admin/backup`.
5. Klik `Uji restore file non-produksi` untuk backup valid.

### Expected

UI menampilkan:

```text
Uji restore file non-produksi lulus. Tidak ada data produksi yang diganti.
```

### Actual

Backend merespons HTTP 200 dengan `verification.status: "pass"`, tetapi UI menampilkan:

```text
Uji restore file non-produksi gagal. Tidak ada data produksi yang diganti.
```

### Bukti exact lane ini

- backup id `b1377851-333d-4f99-b4fe-da83ba14f84f`
- drill run `bdr_d72b3733-729a-4f2a-b5b2-e17d875d55cc`
- HTTP status `200`
- API `verification.status: pass`
- database `backup_restore_drill_runs.status: pass`
- visible text `Uji restore file non-produksi gagal. Tidak ada data produksi yang diganti.`

### Root cause static

Kontrak tidak cocok:

- server/service drill mengembalikan object dengan field `status`, terlihat di response API dan diinsert dari `runProtectedRestoreDrill`;
- `src/client/backup-api.ts` mendeklarasikan `BackupVerificationRecord.result`;
- `src/client/screens/admin/backup-model.ts` membaca `result === 'pass'` untuk memilih copy `lulus`; nilai `undefined` jatuh ke `gagal`;
- `BackupScreen.tsx` merender hasil itu sebagai success notice.

Dampak: positive dan negative drill sama-sama dapat tampil “gagal”; operator tidak bisa mempercayai outcome visual drill.

## 8. Negative path CLI

Setelah positive run, paket protected dimutasi deterministic:

```text
xor low bit at package.length-20
```

Command negative sama dengan positive, hanya scratch root berbeda:

```sh
node src/backup/cli.ts drill \
  --db <sandbox-control-db> \
  --username legacy-owner-v23-75259acf-3f34-4c19-b2e3-19fbb85e1ff0 \
  --backup-id 987129a3-bb9e-441c-8af8-75ab7cf4de85 \
  --scratch-root <sandbox-negative-scratch> \
  --recovery-key-file <sandbox-owner-recovery-key>
```

Hasil exact:

- negative drill run `bdr_ac4d09a6-7d59-4418-b245-beea5f1533cf`
- `verification.status: fail`
- `failureReason: encrypted payload hash, byte size, or protection metadata mismatch`
- `authenticityResult: fail`
- `scratchRestoreResult: not_run`
- `integrityCheckResult: not_run`
- `semanticSmokeResult: not_run`
- `artifactScanResult: not_run`
- `schemaCompatibilityResult: not_run`
- `appCompatibilityResult: not_run`
- `installationMatchResult: not_run`
- `packageFormatProved: false`
- `encryptionProved: false`
- `destinationIsolationProved: false`
- `productionActivationAttempted: false`
- `productionDataTouched: false`

Database drill row juga menunjukkan:

- `integrity_ok: null`
- `foreign_key_ok: null`
- `continuity_enforcement_result: not_run`
- `semanticCounts: {}` / kosong
- `evidence.scratchCleanup: pass`

Kesimpulan enforcement: rejection terjadi pada authenticity gate sebelum package copy/decrypt/scratch DB/forward migration berjalan. Ini memenuhi negative-path requirement pada level backend. Evidence ini adalah control-flow/database evidence; lane tidak menambahkan inode-level forensic scan terpisah karena scratch dihapus oleh design cleanup.

## 9. Defect CLI-DRILL-EXIT-ZERO — repro exact

**Defect/gap operator surface, tidak diperbaiki di lane ini.**

### Repro

1. Ikuti positive CLI setup.
2. Mutasi protected package: `xor low bit at package.length-20`.
3. Jalankan command negative di §8.
4. Periksa exit code dan stdout.

### Actual

```text
exitCode = 0
stdout.verification.status = "fail"
stdout.verification.failureReason = "encrypted payload hash, byte size, or protection metadata mismatch"
stderr = ""
```

### Expected operator semantics

Untuk drill fail, CLI sebaiknya exit nonzero, atau minimal menyediakan mode `--strict`/`--json` dengan kontrak exit yang jelas. Saat ini automasi shell yang hanya memeriksa `$?` akan menganggap corrupt-drill berhasil.

Root cause static: `executeBackupCli` mencetak JSON result dan tidak menerjemahkan `verification.status === "fail"` menjadi nonzero process exit; exception yang tidak tertangkaplah yang biasanya menghasilkan nonzero, sedangkan drill failure adalah result object normal.

## 10. Negative browser click-through

Fixture fresh kedua:

| Field | Nilai |
|---|---|
| backup id | `dafabbf7-390c-441c-83ab-9e55e1845c83` |
| drill run | `bdr_1d5cce7a-9c9b-4e67-a943-2236514067a3` |
| HTTP drill | 200 |
| API `verification.status` | fail |
| database drill status | fail |

Mutation sama: `xor low bit at package.length-20`.

Response API exact:

```json
{
  "verification": {
    "drillRunId": "bdr_1d5cce7a-9c9b-4e67-a943-2236514067a3",
    "backupId": "dafabbf7-390c-441c-83ab-9e55e1845c83",
    "status": "fail",
    "authenticityResult": "fail",
    "scratchRestoreResult": "not_run",
    "integrityCheckResult": "not_run",
    "semanticSmokeResult": "not_run",
    "artifactScanResult": "not_run",
    "continuityEnforcementResult": "not_run",
    "negativeTamperResult": "fail",
    "productionActivationAttempted": false,
    "productionDataTouched": false,
    "packageFormatProved": false,
    "encryptionProved": false,
    "destinationIsolationProved": false,
    "failureReason": "encrypted payload hash, byte size, or protection metadata mismatch"
  }
}
```

Visible UI outcome:

```text
Uji restore file non-produksi gagal. Tidak ada data produksi yang diganti.
```

Verdict: backend rejection PASS dan reason exact tersedia di API/database. Tetapi operator surface GAP karena UI tidak menampilkan reason exact dan—akibat defect kontrak di §7—copy yang sama juga muncul untuk drill pass. Operator tidak dapat membedakan false-negative positive drill dari true-negative corrupt drill hanya dari UI.

## 11. Penilaian production isolation

Bukti positive maupun negative konsisten:

- `productionActivationAttempted=false`
- `productionDataTouched=false`
- plaintext hanya ditulis ke path scratch `restored.sqlite` setelah authenticity pass
- `destinationIsolationProved=true` pada positive path
- scratch cleanup tercatat `pass`
- tidak ada route atau tombol production activation di UI
- screen sendiri mendeklarasikan production restore belum aktif

Verdict production isolation **PASS dalam batas drill non-produksi ini**. Ini bukan bukti bahwa production restore aman, karena production restore memang belum ada/aktif.

## 12. Batasan dan hal yang tidak diklaim

1. Tidak ada klaim seluruh legacy matrix v7/v11/v19/v23 dari operator surface; probe operator memakai v23. Test/internal matrix existing tetap evidence pendukung, tetapi bukan hasil click-through lane ini.
2. Tidak ada klaim restore external attachment bytes; fixture explicit database-only.
3. Tidak ada klaim continuity production. `continuityEnforcementResult=pass` di drill berarti gate drill non-produksi tercatat; production activation/continuity masih di luar scope dan production restore belum aktif.
4. Tidak ada klaim browser visual regression/accessibility umum. Browser probe fokus login → backup screen → drill outcome.
5. Artefak browser/CLI mentah berada di `%TEMP%` dan dapat hilang saat temp cleanup; dokumen ini menyalin nilai evidence yang relevan.

## 13. Rekomendasi follow-up produk

Bukan perbaikan lane ini; hanya rekomendasi documented defect:

1. Samakan kontrak verification drill server↔client (`status` vs `result`) dan tambahkan regression test browser/API contract yang membuktikan pass renders `lulus`.
2. Tampilkan `failureReason` exact pada UI saat drill fail, dengan copy operator yang aman tetapi tidak menghilangkan reason teknis untuk audit/incident response.
3. Buat CLI drill exit nonzero untuk `verification.status=fail` atau sediakan flag strict yang terdokumentasi.
4. Jika fixture matrix diperluas, ulangi browser/CLI operator validation untuk v7, v11, dan v19 serta backup dengan external attachment bytes.

## 14. Verdict akhir

| Area | Verdict |
|---|---|
| Legacy forward-restore backend pada fixture v23 | PASS |
| Evidence chain backend | PASS |
| Negative tamper rejection backend | PASS |
| Production-data isolation dalam drill | PASS |
| Browser UI operator communication | **GAP — false-negative pass drill; reason exact tidak terlihat** |
| CLI operator automation semantics | **GAP — failed drill exits 0** |
| Attachment external-byte restore | **GAP scope — belum divalidasi** |

Lane tidak menemukan bukti bahwa backup corrupt dapat lolos restore. Lane menemukan bukti bahwa operator UI/CLI belum dapat diandalkan sebagai surface keputusan karena outcome reporting/exit semantics tidak sesuai dengan hasil backend.
