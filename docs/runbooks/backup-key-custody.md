# Runbook: Backup key custody

Runbook ini adalah prosedur owner/operator untuk custody backup recovery key dan evidence signing key. Semua perintah aplikasi di dokumen ini ada pada CLI di HEAD branch ini. Dokumen ini **bukan production activation**, bukan production-readiness claim, dan tidak mengubah status fail-closed production restore/migration.

## 1. Boundary dan aturan secret

- Recovery key adalah RSA SPKI minimal 3072-bit. Signing key adalah Ed25519. Keduanya tidak boleh dipertukarkan.
- Hanya public key yang didaftarkan ke database. Private key tidak pernah menjadi argument CLI, tidak disimpan di database, audit, manifest, repository, chat, ticket, screenshot, clipboard manager, cloud notes, atau backup directory.
- CLI menolak `--password`, `--device-secret`, `--recovery-key`, dan `--signing-key`. Password/device secret hanya melalui environment variable.
- Output CLI dan audit hanya boleh memuat public metadata: key epoch id, key kind, status, fingerprint public key, owner decision reference, reason non-secret, dan jumlah custody copies.
- Plaintext signing private key hasil export hanya untuk window operasi evidence yang sah. Simpan pada USB/media offline yang dipegang owner. Jangan tinggalkan file plaintext di host setelah window selesai.
- Jika ragu apakah suatu teks adalah secret, perlakukan sebagai secret dan jangan tulis.

## 2. Prasyarat operasional

Jalankan dari root repository dengan Node.js 26.x. Gunakan database produksi yang sama untuk seluruh window. Contoh di bawah memakai PowerShell dan path eksplisit; ganti path dan username sesuai instalasi owner.

```powershell
node --version
$Db = 'C:\Users\owner\AppData\Local\KasirSendiri\kasir-sendiri.sqlite'
$env:KASIR_BACKUP_OPERATOR_PASSWORD = Read-Host 'Backup operator password'
$env:KASIR_BACKUP_DEVICE_SECRET = Read-Host 'Backup device secret'
```

`--db $Db` membuat direktori database menjadi data root runtime CLI. Metadata signing-key yang dilindungi OS berada pada sibling directory `backup-key-custody` milik database tersebut. Jangan memindahkan database atau metadata custody secara manual.

Setelah window selesai, bersihkan environment shell:

```powershell
Remove-Item Env:KASIR_BACKUP_OPERATOR_PASSWORD
Remove-Item Env:KASIR_BACKUP_DEVICE_SECRET
```

## 3. Provision signing key production

Gunakan provisioning bila instalasi memang harus memakai signing key yang dibuat aplikasi. Provisioning owner-only, local, dan menghasilkan satu active signing epoch.

```powershell
node src/backup/cli.ts provision-signing-key `
  --db $Db `
  --username owner `
  --owner-decision-ref ADR-0019-BK01-PROVISION-001
```

Output JSON berisi `signingKeyEpoch.id`, `publicKeyFingerprint`, dan `status`. Catat output tersebut dalam evidence non-secret. Private key tidak muncul di output; ia disimpan hanya sebagai metadata terproteksi DPAPI Windows current-user pada host production.

Provisioning bukan alasan untuk mengaktifkan production restore atau migration. Ia hanya membuat custody signing key yang dapat dipakai command backup/evidence yang sah.

## 4. Export plaintext signing key untuk evidence window

Export hanya dilakukan owner/operator sah pada console local. Output harus berupa path absolut baru pada USB/media owner berformat NTFS yang terpasang sebagai drive lokal, misalnya `E:\kasir-evidence-signing-key.pem`. Path jaringan/UNC, path relatif, traversal `..`, atau file yang sudah ada ditolak. USB exFAT/FAT32 tidak dapat membuktikan ACL owner-only; export akan fail-closed bila permission tidak dapat diterapkan.

Sebelum export, bandingkan fingerprint yang akan diketik dengan fingerprint public pada evidence provisioning/rotation. Fingerprint harus tepat 64 karakter hex lowercase dan sama persis.

```powershell
node src/backup/cli.ts export-signing-key `
  --db $Db `
  --username owner `
  --owner-decision-ref ADR-0019-BK01-EXPORT-001 `
  --signing-key-output-file E:\kasir-evidence-signing-key.pem `
  --confirm-fingerprint <64-hex-active-signing-public-key-fingerprint>
```

