# Draft Spec — `accounting-core`: COA, Journal Double-Entry, Posting Rules, dan Cutover Production-Grade

Status: draft untuk owner gate; documentation-only. Spec ini menurunkan prerequisite accounting dari capability map sebelum `receivables-core` diimplementasikan. Tidak ada schema migration, implementation, atau merge yang diizinkan oleh dokumen ini.

## Evidence dan decision record yang mengikat

1. [Credit/receivables capability map](2026-12-02-credit-receivables-capability-map.md): `accounting-core` adalah prerequisite langsung untuk `customer-credit-policy` dan `receivables-core`.
2. [ADR 0011](../decisions/0011-credit-prerequisites-and-capability-map.md): accounting formal double-entry, reversal-only, dan audit/balanced journal adalah syarat production-grade.
3. [Revised receivables target contract](2026-12-02-piutang-pelanggan-kredit.md): sale/payment piutang harus memiliki journal consequences yang benar; missing mapping/journal mismatch menolak posting bisnis, bukan menulis journal palsu.
4. [Identity-access target contract](2026-12-03-identity-access.md): actor terautentikasi, permission server-side, approval, audit security trail, dan doctrine “semua aturan bisnis configurable, tetapi tidak ada mode invisible”.
5. ADR 0007: visibilitas/audit di atas pembatasan buta; konfigurasi bisnis boleh berubah, evidence tidak boleh hilang.
6. ADR 0008: produk POS ritel generik; tidak ada struktur COA, lokasi, channel, counterparty, atau policy yang hardcode untuk satu toko.
7. ADR 0009: QRIS adalah recording-only tanpa payment gateway; memilih bank tujuan pada payment channel bukan bukti uang sudah settled.
8. ADR 0010: refund harus nyata, permission-gated, dan kanal uang keluar eksplisit; reversal inventory bukan refund uang otomatis.
9. Existing schema/payment implementation: `movements` immutable dan reversal-only; `sale_documents`/`payment_allocations` immutable; `banks`, `payment_channels`, dan `cash_sessions` sudah ada; pembelian inventory tidak membawa bukti settlement utang/tunai.
10. Threat model anti-fraud: posted dokumen/journal immutable, koreksi reversal-only, audit append-only, dan jejak lengkap adalah control plane minimum.

## Objective

Setelah modul ini ada, setiap dokumen bisnis bernilai uang dapat diposting sebagai journal double-entry yang balanced, idempotent, immutable, dan dapat diaudit; modul bisnis tidak menulis journal line sendiri; operational ledger inventory/payment tetap menjadi evidence detail, sedangkan journal menjadi financial truth; dan cutover data existing dilakukan tanpa mengarang settlement historis yang tidak terbukti.

## Assumptions untuk dikoreksi owner saat gate

1. Mata uang operasional V1 adalah IDR. Struktur tidak boleh melarang multi-currency masa depan, tetapi implementasi multi-currency bukan scope V1.
2. COA minimum di spec ini adalah seed/default produk, bukan hukum tetap. Admin/owner berpermission dapat menambah akun dan mengubah mapping dengan audit; akun sistem yang dipakai posting rule tidak boleh dihapus sembarangan.
3. Rekomendasi cutover adalah **clean cutover ber-evidence**, bukan backfill penuh semua transaksi lama, karena data purchase existing tidak membuktikan apakah barang dibayar tunai, transfer, atau masih utang.
4. Tax/PPN belum menjadi fitur operasional existing. Accounting core harus punya treatment exact, tetapi tidak boleh mengaktifkan/meng-infer PPN untuk transaksi lama tanpa konfigurasi pajak eksplisit.
5. Drawer cash count adalah evidence rekonsiliasi operasional. Selisih kas tidak boleh otomatis menjadi expense/income tanpa dokumen keputusan/approval yang eksplisit.

## Prinsip non-negotiable

