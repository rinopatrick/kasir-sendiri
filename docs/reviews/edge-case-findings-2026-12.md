# Edge-case findings — 2026-12

- **Lane:** `test-deepen-edge-cases`
- **Tanggal:** 2026-12-16 UTC
- **Base:** `origin/main` pada branch `x/test-deepen-edge-cases`
- **Freeze:** tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
- **Verdict ringkas:** **tidak ada blocker implementation post-freeze yang ditemukan oleh test edge-case baru.** Semua test baru PASS setelah oracle/fixture test dikoreksi; tidak ada failure yang dapat diklasifikasikan sebagai bug implementasi.

## Coverage yang ditambahkan

| Area edge case | Test | Hasil | Catatan |
|---|---|---|---|
| Concurrent idempotency replay, key sama tetapi payload sedikit berbeda | `tests/edge-idempotency-concurrent-conflict.test.ts` + `tests/helpers/idempotency-conflict-child.ts` | PASS | Dua proses Node nyata memakai SQLite file-backed dan barrier file. Tepat satu posting sukses; loser menerima `idempotency key conflict`; tepat satu `posting_requests`, sale document, movement, payment allocation, journal; stok berkurang tepat satu. |
| Boundary Asia/Jakarta vs singkatan WIB untuk business date | `tests/edge-domain-cases.test.ts` test `Asia/Jakarta business date flips...` | PASS | Digest reminder memakai `2026-12-06` tepat sebelum `2026-12-06T17:00:00Z` dan `2026-12-07` mulai instant tersebut. Bucket H-1/due-today ikut flip. Singkatan non-IANA `WIB` ditolak; `Asia/Jakarta` diterima. |
| Rupiah rounding pada pembayaran campuran tunai + non-tunai | `tests/edge-domain-cases.test.ts` test `mixed cash and non-cash tender...` | PASS | Diskon 12,5% dari 1,00 membulat half-up menjadi 0,13 sehingga collectible 0,87. Tender cash 0,30 + QRIS 0,60 menghasilkan total tender 0,90 dan change 0,03. Jurnal tetap balance: cash net debit 27 minor, clearing QRIS 60 minor, discount debit 13 minor, revenue gross credit 100 minor. Change gabungan hanya masuk jalur cash drawer. |
| Opname partial-count approval edge | `tests/edge-domain-cases.test.ts` dua test opname | PASS | Line tidak terhitung dapat dikeluarkan eksplisit; approval kemudian hanya memuat line counted/accepted dalam posting scope. Sebaliknya, accept line yang belum terhitung gagal `opname_uncounted_lines` dan rollback atomik: status/version session tidak berubah, line pertama tetap `counted`, line kedua tetap `pending`, tidak ada audit review committed. |
| Piutang overpayment/underpayment | `tests/edge-domain-cases.test.ts` dua test piutang | PASS | Mixed cash+QRIS dengan cash change men-net-kan cash journal dan meninggalkan invoice `partial` pada amount yang tepat. Duplicate allocation lines untuk invoice yang sama diagregasi sebelum ceiling outstanding; over-allocation gagal atomik tanpa payment/tender/allocation row dan outstanding tidak berubah. |
| Transfer in-transit cancel | `tests/edge-domain-cases.test.ts` test transfer | PASS | Transfer instant memang tidak memiliki state `in_transit` atau cancellation surface terpisah; stok destination langsung berubah. Koreksi hanya melalui reversal. Jika sebagian stok destination sudah berpindah, reversal original transfer gagal `insufficient stock` tanpa inverse rows parsial. Jika stok masih tersedia, reversal menulis pasangan inverse lengkap dan tidak dapat diulang. |

## Klasifikasi failure selama penulisan test

Dua failure awal adalah kesalahan oracle/fixture test, bukan bug implementation:

1. Test sale rounding awalnya tidak memberi cashier permission `sale.price_override` padahal diskon memang masuk override path. Setelah fixture diperbaiki, posting berjalan sesuai desain.
2. Oracle jurnal sale awalnya mengharapkan revenue net collectible. Implementasi jurnal memakai gross revenue plus debit `sale.discount`, sehingga total debit/credit adalah gross amount dan tetap balance. Assertions diperbaiki untuk memeriksa gross revenue dan discount eksplisit.
3. Probe concurrency awalnya mencari journal dengan `idempotency_key = edge-mp-conflict`; journal accounting memakai document idempotency key komposit berbasis source type/source id/source event version/input key. Assertion diperbaiki menjadi invariant bisnis yang relevan: tepat satu journal `source_type = 'sale'`.

Tidak ada perubahan implementation yang dilakukan atau diperlukan untuk membuat test-test tersebut PASS.

## Batasan dan residual risk

- Probe concurrency memakai dua proses writer nyata pada satu file SQLite lokal. Ini melampaui coverage request-level single-process sebelumnya, tetapi tetap bukan distributed multi-writer database.
- Test timezone memakai instant eksplisit `2026-12-06T17:00:00Z`, sehingga tidak bergantung pada timezone mesin runner.
- Test transfer adalah characterization test atas desain instant transfer saat ini. Tidak ada bug implementation karena memang tidak ada dokumen transfer in-transit; kebutuhan operasional cancel-in-transit akan menjadi perubahan domain/spec baru, bukan fix pada freeze ini.
- Beberapa assertion memakai read model/journal/database post-mortem karena invariant yang diuji memang persisted exactly-once/atomicity; input dan stimulus tetap melalui public service seams.

## Kesimpulan post-freeze

Tidak ada blocker implementation baru yang harus menunggu unfreeze berdasarkan enam area edge case lane ini. Regression coverage baru dapat dijadikan guardrail untuk perubahan implementation setelah freeze dicabut.
