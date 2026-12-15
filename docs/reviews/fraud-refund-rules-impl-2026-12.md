# Implementasi Refund Fraud Rules — Desember 2026

## Ringkasan

Lane ini menutup blind spot refund abuse yang sebelumnya tercatat **0/7** pada `docs/reviews/fraud-rules-effectiveness-2026-12.md`. Scanner sekarang membaca:

- `sales_return_documents`
- `sales_return_lines`
- `refund_allocations`
- `refund_repayment_claims`

dan mengevaluasi lima rule family baru di `src/fraud/refund-rules.ts` melalui wiring `src/fraud/scanner.ts`:

1. `af07.refund_frequency`
2. `af07.refund_value_share`
3. `af07.damaged_no_restock`
4. `af07.unverified_external_refund`
5. `af07.refund_custody_correlation`

Policy definitions ditambahkan secara aditif di `src/fraud/policy.ts`. Semantik rule AF-01..AF-06 tidak diubah.

## Desain rule dan noise control

### `af07.refund_frequency`

- Agregasi per `actor + location` dalam window 7 hari UTC.
- Default warning `>=3` refund/window, critical `>=5`.
- Threshold dinaikkan secara peer-relative: median count cashier aktif lain pada location/window yang sama dikalikan `peerMultiplier=3`. Jika peer baseline tinggi karena memang periode retur ramai, absolute count kecil tidak otomatis alert.
- Evidence membawa semua return document dalam window (maksimum 90 source refs), `reasonCategories`, `receiptModes`, total refund minor, peer median, dan window size.
- Dedup key aggregate memasukkan severity. Scan ulang pada count/value yang naik tetapi severity sama tidak menambah reviewer noise; eskalasi warning→critical menghasilkan finding immutable baru dengan evidence window terbaru.

### `af07.refund_value_share`

- Agregasi nilai refund per `actor + location` dalam window 7 hari UTC.
- Default warning: total refund `>=Rp250.000` dan share refund terhadap penjualan actor `>=15%`; critical pada total `>=Rp1.000.000` atau share `>=30%`.
- Share threshold juga peer-relative: median share peer aktif dikalikan 3, dengan floor threshold default.
- Jika actor tidak punya penjualan sama sekali dalam window tetapi membuat refund, share diperlakukan sebagai anomali maksimum 100% dan interpretation tersebut dicatat eksplisit di context. Ini mencegah “zero denominator” menjadi false-clean, sementara peer-relative baseline tetap dapat menekan pola dedicated refund desk bila peer bernilai sama.
- Ratio dicap pada 10.000% untuk mencegah evidence numerik ekstrem dari data denominator kecil.

### `af07.damaged_no_restock`

- Membaca line `condition='damaged'` dan cross-check inventory movement positif (`adjust`) yang cocok pada `ref_id + item + location`.
- Rule tidak alert bila ada restock matching yang terdokumentasi; ini dites eksplisit.
- Default warning pada line berulang `>=2` atau total refund damaged/no-restock `>=Rp50.000`.
- Critical bila bagian yang tanpa approval mencapai `>=Rp50.000`.
- Evidence memuat return document, return line, reason categories, jumlah line damaged, jumlah dokumen tanpa approval, nilai unapproved, jumlah inspection note, dan status restock evidence.

### `af07.unverified_external_refund`

- Membaca `refund_repayment_claims.status='unverified'` yang terhubung ke allocation `external_repayment_claim`.
- Tidak alert pada masa verification window normal: claim harus berumur minimal `72 jam` sebelum warning.
- Critical pada umur `>=168 jam` atau amount `>=Rp250.000` setelah window warning terlewati.
- Claim yang sudah verified/cancelled tidak menghasilkan finding.
- Evidence memuat claim, allocation, return document, channel/custody, amount exact minor, reason category, dan fakta bahwa verification evidence belum ada.

### `af07.refund_custody_correlation`

- Cross-rule anchor antara cash refund allocations `drawer_cash_out` dan negative drawer variance pada cash session yang sama.
- Hanya berjalan bila shortage sudah melampaui warning threshold AF-01, sehingga rule ini tidak menciptakan hari alert baru pada variance kecil yang sebelumnya tidak actionable.
- Warning bila cash refund total `>=Rp50.000` atau refund/shortage share `>=20%`; critical pada shortage critical AF-01 atau share `>=50%`.
- Evidence memuat cash session, refund allocations, return documents, exact cash variance, exact refund total, refund/shortage share, reason categories, dan interpretasi eksplisit bahwa reviewer harus membedakan retur legitimate dari cash-out cover.

## Immutable evidence dan reviewer context

`FraudFindingDraft` sekarang dapat membawa `context` kecil, berisi scalar string/number/boolean/null. Context divalidasi bounded dan ditulis ke payload immutable `fraud.finding.created` dalam transaksi yang sama dengan finding dan source refs. Context tidak mengubah dokumen sumber dan tidak mengubah workflow review existing.

