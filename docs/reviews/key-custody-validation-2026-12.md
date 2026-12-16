# Validasi Backup Key Custody CLI — 2026-12

- Lane: `validate-key-custody-docs`
- Branch kerja: `x/validate-key-custody-docs`
- Tanggal evidence: 2026-12-16 UTC
- Sifat lane: validation-only; implementation surface **tidak diubah**.
- Runbook yang divalidasi: `docs/runbooks/backup-key-custody.md` (`sha256` tercatat di evidence JSON).

## Ringkasan eksekutif

**Verdict implementation CLI: PASS dalam disposable validation environment Windows.**

Semua command custody yang diminta lane berhasil dieksekusi melalui PowerShell pada Node.js `v26.12.1`:

1. `provision-signing-key`
2. `export-signing-key`, termasuk negative case fingerprint salah yang didokumentasikan
3. `register-signing-key`
4. `rotate-signing-key`
5. `retire-signing-key` dengan outcome `retired` dan `compromised`
6. `register-recovery-key`
7. `rotate-recovery-key`
8. `retire-recovery-key` dengan outcome `retired` dan `compromised`

Command cleanup shell `Remove-Item Env:KASIR_BACKUP_OPERATOR_PASSWORD` dan `Remove-Item Env:KASIR_BACKUP_DEVICE_SECRET` juga dieksekusi; probe validation menunjukkan kedua environment variable absent setelah cleanup.

**Verdict dokumentasi: PASS-with-gaps, bukan copy-paste executable end-to-end.** Command CLI inti yang tertulis valid pada lifecycle yang benar, tetapi runbook belum dapat dijalankan sebagai satu prosedur copy-paste utuh karena beberapa variabel lifecycle tidak pernah di-assign, key material eksternal yang dibutuhkan command rotation/register tidak lengkap instruksi pembuatannya, dan template custody rotation tidak disediakan. Temuan ini adalah gap dokumentasi/operasional, bukan bug implementation yang ditemukan pada jalur yang dieksekusi.

Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

## Evidence artifact

Evidence machine-readable dan transcript berada di:

- `ops/key-custody-validation-2026-12/key-custody-validation-evidence.json` — status, environment, deviations, output JSON non-secret, final key epochs, custody rows, audit counts, post-checks, dan cleanup status.
- `ops/key-custody-validation-2026-12/run-validation.mjs` — harness validasi di area `ops/`; tidak mengubah implementation surface.
- `ops/key-custody-validation-2026-12/transcripts/` — 51 file: untuk 17 langkah masing-masing ada generated PowerShell script, stdout scrubbed, dan stderr scrubbed.

Reproduksi lokal dari root repo pada Windows dengan drive `E:` belum dipakai:

```sh
node ops/key-custody-validation-2026-12/run-validation.mjs
```

Harness sengaja fail-closed bila `E:` sudah ada agar tidak menimpa media operator. Harness membuat `subst E:` ke direktori ephemeral NTFS, menjalankan seluruh lifecycle, menghapus `subst`, lalu menghapus temporary workroot. Credential dan private key validation bersifat ephemeral, tidak ditulis ke evidence, dan ikut hilang bersama workroot (`temporaryWorkRootRemoved=true`, `substDriveRemoved=true`).

## Relasi dengan audit sebelumnya

Pemeriksaan awal `docs/reviews/` tidak menemukan review key-custody atau artefak `ops/*custody*` yang sudah ada; lane ini bukan duplikasi audit sebelumnya.

Pola lane mengikuti `docs/reviews/restore-drill-validation-2026-12.md`: evidence machine-readable di `ops/`, harness validation-only, tidak mengubah implementation surface, dan semua gap implementation/dokumentasi dicatat terpisah dari verdict eksekusi.

## Metodologi validasi

### Standar “word-for-word” yang dipakai

Setiap command aplikasi pada runbook disalin sebagai block PowerShell dengan isi argument yang sama persis, termasuk:

- subcommand CLI;
- nama option;
- urutan option;
- owner decision reference contoh;
- path contoh `E:\...`;
- reason string contoh;
- penggunaan variabel PowerShell `$Db`, `$ActiveSigningPublicKeyFingerprint`, `$ActiveSigningKeyEpochId`, dan `$ActiveRecoveryKeyEpochId` persis seperti tertulis.

