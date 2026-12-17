# Edge-case findings r6 — 2026-12

> **Catatan test-count:** exact count pada dokumen ini adalah **lane-time evidence** pada merge order/HEAD saat lane berjalan, bukan invariant current. Gate current adalah `npm run verify` exit 0 dan `fail 0`.


- Lane: `test-deepen-edge-cases-r6`
- Tanggal audit: 2026-12-17
- Base: `origin/main` pada worktree branch `x/test-deepen-edge-cases-r6`
- Freeze: dipatuhi. Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`; deliverable hanya `tests/` dan `docs/`.
- Verdict ringkas: **tidak ada blocker atau bug implementation baru yang terbukti** pada lima seam tersisa. Semua probe r6 yang dikomit hijau.

## Ringkasan eksekutif

Round 6 menutup lima celah yang belum disentuh r1-r5:

1. Sesi concurrent multi-device untuk user yang sama.
2. Restore protected backup yang manifest schema-nya lebih baru daripada target aplikasi (forward-compatibility boundary).
3. Inspeksi state setelah kegagalan parsial migration.
4. Boundary fraud tepat di angka trigger, bukan hanya di atas/bawah kasar.
5. Deep link WhatsApp untuk nama customer unicode/emoji/aksen/panjang.

Bukti utama ada di `tests/edge-operational-r6.test.ts` (7 test, 7 pass). Full verification `npm run verify` juga pass: typecheck, static exact-money gate, dan **1913/1913 test**.

## Blocker/temuan implementation post-freeze

Tidak ada. Probe sengaja menempatkan sistem tepat di boundary dan tidak menemukan kegagalan invariant yang memenuhi bar untuk diklasifikasikan sebagai bug implementation.

## Observasi hardening non-blocker

### R6-OBS-01 — Multi-device same-user memang diizinkan; single-session adalah keputusan produk, bukan invariant saat ini

- Evidence spec/implementation: `login()` memakai `resolveActiveDevice` lalu membuat session baru lewat `insertSessionRecord`; tidak ada penolakan ketika user yang sama sudah punya session aktif di device lain (`src/identity/session-service.ts:330-345`, `src/identity/session-service.ts:253-305`). Session tetap device-bound karena lookup menggabungkan hash token session dengan hash secret device (`src/identity/session-service.ts:440-466`) dan validator menolak user/device revoked (`src/identity/session-service.ts:469-477`).
- Evidence perilaku: dua login user `r6shared` pada dua device aktif menghasilkan dua session aktif; token pertama tidak dapat dipakai dengan secret device kedua dan sebaliknya; revoke device kedua hanya mencabut session device kedua dengan `revocation_reason='device-revoked'` sedangkan device pertama tetap aktif (`tests/edge-operational-r6.test.ts:71-100`; revocation implementation `src/identity/device-service.ts:265-281`). Credential rotation pada device pertama tetap bersifat user-wide: kedua session lama dicabut dengan `credential_changed` dan hanya replacement session device pertama yang bertahan (`tests/edge-operational-r6.test.ts:136-169`; implementation `src/identity/session-service.ts:638-655`).
- Impact: ini bukan bug menurut invariant yang ada, tetapi artinya kontrol keamanan saat ini adalah isolasi device + revocation, bukan kebijakan satu session aktif per user. Bila owner menginginkan single-session atau max-N sessions, itu harus ditulis sebagai requirement produk/security baru; jangan dianggap sudah ter-cover oleh test r3/r6.
- Arah perbaikan: putuskan secara eksplisit apakah concurrent same-user session memang fitur. Jika bukan, tambahkan policy, migration/state transition, audit event, dan boundary test terpisah pada lane implementation berikutnya.

### R6-OBS-02 — WhatsApp unicode round-trip benar, tetapi belum ada budget panjang deep link yang eksplisit

- Evidence spec/implementation: deep link dibentuk langsung sebagai `https://wa.me/${waMeDigits}?text=${encodeURIComponent(message)}` (`src/receivable-reminders/whatsapp.ts:21-22`); renderer menyisipkan `customerName` apa adanya ke pesan (`src/receivable-reminders/whatsapp.ts:44-65`). Tidak ada cap panjang atau truncating policy di seam ini.
- Evidence perilaku: nama unicode panjang 269 code point (kutip keriting, emoji rose, emoji family ZWJ, Arab, CJK, aksen Latin) menghasilkan pesan 543 code point; deep link wire ASCII sepanjang 905 karakter berhasil diparse sebagai URL dan `decodeURIComponent`/`URLSearchParams` mengembalikan pesan byte-equivalent persis (`tests/edge-operational-r6.test.ts:336-358`).
- Impact: tidak ada data loss unicode dan tidak ada malformed URL pada input panjang yang diprobe. Namun panjang output tumbuh linier mengikuti nama/invoice sehingga batas praktis browser, shell, atau WhatsApp client di masa depan dapat menjadi operational compatibility concern. Karena repo tidak mendefinisikan angka maksimum, ini bukan bug implementation post-freeze.
- Arah perbaikan: jika owner menetapkan budget (misalnya panjang URL maksimum atau template ringkas), implementasikan sebagai keputusan produk yang terukur, dengan peringatan/test boundary baru; jangan memotong nama customer diam-diam tanpa copy yang menjelaskan pemotongan.

