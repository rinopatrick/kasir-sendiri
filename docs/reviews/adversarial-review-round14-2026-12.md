> **Status integrasi 2026-12-15:** dokumen ini adalah verifikasi closure untuk dua serangan round 13, bukan verdict round 14 yang lengkap. Audit paralel commit `96f463d` menemukan **critical trust-anchor bypass via key substitution**; baca companion [adversarial-review-round14-key-substitution-2026-12.md](adversarial-review-round14-key-substitution-2026-12.md) sebelum memakai dokumen ini sebagai gate. Drift positive-chain yang dilaporkan di bawah sudah diperbaiki oleh `1cfbccb` dan merge `030cb7b`; bagian itu sekarang evidence historis. Pada base integrasi `e44ca7e`, F1 companion masih belum difix: `src/db/exact-money-trust-anchor.ts:95-100` masih lookup epoch dari kolom fingerprint tersimpan lalu memakai `public_key_pem` row yang sama tanpa recompute fingerprint dari PEM.

# Adversarial Review Round 14 — Verifikasi Dua Bypass Exact-Money di HEAD

**Tanggal:** 2026-12-14 UTC  
**Base/HEAD yang diprobe:** `5970ab1d63639e539fb6db0d8d21a14873a19dcf` (`origin/main` pada saat lane ini dimulai)  
**Lane:** `audit/adversarial-round14`  
**Batasan:** read-only terhadap implementasi repo. Semua probe/serangan dijalankan di luar repo pada `%TEMP%\kasir-r14-*`; satu-satunya artifact repo adalah dokumen ini.

## Verdict ringkas

| Item | Verdict | Bukti utama |
|---|---|---|
| Clone-replay round 13 | **CLOSED pada repro aktual di HEAD** | `clone-a` dan `clone-b` sama-sama `exit 1`; schema tetap `24`; error: `artifact database file instance does not match the database file that generated the operator evidence` |
| Trigger-drop consistent-forgery round 13 | **CLOSED pada repro aktual di HEAD, dalam boundary signing-key owner** | forgery yang konsisten artifact+anchor tetap `exit 1`; schema tetap `24`; error: `operator evidence anchor signature does not verify against the owner-trusted signing key` |
| Single-use artifact consumption | **terverifikasi sebagai defense-in-depth** | replay setelah consumption dengan `PRAGMA user_version` di-rewind ke `24` tetap `exit 1`: `artifact evidence has already been consumed as single-use evidence` |
| Positive control fokus EM-6 | **PASS** | file database original + artifact asli `exit 0`, schema menjadi `901`, report status `pass`, FK check `true`, rejected rows `0` |
| Packaged positive chain `scripts/prove-exact-money-positive-chain.ts` | **FAIL di HEAD** | script gagal pada langkah pertama karena harness masih mengharapkan schema evidence EM-6 `23`, sedangkan fixture/schema/operator HEAD berada pada `24` |
| Rekomendasi gate produksi | **masih ada kerja teknis; belum bisa direduksi menjadi keputusan owner saja** | positive-chain proof harus diperbaiki/dijalankan hijau dan runbook harus diregenerasi untuk target baru sebelum owner hanya menilai residual one-host trust boundary |

Kesimpulan paling penting: **dua bypass round 13 yang diminta memang tidak dapat saya reproduksi sebagai `exit 0` di HEAD sekarang.** Keduanya saya nilai tertutup oleh mekanisme aktual, bukan oleh kegagalan harness. Tetapi lane ini **tidak** berarti production GO, karena positive-chain packaged proof sendiri merah dan runbook operasional masih kedaluwarsa terhadap implementation surface HEAD.

## 1. Konfirmasi fix ada di HEAD

Saya memverifikasi ancestry git sebelum probe:

```text
git merge-base --is-ancestor 879a8d8 HEAD  -> present
git merge-base --is-ancestor b98ec06 HEAD  -> present
```

Dengan demikian probe ini memang dijalankan setelah merge:

- `879a8d8` — `fix/em-evidence-trigger-hardening`
- `b98ec06` — `fix/r11-replay-single-use-r3`

## 2. Harness reproduksi dan threat model

Root probe aktual:

```text
C:\Users\patri\AppData\Local\Temp\kasir-r14-probes-2480531917
```

Script luar-repo yang dipakai:

- `setup-and-evidence.mjs` — membuat fixture pre-migration, menambahkan installation identity, mendaftarkan public signing key fixture, lalu memanggil unmodified production evidence CLI `src/db/exact-money-operator-entrypoint.ts` dengan `--evidence-signing-key-file`.
- `attack-probes.mjs` — menyalin installation+artifact root, menjalankan unmodified production migration CLI `src/db/exact-money-production-migration.ts`, lalu melakukan trigger-drop consistent forgery.
- `single-use-rewind-probe.mjs` — probe tambahan untuk consumption/single-use setelah positive control.
- `verify-attack-state.mjs` — verifikasi independen bahwa forgery benar-benar konsisten dan bukan ditolak karena harness malformed.