1. Double-entry selalu balanced: total debit equals total credit per journal entry.
2. Posted journal immutable. Tidak ada update/delete; koreksi lewat reversal/correction entry baru.
3. Posting bisnis dan posting journal atomic. Jika account mapping hilang, akun inactive, amount invalid, atau journal tidak balanced, seluruh business posting ditolak.
4. Journal service adalah satu-satunya writer journal. Business module memanggil posting service dengan dokumen bermakna; tidak menulis SQL journal line langsung.
5. Operational ledger tidak dihapus/ditulis ulang. Movement inventory, sale document, payment allocation, drawer session, dan audit tetap evidence detail.
6. Money exact. Journal memakai integer minor units atau representasi decimal fixed-precision yang disetujui implementation plan; floating-point `REAL` tidak boleh menjadi truth finansial baru.
7. Counterparty adalah dimension/subledger, bukan membuat satu control account per pelanggan. Location, item, channel, bank, cash session, dan dokumen sumber adalah dimension line-level.
8. Security/evidence invariant tidak dapat dimatikan. Konfigurasi bisnis boleh berubah; jejak posting, reversal, perubahan mapping, dan akses sensitif tetap teraudit.

## COA minimum

Kode adalah seed/default, bukan satu-satunya bentuk valid. COA harus hierarchical, extensible, active/inactive-aware, dan menyimpan normal balance serta apakah akun boleh diposting manual.

| Kode seed | Nama | Tipe | Normal | Dimension wajib/umum | Catatan |
|---|---|---|---|---|---|
| `1000` | Kas di Laci / Cash on Hand | asset | debit | location, cash session/device bila ada | uang tunai fisik dalam custody operasional |
| `1010` | Bank Settlement | asset | debit | bank, location/owner entity bila relevan | saldo bank/e-money yang sudah terbukti settled |
| `1020` | Clearing Channel Settlement | asset | debit | payment channel, bank tujuan, location | uang non-tunai yang tercatat diterima tetapi belum terbukti settled |
| `1030` | Kas dalam Perjalanan / Cash in Transit | asset | debit | source location, target bank/location, transfer reference | untuk setor tunai antar lokasi/bank; detail workflow boleh iterasi berikutnya |
| `1100` | Piutang Usaha / Accounts Receivable | asset | debit | counterparty, origin location, source document | AR control account; subledger per counterparty |
| `1200` | Persediaan Barang Dagang | asset | debit | item, location | valuation dari inventory cost evidence |
| `2000` | Utang Usaha / Accounts Payable | liability | credit | supplier/counterparty, source document | untuk purchase/payable masa depan; tidak diisi dari data existing tanpa bukti |
| `2100` | PPN Keluaran | liability | credit | tax rate/rule, source line | output VAT bila pajak aktif |
| `2200` | Deposit Pelanggan | liability | credit | counterparty, source document | disiapkan untuk deposits lane; bukan piutang negatif |
| `3000` | Modal / Owner Equity | equity | credit | owner/entity bila relevan | ekuitas normal |
| `3900` | Opening Balance Equity | equity | credit | cutover batch, location/counterparty/item sesuai line | offset resmi cutover agar opening balance balanced |
| `4000` | Penjualan | revenue | credit | item, location, source line | gross revenue sebelum sales discount, tax-exclusive bila pajak aktif |
| `4100` | Diskon Penjualan | contra revenue | debit | item, location, source line | diskon eksplisit; mengurangi revenue dalam laporan |
| `5000` | Harga Pokok Penjualan / COGS | expense | debit | item, location, source line | biaya persediaan yang keluar karena penjualan |
| `5100` | Penyesuaian Persediaan Gain/Loss | expense/income | debit/credit | item, location, adjustment reason | shrinkage, loss, atau gain penyesuaian stok |
| `5200` | Biaya Kanal Pembayaran | expense | debit | payment channel, bank, settlement document | MDR/fee settlement bila ada; bukan asumsi gateway |
| `5300` | Selisih Kas Short/Over | expense/income | debit/credit | location, cash session/device | hanya lewat dokumen rekonsiliasi eksplisit, bukan otomatis buta |

Aturan COA:

- Akun control (`1100`, `1200`, `2000`, `2200`) tidak boleh dipakai manual journal bebas tanpa dokumen subledger resmi.
- Penambahan akun bebas sesuai produk generik, tetapi perubahan account mapping/posting rule adalah permissioned configuration dan audit penuh old→new.
- Menonaktifkan akun tidak menghapus history. Akun yang punya posted journal tidak dapat dihapus.
- Tidak ada akun per pelanggan/supplier/item/bank secara otomatis; dimension/subledger mencegah COA bengkak.

