# Edge-case findings — 2026-12

- **Lane:** `test-deepen-edge-cases`
- **Tanggal:** 2026-12-16 UTC
- **Base:** `origin/main` pada branch `x/test-deepen-edge-cases`
- **Freeze:** tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
- **Verdict ringkas:** **satu blocker implementation post-freeze ditemukan pada business date operasional.** Enam area edge-case yang diminta sudah diprobe; test hijau baru di-commit, sedangkan probe merah timezone operasional didokumentasikan di bawah dan tidak di-commit agar suite tetap hijau.

## Blocker post-freeze

### BD-01 — Operational business date memakai UTC date, bukan tanggal bisnis Asia/Jakarta/server-local

**Status:** implementation bug terkonfirmasi oleh probe merah. **Jangan fix selama freeze.**

#### Evidence spec

- Accounting-core mendefinisikan `document_date` sebagai **tanggal ekonomis dokumen sumber**, sedangkan `posted_at` adalah timestamp server immutable (`docs/specs/2026-12-03-accounting-core.md`).
- Piutang mendefinisikan `received_at` sebagai tanggal ekonomis/business date yang dinyatakan user dan `recorded_at` sebagai timestamp server UTC immutable (`docs/design/receivables-core-implementation-spec.md`).
- Spec reminder secara eksplisit mengatakan hari bisnis ditentukan oleh tanggal lokal zona waktu lokasi, bukan UTC mentah (`docs/design/reminder-notifikasi-piutang.md`).
- Spec opname memakai istilah **server-local business date** untuk period dokumen (`docs/design/stock-opname-implementation-spec.md`).
- Fraud memang secara eksplisit memilih UTC day; tidak ada keputusan setara yang memilih UTC untuk tanggal ekonomis sale/payment operasional.

#### Reproduksi

Probe sementara memakai instant eksplisit `2026-12-06T17:30:00.000Z`. Pada `Asia/Jakarta` instant itu adalah **2026-12-07 00:30 WIB**. Probe memakai subclass `Date` test-local sehingga tidak bergantung pada clock mesin; fixture sale/piutang mengikuti helper yang sama dengan `tests/edge-domain-cases.test.ts`. File probe tidak di-commit karena merah.

Tiga hasil konsisten:

| Probe | Expectation bisnis | Actual implementation |
|---|---|---|
| Sale journal setelah midnight WIB | `documentDate = '2026-12-07'` | `'2026-12-06'` |
| Payment piutang tanpa `receivedAt` eksplisit | default `received_at = '2026-12-07'` | `'2026-12-06'` |
| Payment piutang dengan `receivedAt: '2026-12-07'` pada tanggal bisnis lokal yang sama | diterima sebagai tanggal hari ini | throw `receivedAt cannot be in the future beyond configured tolerance` |

Output ringkas runner:

```text
✖ sale journal documentDate uses the Asia/Jakarta business date after WIB midnight
  actual: '2026-12-06'; expected: '2026-12-07'
✖ piutang default receivedAt uses the Asia/Jakarta business date after WIB midnight
  actual: '2026-12-06'; expected: '2026-12-07'
✖ explicit piutang receivedAt for the current Asia/Jakarta business date is not rejected as future after WIB midnight
  Error: receivedAt cannot be in the future beyond configured tolerance
```

#### Root cause yang terlihat

Beberapa path operasional mengambil tanggal bisnis dengan `new Date().toISOString().slice(0, 10)`, yaitu UTC calendar date:

- sale journal: `src/accounting/sale-posting.ts:219`
- sale-credit transaction date/due resolution: `src/payments.ts:725`
- default `receivedAt` payment piutang: `src/receivables/receivable-service.ts:180`
- backdate-day payment piutang: `src/receivables/receivable-service.ts:313`
- future-date guard payment piutang: `src/receivables/receivable-service.ts:341`
- default `receivedAt` reversal payment piutang: `src/receivables/receivable-service.ts:723`
- operational backdate guard journal: `src/accounting/journal-service.ts:88`
- reversal/correction journal default document date: `src/accounting/journal-service.ts:508` dan `:554`
- inventory posting `today()`: `src/accounting/inventory-posting.ts:23-24`
- drawer variance journal: `src/accounting/drawer-reconciliation.ts:475` dan `:625`
- settlement custody journal: `src/accounting/custody.ts:180`
- sales-return journal/document date: `src/sales-returns/claims.ts:59`, `src/sales-returns/reversal.ts:112`, dan `src/sales-returns/service.ts:197`
- aging/report/as-of default: `src/receivables/read-models.ts:11`, `src/accounting/read-models.ts:848`, `src/server/receivables-routes.ts:151` dan `:160`, plus `src/server/customer-credit-routes.ts:50`
- client/default export date inputs: `src/client/screens/admin/AccountingScreen.tsx:59`, `src/client/screens/customer/CreditEvaluationPanel.tsx:19`, dan `src/server/http.ts:2600`

List di atas adalah audit pola `new Date().toISOString().slice(0, 10)` di `src/`, bukan hanya dua probe reproduksi. Ini bukan satu typo lokal; ini pola shared implementation yang perlu diganti oleh satu authoritative business-date/clock seam post-freeze.

#### Impact operasional

Selama window `00:00–07:00 WIB` setiap hari:

1. sale dan journal konsekuensinya dapat tercatat pada tanggal ekonomis kemarin;
2. invoice credit/due-date transaction date dapat bergeser satu hari;
3. payment piutang default dapat tercatat kemarin;
4. payment dengan `receivedAt` tanggal bisnis lokal yang benar dapat salah ditolak sebagai future date;
5. perhitungan `backdateDays`, threshold approval, future tolerance, journal sequence per tanggal, laporan per document date, dan aging/enforcement dapat off-by-one;
6. reversal/correction/inventory/drawer/settlement/sales-return journals yang memakai pola sama berisiko ikut salah tanggal;
7. aging, as-of report, credit evaluation default date, dan export filename dapat menggunakan tanggal UTC yang berbeda dari tanggal operasional kasir.

#### Arah perbaikan post-freeze (bukan implementation sekarang)

Perlu owner/spec decision eksplisit untuk satu authoritative business timezone installation/location, lalu satu helper shared yang menghasilkan business date dari instant server. Default yang konsisten dengan evidence saat ini adalah `Asia/Jakarta`, tetapi zona harus configurable/IANA karena Indonesia punya WIB/WITA/WIT. Semua path di atas harus memakai helper yang sama; `recorded_at`/`posted_at` tetap UTC timestamp immutable.

## Coverage hijau yang ditambahkan