Detail penting threat model:

1. Private signing key fixture ditulis di `%TEMP%\kasir-r14-probes-2480531917\owner-held-evidence-signing-key.pem`, **di luar** directory `base\` yang berisi installation/database/artifact yang disalin attacker.
2. Script attack tidak membaca atau memakai private key itu.
3. Migration tetap dipanggil dengan fingerprint trusted yang benar melalui `--trusted-evidence-signing-key-fingerprint`; fingerprint bukan secret, tetapi dalam produksi harus disalin dari custody owner, bukan dari artifact/database yang diverifikasi.
4. Jadi probe ini memodelkan attacker yang dapat menulis artifact dan database-file copy, tetapi tidak menguasai private signing key owner. Ini persis boundary yang ditutup oleh decision `docs/decisions/0021-exact-money-evidence-signing-boundary.md`. Bila attacker menguasai private key owner atau sumber fingerprint custody, itu tetap di luar kemampuan kontrol software ini dan harus menjadi keputusan/custody risk owner.

Command migration produksi yang dipakai pada setiap target adalah bentuk berikut, tanpa patch implementation:

```powershell
node src/db/exact-money-production-migration.ts `
  --step em6-migrate `
  --db <target>\production.sqlite `
  --artifact-root <target>\artifacts-em6 `
  --trusted-evidence-signing-key-fingerprint 45d6be5dc8c4ce0d4be65f3a90d0c1d062a5df134d94980747089f36a88dbbab