Konsekuensi yang harus dipahami operator:

1. fingerprint yang salah menghasilkan audit `backup.signing_key_exported` dengan outcome `denied` dan tidak membuat file plaintext;
2. file plaintext dibuat eksklusif dan ACL Windows dibatasi ke current Windows user;
3. export menjalankan sign/verify roundtrip; kegagalan permission, readback, roundtrip, atau audit menghapus file plaintext;
4. audit success tidak memuat private key;
5. segera lepas USB setelah window evidence selesai. Jika plaintext sempat disalin ke host, hapus copy host segera setelah window dan simpan hanya copy offline owner.

Evidence CLI exact-money memakai file ini melalui `--evidence-signing-key-file`; contoh bentuk perintahnya adalah:

```powershell
node src/db/exact-money-operator-entrypoint.ts `
  --db $Db `
  --slice em6 `
  --artifact-root C:\path\exact-money-artifacts `
  --backup-root C:\path\exact-money-backups `
  --scratch-root C:\path\exact-money-scratch `
  --actor-user-id <owner-user-id> `
  --approved-by <owner-user-id> `
  --owner-decision-ref <owner-decision-ref-window> `
  --window-id <window-id> `
  --window-started-at <iso-start> `
  --window-ends-at <iso-end> `
  --evidence-signing-key-file E:\kasir-evidence-signing-key.pem
```

Jangan menjalankan evidence command di luar window migration yang sah; precondition slice, artifact, drill, dan session diatur oleh runbook migration, bukan oleh runbook custody ini. Untuk EM-9/EM-10, argument drill-bundle asli dari runbook migration juga wajib; jangan memakai contoh EM-6 ini sebagai template lengkap untuk slice tersebut.

## 5. Register signing key Ed25519 eksternal

Owner dapat membuat signing key di luar host/database pada mesin/media yang dia kendalikan. Hanya public key SPKI PEM yang dibawa ke host untuk registrasi. Private key eksternal tetap pada custody offline owner.

`register-signing-key` hanya untuk keadaan **tidak ada signing epoch active**. Bila active epoch sudah ada, gunakan `rotate-signing-key`; registrasi kedua gagal oleh domain guard, bukan silent replacement.

```powershell
node src/backup/cli.ts register-signing-key `
  --db $Db `
  --username owner `
  --owner-decision-ref ADR-0019-BK01-EXTERNAL-SIGNING-001 `
  --signing-public-key-file E:\owner-signing-public.pem
```

Validasi packaged CLI/domain:

- input harus SPKI public key Ed25519, bukan private key dan bukan RSA;
- public key PEM dinormalisasi sebelum disimpan;
- fingerprint adalah SHA-256 atas SPKI DER, lowercase 64 hex;
- epoch ditulis active dalam satu transaksi dengan audit `backup.key_registered`;
- output tidak memuat private key.

Contoh owner-controlled key generation yang memakai runtime Node langsung, bila owner memilih menggunakannya pada media offline `E:`:

```powershell
node -e "const c=require('node:crypto'),f=require('node:fs');const p=c.generateKeyPairSync('ed25519',{publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}});f.writeFileSync(process.argv[1],p.publicKey);f.writeFileSync(process.argv[2],p.privateKey)" E:\owner-signing-public.pem E:\owner-signing-private.pem
```

Perintah generation ini bukan bagian dari aplikasi dan tidak mencatat audit; ia hanya contoh pembuatan key eksternal. Bila dipakai pada Windows, private key output juga harus segera diberi ACL current-user atau dibuat pada media/system owner yang memang tidak dapat diakses pihak lain; USB exFAT/FAT32 tidak memberi enforcement ACL. Owner boleh memakai prosedur key generation lain yang sah selama public key yang didaftarkan memenuhi validasi di atas dan private key tetap offline.

## 6. Rotation signing key

Rotasi normal memakai satu transaksi atomic: epoch active lama menjadi `retired`, epoch baru menjadi `active`, public metadata lama tetap ada, dan audit retirement/registration ditulis.