Generated script untuk setiap langkah disimpan di `transcripts/<step>.ps1`; ini adalah evidence paling langsung bahwa invocation yang dijalankan memakai block runbook tersebut.

Scaffolding validation yang bukan bagian command runbook dibatasi pada:

1. assignment `$Db` ke database disposable, sesuai instruksi runbook bahwa path diganti sesuai instalasi owner;
2. assignment variabel fingerprint/epoch id yang memang dipakai runbook tetapi tidak pernah diberi command assignment;
3. input otomatis ke `Read-Host` karena harness non-interaktif; nilai secret disamarkan dari transcript;
4. pembuatan key/custody fixture yang tidak dijelaskan runbook;
5. marker `__KC_EXIT` dan dua probe `Test-Path Env:` setelah cleanup untuk menangkap exit/status tanpa mengubah command yang divalidasi.

### Disposable environment

Fixture terdiri dari:

- database SQLite ephemeral yang sudah dimigrasi;
- satu owner lokal dan satu owner console device;
- credential owner/device random ephemeral;
- drive `E:` temporary melalui `subst` ke directory NTFS ephemeral karena host validasi tidak memiliki USB `E:` fisik;
- signing key Ed25519 dan recovery key RSA-3072 ephemeral;
- custody attestation JSON non-secret.

Tidak ada database produksi, credential produksi, private key produksi, ataupun media owner nyata yang disentuh (`productionDataTouched=false`).

### Urutan lifecycle

Runbook bukan satu urutan linear: `provision-signing-key` membuat active epoch, sedangkan `register-signing-key` hanya sah saat zero-active. Karena itu lane mengeksekusi lifecycle valid berikut:

1. provision signing key host;
2. negative export dengan fingerprint salah;
3. export signing key yang benar;
4. retire provisioned signing key dengan outcome `retired`;
5. register external signing key;
6. rotate signing key;
7. retire active signing key dengan outcome `compromised`;
8. register clean signing key setelah compromise;
9. register recovery key;
10. rotate recovery key sebagai lost-copy response;
11. retire active recovery key dengan outcome `retired`;
12. register recovery key baru pada zero-active;
13. retire recovery key dengan outcome `compromised`;
14. register clean recovery key setelah compromise;
15. cleanup environment shell.

## Hasil eksekusi CLI

Run final validation selesai dengan `status=pass` dalam **24.639 ms** wall-clock harness. Semua expected exit code cocok.

| Langkah | Exit | Hasil evidence |
|---|---:|---|
| owner-controlled Ed25519 generation example | 0 | executable persis seperti contoh runbook |
| `provision-signing-key` | 0 | active signing epoch dibuat; fingerprint 64 hex lowercase |
| `export-signing-key` dengan fingerprint salah | 2 | fail-closed; file plaintext tidak dibuat; audit denied ditulis |
| `export-signing-key` dengan fingerprint benar | 0 | file plaintext dibuat; ACL current-user; sign/verify roundtrip true |
| `retire-signing-key --outcome retired` | 0 | epoch provisioned menjadi `retired` |
| `register-signing-key` external | 0 | external epoch menjadi `active` |
| `rotate-signing-key` | 0 | active lama retired dan active baru ditulis pada final state |
| `retire-signing-key --outcome compromised` | 0 | active epoch menjadi `compromised` dengan reason non-secret |
| regenerate clean external signing key fixture | 0 | documented generation example repeated; overwrite behavior recorded as safety finding |
| `register-signing-key` clean post-compromise | 0 | satu active signing epoch baru tersedia |
| `register-recovery-key` | 0 | RSA recovery epoch active; dua custody rows ditulis |
| `rotate-recovery-key` | 0 | epoch lama retired, epoch baru active, custody evidence baru ditulis |
| `retire-recovery-key --outcome retired` | 0 | active recovery epoch menjadi `retired` |
| `register-recovery-key` zero-active berikutnya | 0 | recovery epoch baru active |
| `retire-recovery-key --outcome compromised` | 0 | active recovery epoch menjadi `compromised` |
| `register-recovery-key` clean post-compromise | 0 | satu active recovery epoch baru dengan dua custody rows |
| cleanup `Remove-Item Env:...` | 0* | probe post-command membuktikan kedua env var validation absent; marker exit adalah status shell harness karena cmdlet PowerShell tidak men-set `$LASTEXITCODE` seperti native CLI |