## Model money, tanggal, dan identity journal

### Money dan rounding

- Semua journal amount disimpan exact sebagai integer minor unit IDR (sen) atau decimal fixed-precision yang implementation plan buktikan aman. Jangan memakai float sebagai nilai authoritative.
- Konversi dokumen existing yang memakai `REAL` harus deterministic dan teraudit: parse sebagai decimal representation, validasi range, lalu bulatkan half-up ke minor unit hanya pada boundary yang ditentukan posting rule.
- Perhitungan line-level dibulatkan per line dengan rule half-up yang sama; total dokumen adalah jumlah hasil line, bukan pembulatan ulang global yang berbeda.
- Selisih rounding pajak maksimum satu minor unit per line harus dialokasikan deterministic ke line pajak terakhir/aturan eksplisit agar asset side dan revenue+tax side tetap balanced.
- Tidak boleh ada “balancing plug” tanpa nama akun dan reason. Jika rounding plug dibutuhkan, akun dan rule-nya harus eksplisit serta teraudit.

### Tanggal dan actor

- `document_date`: tanggal ekonomis dokumen sumber.
- `posted_at`: timestamp server saat journal commit; immutable.
- `created_by`, device/session/location context, source actor, approval reference, dan idempotency key disimpan sesuai identity-access.
- Backdating hanya lewat permission/policy; `document_date` tidak pernah menimpa `posted_at`.

## Model data konseptual journal

Nama tabel belum final, tetapi kontrak minimum:

### Journal entry header

- journal id/nomor human-readable immutable;
- source type, source document id/reference, source event/version;
- document date, posted_at immutable;
- posting rule version dan canonical payload hash;
- actor/device/session/location context;
- reversal_of/correction_of reference bila ada;
- reason/memo;
- idempotency key unique.

### Journal line

- entry id + line number immutable;
- account id/version snapshot;
- debit minor dan credit minor; exactly one side nonzero;
- currency code (`IDR` V1);
- dimensions nullable sesuai rule: counterparty, location, origin location, item, payment channel, bank, cash session, source line, transfer reference, tax rate/rule;
- metadata/redacted reference yang cukup untuk drill-down, tanpa menyimpan secret/PII berlebihan.

### Derived balances

- Trial balance, GL balance, AR subledger, inventory valuation, clearing aging, dan cash/bank position adalah read model turunan.
- Read model boleh di-rebuild dari posted journal; bukan truth yang dapat diedit manual.

## Dimensi counterparty dan location

1. AR control `1100` memakai counterparty dimension pada setiap line piutang. Customer/customer subledger tetap milik `customer-credit-policy`/`receivables-core`; accounting-core hanya menyediakan dimensi dan invariant referential.
2. AP/deposit memakai counterparty dimension yang sama secara generic; tipe counterparty adalah data, bukan hardcode customer/supplier.
3. Location dimension adalah line-level. Satu journal boleh membawa dua fakta lokasi yang berbeda:
   - lokasi settlement uang diterima;
   - origin location invoice/piutang yang dilunasi.
4. Origin location piutang tidak berubah saat pembayaran dicatat backoffice/lokasi lain.
5. Item dimension wajib untuk revenue/discount/COGS/inventory movement per line.
6. Bank/payment-channel dimension wajib untuk clearing, settlement, dan biaya kanal.
7. Actor/device bukan alasan finansial, tetapi wajib untuk audit dan fraud investigation.

## Posting service dan posting rules

### Boundary service

- Business module memanggil `postBusinessDocument` atau service setara dengan semantic document, bukan SQL lines.
- Service memilih posting rule berdasarkan source type/version dan mapping aktif pada saat posting.
- Payload canonical di-hash; idempotency key + hash disimpan. Retry dengan key sama dan payload sama mengembalikan hasil awal; key sama payload berbeda ditolak.
- Semua validasi account mapping, active account, dimension completeness, money arithmetic, dan balance equation terjadi sebelum commit.
- Business document, operational ledger rows, journal header, journal lines, audit event, dan idempotency record commit dalam satu database transaction. Tidak ada mode “bisnis sukses, journal nanti” untuk core.
- Background outbox hanya boleh dibahas bila implementation plan membuktikan transactional reliability; bukan asumsi spec ini.

