# Audit systematic race condition — transaction paths (2026-12)

Lane: `audit-concurrency-race-hunt`  
Branch: `x/audit-concurrency-race-hunt`  
Sifat: read-only audit. Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

## 1. Relasi dengan audit sebelumnya

Dokumen ini sengaja membangun di atas `docs/reviews/concurrency-race-2026-12.md`, bukan menggantikannya. Audit lama membuktikan lima skenario probe request-level: oversell unit terakhir, open drawer ganda, consume-vs-revoke approval refund, transfer-vs-opname, dan replay idempotency key yang sama. Temuan utamanya yang masih relevan adalah skenario **5b**: logical checkout yang sama dapat ter-posting dua kali bila retry memakai idempotency key berbeda.

Audit ini menambahkan tiga hal baru:

1. pemetaan transaction-boundary untuk flow sales-return, receivables, accounting journal, drawer variance, opening balance, opname, approval, dan posting utama;
2. regression repro executable di `tests/concurrency-race-audit-2026-12.test.ts`;
3. satu temuan boundary baru pada cash refund versus drawer close.

## 2. Model ancaman dan batas bukti

SQLite writer bersifat serialized. Primitive pusat `transacted` memakai `BEGIN IMMEDIATE` untuk outer transaction dan savepoint untuk nested transaction (`src/posting.ts:208-230`). Karena operasi `node:sqlite` synchronous, check-then-act umumnya aman dalam satu proses **hanya bila check dan write berada di transaction yang sama**.

`executePosting` membaca `posting_requests`, mengeksekusi write, dan insert idempotency record dalam transaction yang sama (`src/posting.ts:231-242`). `classifyPostingRequest` hanya advisory preclassification di luar transaction (`src/posting.ts:245-266`); ia tidak boleh menjadi satu-satunya invariant, dan memang tidak demikian pada jalur utama.

Probe ini tidak mengubah implementation. Ada dua bentuk bukti:

- repro langsung invariant bisnis pada public service seam;
- fault-injection deterministic yang menyisipkan drawer close tepat sebelum `BEGIN IMMEDIATE` pertama refund. Ini membuktikan boundary terlalu sempit karena state yang sudah divalidasi tidak direcheck di dalam transaction. Fault injection bukan pengukur probabilitas race pada scheduler production dan bukan klaim exploit mudah pada deployment single-process.

## 3. Ringkasan temuan

| ID | Severity | Status | Ringkasan |
|---|---:|---|---|
| CR-2026-12-01 | **high** | confirmed, repro executable | Logical sale/checkout yang sama double-post bila retry memakai idempotency key baru. Ini carry-forward dari audit lama, sekarang punya regression repro committed. |
| CR-2026-12-02 | **high latent multi-writer / medium single-writer** | confirmed structurally, repro fault-injection executable | Cash refund memvalidasi drawer open dan cash sufficiency sebelum posting transaction tetapi tidak merecheck di dalamnya; refund dapat commit ke drawer yang sudah closed dalam check-transact window. |
| CR-2026-12-03 | **medium** | confirmed by source; accepted/fail-closed design tetapi tetap race hazard | Preflight approval validation marker dapat ditimpa oleh preflight lain; konsumsi tetap exactly-once, tetapi writer pertama dapat gagal meski payload/code valid. |
| CR-2026-12-04 | **low/medium** | structural note | Channel/bank aktif untuk sales-return juga dicek sebelum transaction dan tidak direcheck; dampak lebih kecil daripada drawer close tetapi berada pada boundary yang sama. |

Tidak ditemukan bukti baru partial-write pada jalur posting utama: journal, movement, allocation, posting request, approval consume, dan audit yang berada dalam `executePosting`/`transacted` rollback bersama bila salah satu write gagal.

## 4. CR-2026-12-01 — high: logical checkout identity tidak dilindungi

### Lokasi exact

- exactly-once hanya key-scoped: `src/posting.ts:231-242`;
- advisory classification: `src/posting.ts:262-266`;
- sale document memakai caller key sebagai identity idempotency: `src/payments.ts:944-952` (lihat konteks insert `sale_documents`);
- nested line/payment key diturunkan dari key dokumen: `src/payments.ts:956-978` (konteks insert movement/allocation).

### Masalah

Kontrak yang terdokumentasi adalah: key sama + payload sama replay, key sama + payload berbeda conflict. Tidak ada stable logical checkout/cart identity yang independen dari idempotency key. Akibatnya payload bisnis yang sama — lokasi, session, lines, payments — dapat commit dua kali bila client menganggap attempt pertama hilang lalu retry dengan key baru.

Audit lama sudah menemukan ini sebagai skenario 5b, tetapi harness evidence-nya berada di artifact gitignored. Lane ini mengunci repro sebagai test repository:

- `tests/concurrency-race-audit-2026-12.test.ts` test pertama.

Hasil repro:

- exact same-key retry replay ke sale pertama;
- fresh key membuat sale document kedua;
- dua sale movement, dua payment allocation, dan dua accounting journal commit untuk logical checkout yang sama.

