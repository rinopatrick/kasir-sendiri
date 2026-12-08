# Runbook: Backup key custody

Runbook ini mengikat custody owner recovery key dan backup signing key untuk substrate backup/restore. Ia adalah prosedur operasional owner, bukan bukti bahwa production restore sudah aktif.

## Purpose and non-activation boundary

Tujuan runbook ini adalah memastikan host KasirSendiri dapat mengenkripsi backup portable memakai public key tanpa pernah menyimpan private key yang dapat mendekripsi, sementara owner memegang recovery copies yang cukup untuk drill/recovery manual.

Boundary yang tidak boleh dilanggar:

- dokumen ini **bukan production activation**, **bukan production-readiness claim**, dan tidak mengaktifkan restore sebagai system of record;
- activation release tetap fail-closed sampai lane aktivasi terpisah, startup non-mutating/no-seed, drill end-to-end, catalog authenticity anchor, dan evidence owner lain selesai;
- plaintext private key, seed phrase, passphrase, plaintext DEK, signing private key, provider token, device secret, session token, enrollment code, dan overlay secret tidak boleh disimpan di database, backup directory, audit log, CLI arguments, environment dump, manifest, cloud notes, screenshot, clipboard manager, chat, ticket, atau repository;
- database/audit/manifest hanya boleh memuat public key, fingerprint public key, key epoch id, status epoch, owner decision reference, label custody non-secret, dan hash metadata yang memang dirancang non-secret;
- bila ada keraguan apakah suatu teks mengandung secret, perlakukan sebagai secret dan jangan tulis.

## Recovery key creation witness checklist

Recovery key dibuat di luar database oleh owner atau prosedur owner-controlled yang sah. Hanya public key RSA SPKI minimal 3072-bit yang didaftarkan ke aplikasi. Private key tidak pernah diberikan ke server, service actor, CLI non-interaktif, atau chat/ticket.

Checklist witness minimum sebelum registrasi public key:

1. owner hadir atau memberi otorisasi tertulis yang dapat diverifikasi menurut standar toko;
2. operator dan satu witness yang ditetapkan owner memastikan mesin/key generation berada dalam kendali owner;
3. media/key store untuk private key diberi label non-secret, tanpa full path dan tanpa credential;
4. public key fingerprint SHA-256 dicatat atau dibaca ulang dari public key, bukan dari private key;
5. owner decision reference dicatat, misalnya `ADR-0019-BR-G4` atau referensi insiden/rotasi yang lebih spesifik;
6. tidak ada foto/screenshot private key, seed phrase, passphrase, DEK, atau output terminal yang memuat secret;
7. registrasi public key, custody attestation rows, dan audit harus berhasil dalam satu transaksi; bila salah satu gagal, seluruh registrasi batal dan tidak dianggap ada epoch aktif baru.

Signing key berbeda dari recovery key. Signing key memakai Ed25519 dan tidak boleh diregistrasi sebagai recovery key; recovery RSA key tidak boleh dipakai sebagai signing key. Private signing key tidak menjadi bagian custody recovery dalam task substrate ini.

## Two separated recovery-copy custody attestation

Owner wajib memegang minimal dua copy recovery key yang terpisah secara fisik atau kustodian. Setiap attestation memuat:

- `copyLabel`: label fisik non-secret, misalnya `owner-safe-usb-a` atau `shop-lockbox-usb-b`;
- `storageClass`: `offline_usb`, `paper_backup`, `hardware_token`, atau `owner_controlled_other`;
- `custodianLabel`: label orang/entitas custody non-secret;
- `separationAssertion`: pernyataan singkat bahwa copy tersebut benar-benar terpisah dari copy lain.

Aturan attestation:

1. copy label harus berbeda;
2. copy tidak boleh berbagi kombinasi storage class dan custodian label yang sama;
3. assertion tidak boleh mengakui co-location seperti “same drawer”, “same location”, atau “kept together”;
4. label/assertion tidak boleh memuat private key, seed phrase, passphrase, full filesystem path, credential, atau clue yang membuat secret dapat direkonstruksi;
5. custody row immutable; koreksi dilakukan dengan attestation/koreksi baru atau rotasi sesuai keputusan owner, bukan update/delete evidence lama.