### Versioning mapping

- Posting rule/account mapping versioned. Journal menyimpan versi/hash mapping yang dipakai.
- Perubahan mapping tidak retroaktif mengubah posted journal.
- Perubahan mapping permissioned dan audit old→new, actor, reason, device/location, waktu.
- Missing mapping adalah hard failure, bukan fallback ke akun suspense tanpa nama/rule eksplisit.

## Exact debit/credit posting rules

Formula line sale:

- `gross_basis` = qty × unit price transaksi sebelum `discountPercent`.
- `discount_amount` = potongan eksplisit dari `discountPercent`.
- `net_before_tax` = `gross_basis - discount_amount`.
- Jika pajak `none`: customer amount = `net_before_tax`.
- Jika pajak `inclusive`: pajak diekstrak dari amount; revenue dan discount disajikan tax-exclusive.
- Jika pajak `exclusive`: pajak ditambahkan ke amount yang harus dibayar. Mode ini membutuhkan payment engine yang memang menghitung/menagih pajak; tidak boleh dipakai untuk transaksi existing yang tidak menghitung pajak.

Untuk rate `r` per line dan rounding half-up ke minor unit, exact derivation adalah:

- `none`: `gross_ex = gross_basis`; `discount_ex = discount_amount`; `net_ex = net_before_tax`; `tax = 0`; `collectible = net_before_tax`.
- `exclusive`: `gross_ex = gross_basis`; `discount_ex = discount_amount`; `net_ex = net_before_tax`; `tax = round_half_up(net_ex × r)`; `collectible = net_ex + tax`.
- `inclusive`: `gross_ex = round_half_up(gross_basis / (1 + r))`; `net_ex = round_half_up(net_before_tax / (1 + r))`; `discount_ex = gross_ex - net_ex`; `tax = net_before_tax - net_ex`; `collectible = net_before_tax`.

`tax` dan rate/rule disimpan sebagai snapshot per source line. Jika document memiliki beberapa rate, perhitungan dilakukan per line/rate group dan dijumlahkan dari hasil line; tidak boleh memilih satu rate header secara diam-diam. Sisi asset (`1000`/`1020`/`1100`) harus sama dengan total `collectible` yang valid menurut payment/receivable engine, setelah cash change dialokasikan secara eksplisit.

### 1. Sale tunai/non-tunai tanpa piutang

Revenue/tax entry:

- Dr asset settlement sesuai tender net effect — `1000` cash drawer untuk cash net of cash change, `1020` clearing untuk QRIS/transfer/debit recording-only;
- Dr `4100 Diskon Penjualan` sebesar diskon eksplisit tax-equivalent sesuai formula pajak;
- Cr `4000 Penjualan` sebesar gross basis tax-exclusive;
- Cr `2100 PPN Keluaran` bila pajak aktif.

COGS entry dalam transaction yang sama:

- Dr `5000 Harga Pokok Penjualan` sebesar qty × unit cost yang tercatat pada movement sale;
- Cr `1200 Persediaan Barang Dagang` sebesar amount yang sama, item/location dimension sesuai movement.

Contoh tanpa pajak: harga transaksi Rp100.000, diskon eksplisit Rp10.000, cash net Rp90.000, cost Rp60.000.

- Dr Kas Rp90.000; Dr Diskon Penjualan Rp10.000; Cr Penjualan Rp100.000.
- Dr COGS Rp60.000; Cr Persediaan Rp60.000.

Price override tanpa `discountPercent` bukan accounting discount; harga transaksi adalah harga ekonomis. Perbedaan dari list price tetap operational/audit evidence, bukan otomatis debit discount.

### 2. Sale sebagian/seluruh kredit

Sama seperti sale tunai, tetapi asset side dipecah:

- Dr `1100 Piutang Usaha` untuk `total_financed`, counterparty + origin location wajib;
- Dr `1000`/`1020` untuk bagian tendered net;
- Dr `4100` dan Cr `4000`/`2100` mengikuti formula sale;
- Dr `5000` / Cr `1200` untuk COGS seluruh barang keluar.