### Dampak

Ini bukan sekadar duplicate row. Efek finansial dan inventory ikut berlipat: stok berkurang dua kali, kas/non-cash allocation bertambah dua kali, journal sale ter-posting dua kali. Severity tetap high walaupun kontrak key-scoped saat ini secara literal mengizinkannya, karena invariant operasional checkout exactly-once tidak terpenuhi.

### Rekomendasi konseptual, bukan fix lane ini

Pisahkan **operation retry key** dari **logical business identity**. Misalnya client-generated `checkoutId`/`cartId` yang stabil untuk seluruh retry, dengan database uniqueness atau outbox identity map. Keputusan produk diperlukan karena ada kasus legitimate repeat purchase yang mirip persis.

## 5. CR-2026-12-02 — high latent: refund cash check-transact window terhadap drawer close

### Lokasi exact

Preflight di luar transaction:

- `src/sales-returns/service.ts:160-168`: cash refund membaca `cash_sessions ... closed_at IS NULL`, memvalidasi location/device/cashier, dan menghitung `expectedDrawerCashMinor`;
- `src/sales-returns/service.ts:173-178`: original payment allocation dibaca di luar transaction;
- transaction baru dimulai di `src/sales-returns/service.ts:180`.

Di dalam transaction:

- `src/sales-returns/service.ts:181-182` hanya menjalankan ulang `prepareCreate` dan hash comparison untuk return/payload approval;
- tidak ada recheck `cash_sessions.closed_at IS NULL`, device/cashier binding, atau drawer cash sufficiency sebelum insert refund allocation.

### Masalah

Check dan write tidak berada dalam transaction yang sama. Pada single-process synchronous race window sangat kecil karena tidak ada yield point normal antara precheck dan `BEGIN IMMEDIATE`. Namun boundary ini tidak benar untuk multi-writer/multi-process, future async seam, atau lock-wait scheduling: writer lain dapat close drawer setelah refund precheck dan sebelum refund posting transaction memperoleh write lock.

`closeDrawerSession` sendiri menghitung expected/counted/difference dalam transaction-nya (`src/payments.ts:1241-1285`). Jika close commit lebih dulu, snapshot close final. Refund kemudian tetap dapat insert allocation terhadap session closed karena tidak ada recheck atau database constraint yang melarang refund allocation pada closed session. Expected drawer cash berubah setelah close snapshot, sehingga reconciliation/audit drawer menjadi tidak koheren.

### Repro executable

`tests/concurrency-race-audit-2026-12.test.ts` test kedua memakai fault injection deterministic:

1. sale cash+QRIS menaikkan expected drawer cash menjadi `11200000` minor;
2. refund cash menjalankan prechecks saat session masih open;
3. tepat sebelum `BEGIN IMMEDIATE` pertama refund, harness menutup drawer dengan counted cash `112000`;
4. refund tetap commit;
5. test membuktikan allocation menunjuk `cash_session_id` yang sudah `closed_at IS NOT NULL` dan expected cash berubah menjadi `10000000` setelah close.

Hasil targeted run: kedua test pass.

### Penilaian severity

- **high latent** bila multi-process/multi-writer berada dalam threat model atau masa depan deployment membolehkan lebih dari satu app writer;
- **medium** untuk deployment single-writer saat ini karena exploitability scheduler sangat rendah, tetapi defect boundary tetap nyata dan tidak memiliki database backstop.

### Rekomendasi konseptual, bukan fix lane ini

Recheck drawer open, device/cashier binding, dan cash sufficiency **di dalam transaction yang sama** sebelum insert refund allocation/journal. Alternatif/complement: database constraint atau trigger yang menolak cash refund allocation baru untuk closed cash session. Perlu diputuskan juga semantik refund setelah close: apakah harus ditolak, dialihkan ke session baru, atau diperlakukan sebagai external claim.

## 6. CR-2026-12-03 — medium: approval preflight marker overwrite

### Lokasi exact

- validation preflight menulis marker pada approval dalam transaction independen; update marker terlihat di `src/identity/approvals.ts:1537-1541` pada bagian `validateApprovalForConsumption`;
- consumption authoritative tetap conditional pada status approved, `consumed_at IS NULL`, dan `consume_idempotency_key` yang cocok: `src/identity/approvals.ts:1593-1605`.

### Masalah

Dua attempt yang mengetahui approval id, code benar, dan exact payload dapat menjalankan preflight berurutan/bersaing. Preflight kedua dapat menimpa validation marker milik preflight pertama. Consume pertama kemudian gagal karena marker/key yang tersimpan bukan miliknya; consume kedua bisa menang. Ini tidak menyebabkan double-consume karena update consume conditional. Namun ini adalah availability/fairness race: actor yang lebih dulu valid bisa kehilangan kesempatan commit.