### Bukti export plaintext signing key

Run final:

| Check | Nilai |
|---|---|
| exported key epoch | `bke_c716aa5b-6c67-4c7c-a827-4c2fd8b42d43` |
| public fingerprint | `119aafa42a630f845c1935bad58db2cad4182b91ba06a94f817bb016302d218d` |
| CLI sign/verify roundtrip | `true` |
| independent sign/verify oleh harness | `true` |
| file permission result | `windows-current-user-acl` |
| explicit Windows ACE count | `1` |
| wrong-fingerprint file absence | `true` |
| plaintext/private key tertulis ke evidence | tidak |

### Bukti lifecycle dan historical verification

Final signing epochs:

| Status akhir | Count | Catatan |
|---|---:|---|
| `retired` | 2 | provisioned epoch dan external epoch pre-rotation |
| `compromised` | 1 | epoch hasil rotation yang kemudian di-compromise |
| `active` | 1 | clean external epoch post-compromise |

Final recovery epochs:

| Status akhir | Count | Catatan |
|---|---:|---|
| `retired` | 2 | initial epoch yang dirotasi dan epoch rotated yang kemudian retired |
| `compromised` | 1 | epoch yang dipakai untuk compromise case |
| `active` | 1 | clean recovery epoch post-compromise |

Post-checks penting:

| Check | Hasil |
|---|---|
| signature pre-rotation diverifikasi terhadap public metadata historis retired | `true` |
| exactly one active signing epoch | `true` |
| exactly one active recovery epoch | `true` |
| custody rows untuk active recovery epoch | `2` |
| audit `backup.key_registered` success | `8` |
| audit `backup.key_retired` success | `6` |
| audit `backup.signing_key_exported` success | `1` |
| audit `backup.signing_key_exported` denied | `1` |
| audit mengandung armor private key | `false` |
| audit mengandung validation password/device secret | `false` |
| transcript CLI mengandung armor private key | `false` |
| transcript CLI mengandung validation secret plaintext | `false` |
| evidence secret scan hits | `[]` |

## Temuan dokumentasi / ambiguitas

### 1. `UNINITIALIZED-LIFECYCLE-VARIABLES` — documentation-ambiguity

Severity: **tinggi untuk copy-paste operability**

Status: **didokumentasikan; tidak diperbaiki dalam lane ini**

Runbook memakai variabel berikut dalam executable block:

- `$ActiveSigningPublicKeyFingerprint`
- `$ActiveSigningKeyEpochId`
- `$ActiveRecoveryKeyEpochId`

Tidak ada command PowerShell yang ditunjukkan untuk mengisi variabel tersebut dari output JSON command sebelumnya. Validation mengisi variabel ini secara eksplisit dari output CLI non-secret. Tanpa assignment manual, command export/retire tidak copy-paste executable sebagai runbook lengkap.

Ini bukan bug implementation; CLI menghasilkan metadata yang diperlukan. Gapnya adalah runbook tidak menjembatani output JSON menjadi variabel lifecycle.

### 2. `EXTERNAL-KEY-MATERIAL-PREREQUISITE-INCOMPLETE` — documentation-gap

Severity: **tinggi**

Status: **didokumentasikan; tidak diperbaiki dalam lane ini**

Runbook hanya memberi contoh generation untuk external Ed25519 signing key pertama:

- `E:\owner-signing-public.pem`
- `E:\owner-signing-private.pem`

Namun command berikut membutuhkan file yang tidak diberi prosedur pembuatan:

- `E:\next-owner-signing-public.pem` untuk `rotate-signing-key`
- `E:\owner-recovery-public.pem` untuk `register-recovery-key`
- `E:\next-owner-recovery-public.pem` untuk `rotate-recovery-key`

Validation membuat file-file tersebut sebagai fixture ephemeral dengan algoritma yang sesuai boundary runbook (Ed25519 untuk signing, RSA minimal 3072-bit untuk recovery). Ini adaptation validation, bukan bukti bahwa operator produksi dapat menurunkan prosedur yang benar tanpa dokumentasi tambahan.

### 3. `ROTATION-CUSTODY-TEMPLATE-MISSING` — documentation-gap

Severity: **menengah**