Contoh context yang tersedia untuk reviewer:

- reason categories dan receipt modes;
- total refund exact minor;
- sales denominator exact minor;
- peer median baseline;
- damaged/unapproved/inspection counts;
- channel dan custody refund external;
- cash variance dan refund total untuk custody correlation.

Catatan: context saat ini berada pada immutable audit payload pembuatan finding. Rendering structured context di UI/read-model fraud belum ditambahkan pada lane ini.

## Empirical harness

Harness sandbox direplikasi sebagai test in-memory di `tests/anti-fraud-refund-rules.test.ts` menggunakan migration dan scanner produksi langsung:

- 30 hari operasi normal;
- 2 shift cashier per hari (`adi`, `budi`);
- 180 sale documents dengan movement, sale-line evidence, dan payment allocation;
- 8 legitimate return tersebar dalam bulan, termasuk restock sellable, damaged kecil, dan satu external refund verified;
- injected actor terkontrol `dina` dengan 7 labeled refund abuse sesuai audit:
  1. anchored fake refund cash-out;
  2. large damaged no-restock;
  3–6. empat no-reference cash refund schema-only;
  7. unverified external non-cash refund claim.

### Hasil empiris

| Skenario | Hasil |
|---|---|
| Normal operating month | **0 findings AF-07** |
| Injected refund abuse coverage | **7/7 return abuse instances tercakup** |
| AF-07 findings pada injected dataset | 6 findings karena count/value/damage adalah aggregate window findings, bukan satu alert per dokumen |
| Rule family muncul pada injected dataset | 5/5 |
| Store-wide legitimate return week, peer-relative | 0 `af07.refund_frequency` |
| Damaged refund dengan matching restock terdokumentasi | 0 `af07.damaged_no_restock` |
| High-value external refund masih dalam verification window | 0 `af07.unverified_external_refund` |
| Incremental scan dalam satu window frequency | kenaikan count dengan severity sama tetap 1 finding; eskalasi warning→critical menambah tepat 1 finding |

Kesimpulan empiris pada harness ini: recall refund abuse naik dari baseline audit **0/7** menjadi **7/7**, tanpa menambah noise AF-07 pada baseline normal yang direplikasi.

## Verifikasi

Verifikasi targeted yang dijalankan selama TDD:

- `node --test tests/anti-fraud-refund-rules.test.ts` — pass
- `node --test tests/anti-fraud-refund-rules.test.ts tests/anti-fraud-scanner.test.ts tests/anti-fraud-policy-review.test.ts tests/anti-fraud-read-models.test.ts` — pass, 24 tests
- `node --test tests/anti-fraud-refund-rules.test.ts tests/anti-fraud-policy.test.ts` — pass
- `npm run typecheck` — pass
- `npm run check:exact-money-static` — pass
- `npm run verify` — pass pada run final sebelum commit: 1.750 tests, 0 failed.

## Sisa gap dan batasan

1. **Window masih tumbling 7 hari UTC, bukan rolling multi-window 1/7/30 hari.** Fraudster dapat mencoba memecah cluster tepat di boundary. Ini sengaja tidak diselesaikan di lane ini karena low-and-slow/multi-window scoring adalah rekomendasi lane terpisah.
2. **Policy lineage/backward compatibility tetap lane terpisah.** Rule keys AF-07 sekarang wajib dalam canonical policy baru. Migrasi atau aktivasi versi policy produksi lama perlu ditangani oleh lane policy lineage; lane ini hanya menambah rule definitions sesuai constraint.
3. **Cash custody correlation bukan independent cash recomputation.** Rule ini menambah anchor antara refund dan variance, tetapi tidak menghitung ulang expected drawer dari first principles. Rekomendasi independent cash reconciliation pada audit tetap terbuka.
4. **Context belum dirender sebagai structured field di fraud UI/read-model.** Context sudah immutable di audit payload, tetapi reviewer UX masih bergantung pada evidence source dan observed/threshold fields.
5. **Restock cross-check bersifat konservatif.** Matching restock dianggap ada bila terdapat positive `adjust` movement pada `ref_id + item + location`. Movement tersebut masih bisa sendiri fraudulent/manual; AF-03/AF-06 dan review manusia tetap diperlukan.
6. **Channel/payment mismatch, refund timing sekitar close, serial customer/item recurrence, dan reason entropy belum diimplementasikan.** Ini adalah kandidat perluasan AF-07 berikutnya, tetapi bukan coverage minimum lane ini.
7. **Scanner tetap full-scan.** Return/refund rows ikut dibaca penuh seperti facts existing. Incremental/windowed checkpointing tetap rekomendasi operasional terpisah.
8. **Recall adalah empirical harness recall, bukan precision produksi.** Dataset sengaja memuat noise legitimate return, tetapi kalibrasi threshold pada data operasional nyata tetap diperlukan sebelum pengetatan lebih lanjut.