| Area edge case | Test | Hasil | Catatan |
|---|---|---|---|
| Concurrent idempotency replay, key sama tetapi payload sedikit berbeda | `tests/edge-idempotency-concurrent-conflict.test.ts` + `tests/helpers/idempotency-conflict-child.ts` | PASS | Dua proses Node nyata memakai SQLite file-backed dan barrier file. Tepat satu posting sukses; loser menerima `idempotency key conflict`; tepat satu `posting_requests`, sale document, movement, payment allocation, journal; stok berkurang tepat satu. |
| Boundary Asia/Jakarta vs singkatan WIB untuk reminder business date | `tests/edge-domain-cases.test.ts` test `Asia/Jakarta business date flips...` | PASS | Digest reminder memakai `2026-12-06` tepat sebelum `2026-12-06T17:00:00Z` dan `2026-12-07` mulai instant tersebut. Bucket H-1/due-today ikut flip. Singkatan non-IANA `WIB` ditolak; `Asia/Jakarta` diterima. Ini menutup seam reminder; blocker BD-01 adalah seam operational/accounting yang berbeda. |
| Rupiah rounding pada pembayaran campuran tunai + non-tunai | `tests/edge-domain-cases.test.ts` test `mixed cash and non-cash tender...` | PASS | Diskon 12,5% dari 1,00 membulat half-up menjadi 0,13 sehingga collectible 0,87. Tender cash 0,30 + QRIS 0,60 menghasilkan total tender 0,90 dan change 0,03. Jurnal tetap balance: cash net debit 27 minor, clearing QRIS 60 minor, discount debit 13 minor, revenue gross credit 100 minor. Change gabungan hanya masuk jalur cash drawer. |
| Opname partial-count approval edge | `tests/edge-domain-cases.test.ts` dua test opname | PASS | Line tidak terhitung dapat dikeluarkan eksplisit; approval hanya memuat line counted/accepted, posting consume approval sekali, tepat satu adjustment `-0.5`/50 minor ditulis untuk line counted, dan stok line excluded tetap 10. Sebaliknya, accept line yang belum terhitung gagal `opname_uncounted_lines` dan rollback atomik: status/version session tidak berubah, line pertama tetap `counted`, line kedua tetap `pending`, tidak ada audit review committed. |
| Piutang overpayment/underpayment | `tests/edge-domain-cases.test.ts` dua test piutang | PASS | Mixed cash+QRIS dengan cash change men-net-kan cash journal dan meninggalkan invoice `partial` pada amount yang tepat. Duplicate allocation lines untuk invoice yang sama diagregasi sebelum ceiling outstanding; over-allocation gagal atomik tanpa payment/tender/allocation row dan outstanding tidak berubah. |
| Transfer in-transit cancel | `tests/edge-domain-cases.test.ts` test transfer | PASS | Transfer instant memang tidak memiliki state `in_transit` atau cancellation surface terpisah; stok destination langsung berubah. Koreksi hanya melalui reversal. Jika sebagian stok destination sudah berpindah, reversal original transfer gagal `insufficient stock` tanpa inverse rows parsial. Jika stok masih tersedia, reversal menulis pasangan inverse lengkap dan tidak dapat diulang. |

## Klasifikasi failure selama penulisan test

Failure awal yang bukan implementation bug:

1. Test sale rounding awalnya tidak memberi cashier permission `sale.price_override` padahal diskon memang masuk override path. Setelah fixture diperbaiki, posting berjalan sesuai desain.
2. Oracle jurnal sale awalnya mengharapkan revenue net collectible. Implementasi jurnal memakai gross revenue plus debit `sale.discount`, sehingga total debit/credit adalah gross amount dan tetap balance. Assertions diperbaiki untuk memeriksa gross revenue dan discount eksplisit.
3. Probe concurrency awalnya mencari journal dengan `idempotency_key = edge-mp-conflict`; journal accounting memakai document idempotency key komposit berbasis source type/source id/source event version/input key. Assertion diperbaiki menjadi invariant bisnis yang relevan: tepat satu journal `source_type = 'sale'`.

Failure yang merupakan implementation bug:

- Tiga probe business-date operasional pada BD-01. Probe tersebut sengaja tidak di-commit sebagai regression test aktif karena implementation freeze melarang fix dan suite lane harus tetap hijau.

## Batasan dan residual risk

- Probe concurrency memakai dua proses writer nyata pada satu file SQLite lokal. Ini melampaui coverage request-level single-process sebelumnya, tetapi tetap bukan distributed multi-writer database.
- Test timezone reminder memakai instant eksplisit `2026-12-06T17:00:00Z`, sehingga tidak bergantung pada timezone mesin runner.
- Probe BD-01 memakai fixed `Date` test-local dan instant eksplisit; ia tidak bergantung pada clock wall runner.
- Test transfer adalah characterization test atas desain instant transfer saat ini. Tidak ada bug implementation karena memang tidak ada dokumen transfer in-transit; kebutuhan operasional cancel-in-transit akan menjadi perubahan domain/spec baru, bukan fix pada freeze ini.
- Beberapa assertion memakai read model/journal/database post-mortem karena invariant yang diuji memang persisted exactly-once/atomicity; input dan stimulus tetap melalui public service seams.

## Kesimpulan post-freeze

BD-01 harus masuk blocker post-freeze sebelum operational business-date/reporting dapat dianggap benar di window `00:00–07:00 WIB`. Enam area lane sudah memiliki guardrail hijau untuk perilaku yang saat ini sesuai spec/design; blocker timezone operasional terdokumentasi tanpa mengubah implementation surface.