Cash change bukan revenue/expense. Net asset effect harus mencerminkan gross tender minus change sesuai allocation change eksplisit. Untuk legacy behavior yang hanya mendukung change dari laci, change dialokasikan deterministic ke cash channel; operational gross/change tetap terlihat di sale/payment detail.

### 3. Pembayaran piutang

- Dr `1000` atau `1020` sesuai tender uang diterima di lokasi/device settlement;
- Cr `1100 Piutang Usaha` sebesar allocation ke invoice, counterparty + origin location invoice;
- overpayment tidak boleh membuat AR negatif. Outcome eksplisit: change cash, reject, atau credit `2200 Deposit Pelanggan` bila deposit lane sudah aktif dan dokumennya valid.
- Pembayaran lintas lokasi boleh memiliki line kas/bank berdimensi lokasi penerimaan dan line piutang berdimensi origin invoice.

### 4. Settlement channel non-tunai

Payment QRIS/transfer/debit recording-only awalnya bukan bukti uang masuk bank. Saat sale:

- Dr `1020 Clearing Channel Settlement`, dimension channel + bank tujuan;
- bukan Dr `1010 Bank Settlement` hanya karena user memilih bank.

Saat ada settlement confirmation document:

- Dr `1010 Bank Settlement` sebesar amount net yang terbukti masuk;
- Dr `5200 Biaya Kanal Pembayaran` sebesar fee yang terbukti/dinyatakan dokumen settlement;
- Cr `1020 Clearing Channel Settlement` sebesar gross yang diselesaikan.

Jika settlement penuh tanpa fee: Dr `1010`, Cr `1020` amount sama. Partial settlement harus menyisakan clearing exact dan aging dapat dibaca. Settlement confirmation adalah dokumen permissioned/audited; attachment/evidence detail boleh lane berikutnya, tetapi amount/date/bank/channel/reference wajib.

### 5. Purchase inventory dengan settlement valid

Ketika purchasing/payable module menyediakan dokumen settlement:

- Dr `1200 Persediaan Barang Dagang` sebesar cost barang diterima;
- Cr `2000 Utang Usaha` bila belum dibayar, atau Cr `1000`/`1020`/`1010` sesuai bukti settlement bila langsung dibayar.

Existing `movements(type='purchase')` tidak cukup untuk memilih salah satu credit di atas. Accounting-core tidak boleh mengarang credit cash/AP untuk purchase lama.

Biaya tambahan/landed cost, retur pembelian, dan payable payment adalah territory purchasing/payables berikutnya; account structure tidak boleh menutupnya.

### 6. Transfer inventory antar lokasi

Transfer tidak mengubah total asset, tetapi lokasi dimension berubah:

- Dr `1200 Persediaan` location tujuan sebesar qty × unit cost transfer;
- Cr `1200 Persediaan` location asal sebesar amount sama.

Jika implementation memutuskan tidak memposting dimensi lokasi sebagai journal finansial terpisah, maka inventory valuation by location harus tetap derivable dari movement ledger dan reconciliation journal-operational wajib ada. Rekomendasi draft: posting dimensi inventory transfer agar GL by location konsisten.

### 7. Inventory adjustment

- Negative adjustment/shrinkage: Dr `5100 Penyesuaian Persediaan` / Cr `1200 Persediaan`.
- Positive adjustment/gain: Dr `1200 Persediaan` / Cr `5100 Penyesuaian Persediaan`.
- Reason, actor, approval bila policy aktif, item/location, dan source adjustment wajib.
- Adjustment quantity tanpa cost evidence tidak boleh memakai harga karangan. Missing cost harus ditolak atau diselesaikan lewat dokumen valuation eksplisit.

### 8. Bundle/reversal inventory existing

- `bundle_out` harus dipetakan berdasarkan doktrin bisnis yang memakainya. Bila ia adalah cost of goods/usage, gunakan Dr COGS atau expense yang sesuai / Cr Inventory. Bila ia internal repackaging, harus ada dokumen transformasi yang memindahkan cost, bukan write-off diam-diam. Implementation tidak boleh memilih diam-diam tanpa owner decision.
- Reversal movement sale/purchase/transfer/adjust harus memicu reversal/correction journal yang terhubung ke business reversal, bukan edit journal lama.