```powershell
node src/backup/cli.ts rotate-signing-key `
  --db $Db `
  --username owner `
  --owner-decision-ref ADR-0019-BK01-SIGNING-ROTATE-001 `
  --signing-public-key-file E:\next-owner-signing-public.pem `
  --reason "Scheduled owner signing-key rotation."
```

Setelah rotasi:

1. signing/evidence baru wajib memakai active epoch baru;
2. file plaintext private key lama tidak lagi cocok dengan active fingerprint dan harus dikeluarkan dari host;
3. public key dan fingerprint epoch lama tetap dipertahankan;
4. backup/evidence yang ditandatangani sebelum rotasi tetap dapat diverifikasi secara kriptografis terhadap public key historis yang tersimpan; status `retired` tidak menghapus metadata public tersebut. Ini **tidak** berarti artifact migration lama boleh dipakai ulang dalam migration window baru: production migration gate tetap menuntut `--trusted-evidence-signing-key-fingerprint` yang cocok active signing epoch saat invocation;
5. DPAPI custody metadata untuk key hasil `provision-signing-key` sengaja tidak dipindah otomatis ke epoch eksternal baru. Jika owner memakai external key, plaintext private key eksternal tetap berada pada custody offline owner. Akibatnya command protected backup yang membutuhkan host signer memang fail-closed selama active epoch tidak memiliki DPAPI custody metadata yang cocok; ini intentional dan bukan license untuk mengimpor private key eksternal ke host.

## 7. Retirement dan compromise signing key

Untuk retirement biasa tanpa pengganti atomic, atau untuk compromise, gunakan `retire-signing-key`:

```powershell
node src/backup/cli.ts retire-signing-key `
  --db $Db `
  --username owner `
  --owner-decision-ref ADR-0019-BK01-SIGNING-RETIRE-001 `
  --key-epoch-id <active-signing-key-epoch-id> `
  --outcome retired `
  --reason "Signing key retired by owner decision."
```

Untuk suspected compromise:

```powershell
node src/backup/cli.ts retire-signing-key `
  --db $Db `
  --username owner `
  --owner-decision-ref ADR-0019-BK01-SIGNING-COMPROMISE-001 `
  --key-epoch-id <active-signing-key-epoch-id> `
  --outcome compromised `
  --reason "Signing private key custody may have been exposed outside owner control."
```

Setelah outcome `compromised`:

1. jangan buat signature/evidence baru dengan key itu;
2. segera daftarkan clean external key dengan `register-signing-key` pada maintenance window yang sama; tidak boleh ada production/evidence operation selama gap zero-active;
3. preserve public metadata epoch lama untuk investigasi dan verifikasi historis;
4. review audit, backup, catalog, evidence, device, credential, dan exposure window sesuai incident decision owner;
5. hapus/amanankan semua plaintext copy yang masih berada di host; copy offline yang mungkin terpapar dianggap compromised.

`retire-signing-key` menolak epoch recovery. `retire-recovery-key` menolak epoch signing. Jangan mengedit tabel key epoch secara manual.

## 8. Register recovery key RSA dan custody copies

Recovery private key dibuat dan dipegang owner di luar database. Hanya RSA public key SPKI minimal 3072-bit yang didaftarkan. Recovery key wajib memiliki minimal dua custody copies yang terpisah.

Siapkan file custody attestation JSON non-secret, misalnya `E:\recovery-custody.json`:

```json
[
  {
    "copyLabel": "owner-safe-usb-a",
    "storageClass": "offline_usb",
    "custodianLabel": "owner",
    "separationAssertion": "Stored in owner home safe, physically separated from shop backup media."
  },
  {
    "copyLabel": "offsite-paper-b",
    "storageClass": "paper_backup",
    "custodianLabel": "owner-family",
    "separationAssertion": "Stored as a paper backup in an independent offsite location controlled by owner family."
  }
]
```

`storageClass` yang valid: `offline_usb`, `paper_backup`, `hardware_token`, `owner_controlled_other`. Label tidak boleh memuat full path, private key, seed phrase, passphrase, credential, atau clue secret. Assertion harus menegaskan pemisahan fisik dan tidak boleh mengakui co-location.

Registrasi awal, hanya bila belum ada recovery epoch active:

```powershell
node src/backup/cli.ts register-recovery-key `
  --db $Db `
  --username owner `
  --owner-decision-ref ADR-0019-BR-G4 `
  --recovery-public-key-file E:\owner-recovery-public.pem `
  --custody-attestation-file E:\recovery-custody.json
```

