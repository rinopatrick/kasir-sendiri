# Adversarial probe round 19 — 2026-12

> **Catatan test-count:** exact count pada dokumen ini adalah **lane-time evidence** pada merge order/HEAD saat lane berjalan, bukan invariant current. Gate current adalah `npm run verify` exit 0 dan `fail 0`.


## Status dan cakupan

Lane: `audit-adversarial-probe-r19`. Implementation freeze dihormati: tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`; bug implementation hanya didokumentasikan.

Probe executable: `tests/adversarial-round19-probe.test.ts` (6/6 pass saat dijalankan terpisah). Seperti round sebelumnya, kata `FAIL` pada nama test berarti test tersebut mengkarakterisasi perilaku implementation yang undesirable; test dibuat pass agar baseline dapat diverifikasi berulang tanpa memperbaiki implementation.

> **Lifecycle/disposition note 2026-12-17:** dokumen ini sekarang terindeks di `docs/reviews/README.md` dan tercatat sebagai backlog sequencing wave-5 di `docs/ops/post-migration-sequencing-plan.md`. R19-01..R19-05 tetap **OPEN — belum ada lane implementation, amendemen lane, atau accepted-risk owner**. Overlap teknis dengan lane 08/09/12/15/17 tidak dihitung sebagai coverage. Catatan ini lifecycle metadata inbound dan tidak mengubah evidence probe.

Round ini sengaja membangun di atas round 15–18, bukan menduplikatnya:

- R15 menutup strict input/transport/idempotency dasar.
- R16 menemukan control/bidi Unicode customer dan gap panjang notes customer vs audit cap.
- R17 menemukan control/newline ledger reference dan bypass CSV formula berbasis prefix.
- R18 menemukan aggregate overflow piutang dan membuktikan print/report HTML injection tidak menjadi markup aktif.

Vektor baru round 19 adalah manipulasi clock, removable-media failure saat copy backup, byte kontrol ESC/POS-like, input sangat panjang, dan boundary numerik.

## Ringkasan verdict

| ID | Vektor | Verdict | Ringkasan |
|---|---|---|---|
| R19-01 | Clock manipulation | **FAIL — MEDIUM** | Clock mundur membuat business date journal dan `occurred_at` audit regres; ordering audit tidak monotonic terhadap commit order. |
| R19-02 | USB/removable media | **FAIL — MEDIUM** | Kegagalan filesystem sebelum copy berhasil ditulis tidak meninggalkan `backup.copy` audit failure maupun verification evidence. |
| R19-03 | Print receipt injection | **FAIL latent/hardening — LOW/MEDIUM** | ESC/GS/NUL dan byte kontrol ESC/POS-like disimpan byte-for-byte di customer/item text; belum ada serializer receipt mentah, tetapi tidak ada boundary sanitization untuk masa depan. |
| R19-04 | Extremely long input | **FAIL — MEDIUM** | Customer fields punya cap, tetapi movement note 1 MB diterima dan disimpan penuh. |
| R19-05 | Numeric boundary | **MIXED — LOW/MEDIUM** | negative/zero/NaN/Infinity ditolak, tetapi finite raksasa seperti `1e100` jatuh sebagai SQLite binding error, bukan domain-range validation. |
| R19-06 | Idempotency clock window | **PASS/informational** | Posting idempotency tidak memakai expiry window; replay exact tetap valid ketika JS wall-clock dimundurkan. |

## Temuan implementation yang didokumentasikan, bukan diperbaiki

### R19-01 — MEDIUM: clock rollback membuat business date dan audit ordering regres

**Repro:** `ADV19-CLOCK-01` dan `ADV19-CLOCK-AUDIT-02`.

Probe membekukan `Date` pada `2026-06-10T12:00:00Z`, mem-post sale pertama, lalu memundurkan clock ke `2026-06-01T12:00:00Z` dan mem-post sale kedua. Hasil baseline:

- journal sale pertama ber-`document_date` `2026-06-10`;
- journal sale kedua, yang commit lebih lambat dan rowid lebih baru, ber-`document_date` `2026-06-01`;
- audit `sale.document.posted` kedua memiliki `occurred_at` lebih awal daripada audit pertama meskipun id/insertion order lebih baru;
- read model audit memakai `ORDER BY occurred_at DESC, id DESC`, sehingga event lama dapat tampil sebagai event terbaru setelah rollback.

`src/payments.ts:725` mengambil business transaction date langsung dari `new Date()`. `src/identity/audit.ts:353-362` memang menulis `security.clock_rollback_detected` saat rollback terdeteksi, tetapi timestamp business event tidak di-clamp ke monotonic domain clock. `src/identity/audit.ts:512` dan `:574` kemudian mengurutkan berdasarkan timestamp wall-clock tersebut.

Observasi tambahan: satu sale backward-clock dapat menulis lebih dari satu marker rollback karena setiap audit write menjalankan deteksi sendiri. Ini berguna sebagai deteksi, tetapi tidak memperbaiki ordering dan dapat menambah noise.

**Dampak:** investigator dapat salah membaca urutan kejadian; business back-dating dapat memengaruhi piutang/due-date atau laporan per tanggal ketika clock POS dimundurkan. Idempotency posting sendiri tidak bergantung pada clock (lihat kontrol positif), sehingga risiko utamanya adalah ordering/evidence dan business-date truth.

**Batasan probe:** manipulasi dilakukan dengan virtualisasi `Date` di proses test, bukan mengubah clock OS fisik. Itu cukup untuk membuktikan implementation mempercayai wall-clock process.

### R19-02 — MEDIUM: kegagalan copy backup ke removable media sebelum write tidak teraudit

**Repro:** `ADV19-USB-01`.

Probe membuat backup lokal valid, lalu mengarahkan `destinationRoot` ke path yang tidak dapat dipakai sebagai root media (simulasi drive letter/root removable media hilang atau tidak writable). `copyBackupToLocalDirectory` melempar error filesystem/path mentah. Baseline yang tercatat:

- `backup_copies` tetap 0;
- `backup_verifications` tetap 0;
- `audit_events` dengan `action='backup.copy'` tetap 0.

Di `src/backup/service.ts:510-523`, evidence copy/verification/audit baru ditulis setelah snapshot dan manifest berhasil ditulis serta di-reread. Failure pada `prepareContainedDirectory`, write pertama, write manifest, atau reread awal keluar lewat catch cleanup tanpa failure audit. Dengan demikian kejadian operasional penting — operator mencoba copy ke USB yang hilang/unmounted — tidak dapat dibedakan dari tidak pernah ada percobaan.

**Dampak:** runbook operasi kehilangan evidence untuk insiden media removable; owner tidak dapat membuktikan kapan copy gagal, path mana yang dipakai, atau apakah kegagalan terjadi sebelum/sesudah write.

**Batasan probe:** bukan unmount USB fisik dan bukan fault injection mid-write OS-level. Probe memakai kegagalan pre-write deterministic sebagai representasi drive root yang tidak lagi valid. Karena failure terjadi sebelum evidence path sama sekali, gap audit ini relevan juga untuk unmount mid-write yang membuat write manifest/reread gagal sebelum transaksi evidence dimulai.

### R19-03 — LOW/MEDIUM latent: byte kontrol ESC/POS-like disimpan byte-for-byte

**Repro:** `ADV19-PRINT-CTRL-01`.

Probe memasukkan customer display name dan item name yang mengandung ESC (`0x1b`), GS (`0x1d`), dan NUL (`0x00`). Baseline:

- customer display name kembali persis sama byte-for-byte;
- item name tersimpan persis sama byte-for-byte;
- byte C0 tetap ada setelah round-trip database.

Ini bukan duplikat R16/R18: R16 membahas Unicode control/bidi umum, sedangkan R18 membuktikan HTML-CSS injection tidak aktif di report React. Round 19 secara spesifik menguji alphabet command printer thermal/ESC-POS-like. Saat ini tidak ditemukan serializer raw ESC/POS production, dan browser `window.print()`/React escaping adalah positive control untuk markup HTML. Namun data master tetap membawa command bytes tanpa boundary validation atau sanitization print-profile.

**Dampak:** latent rather than directly exploitable today. Jika receipt nanti dikirim sebagai byte stream mentah ke printer, karakter seperti ESC/GS dapat berhenti menjadi teks dan mulai menjadi command (reset, alignment, cut, mode cetak) tergantung printer. Risiko saat ini terutama data-quality dan forward-compatibility.

### R19-04 — MEDIUM: movement note 1 MB diterima dan disimpan penuh

**Repro:** `ADV19-LONG-INPUT-01`.

Positive control dalam probe yang sama menunjukkan customer `displayName` 10 KB dan customer `notes` 1001 karakter ditolak oleh cap domain (`src/customer-credit/service.ts:81-88`). Sebaliknya, note purchase sepanjang 1.000.000 karakter diterima dan `length(note)` di `movements` adalah tepat 1.000.000.

`src/posting.ts` meneruskan `input.note` ke movement purchase/sale/transfer/adjust tanpa domain length boundary (contoh purchase di `src/posting.ts:702`; sale di `src/posting.ts:781`; payment sale meneruskan note ke line di `src/payments.ts:960`).

**Dampak:** operator/integrasi lokal dapat mengembangkan database secara cepat dengan note besar; note juga direplikasi ke evidence/journal payload terkait. Ini bukan remote exploitation by itself, tetapi merupakan availability/storage-growth hardening gap dan tidak konsisten dengan boundary customer text.

### R19-05 — LOW/MEDIUM: finite raksasa mencapai SQLite binding error alih-alih domain validation

**Repro:** `ADV19-NUMERIC-BOUNDARY-01`.

Positive controls:

- quantity `0` dan `-1` ditolak sebagai non-positive;
- `NaN` dan `Infinity` ditolak sebagai non-finite;
- exact string `-0`, `NaN`, dan `Infinity` ditolak parser canonical.

Namun `qty=1e100` pada legacy numeric purchase path tidak ditolak sebagai business-range error. Ia gagal kemudian dengan error binding `BigInt value is too large to bind`; probe memastikan movement rollback dan tidak ada partial row.

Exact paths sudah memiliki `assertSqliteInt64Range` (`src/posting.ts:517`, `:550`, `:563`, `:580`), tetapi legacy numeric path hanya memeriksa finite/positive (`src/posting.ts:108-119`) sebelum exact conversion/binding.

**Dampak:** belum terlihat corruption karena transaksi rollback. Masalahnya adalah boundary taxonomy dan error quality: input domain-invalid bocor sampai storage adapter, menghasilkan error implementation-specific yang dapat berubah dan tidak memberi contract validation yang jelas.

## Kontrol yang terbukti positif

1. **Posting idempotency tidak punya expiry window yang dapat dimainkan lewat clock.** `posting_requests` memang memiliki `created_at` SQLite (`src/db/schema.ts:137-142`), tetapi tidak ada `expires_at`/TTL; `executePosting` membaca key permanen. Probe exact replay setelah clock dimundurkan mengembalikan `refId` yang sama tanpa sale kedua.
2. **Rollback clock terdeteksi.** `security.clock_rollback_detected` ditulis; kekurangannya hanya detection tidak meng-clamp/memperbaiki ordering dan dapat noisy.
3. **Customer text punya cap panjang eksplisit** untuk displayName dan notes.
4. **HTML receipt/report injection tidak menjadi markup aktif** sebagaimana dibuktikan R18; round 19 tidak menemukan serializer raw ESC/POS production.
5. **Boundary negatif/zero/NaN/Infinity ditolak** pada quantity legacy maupun malformed exact numeric strings.

## Verifikasi

Perintah yang dijalankan sebelum dokumentasi awal:

```text
node --test tests/adversarial-round19-probe.test.ts
# pass 6, fail 0

npm ci
# added 27 packages, audited 28 packages, found 0 vulnerabilities
```

Gate akhir:

```text
npm run typecheck
# exit 0

npm run verify
# exit 0
# typecheck: pass
# check:exact-money-static: pass dengan output baselined debt yang memang sudah di-baseline
# npm test: tests 1901, pass 1901, fail 0, cancelled 0, skipped 0, duration_ms 79142.6321
# ADV19 probes: 6/6 pass di dalam npm test
```

Catatan environment: worktree awal tidak memiliki `node_modules`, jadi `npm ci` dijalankan dulu. `npm ci` tidak mengubah `package.json`/`package-lock.json` (git status tetap hanya dua deliverable lane).