Status: **didokumentasikan; tidak diperbaiki dalam lane ini**

`rotate-recovery-key` memakai `E:\next-recovery-custody.json`, tetapi runbook hanya memberi contoh isi untuk `E:\recovery-custody.json`. Tidak ada template/aturan konkret apakah copy label harus baru, bagaimana menyatakan copy pengganti setelah lost-copy response, atau bagaimana membedakan attestation epoch rotation dari registration awal.

Validation membuat attestation non-secret baru dengan dua copy terpisah. Command implementation menerima evidence tersebut.

### 4. `SECTIONS-ARE-BRANCHES-NOT-ONE-LINEAR-SEQUENCE` — documentation-ambiguity

Severity: **menengah**

Status: **didokumentasikan; tidak diperbaiki dalam lane ini**

Runbook tersusun sebagai prosedur-prosedur cabang, bukan satu lifecycle linear. Bila operator mengeksekusi section 3 lalu section 5 apa adanya, `register-signing-key` memang harus gagal karena active epoch dari provisioning masih ada. Runbook menjelaskan guard zero-active, tetapi tidak memberi state machine/lifecycle table yang menunjukkan transisi valid: provision → export → retire/register/rotate/compromise-response.

Validation tidak memperlakukan ini sebagai implementation bug karena guard memang documented dan domain behavior benar. Gapnya adalah operator harus menyusun sendiri urutan lifecycle yang sah.

### 5. `EXTERNAL-GENERATION-OVERWRITES-AND-HAS-NO-ACL-COMMAND` — documentation-safety-gap

Severity: **tinggi untuk custody hygiene**

Status: **didokumentasikan; tidak diperbaiki dalam lane ini**

Contoh key generation eksternal memakai `writeFileSync` default. Artinya:

1. file output yang sudah ada akan ditimpa;
2. tidak ada exclusive-create guard;
3. runbook tidak memberi executable command untuk hardening ACL private key hasil generation;
4. runbook memang memperingatkan kebutuhan ACL/current-user custody, tetapi operator harus mencari sendiri command yang aman.

Validation sengaja memakai ulang command generation yang sama untuk menyiapkan clean signing key post-compromise dan command itu berhasil pada path yang sudah ada. Ini membuktikan contoh dapat dipakai ulang sebagai overwrite pada fixture, tetapi bukan prosedur custody produksi yang aman tanpa instruksi tambahan.

### 6. `EXACT-MONEY-EVIDENCE-COMMAND-NOT-CUSTODY-CLI` — scope-boundary

Severity: **scope**

Status: **sesuai batas lane**

Block `node src/db/exact-money-operator-entrypoint.ts` pada section 4 adalah contoh pemakaian exported signing key dalam evidence window, bukan command custody `provision/export/register/rotate/retire`. Block itu juga memakai variabel window migration (`$OwnerUserId`, `$OwnerDecisionRefWindow`, `$WindowId`, timestamps, path artifact/backup/scratch) dan precondition yang eksplisit didelegasikan ke runbook migration. Lane ini tidak mengeksekusinya karena di luar scope custody CLI yang diminta.

## Validation adaptations yang bukan klaim produksi

1. **USB emulated**: host validasi tidak memiliki `E:` fisik. `E:` dibuat sementara dengan `subst` ke directory NTFS ephemeral. Ini memvalidasi syntax path `E:\...`, absolute local path enforcement, dan Windows ACL pada NTFS, tetapi tidak memvalidasi media USB removable nyata, exFAT/FAT32 rejection, atau physical removal workflow.
2. **Read-Host non-interaktif**: block `Read-Host` dieksekusi verbatim, tetapi input diberikan melalui stdin automation. Transcript menunjukkan placeholder redacted, bukan secret.
3. **Path database diganti**: `$Db` menunjuk ke disposable database, sesuai instruksi runbook bahwa path contoh diganti.
4. **Register path reused**: untuk mengeksekusi post-retirement/post-compromise registration dengan command yang sama persis, fixture ephemeral pada `E:\owner-signing-public.pem` dan `E:\owner-recovery-public.pem` diganti sebelum registration berikutnya. Ini hanya harness validation dan bukan rekomendasi custody produksi.
5. **Owner decision refs repeated**: karena command dieksekusi persis seperti contoh, beberapa epoch validation memakai owner decision reference contoh yang sama. Ini artifact validasi literal-runbook, bukan rekomendasi penomoran evidence operasional.