Custody rows immutable. Koreksi evidence tidak dilakukan dengan update/delete row lama.

## 9. Rotation recovery key dan lost-copy response

Karena custody attestation immutable dan tidak ada perintah penambahan copy ke epoch lama, lost-copy response yang executable adalah rotasi ke recovery epoch baru dengan dua custody copies baru yang valid. Ini juga berlaku bila media copy rusak, hilang, atau margin custody tidak lagi memenuhi dua copy terpisah.

```powershell
node src/backup/cli.ts rotate-recovery-key `
  --db $Db `
  --username owner `
  --owner-decision-ref ADR-0019-BR-G4-ROTATE-001 `
  --recovery-public-key-file E:\next-owner-recovery-public.pem `
  --custody-attestation-file E:\next-recovery-custody.json `
  --reason "A recovery copy was lost and the key custody margin is being restored."
```

Rotasi atomic ini:

1. menandai epoch lama `retired`;
2. mengaktifkan epoch baru;
3. menulis custody evidence baru;
4. menulis audit `backup.key_retired` dan `backup.key_registered`;
5. mempertahankan public key epoch lama untuk verification/decrypt evidence historis.

Kehilangan satu copy tidak otomatis berarti compromise. Namun bila copy hilang di tempat tidak terkendali, berpotensi dibaca pihak lain, atau chain of custody tidak dapat dipertanggungjawabkan, ikuti compromise response di bawah.

## 10. Retirement dan compromise recovery key

Retirement biasa:

```powershell
node src/backup/cli.ts retire-recovery-key `
  --db $Db `
  --username owner `
  --owner-decision-ref ADR-0019-BR-G4-RETIRE-001 `
  --key-epoch-id <active-recovery-key-epoch-id> `
  --outcome retired `
  --reason "Recovery key retired by owner decision."
```

Suspected compromise:

```powershell
node src/backup/cli.ts retire-recovery-key `
  --db $Db `
  --username owner `
  --owner-decision-ref ADR-0019-BR-G4-COMPROMISE-001 `
  --key-epoch-id <active-recovery-key-epoch-id> `
  --outcome compromised `
  --reason "Recovery private key custody may have been exposed outside owner control."
```

Setelah compromise, segera registrasikan clean recovery key dan dua custody copies baru dengan `register-recovery-key` pada maintenance window yang sama. Jangan membuat backup/copy/restore operation baru selama gap zero-active. Public metadata compromised tetap disimpan untuk evidence historis, tetapi key itu tidak boleh dipakai untuk backup baru.

## 11. Owner death/unavailability escalation

Bila owner meninggal, tidak tersedia, atau tidak dapat memberi otorisasi:

1. jangan menyerahkan private key/custody copy kepada pihak yang tidak disebut dalam instruksi hukum atau owner succession yang sah;
2. gunakan jalur hukum/succession yang sudah ditetapkan owner untuk membuktikan penerima kendali;
3. setelah penerima kendali sah teridentifikasi, lakukan witness review atas semua custody copies dan rotasi ke epoch baru melalui command rotation di atas;
4. catat escalation sebagai incident/owner decision evidence non-secret;
5. bila tidak ada pihak yang dapat membuktikan kendali sah, sistem tetap fail-closed. Jangan mengedit database, membaca private key melalui shortcut OS, atau menganggap backup valid untuk activation.

## 12. Evidence retention

Evidence yang harus dipertahankan: public key PEM/fingerprint, key epoch id/status, owner decision refs, custody attestation rows, output non-secret CLI, audit events, incident references, serta versi runbook. Evidence tidak boleh mencakup private key atau secret material.

Loss of all recovery copies berarti encrypted backups lama memang tidak decryptable by design. Kondisi itu bukan license untuk bypass cryptography, manual database editing, atau activation claim. Satu-satunya respons yang sah adalah incident review, evaluasi evidence yang masih ada, dan pembuatan key/custody epoch baru untuk backup berikutnya bila owner/penerima kendali sah memutuskan demikian.