## Detail evidence per seam

### 1. Multi-device concurrent session same-user

Test r6 memakai verifier scrypt kanonik yang dibuat dengan `hashPassword`, bukan placeholder test verifier, lalu mendaftarkan dua device aktif dengan `secret_hash` SHA-256 yang cocok dengan mekanisme lookup production. Perilaku yang diverifikasi:

- Username dinormalisasi (`' R6SHARED '` dan `'r6shared'` sama-sama login).
- Dua session aktif dapat ada bersamaan untuk user yang sama pada dua device berbeda.
- `ActorContext` pertama/kedua memiliki `deviceId` yang benar.
- Cross-device token+secret pairing gagal dengan `invalid session`.
- Revoke satu device mencabut hanya session device itu; session device lain tetap aktif.
- Dalam caller-owned transaction, `rotateSessionForCredentialChange` pada device pertama menaikkan `auth_version` menjadi 2, menerbitkan replacement session pada device pertama, dan mencabut original session device pertama plus session concurrent device kedua dengan `revocation_reason='credential_changed'`; hanya replacement yang masih dapat di-resolve.
- Logout session terakhir membuat token tidak dapat dipakai lagi dan tidak ada session aktif tersisa.

Scope catatan: probe ini menjalankan login sequential di proses yang sama, bukan race login benar-benar simultan lintas dua process. Yang diuji adalah semantics kehadiran session concurrent, binding token-device, revocation independence, dan credential-change revocation lintas device — yaitu celah r6 — bukan concurrency race-level lock baru.

### 2. Protected backup restore dengan schema backup lebih baru daripada app target

Test membuat snapshot schema v25 lalu menaikkan `PRAGMA user_version` menjadi `SCHEMA_VERSION + 1` (v26) dan mengatalogkannya sebagai protected backup yang authenticated/signed dengan manifest v26. Ini sengaja bukan “schema v26 valid” karena tujuannya boundary guard: implementation harus menolak sebelum membuka/mengekspos scratch database.

Evidence implementation: `restoreProtectedBackupToMigratedScratch` menolak `manifest.schemaVersion > targetSchemaVersion` dengan `schema_newer_than_app` sebelum `prepareContainedDirectory` dan sebelum decrypt/write scratch (`src/backup/legacy-forward-restore.ts:339-349`).

Evidence perilaku test:

- Error berisi `backup schema ... is newer than migration target`.
- `scratchRoot` tidak pernah dibuat.
- `PRAGMA user_version` database live tetap `SCHEMA_VERSION` (v25), sehingga refusal tidak mengubah schema live (`tests/edge-operational-r6.test.ts:171-190`).

Ini melengkapi coverage r5 yang sudah membuktikan forward migration legal dari legacy lama ke target baru; r6 membuktikan arah sebaliknya (backup dari masa depan) fail-closed.

### 3. Migration partial-failure state inspection

`applyMigrations` menjalankan seluruh chain dalam satu `BEGIN IMMEDIATE`/`COMMIT`; error memicu `ROLLBACK`, dan `finally` mengembalikan `PRAGMA foreign_keys = ON` (`src/db/schema.ts:746-800`). Test r6 menyuntikkan dua TypeScript migration lane-local contiguous di atas v25: step pertama membuat tabel dan row, step kedua membuat tabel lalu throw. Setelah failure diverifikasi:

- `PRAGMA user_version` tetap v25.
- DDL step pertama (`r6_partial_first`) tidak bocor.
- DDL step gagal (`r6_partial_second`) tidak bocor.
- Tidak ada transaction yang terlantar (`db.isTransaction === false`).
- Foreign keys kembali ON, sehingga database tetap dapat diinspeksi dalam mode normal.
- Retry dengan step yang dikoreksi berhasil dan menaikkan schema ke target (`tests/edge-operational-r6.test.ts:193-248`).

Scope catatan: ini membuktikan atomicity in-process terhadap exception migration. Ia tidak menggantikan rehearsal crash/power-loss operasional yang sudah dicakup dokumen migration/em10; keduanya menjawab failure mode berbeda.