## Temuan implementation

Tidak ada behavior deviation implementation baru yang ditemukan pada jalur custody yang dieksekusi.

Yang terbukti sesuai klaim runbook/implementation:

1. command menolak export bila fingerprint tidak cocok, menulis audit denied, dan tidak membuat file plaintext;
2. export yang benar memakai Windows ACL current-user dan menjalankan sign/verify roundtrip;
3. private key tidak muncul di stdout CLI, evidence JSON, ataupun audit;
4. rotation signing dan recovery menghasilkan exactly-one-active pada final state fixture; failure-injection atomicity tidak diuji dalam lane ini;
5. public metadata epoch retired/compromised tetap tersedia;
6. evidence signature pre-rotation tetap terverifikasi terhadap public key historis;
7. custody rows recovery immutable dalam arti rows lama tetap ada saat epoch baru ditulis; active final memiliki dua rows;
8. compromise outcome menyimpan reason non-secret;
9. command cleanup shell dapat dieksekusi dan env var benar-benar absent setelahnya.

## Batasan dan non-klaim

1. Lane tidak mengaktifkan production restore/migration dan tidak membuat production-readiness claim baru.
2. Lane tidak memakai database produksi, hardware security module, USB fisik, atau media owner nyata.
3. Lane tidak menguji exFAT/FAT32 rejection karena fixture `E:` adalah subst ke NTFS.
4. Lane tidak menguji rotation effect terhadap protected backup create/drill setelah active signing epoch berpindah ke external key; runbook sudah menyatakan host signer fail-closed dalam kondisi DPAPI mismatch.
5. Lane tidak menguji exact-money operator evidence command karena precondition migration window berada di luar runbook custody.
6. Lane tidak menguji negative input matrix lengkap (private key sebagai public key, RSA untuk signing, Ed25519 untuk recovery, custody co-location, malformed PEM); implementation sudah memiliki test coverage tersendiri, sedangkan lane ini fokus pada executable word-for-word runbook.
7. Evidence epoch IDs/fingerprints adalah fixture ephemeral dan tidak memiliki authority operasional.

## Koreksi dokumentasi minor

Tidak ada koreksi dokumentasi yang dilakukan. Lane tidak menemukan typo atau incorrect path yang cukup kecil untuk dikoreksi tanpa keputusan owner; semua temuan utama bersifat gap prosedural/ambiguity yang memerlukan review owner, bukan koreksi ketik minor.

## Verifikasi repository lane

`npm run verify` pertama pada worktree bersih gagal sebelum test karena `node_modules` belum ada (`tsc` tidak ditemukan). Dependency installation repository dilakukan dengan `npm ci` tanpa mengubah `package.json` atau `package-lock.json`, lalu verifikasi canonical dijalankan ulang.

| Command | Hasil |
|---|---|
| `node --check ops/key-custody-validation-2026-12/run-validation.mjs` | pass |
| `node ops/key-custody-validation-2026-12/run-validation.mjs` | pass, `status=pass`, 17 steps |
| `npm ci` | pass, 27 packages installed, 0 vulnerabilities |
| `npm run verify` | pass; typecheck pass, exact-money static check selesai dengan baseline debt yang sudah ada, dan **1855/1855 test pass** |

## Kesimpulan

CLI backup key custody implementation **executable dan behaviorally consistent** pada seluruh prosedur custody yang diminta lane ketika lifecycle valid dan prerequisite fixture tersedia. Evidence menunjukkan key provision/export/register/rotate/retire untuk signing dan recovery berjalan dengan audit serta hygiene secret yang sesuai.

Namun runbook belum boleh dianggap copy-paste executable end-to-end oleh operator karena prerequisite key material dan assignment lifecycle belum lengkap. Rekomendasi lanjutan di luar freeze lane ini adalah owner-reviewed documentation update yang menambahkan:

1. state machine lifecycle signing/recovery epoch;
2. command assignment untuk fingerprint/epoch id dari JSON output;
3. prosedur generation yang aman untuk replacement signing key dan recovery keys RSA-3072;
4. template `next-recovery-custody.json` serta aturan label copy pengganti;
5. executable ACL-hardening/cleanup procedure untuk external private key generation.