### 9. Drawer open/close dan selisih kas

- Opening float bukan otomatis revenue/expense. Secara ekonomis ia adalah alokasi/transfer kas. Accounting memerlukan dokumen cash movement/custody bila float baru masuk bisnis; drawer session sendiri hanya evidence custody.
- Close session menghitung expected vs counted sebagai operational reconciliation.
- Selisih kas hanya diposting setelah dokumen keputusan eksplisit:
  - short accepted: Dr `5300 Selisih Kas` / Cr `1000 Kas di Laci` sebesar shortage;
  - over accepted: Dr `1000 Kas di Laci` / Cr `5300 Selisih Kas` sebesar overage.
- Policy boleh memutuskan approval threshold, tetapi jejak count, expected, decision, actor, approver, reason tidak dapat dimatikan.
- Jika owner memilih auto-post pada close, itu harus konfigurasi eksplisit yang masih membuat dokumen decision teraudit. Rekomendasi draft: tidak auto-post; buat reconciliation item yang harus diputuskan.

### 10. Refund/retur masa depan

- Reversal inventory dan refund uang adalah dua facts berbeda sesuai ADR 0010.
- Sales return yang mengembalikan barang: Dr `1200` / Cr `5000` atau reversal COGS sesuai cost original/dokumen retur, dengan linkage exact.
- Revenue reversal: Dr `4000` atau kontra retur yang diputuskan implementation retur/refund / Cr asset/AR sesuai uang/kredit yang dibatalkan; diskon/pajak ikut reversal proporsional exact.
- Refund uang keluar: Cr `1000`/`1010`/`1020` sesuai kanal refund eksplisit; Dr akun yang mewakili kewajiban/pengurang revenue sesuai dokumen refund.
- Detail lengkap dimiliki `deposits-returns-refunds`; accounting-core hanya menjamin engine/reversal dimensions tidak kontradiktif.

## Reversal-only correction dan journal immutability

1. Posted journal header/line tidak dapat diupdate/delete, termasuk oleh admin/owner.
2. Reversal entry adalah inverse exact seluruh lines original dengan dimensions sama, `reversal_of` link, actor/approver/reason, document date/posted_at sendiri.
3. Correction partial bukan rewrite. Ia adalah journal baru yang menaut original dan menjelaskan delta.
4. Reversal journal tidak otomatis membatalkan dokumen bisnis; business reversal/correction harus memanggil accounting posting sebagai bagian transaction yang sama.
5. Satu journal hanya boleh fully reversed sekali. Partial corrections harus tetap membuat net effect dapat direkonsiliasi.
6. Account mapping correction tidak mengubah journal masa lalu.
7. Audit menjawab original → reversal/correction → current net effect tanpa kehilangan jejak.

## Hubungan dengan operational ledger existing

- `movements` tetap truth untuk qty dan custody perpindahan stok. `unit_cost` pada movement sale/transfer adalah cost evidence untuk COGS/valuation.
- `sale_documents` dan `payment_allocations` tetap truth untuk gross tender, channel allocation, change, session, actor/device, dan location.
- `cash_sessions` tetap truth untuk opening float, expected/counted/difference, dan close evidence.
- `banks` dan `payment_channels` adalah configuration/dimension master, bukan proof of settlement.
- Journal adalah truth finansial. Read models harus dapat merekonsiliasi journal ↔ operational detail per document.
- Implementation retrofit harus menghapus authority client-asserted actor/device dan menggunakan actor context identity-access, tetapi spec ini tidak mengimplementasikan retrofit itu.

## Backfill dan cutover transaksi existing

### Keputusan draft yang direkomendasikan

Gunakan **clean cutover ber-evidence** sebagai default produksi:

1. Pilih cutover datetime eksplisit per installation.
2. Semua transaksi operational sebelum cutover tetap dapat dibaca sebagai history/audit, tetapi tidak otomatis di-backfill menjadi financial journal lengkap.
3. Opening balance journal dibuat pada cutover dari evidence yang owner/admin approved:
   - inventory qty/value per item/location derived dari movement ledger sebagai starting point, lalu direview/disesuaikan lewat dokumen opening balance;
   - cash on hand per location/drawer dari physical count;
   - bank balances dari evidence external/rekening;
   - clearing channel amount dari review settlement outstanding;
   - AR opening balance dari dokumen opening piutang resmi pada migration lane;
   - offset seluruh opening balance ke `3900 Opening Balance Equity` agar balanced.
4. Setelah cutover, setiap dokumen baru wajib diposting real-time atomic.
5. Migration/cutover module memiliki UI/procedure detail; accounting-core menyediakan account, journal contract, validation, dan invariant.

### Mengapa tidak full backfill

Full backfill tampak rapi tetapi tidak production-grade dengan data existing:

- purchase movement tidak menyimpan apakah barang dibayar cash, transfer, atau masih utang;
- opening float tidak membuktikan sumber/kepemilikan kas;
- QRIS/transfer allocation menyimpan bank tujuan, bukan bukti settled;
- drawer close difference bukan keputusan finansial final;
- memaksa backfill akan menulis journal fiktif, melanggar receivables target contract.

Partial backfill sale-only boleh disediakan sebagai report reconciliation opsional masa depan, tetapi tidak boleh dipresentasikan sebagai laporan finansial lengkap karena sisi inventory/purchase/cash opening tidak lengkap. Owner gate dapat memutuskan berbeda, tetapi konsekuensi evidence ini harus eksplisit.

### Backfill bila owner tetap meminta rekonstruksi historis

Syarat minimum:

- setiap dokumen yang di-backfill punya evidence mapping yang cukup;
- unknown settlement tidak diisi asumsi;
- batch backfill idempotent, dry-run, counted, checksummed, dan approval audited;
- journal backfill diberi source `migration_backfill`, document date original, posted_at saat backfill;
- opening/unknown offset tidak boleh disamarkan sebagai cash/bank nyata.

## API/read boundary minimum

- Posting internal service interface, bukan endpoint publik bebas.
- Read endpoints permissioned:
  - journal entry list/detail dengan dimensions;
  - trial balance/GL balance per period/location/account;
  - AR control reconciliation per counterparty saat receivables ada;
  - inventory valuation reconciliation per item/location;
  - clearing settlement aging per channel/bank;
  - cash/bank position;
  - cutover/opening balance batch detail.
- Export/read sensitif mengikuti permission/audit identity-access.
- Tidak ada endpoint “edit journal”. Endpoint correction harus semantic (`reverse`, `correct`) dengan reason dan permission.

## Acceptance criteria draft

### COA/mapping

- Seed COA minimum ada, extensible, active/inactive-aware, normal balance benar, dan tidak ada COA per customer/item/bank otomatis.
- Perubahan mapping ditolak tanpa permission, teraudit old→new, dan tidak retroaktif mengubah posted journal.
- Missing/inactive account mapping membuat business posting gagal atomically.

### Posting engine

- Property/unit tests membuktikan debit total equals credit total untuk semua posting types.
- Idempotency retry payload sama mengembalikan journal sama; payload berbeda dengan key sama ditolak.
- Business document + journal + audit commit/rollback atomically.
- Money tests membuktikan integer/fixed precision, rounding half-up, dan tidak ada float drift.
- Journal immutable by database constraint/trigger; update/delete ditolak.

### Exact posting behavior

- Sale cash/non-cash, discount, credit sale, AR payment, settlement fee, transfer inventory, adjustment, purchase dengan settlement valid, dan reversal mengikuti debit/credit rules spec.
- QRIS/transfer/debit masuk clearing, bukan bank settled, sampai settlement confirmation ada.
- Cash change tidak menjadi revenue/expense dan net asset effect benar.
- COGS memakai unit cost tercatat pada movement, bukan recalculation mundur yang berubah.
- Cross-location AR payment membawa lokasi settlement dan origin location invoice secara benar.

### Cutover/reconciliation