```

## 3. Bypass 1 — clone-replay: **CLOSED**

### Repro aktual

Sebelum positive control mengonsumsi evidence, saya menyalin seluruh `base` installation — database SQLite, backup, scratch, dan `artifacts-em6` — ke dua path independen:

```text
...\attacks\clone-a\
...\attacks\clone-b\
```

Ini adalah reproduksi round 13: byte-identical pre-consumption database plus evidence artifacts pada path berbeda, lalu production migration CLI dijalankan terhadap copy tersebut.

### Hasil aktual

| Probe | Exit | Schema setelahnya | Output penolakan |
|---|---:|---:|---|
| positive control pada file original | `0` | `901` | `status=pass`, report hash `04f164495f7e1ac625a9bc1782334a01e96d2e886f1282a7238ad754d226b1f9` |
| `clone-a` | `1` | `24` | `exact-money evidence trust anchor failed: artifact database file instance does not match the database file that generated the operator evidence` |
| `clone-b` | `1` | `24` | error yang sama |

Positive control penting di sini: harness tidak sekadar membuat semua migration gagal. Evidence yang sama pada file database original memang `exit 0` dan bermigrasi ke `901`.

### Mekanisme yang menutup bypass

Penolakan terjadi sebelum DDL karena operator evidence anchor sekarang mengikat `databaseFileInstance` (`dev` + `ino`/file-index) dari file database yang menghasilkan evidence. Copy byte-identical di path lain memiliki file-instance berbeda, sehingga anchor tidak cocok walaupun seluruh byte database dan artifact sama.

Probe tambahan single-use memperkuat kesimpulan tetapi merupakan mekanisme berbeda:

```text
before schema = 901
consumption markers before rewind = 1
rewound schema = 24
migration exit = 1
schema after failed replay = 24
error = EM-7 precondition evidence failed: artifact evidence has already been consumed as single-use evidence
```

Artinya artifact yang sudah dikonsumsi tidak dapat direuse hanya dengan menurunkan `PRAGMA user_version`; consumption marker atomic di audit menolak reuse. Untuk clone pre-consumption, penolakan pertama tetap file-instance binding.

## 4. Bypass 2 — trigger-drop consistent-forgery: **CLOSED dalam signing boundary**

### Repro aktual

Pada copy `attacks\trigger-drop-consistent-forgery`, saya melakukan langkah round 13 yang diperluas agar tetap konsisten terhadap hardening baru:

1. Membaca seluruh artifact `.json` canonical.
2. Mengganti `executionWindow` pada semua artifact menjadi window forged `FORGED-R14-1797228750378`.
3. Mengganti `body.window`/`body.windowId` yang relevan agar artifact internal konsisten.
4. Menghitung ulang SHA-256 setiap artifact file.
5. Membuka SQLite langsung, lalu:
   - `DROP TRIGGER audit_events_no_update`
   - `DROP TRIGGER audit_events_no_delete`
6. Mengedit row audit `exact-money.operator_evidence.generate`:
   - `executionWindow` diganti ke forged window;
   - `artifactHashes` diganti ke hash artifact forged yang aktual;
   - `databaseFileInstance` diganti ke dev/ino file database copy forged;
   - `payload_hash` dihitung ulang dari `before_json`/`after_json` persis format implementasi.
7. Membuat ulang trigger dengan SQL canonical unconditional aborting shape.
8. Menjalankan production migration CLI tanpa memakai private signing key.

### Verifikasi bahwa forgery memang konsisten

Probe independen `verify-attack-state.mjs` menghasilkan:

| Check internal forgery | Hasil |
|---|---|
| manifest hash artifact aktual == `payload.artifactHashes` | `true` |
| `payload_hash` database == recomputation dari payload bytes | `true` |
| `databaseFileInstance` anchor == dev/ino file forged | `true` |
| trigger immutable ada | `2` trigger |
| trigger SQL exact unconditional aborting shape | `true` |
| signature asli masih ada, tidak diganti dengan signature baru | `true` |

Dengan kata lain penolakan bukan karena artifact/anchor tidak konsisten, trigger hilang, payload hash salah, atau file-instance salah. Semua permukaan non-cryptographic itu sudah ditempa konsisten.

### Hasil aktual migration

```text
exit = 1
schemaAfter = 24
stderr = exact-money evidence trust anchor failed: operator evidence anchor signature does not verify against the owner-trusted signing key
```

### Mekanisme yang menutup bypass

Trigger-shape validation dan `payload_hash` tetap berguna sebagai coherence/tamper-evidence checks, tetapi keduanya dapat ditempa ulang oleh attacker yang menulis database. Root yang membuat forgery ini gagal adalah signature Ed25519 atas canonical anchor payload:

- anchor payload mencakup installation, schema, backup/drill, window, actor/approver/decision reference, database file instance, artifact hash manifest, dan generator identity;
- migration memverifikasi signature terhadap active owner-trusted backup signing key epoch dan fingerprint yang diberikan eksternal;
- attacker yang tidak memiliki private key tidak dapat membuat payload forged tetap valid secara cryptographic, walaupun artifact+database row+payload hash+trigger dibuat konsisten.

Batas yang masih harus jujur diakui: bila attacker menguasai private signing key, sumber trusted fingerprint, command invocation operator, atau dapat melakukan offline binary substitution terhadap state yang diverifikasi sambil mempertahankan file-instance/anchor secara valid, boundary ini bukan lagi cryptographic proof. Itu custody/host compromise domain, bukan celah reproduksi round 13 yang saya uji di sini.

## 5. Positive chain di HEAD: **FAIL — ada regression/drift teknis**

Saya menjalankan command packaged proof persis dari repo:

```powershell
node scripts/prove-exact-money-positive-chain.ts --root C:\Users\patri\AppData\Local\Temp\kasir-r14-positive-1489926971
```

Hasil aktual:

```text
exit = 1
positive-chain proof failed: evidence-em6 did not pass: schema after step is 24, expected 23
```

Detail dari `summary.json`:

| Field | Nilai |
|---|---|
| `initialSchema` | `24` |
| langkah | `evidence-em6` |
| evidence CLI exit | `0` |
| evidence stdout JSON | `status=pass` |
| `schemaBefore` | `24` |
| `schemaAfter` | `24` |
| `expectedSchemaAfter` menurut proof script | `23` |
| durasi langkah | `124629 ms` |
| verification error | `schema after step is 24, expected 23` |

Ini bukan kegagalan evidence CLI sendiri: evidence EM-6 keluar `0` dan menghasilkan artifact. Kegagalan ada di invariant harness positive-chain yang masih menuliskan `evidence('em6', 23)`. Pada HEAD, `src/db/schema.ts` memiliki `SCHEMA_VERSION = 24` dan `src/db/exact-money-operator-entrypoint.ts` memiliki `EXPECTED_SCHEMA.em6 = 24`. Komentar/boundary di proof script juga masih menyebut fixture “schema-23”.

Penilaian adversarial:

1. Ini **bukan bukti over-correction** dari fix clone-replay/trigger-hardening; focused positive control EM-6 di probe saya tetap pass.
2. Tetapi ini **adalah kegagalan packaged positive chain yang diminta diverifikasi**. Karena script resmi tidak pass di HEAD, requirement “positive chain tetap pass” belum terpenuhi.
3. Akar teknis tampak sebagai drift schema/harness setelah schema baseline naik ke `24`, bukan defect migrasi EM-6 itu sendiri. Meski demikian saya tidak mengubah kode karena lane ini read-only.

## 6. Runbook operasional masih kedaluwarsa

Saya tidak melakukan review umum runbook, tetapi gate ini langsung relevan dengan rekomendasi akhir. `docs/ops/exact-money-production-migration-runbook.md` masih menyatakan baseline implementasi:

```text
0102aad798c757ad4e2af66ad632dfab8486cdc2
```

Runbook itu sendiri mewajibkan diff kosong pada implementation surface:

```powershell
git diff --exit-code 0102aad798c757ad4e2af66ad632dfab8486cdc2 HEAD -- src scripts package.json package-lock.json
```

Di HEAD sekarang, baseline memang ancestor, tetapi diff implementation surface berisi **45 file**. Menurut aturan runbook sendiri, dokumen itu tidak valid untuk HEAD. Runbook juga masih memuat matriks lama `em6=23`, sedangkan implementation HEAD memakai `em6=24` untuk evidence precondition.

Ini bukan temuan bypass baru; ini konsekuensi operasional langsung: belum ada runbook final sah untuk target HEAD/fix yang baru.

## 7. Rekomendasi: owner decision belum cukup; masih ada kerja teknis

Rekomendasi saya tidak sama dengan “tinggal owner menerima one-host trust boundary”. Urutan yang benar adalah:

1. **Perbaiki drift positive-chain proof.** Align schema precondition EM-6 ke `24` atau derive dari source of truth schema/operator contract; perbarui narasi fixture `schema-23`; jalankan ulang `scripts/prove-exact-money-positive-chain.ts` sampai 12/12 pass pada target final.
2. **Regenerate/verify ulang production runbook untuk target implementasi baru.** Runbook harus menunjuk commit target setelah fix, implementation surface yang benar, schema evidence `em6=24`, signing-key custody/fingerprint operational instructions, single-use/file-instance behavior, dan hasil positive chain final.
3. **Baru setelah technical evidence hijau, owner dapat memutuskan residual boundary.** Residual yang legitimate untuk owner decision adalah custody/host-boundary: private signing key dan fingerprint source harus berada di luar write-domain attacker; clone/backup byte-identical harus diperlakukan restore/rollback sah atau incident; compromise penuh host/custody tidak dapat dibuktikan aman oleh SQLite trigger/hash lokal.
4. **Jangan menyembunyikan residual itu sebagai “solved technically”.** Dokumentasi decision `0021` sudah cukup jujur: trigger/hash adalah coherence/tamper-evidence controls; cryptographic root-nya adalah signing key owner plus external fingerprint custody.

Selama item 1–2 belum selesai, verdict produksi yang jujur tetap **NO-GO teknis**, walaupun dua bypass round 13 yang menjadi fokus lane ini sudah CLOSED pada repro aktual.

## 8. Repository verification

Setelah probe selesai dan sebelum dokumen ini dikomit, saya menjalankan:

```sh
npm run verify
```

Hasil aktual: exit `0`; typecheck pass; exact-money static guard pass; tests `1647 pass / 0 fail / 0 skipped` dalam `51896.18 ms`. Ini berarti baseline repo hijau pada test suite, tetapi tidak menyelesaikan drift packaged positive-chain proof di bagian 5 karena proof script tersebut adalah harness end-to-end terpisah.

## 9. Artifact bukti dan hash

| Artifact luar repo | SHA-256 |
|---|---|
| `C:\Users\patri\AppData\Local\Temp\kasir-r14-probes-2480531917\attack-results.json` | `12c7d33fae6f40c45e21f13d18284a304b2f539e0e22e61aca3e9bf7480a0bf1` |
| `C:\Users\patri\AppData\Local\Temp\kasir-r14-probes-2480531917\single-use-rewind-result.json` | `7637d702eef468197ffbe7697d5bd305dd02a705db8235c7c959b452161c2a0c` |
| `C:\Users\patri\AppData\Local\Temp\kasir-r14-probes-2480531917\forgery-consistency-verification.json` | `9d5499da8cd2cc1e515cf833771b4f183ae0fa74b1fcc9ecbe8e59793e646a70` |
| `C:\Users\patri\AppData\Local\Temp\kasir-r14-positive-1489926971\summary.json` | `5f84e8ed8daa59da239061ca80cbf2c750859ce6a186fc25f20a806a7f416fa1` |
| `C:\Users\patri\AppData\Local\Temp\kasir-r14-positive-runner.log` | `098e25951fe7f64aab92b3aad57ff306d5d2d02128f75214734147fe3b1866c8` |
| `C:\Users\patri\AppData\Local\Temp\kasir-r14-npm-verify.log` | `078ff38a7ab795d36ca9864c4db81ac204287475a38a55a86adfd8c625013350` |

Catatan: path `/tmp/...` pada log shell adalah representasi Git Bash dari `C:\Users\patri\AppData\Local\Temp\...` yang sama.