Dokumen desain opname menyebut ADR yang menerima preflight overwrite fail-closed, jadi ini bukan regression tak terduga. Tetap didokumentasikan karena audit concurrency harus membedakan exactly-once integrity (terlindungi) dari liveness/availability (tidak terlindungi).

### Rekomendasi konseptual

Jika liveness penting, validation marker perlu lease/expiry dan conflict semantics yang lebih eksplisit, misalnya marker hanya dapat ditimpa setelah expired atau oleh actor/session/idempotency key yang sama. Jangan mengubah conditional consume; itu adalah backstop integrity yang benar.

## 7. CR-2026-12-04 — low/medium: channel/bank sales-return stale validation

`createSalesReturn` membaca payment channel aktif (`src/sales-returns/service.ts:142-145`) dan bank aktif (`src/sales-returns/service.ts:156-159`) sebelum transaction. Tidak ada recheck yang terlihat di dalam transaction di `src/sales-returns/service.ts:180-223`. Channel atau bank dapat dinonaktifkan oleh writer lain dalam window yang sama dengan CR-2026-12-02. Dampaknya lebih kecil karena settlement policy berubah administratif dan tidak semudah drawer close operasional, tetapi boundary-nya sama.

## 8. Area yang diaudit dan dinilai terlindungi

| Flow | Bukti perlindungan | Catatan |
|---|---|---|
| Posting/idempotency umum | `BEGIN IMMEDIATE` + savepoint di `src/posting.ts:208-230`; authoritative key check + write + insert `posting_requests` atomik di `src/posting.ts:231-242` | `classifyPostingRequest` hanya advisory dan implementasinya benar memperlakukannya demikian. |
| Sale stock/payment/journal | sale write dan movement berada dalam `executePosting`; stock/policy validation dan approval consume berada dalam business transaction | Multiprocess sale sudah ada di `tests/accounting-multiprocess-concurrency.test.ts`; oversell race juga di `tests/inventory-invariants-audit.test.ts`. |
| Drawer open | existing open-session check berada dalam `executePosting` (`src/payments.ts:204-225`) | Audit lama membuktikan satu 201 satu 409. |
| Receivable payment allocation | invoice/outstanding di-load dalam `executePosting` (`src/receivables/receivable-service.ts:392-424`); drawer open divalidasi dalam transaction (`:427-435`); approval consume dalam transaction (`:439`) | Multiprocess regression `tests/receivables-concurrency.test.ts` membuktikan tidak over-allocation. |
| Receivable reversal | target dibaca ulang dalam `executePosting` (`src/receivables/receivable-service.ts:910-916`); existing reversal check berada dalam target read (`:740-749`) | Multiprocess regression membuktikan tepat satu reversal. |
| Journal reversal | precheck outside transaction di `src/accounting/journal-service.ts:517-525`, tetapi ada database backstop `CREATE UNIQUE INDEX accounting_journal_one_full_reversal_idx` (`src/db/accounting-migration.ts:84-85`) | Loser race dapat menerima unique error bukan error domain, tetapi duplicate effect tercegah atomically. |
| Drawer variance decision | active decision precheck outside transaction, tetapi partial unique index one-active-per-session ada di `src/db/accounting-migration.ts:153-154` | Insert/update dalam transaction; rollback mencegah partial journal/decision. |
| Opening balance posting | update batch status conditional `WHERE id = ? AND status = 'approved'` dan `changes === 1` (`src/accounting/cutover.ts:463-468`) | State transition punya optimistic backstop dalam transaction. |
| Opname session uniqueness | partial unique active session per location (`src/db/stock-opname-migration.ts:35-37`) plus canonical mutation transaction | Versioned conditional updates menolak stale writer; race menjadi deterministic rejection, bukan corrupt state. |
| Approval exactly-once | conditional consume di `src/identity/approvals.ts:1593-1605`; revoke/decision juga conditional | Integrity exactly-once kuat; liveness marker overwrite tercatat sebagai CR-2026-12-03. |

## 9. Kesimpulan dan prioritas follow-up

Prioritas tertinggi bukan lagi membuktikan apakah idempotency key-scoped bekerja; itu sudah kuat. Prioritasnya adalah memutuskan invariant bisnis yang belum dimodelkan:

1. **Logical sale identity** — high, confirmed. Tanpa stable checkout/cart identity, fresh-key retry menggandakan uang, stok, dan journal.
2. **Refund versus drawer lifecycle** — high latent multi-writer, confirmed structurally. Cash refund harus tidak dapat masuk drawer closed melalui stale precheck.
3. **Approval validation lease semantics** — medium. Exactly-once aman, tetapi overwrite preflight dapat merugikan writer pertama.
4. Jika deployment memang permanent single-writer, tuliskan invariant itu eksplisit di operational contract. Jika tidak, jalur dengan precheck di luar `BEGIN IMMEDIATE` harus dianggap belum aman meski probe single-process pass.

Tidak ada implementation fix yang dilakukan sesuai freeze. Deliverable lane ini hanya dokumen audit dan repro tests.