- Clean cutover menghasilkan opening journal balanced dengan offset `3900`.
- Operational history lama tetap terbaca tetapi tidak dipalsukan sebagai financial backfill.
- Inventory valuation journal dapat direkonsiliasi ke movement-derived qty/value pada cutover.
- Trial balance, GL detail, clearing aging, dan inventory valuation drill-down kembali ke dokumen sumber.

### Security/audit

- Semua posting sensitif membawa actor/device/location/session/approval/idempotency context sesuai identity-access.
- Reversal/correction memerlukan permission dan reason; audit mencatat original/new reference.
- Owner/break-glass dapat membaca journal/audit trail sesuai permission tanpa mengedit posted data.

## Commands

```bash
npm run verify
```

Implementation nanti wajib menambah test journal/posting/cutover ke verification path yang sama, bukan harness terpisah yang mudah dilupakan.

## Boundaries

### Always

- Balanced double-entry, immutable posted journal, reversal-only correction, exact money, audit penuh.
- Hard fail bila mapping/account/dimension tidak lengkap.
- Pisahkan operational evidence dan financial journal dengan reconciliation eksplisit.
- Ikuti doctrine configurable business rules + non-disableable evidence invariant.

### Ask first

- Mengubah COA seed/minimum, treatment discount/PPN, atau clean-cutover recommendation sebelum implementation.
- Menambah multi-currency, landed cost, tax filing, full financial statement UI, atau purchasing/payables workflow.
- Auto-posting drawer short/over tanpa dokumen decision eksplisit.
- Full historical backfill meskipun evidence settlement tidak lengkap.

### Never

- Menulis journal tidak balanced atau memakai plug/suspense tanpa akun/rule eksplisit.
- Mengedit/delete posted journal, sale/payment/movement, atau audit agar terlihat rapi.
- Menganggap QRIS/transfer recording-only sebagai bank settled tanpa settlement document.
- Mengarang purchase lama sebagai cash purchase atau payable tanpa bukti.
- Membuat AR/deposit negatif silent.
- Mengimplementasikan accounting-core sebelum owner gate dan prerequisite identity-access disepakati.

## Out of scope V1 / deferred

- Full purchasing/payables workflow, supplier invoice, payable payment, landed cost.
- Deposits/returns/refunds detail business workflow.
- Tax filing/e-faktur/PPN reporting resmi.
- Multi-currency revaluation.
- Cash management lengkap antar laci/bank selain kontrak account/clearing minimum.
- Financial statement UI lengkap seperti balance sheet/P&L final; read model minimum cukup untuk verifikasi modul bisnis.
- Migration import UI/detail opening balances; itu `migration-cutover`.
- Implementasi `receivables-core`.

## Open questions untuk owner gate

1. **Setujui COA seed minimum di atas?** Terutama nama/kode Indonesia, akun `1030`, `2200`, `3900`, `5100`, `5200`, `5300`.
2. **Setujui clean cutover ber-evidence sebagai default?** Atau owner tetap meminta full/partial historical backfill dengan batas evidence yang dijelaskan?
3. **Treatment discount:** setuju diskon eksplisit sebagai contra revenue `4100`, sedangkan price override biasa bukan accounting discount?
4. **PPN:** setuju default `none`, exact support inclusive/exclusive hanya aktif setelah tax config eksplisit, dan tidak ada inferensi pajak transaksi lama?
5. **Settlement:** setuju QRIS/transfer/debit selalu clearing sampai settlement confirmation manual/permissioned ada? Apakah confirmation manual cukup untuk V1?
6. **Drawer short/over:** setuju tidak auto-post saat close, melainkan reconciliation decision eksplisit/approval? Atau owner ingin auto-post configurable sejak awal?
7. **Inventory transfer:** setuju posting Dr/Cr `1200` per location dimension agar GL by location konsisten, atau cukup operational ledger + reconciliation?
8. **Money representation:** setuju journal baru memakai integer minor unit/fixed precision dan konversi `REAL` lama hanya pada boundary migration/backfill?

## Gerbang owner berikutnya

Owner diminta menyetujui atau mengoreksi kontrak target ini sebelum implementation planning `accounting-core`. Lane ini tetap documentation-only. **Jangan merge PR, mengubah schema/src/tests, atau memulai implementasi tanpa instruksi owner eksplisit.**
