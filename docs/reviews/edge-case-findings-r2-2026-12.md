# Edge-case findings round 2 — 2026-12

- **Lane:** `test-deepen-edge-cases-r2`
- **Tanggal:** 2026-12-16 UTC
- **Base:** `origin/main` pada branch `x/test-deepen-edge-cases-r2`
- **Freeze:** tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
- **Verdict ringkas:** **tidak ada bug implementation baru yang ditemukan pada round 2.** Empat probe operasional baru di area refund/reversal atomicity, transfer stock edge, dan drawer session edge semuanya hijau sebagai characterization/regression tests. Blocker BD-01 dari round pertama tetap menjadi satu-satunya blocker implementation terdokumentasi dan tidak diduplikasi di dokumen ini.

## Coverage hijau yang ditambahkan

| Area edge case | Test | Hasil | Invariant yang terbukti |
|---|---|---|---|
| Reversal retur multi-line gagal karena salah satu stok restock sudah habis | `tests/edge-operational-r2.test.ts` — `multi-line sales return reversal is atomic when one restocked item is no longer available` | PASS | Jika line pertama reversal sudah diproses lalu line kedua menemukan `negative stock would result`, seluruh transaksi rollback: tidak ada `sales_return_reversals`, inverse movement, inverse journal, audit reversal, atau perubahan cash drawer. Idempotency key reversal tidak termakan oleh failure; setelah stok direplenish, retry dengan input/key yang sama sukses sebagai posting baru, menulis tepat dua inverse movement, dan mengembalikan exact refund `1.800.000` minor ke drawer yang masih open. |
| Reopen drawer setelah close pada device/location yang sama | `tests/edge-operational-r2.test.ts` — `drawer reopen after close keeps expected cash snapshots scoped to their own session` | PASS | Session baru dapat dibuka setelah close lama, tetapi expected cash tidak bercampur. Session pertama tetap frozen pada expected/counted `1250` dan difference `0`; session kedua mulai dari opening float sendiri, menghitung expected `600`, dan close dengan difference `-5` saat counted `595`. |
| Race multiprocess transfer pada stok source yang oversubscribed | `tests/edge-operational-r2.test.ts` + `tests/helpers/edge-r2-transfer-child.ts` | PASS | Dua proses writer nyata sama-sama mencoba transfer qty `3` dari source yang hanya punya qty `5`. Tepat satu proses menang; loser gagal `insufficient stock`. Source akhir `2`, destination akhir `3`, hanya ada satu pasangan movement transfer `-3/+3` dengan satu ref, dan loser tidak meninggalkan `posting_requests` atau partial movement. |
| Race multiprocess sale vs close drawer | `tests/edge-operational-r2.test.ts` + `tests/helpers/edge-r2-drawer-race-child.ts` | PASS | Operasi terserialisasi ke salah satu dari dua outcome konsisten. Jika close menang lebih dulu, sale ditolak `open drawer session required` tanpa sale document/movement/allocation/journal, stok tetap `10`, dan close difference `0`. Jika sale menang lebih dulu, sale commit tepat satu kali, stok menjadi `9`, close tetap valid dengan expected `101000`, counted `100000`, difference `-1000`. Tidak ada outcome parsial di antara keduanya. |

## Klasifikasi failure selama penulisan test

Semua failure awal adalah kesalahan fixture/oracle test, bukan bug implementation:

1. Test reopen drawer awalnya memakai sale price di bawah harga item/cost tanpa permission `sale.price_override`; error `sale.price_override permission required` dan `effective price below cost` sesuai policy. Fixture diperbaiki dengan permission eksplisit dan cost fixture yang masuk akal.
2. Assertion row `node:sqlite` awalnya memakai `deepStrictEqual` terhadap object literal biasa; row hasil driver memakai null-prototype object sehingga deep equality struktural gagal walau nilai kolom sama. Assertion diperbaiki menjadi per-column numeric assertions.

Tidak ada failure yang perlu diklasifikasikan sebagai implementation bug baru. Probe merah tambahan tidak dibuat karena perilaku yang ditemukan sesuai invariant bisnis dan desain yang sudah terdokumentasi.

## Dedup terhadap round pertama

- BD-01 business-date UTC vs Asia/Jakarta tidak diprobe ulang; dokumen round pertama sudah memuat root cause, impact, dan arah perbaikan post-freeze.
- Reversal transfer single-line/happy path dan blocked reversal ketika destination stock sudah berpindah sudah dicakup round pertama. Round 2 hanya menambahkan race dua writer untuk oversubscription stok source.
- Close drawer authorization (`drawer.close_other`) dan idempotent close retry sudah ada; round 2 hanya menambahkan reopen-scope expected cash dan linearizability sale-vs-close.
- Sales-return happy-path reversal, verified-claim block, closed-session block, exact fractional quantity, dan rejection generic reversal path sudah ada; round 2 hanya menambahkan atomicity multi-line reversal ketika failure terjadi setelah line pertama diproses.

## Batasan dan residual risk

- Probe multiprocess memakai dua proses Node nyata pada satu SQLite file lokal dengan barrier file dan `PRAGMA busy_timeout`. Ini membuktikan serialisasi writer lokal, bukan distributed database multi-writer.
- Outcome race sale-vs-close memang order-dependent secara desain. Test tidak memaksakan satu ordering; ia membuktikan kedua ordering yang sah selalu menghasilkan state persisted yang konsisten lengkap.
- Sebagian assertion membaca rows/journal post-mortem karena exactly-once dan atomicity adalah fakta persisted. Stimulus tetap melalui public service seams (`createSalesReturn`, `reverseSalesReturn`, `postInstantTransfer`, `postSaleDocument`, `openDrawerSession`, `closeDrawerSession`).

## Kesimpulan post-freeze

Round 2 tidak menemukan bug implementation baru. Empat regression/characterization tests baru dapat dipertahankan hijau. BD-01 tetap harus ditangani post-freeze sebagai blocker business-date operasional sesuai `docs/reviews/edge-case-findings-2026-12.md`.