### 4. Fraud policy exact-threshold boundary

Default AF-01 memakai `repeatedSignedSumMoney: '10000'` rupiah (1.000.000 minor unit), `repeatedSessionCount: 3`, dan `longOpenHours: 16` (`src/fraud/policy.ts:111-115`). Scanner memakai comparator inklusif secara efektif: jumlah di bawah threshold di-skip (`< ... continue`) untuk repeated variance (`src/fraud/scanner.ts:225-235`) dan elapsed di bawah threshold di-skip untuk long-open (`src/fraud/scanner.ts:243-253`).

Probe uang exact:

- `-3.333,33` tiga kali = `-9.999,99` rupiah / `-999999` minor: tepat satu minor di bawah threshold, **tidak ada finding**.
- `-3.333,34 -3.333,33 -3.333,33` = `-10.000,00` rupiah / `-1000000` minor: tepat threshold, **warning finding muncul**.
- Satu minor di atas threshold juga **warning finding muncul** (`tests/edge-operational-r6.test.ts:281-310`).

Probe durasi exact:

- Open session 15 jam 59 menit 59,999 detik: tidak ada finding.
- Open session tepat 16 jam (`57600000` ms): finding muncul dengan observed/threshold sama persis (`tests/edge-operational-r6.test.ts:311-334`).

Ini lebih dalam dari test equality helper r3/r5 karena boundary diuji pada scanner end-to-end dan persistence `fraud_findings`.

### 5. WhatsApp deep link unicode/emoji/long customer names

Probe memakai nama customer panjang campuran: kutip keriting, emoji rose, teks Arab, CJK, aksen Latin, em dash, pengulangan nama panjang, dan emoji family ber-ZWJ, plus invoice berisi emoji rocket. Yang diverifikasi:

- `renderCustomerReminderMessage` mempertahankan nama persis.
- Link diawali host/path `https://wa.me/6281234567890?text=`.
- Wire form ASCII-only; tidak ada karakter unicode mentah yang bocor ke URL.
- Emoji rose ter-encode UTF-8 sebagai `%F0%9F%8C%B9`.
- Newline paragraf ter-encode `%0A%0A`, bukan newline literal.
- `decodeURIComponent` mengembalikan pesan persis.
- `new URL(link)` valid dan `url.searchParams.get('text')` mengembalikan pesan persis (`tests/edge-operational-r6.test.ts:336-358`).

Hasilnya membuktikan unicode round-trip aman pada helper; observasi panjang dicatat terpisah sebagai R6-OBS-02.

## Tabel coverage deliverable

| Test | Area | Status targeted | Status full verify |
|---|---|---:|---:|
| `same-user concurrent sessions on two devices stay active yet device-bound and revoke independently` | Multi-device concurrent sessions same-user | PASS | PASS |
| `credential rotation on one concurrent device revokes the same-user session on the other device` | Multi-device credential-change revocation | PASS | PASS |
| `forward-compatibility boundary: an authenticated backup from a newer schema fails before scratch restore exposure` | Backup restore forward-compat | PASS | PASS |
| `migration partial failure rolls back schema/data/version state and leaves the database inspectable for a corrected retry` | Migration partial-failure inspection | PASS | PASS |
| `fraud repeated cash variance treats exact aggregate threshold as triggered while one minor below is clean` | Fraud exact money threshold | PASS | PASS |
| `fraud long-open-session duration triggers exactly at the configured hour boundary` | Fraud exact duration threshold | PASS | PASS |
| `WhatsApp customer reminder deep link round-trips unicode emoji accents and long customer names as ASCII URL text` | WhatsApp unicode/long-name deeplink | PASS | PASS |

## Verifikasi

- `node --test tests/edge-operational-r6.test.ts` — pass 7/7.
- `npm run verify` — pass; typecheck pass, `check:exact-money-static` hanya melaporkan baselined debt, dan test suite pass **1913/1913** (0 fail, duration sekitar 70 detik).
- `npm ci` dijalankan hanya untuk mengisi `node_modules` worktree; tidak mengubah file freeze.
- `git diff --name-only HEAD -- src scripts package.json package-lock.json` kosong setelah verify, sebagai bukti tidak ada perubahan freeze.

## Kesimpulan

Boundary behavior kelima area sesuai invariant implementation saat ini. Tidak ada probe merah yang perlu disembunyikan atau bug implementation yang perlu difix post-freeze. Dua observasi non-blocker perlu dibawa sebagai keputusan produk/security di lane berikutnya: eksplisitasi policy concurrent sessions dan eksplisitasi budget panjang WhatsApp deep link.
