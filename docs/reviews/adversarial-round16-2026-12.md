# Adversarial Probe Round 16 — Approval TOCTOU, Numeric Injection, Unicode, Long Input, Session Handover

Tanggal: 2026-12  
Lane: `test-adversarial-probe-r16`  
Probe executable: `tests/adversarial-round16-probe.test.ts`

## Ringkas hasil

Round 16 menambahkan 9 probe adversarial baru yang tidak mengubah implementation surface beku. Probe ini sengaja ditulis sebagai characterization/regression evidence: seluruh test executable pass, tetapi nama probe dan dokumen ini membedakan invariant keamanan yang **PASS** dari baseline implementation yang masih **FAIL/MIXED**. Temuan implementation tidak diperbaiki di lane ini sesuai freeze.

| Probe | Vektor | Verdict | Hasil ringkas |
|---|---|---:|---|
| ADV16-TOCTOU-01 | approval decision preflight → cancel → decide | PASS | `assertApprovalDecisionTarget()` tidak dapat dipakai sebagai bukti stale; `decideApproval()` membaca ulang state dan menolak approval yang sudah `cancelled`. Tidak ada `code_hash`. |
| ADV16-TOCTOU-02 | validate-consume → revoke/expire → inline consume | PASS | Konsumsi inline tetap mengevaluasi row terkini. Revoke setelah validasi menghasilkan `revoked` dan expiry yang berlalu menghasilkan `expired`; approval tidak terkonsumsi. |
| ADV16-SESHIJ-02 | shared-device lock handover, stale token/device secret | PASS | Token user pendahulu mati setelah logout handover. Token user penerus tidak portable tanpa device secret yang benar, dan session successor terpisah. |
| ADV16-SESHIJ-01 | validation-proof reuse oleh user berikutnya pada device sama | PASS | Proof konsumsi approval terikat user/session. User handover pada device yang sama mendapat `validation missing`; requester asli masih dapat consume exactly once. |
| ADV16-NEG-01 | negative/zero qty, negative price/payment/discount, over-100% discount di posting sale | PASS | Semua input negatif/tidak valid ditolak atomically. Tidak ada `sale_documents`, `payment_allocations`, atau movement sale yang commit. |
| ADV16-NEG-02 | negative-effective nominal melalui discount 101% di approval intake | **FAIL** | Approval intake menerima `discountPercent=101` dan row approval masuk queue sebagai `pending`. Effective line nominal negatif tidak boleh menjadi payload approval valid. |
| ADV16-UNICODE-01 | Unicode round-trip, control/bidi/zero-width, Unicode case-fold search | **MIXED** | Unicode valid round-trip byte-for-byte, tetapi NUL/zero-width/bidi diterima apa adanya dan pencarian lowercase non-ASCII tidak menemukan `Élodie`. |
| ADV16-UNICODE-02 | fullwidth/homoglyph duplicate customer | PASS | Nama fullwidth `Ｏｗｎｅｒ　Ｏｆｆｉｃｅ` dinormalisasi cukup kuat untuk memunculkan duplicate warning `similar_name`. |
| ADV16-LONG-01 | extremely long customer/product input | **MIXED** | Batas `displayName` 300 dan penolakan 301 bekerja, tetapi notes 501–1000 yang diizinkan validator gagal di audit writer cap 500 dan rollback. Schema `items` juga menerima SKU/name >10.000 char plus control chars dalam probe schema-level. |

## Metode dan batasan

- Base: branch lane dari `origin/main`; tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
- Probe memakai database SQLite in-memory, migration nyata, service nyata, dan helper identity/posting existing. Tidak ada mock untuk invariant utama.
- Direct SQL hanya dipakai untuk mensimulasikan waktu berlalu (`expires_at`) dan untuk schema-boundary probe `items`; tidak dipakai untuk mengklaim remote exploitability.
- Istilah **FAIL** berarti invariant keamanan/validitas input implementation tidak terpenuhi pada baseline saat ini, bukan berarti test runner gagal.
- Probe lock handover bersifat interleaving deterministic pada satu SQLite handle. Ini membuktikan binding server-side dan transisi revoke/resolve, bukan concurrency multi-process penuh; race database kasir ini memang diserialisasi oleh SQLite/write transaction.