## Scheduled rotation

Rotasi dilakukan terjadwal menurut keputusan owner dan setelah event yang menurunkan kepercayaan pada key/copy. Rotasi bersifat forward-only:

1. buat key/copy baru dan checklist witness lengkap;
2. validasi public key/custody input di memory;
3. jalankan satu transaksi atomic `rotateBackupPublicKey`: epoch active lama menjadi `retired`, epoch baru menjadi `active`, custody evidence baru ditulis, dan dua audit event ditulis;
4. simpan public metadata epoch lama untuk verifikasi backup historis;
5. jangan menghapus public key lama hanya karena sudah retired; backup lama masih mungkin memerlukan verification/decrypt path terhadap epoch tersebut;
6. tidak boleh ada durable zero-active-key gap atau durable two-active-key conflict; kegagalan mana pun rollback seluruh rotasi.

Backup baru hanya boleh memakai active key. Retired/compromised key tidak boleh dipakai untuk encrypt/sign backup baru, tetapi public metadata-nya tetap tersedia untuk verifikasi historis.

## Lost copy response

Bila satu recovery copy hilang, rusak, atau tidak dapat ditemukan:

1. catat insiden dan owner decision reference;
2. review integritas dan custody copy yang masih ada;
3. buat copy pengganti pada media/custodian yang sah;
4. attest copy pengganti sebagai evidence custody baru sesuai mekanisme lane/aplikasi yang tersedia;
5. evaluasi apakah kehilangan berarti compromise; bila ada kemungkinan copy dibaca pihak tidak sah, ikuti bagian suspected compromise, bukan hanya lost-copy response.

Kehilangan satu copy tidak otomatis membuat backup tidak terpulihkan, tetapi margin custody turun dan harus dipulihkan segera.

## Suspected compromise response

Bila private key dicurigai tersalin, terfoto, terbaca malware, hilang di tempat tidak terkendali, atau custody chain tidak dapat dipertanggungjawabkan:

1. buka incident record dan owner decision reference;
2. rotasi atomically ke epoch baru yang bersih;
3. mark epoch lama sebagai `compromised` dengan reason non-secret yang cukup untuk investigasi;
4. preserve public metadata epoch lama untuk verification backup historis;
5. review backup/copy/catalog/audit evidence pada rentang exposure;
6. lakukan credential/device/incident hardening lain yang diputuskan owner; jangan menghapus throttle, audit, atau forensic evidence;
7. tidak ada backup baru yang boleh memakai compromised epoch.

## Owner death/unavailability escalation

Bila owner meninggal, tidak tersedia, atau tidak dapat memberi otorisasi:

1. jangan menyerahkan private key/custody copy kepada pihak yang tidak disebut dalam instruksi hukum/owner succession yang sah;
2. gunakan jalur hukum/succession yang sudah ditetapkan owner untuk membuktikan siapa penerima kendali;
3. setelah penerima kendali sah teridentifikasi, lakukan witness checklist baru, review semua custody copies, dan rotasi atomically ke epoch baru;
4. catat escalation sebagai incident/owner decision evidence non-secret;
5. bila tidak ada pihak yang dapat membuktikan kendali sah, sistem tetap fail-closed. Jangan mengedit database, membaca private key melalui shortcut OS, atau menganggap backup valid untuk activation.

## Evidence retention

Evidence yang harus dipertahankan meliputi public key/fingerprint, key epoch status/transition, owner decision references, custody attestation rows, audit events, rotation/compromise incident references, dan runbook version yang berlaku. Evidence tidak boleh mencakup private key atau secret material.

Loss of all recovery copies berarti existing encrypted backups memang tidak decryptable by design. Kondisi itu bukan license untuk bypass cryptography, manual database editing, atau activation claim; production activation remains blocked. Satu-satunya respons yang sah adalah incident review, evaluasi evidence yang masih ada, dan pembuatan key/custody epoch baru untuk backup berikutnya bila owner/penerima kendali sah memutuskan demikian.
