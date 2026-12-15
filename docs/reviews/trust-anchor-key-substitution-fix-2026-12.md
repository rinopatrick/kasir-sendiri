# Trust-anchor key-substitution fix — 2026-12

Lane: `x/fix-trust-anchor-keysub`, base `origin/main`. Tanggal analisis: 2026-12-15.

## Ringkasan

Temuan OPEN-Critical round 15 bagian 8 (`docs/reviews/adversarial-review-round15-2026-12.md`) sekarang ditutup untuk threat model yang dinyatakan: attacker dengan akses tulis database tetapi tanpa private key owner, tanpa kontrol atas fingerprint custody eksternal, dan tanpa kontrol atas invokasi operator.

Fix bukan menambah hash-chain di database. Inti fix adalah mengikat key material database secara kriptografis ke fingerprint yang dipasok operator dari custody eksternal:

1. migration tetap menerima `--trusted-evidence-signing-key-fingerprint` sebagai pin eksternal;
2. `assertEvidenceSignature` mencari epoch signing aktif berdasarkan fingerprint trusted tersebut;
3. sebelum signature diverifikasi, fingerprint SHA-256 sekarang **dihitung ulang dari DER public key pada `public_key_pem`**;
4. fingerprint hasil recompute wajib sama dengan fingerprint tersimpan dan fingerprint trusted eksternal;
5. hanya setelah binding itu sah signature Ed25519 diverifikasi terhadap `public_key_pem` epoch.

Dengan binding ini, attacker yang mengganti `public_key_pem` tetapi mempertahankan fingerprint trusted tidak lagi dapat membuat anchor re-signed attacker diterima. Fingerprint attacker tidak akan sama dengan fingerprint owner tanpa preimage collision SHA-256.

## Root cause

Root cause persis seperti analisis round 14/15:

- `public_key_fingerprint` di `backup_key_epochs` berada dalam jangkauan tulis attacker yang sama dengan `public_key_pem`;
- verifier memakai fingerprint trusted hanya sebagai key lookup database;
- verifier lalu memakai `public_key_pem` dari row yang sama tanpa membuktikan bahwa PEM itu benar-benar menghasilkan fingerprint trusted;
- akibatnya attacker dapat menulis PEM attacker, mempertahankan fingerprint owner, menandatangani ulang payload anchor dengan private key attacker, memperbaiki `payload_hash`, dan membuat trigger audit byte-identical;
- migration exit `0` karena signature memang valid — tetapi valid terhadap key yang salah.

Ini cacat binding root-of-trust, bukan kegagalan Ed25519 dan bukan kegagalan canonical payload signing. Signature bekerja; key yang dipakai untuk verifikasi tidak terikat pada pin eksternal.

## Red-green evidence TDD

Regression test permanen ditambahkan di seam publik packaged migration CLI (`tests/exact-money-production-two-cli.test.ts`):

- `packaged migration CLI rejects trust-anchor key substitution even when the attacker re-signs the anchor`
- `packaged migration CLI accepts owner-approved signing-key rotation for subsequent evidence`

Probe adversarial permanen melakukan prosedur inti round 15:

1. fixture produksi file-backed dibuat;
2. EM-6 genuine dimigrasikan sampai schema `901`;
3. evidence EM-7 genuine digenerate;
4. `backup_key_epochs.public_key_pem` diganti PEM attacker sementara `public_key_fingerprint` tetap fingerprint owner;
5. trigger audit di-drop;
6. anchor di-re-sign dengan private key attacker tetapi `keyEpochId` dan `publicKeyFingerprint` tetap nilai trusted;
7. `payload_hash` dihitung ulang dan trigger dibuat ulang byte-identical;
8. migration CLI dipanggil dengan `--trusted-evidence-signing-key-fingerprint` yang benar.

Sebelum fix, test ini merah dengan evidence repro persis:

```text
key-substituted trust anchor must not migrate: {
  "status": "pass",
  "schemaVersion": 902,
  "step": "em7-migrate",
  "reportStatus": "pass"
}
```

Setelah fix, probe yang sama ditolak sebelum DDL:

- exit migration non-zero;
- schema tetap `901`;
- stderr memuat kegagalan fingerprint/signing key/trust anchor.

Positive control rotation legitimate juga hijau:

1. owner melakukan `rotateBackupPublicKey` untuk signing key;
2. evidence EM-7 baru digenerate dengan epoch aktif hasil rotation;
3. operator memasok fingerprint baru dari custody owner;
4. EM-7 migration exit `0`, schema `901→902`.

Ini menunjukkan fix tidak membuat rotation legitimate mustahil; substitusi tanpa approval eksternal yang ditolak.

## Mengapa bukan database chain-of-custody atau trigger tambahan

Alternatif yang dipertimbangkan:

- hash-chain `backup_key_epochs`;
- binding epoch baru ke hash key sebelumnya;
- trigger immutability tambahan;
- dual-control proof yang disimpan di database.

Semuanya tidak cukup sebagai root defense untuk attacker yang memang diasumsikan memiliki SQL write penuh:

- attacker dapat menghitung ulang seluruh hash-chain;
- attacker dapat rewrite chain dari genesis;
- attacker dapat drop/recreate trigger byte-identical;
- attacker dapat menulis bukti dual-control palsu.

Kontrol tersebut dapat menjadi tamper-evidence operasional untuk attacker yang lebih lemah, tetapi tidak menutup threat model round 15 dan dapat memberi rasa aman palsu. Root yang benar harus berada di luar database: fingerprint owner-controlled yang dipasok saat invocation. Fix ini membuat pin eksternal tersebut benar-benar mengikat key material, bukan sekadar menjadi lookup key.

## Verifikasi

Pada lane ini:

```text
node --test --test-name-pattern "trust-anchor key substitution" tests/exact-money-production-two-cli.test.ts
# sebelum fix: fail 1 — attack exit 0 schema 902
```

```text
node --test --test-name-pattern "key substitution|owner-approved signing-key rotation" tests/exact-money-production-two-cli.test.ts
# setelah fix: pass 2 / fail 0
```

```text
node --test tests/exact-money-production-two-cli.test.ts
# pass 15 / fail 0
```

```text
npm run verify
# typecheck: pass
# check:exact-money-static: pass dengan baseline debt lama yang tetap terdaftar
# tests: 1724 pass / 0 fail
```

Tidak ada enforcement round sebelumnya yang diubah atau dilemahkan. Test existing yang tetap hijau mencakup trigger-drop consistent forgery, clone replay byte-identical, artifact single-use consumption, concurrent migration serialization, dan full EM-6 sampai EM-10 packaged chain.

## Boundary residual yang tidak dapat ditutup teknis oleh patch ini

1. **Kompromi private key owner.** Jika attacker memiliki private key signing owner, attacker memang dapat membuat evidence valid. Rotasi/compromise procedure tetap berlaku.
2. **Kompromi sumber fingerprint custody.** Jika operator membaca fingerprint dari database/artifact root yang diserang, atau attacker mengubah owner-controlled custody record, operator dapat secara tidak sadar menyetujui fingerprint attacker. CLI sudah mendokumentasikan bahwa fingerprint harus dibaca dari custody eksternal/write-protected/offsite catalog; patch tidak dapat membuktikan niat atau sumber fisik input operator.
3. **Kontrol invocation atau binary host.** Jika attacker mengontrol command line operator, shell wrapper, Node binary, atau cukup dalam untuk mensubstitusi verifier itu sendiri, tidak ada verification di dalam proses yang dapat menjadi root tunggal.
4. **Availability/destruction.** Attacker dengan SQL write/delete dapat menghapus epoch atau database sehingga migration fail-closed. Patch ini menjamin authenticity gate, bukan availability.
5. **Dual-control manusia.** Implementasi rotation yang ada adalah owner-only local dan atomic, tetapi bukan persetujuan dua orang terpisah. Jika owner menghendaki dual-control manusia sebagai invariant bisnis, itu memerlukan decision dan workflow baru; menyimpan bukti dual-control di database saja tidak menutup attacker round 15.
6. **Database-local chain-of-custody.** Chain seperti itu dapat ditambahkan nanti untuk audit tamper-evidence, tetapi tidak boleh disebut root-of-trust selama root eksternal tidak diverifikasi.

## Status closure

Negative probe round 15 untuk substitusi PEM + re-sign tidak lagi reproduksibel pada HEAD lane ini. Closure berlaku persis untuk attacker model tersebut: SQL write ke database/artifact state tetapi tidak memiliki private key owner, tidak mengontrol fingerprint custody eksternal, dan tidak mengontrol invocation operator.