## Temuan FAIL/MIXED

### R16-01 — MEDIUM: approval intake menerima diskon >100% sehingga nominal efektif line menjadi negatif

**Evidence:** `ADV16-NEG-02` di `tests/adversarial-round16-probe.test.ts` lines 275–303.

Probe membangun sale override dengan `discountPercent=101` dan `discountPercentExact='101'`. `buildSalePriceOverrideApprovalInput()` menormalisasi nilai tersebut ke payload/summary, lalu `requestApproval()` menyimpan row approval dengan status `pending`.

Mengapa ini bug:
- Domain percent diskon pada jalur posting/schema dibatasi 0–100. `postSale()` menolak `discountPercent > 100`, schema movement juga membatasi range tersebut.
- Dengan diskon 101%, `100 - discountPercent` negatif; nominal efektif line menjadi negatif. Ini adalah bentuk negative nominal injection meskipun qty dan gross price positif.
- Approval queue adalah control plane berisiko tinggi. Approver seharusnya hanya melihat payload yang valid secara domain.

Dampak yang terbukti dan yang tidak terbukti:
- Posting sale langsung tetap fail-closed: `ADV16-NEG-01` menunjukkan input over-100% ditolak atomically dan tidak menghasilkan sale/payment/movement. Tidak ada bukti financial posting negatif yang commit.
- Dampak nyata adalah inconsistency validation boundary, pollution approval queue, potensi approver confusion, dan kegagalan late-stage saat konsumsi business transaction. Ini tetap implementation bug walaupun bukti exploit finansial langsung belum ada.

Rekomendasi implementation lane lain: samakan invariant percent `[0,100]` di sale approval intake, canonical approval validator, exact/legacy conversion, dan posting validator sebelum payload dapat dimintakan approval.

### R16-02 — MEDIUM: customer display name menerima NUL, zero-width, dan bidi control apa adanya

**Evidence:** `ADV16-UNICODE-01` di `tests/adversarial-round16-probe.test.ts` lines 305–325.

Probe membuat customer bernama `\u0000zero\u200bwidth\u202ebidi`. Service menerima dan menyimpan string tersebut byte-for-byte. Valid Unicode seperti `Élodie 山田 🧾` juga round-trip dengan benar, jadi masalahnya bukan dukungan Unicode secara umum.

Risiko:
- bidi override/zero-width dapat membuat nama berbeda tampil sama atau membingungkan operator/audit/receipt;
- NUL/control tidak punya makna bisnis sah di display name customer;
- visual spoofing dapat mengalahkan duplicate warning berbasis canonical string jika control tidak ikut dinormalisasi/diblok pada input.

Rekomendasi implementation lane lain: tolak Unicode category `Cc`, `Cf` kecuali whitespace bisnis yang eksplisit diizinkan, pertahankan NFC/NFKC policy yang terdokumentasi, dan uji round-trip receipt/audit/search.

### R16-03 — LOW/MEDIUM: notes customer 501–1000 valid menurut input validator tetapi tidak dapat ditulis karena audit cap 500

**Evidence:** `ADV16-LONG-01` di `tests/adversarial-round16-probe.test.ts` lines 339–351.

`createCustomer()` mengizinkan `notes` sampai 1000 UTF-16 code units, tetapi audit writer menolak string payload di atas 500. Probe menunjukkan:

- notes 500 berhasil;
- notes 1001 ditolak input validator;
- notes 501 gagal dengan `audit payload string exceeds maximum length`;
- insert customer ikut rollback, jadi input yang menurut validator valid sebenarnya tidak dapat dibuat.

Ini bukan bypass keamanan, tetapi invariant validasi input tidak konsisten dan memberi denial-of-service kecil pada workflow customer creation. Rekomendasi implementation lane lain: samakan batas service/audit atau redaksi/truncate notes di audit secara deterministic tanpa mengubah data master, dengan invariant yang tertulis.

### R16-04 — LOW/INFORMATIONAL: schema `items` tidak punya boundary panjang/charset untuk SKU/name

**Evidence:** `ADV16-LONG-01` di `tests/adversarial-round16-probe.test.ts` lines 353–358.

Probe schema-level menyimpan SKU >10.000 karakter dan product name 10.000 karakter plus NUL/bidi. SQLite menerima keduanya byte-for-byte.

Batasan penting: pada baseline ini tidak ditemukan public item create/update API; permission registry hanya menunjukkan endpoint baca movement item. Karena itu ini bukan remote exploit proof. Ini adalah hardening gap pada schema/import/migration boundary: jika seed/import/backup/legacy restore atau future write API memasukkan data hostile, database tidak memberi pertahanan kedua.

Rekomendasi implementation lane lain: tentukan batas SKU/name/barcode/category text di validator write/import dan, bila cocok dengan migrasi, CHECK constraint atau validation migration checkpoint.

### R16-05 — LOW/INFORMATIONAL: search customer case-insensitive tidak Unicode-complete

**Evidence:** `ADV16-UNICODE-01` di `tests/adversarial-round16-probe.test.ts` lines 317–321.

Customer `Élodie` tidak ditemukan dengan query lowercase `élodie`, tetapi ditemukan dengan exact-case `Élodie`. Ini konsisten dengan semantic SQLite `LIKE ... COLLATE NOCASE` yang ASCII-centric.

Dampak utama correctness/operasional: kasir dapat menganggap customer tidak ada lalu membuat duplikat. Karena duplicate-warning normalization sendiri berbasis Unicode-aware JavaScript/NFKC, gap ini bukan bukti bypass duplicate warning, melainkan inkonsistensi discoverability.

## Hasil PASS penting

### Approval TOCTOU boundaries fail-closed

`ADV16-TOCTOU-01` dan `ADV16-TOCTOU-02` menunjukkan pola time-of-check/time-of-use utama aman pada level service:

1. preflight decision tidak menjadi authorization token stale; decide membaca ulang status pending;
2. validation marker konsumsi tidak menjamin konsumsi jika approval direvoke atau expiry berlalu sebelum use;
3. failure di inline consume ikut rollback dan approval tidak berpindah ke `consumed`.

Ini berarti window check→use yang paling jelas di approval lifecycle tidak menghasilkan state corruption pada probe round 16.

### Lock handover tidak dapat membawa session atau validation proof lintas user

`ADV16-SESHIJ-02` membuktikan token pendahulu mati setelah logout handover dan token successor tetap terikat device secret. `ADV16-SESHIJ-01` membuktikan user berikutnya pada shared counter device tidak dapat memakai validation proof user sebelumnya meskipun approval id, payload, code, dan idempotency key sama.

Catatan scope: ini tidak menilai kembali plaintext localStorage cart draft yang sudah diterima sebagai residual risk pada decision draft recovery round sebelumnya.

### Negative numeric input posting sale atomically ditolak

`ADV16-NEG-01` menolak negative qty, zero qty, negative unit price, negative payment amount, negative discount, dan over-100% discount pada direct document posting. Tidak ada partial write. Ini adalah invariant finansial penting yang PASS.

## Verifikasi

Perintah yang dijalankan:

- `node --test tests/adversarial-round16-probe.test.ts` — **PASS, 9/9 test** (0 fail).
- `npm run typecheck -- --pretty false` — **PASS, exit 0**.
- `npm run verify` — **PASS, exit 0** (`typecheck` + `check:exact-money-static` + full `node --test tests/*.test.ts`; **1864/1864 tests pass**, 0 fail, duration sekitar 58,7 detik). Static check mencetak hanya baselined debt existing.

`npm ci --no-audit --no-fund` juga dijalankan karena worktree ini awalnya tidak memiliki `node_modules`, sehingga `tsc` belum tersedia. Perintah tersebut tidak mengubah manifest/lockfile.
