# Draft Spec — `receivables-core`: Piutang dan Penjualan Kredit

Status: revised proposed spec for owner gate, 2026-12-02. **Implementasi dilarang mulai.** Owner sudah menjawab decision points, tetapi jawaban itu mengubah dependency order: `identity-access` dan `accounting-core` production-grade harus dispec/disetujui/dibangun lebih dulu. Dokumen ini adalah kontrak target untuk modul `receivables-core`, bukan izin implementasi.

Spec ini adalah hasil pemecahan spec piutang lama sesuai capability map. Master pelanggan/policy kredit, reminder delivery, reporting lanjutan, deposit/retur/refund, dan migration import tidak lagi “diselundupkan” sebagai implementasi piutang core; masing-masing punya module boundary di [capability map](2026-12-02-credit-receivables-capability-map.md).

## Evidence dan decision record yang mengikat

- Owner decision package final piutang/pelanggan kredit 2026-12-02, termasuk koreksi **“audit trail yang jelas”**. Decision package ini adalah sumber otoritas tertinggi untuk dokumen ini.
- `docs/specs/2026-12-02-credit-receivables-capability-map.md` — module boundary dan dependency order.
- `docs/decisions/0011-credit-prerequisites-and-capability-map.md` — decision record untuk prerequisite production-grade dan pemecahan capability.
- `docs/discovery/behavior/piutang-pelanggan-kredit.md` — master pelanggan, limit, cicilan multi-dokumen, saldo awal, aging, deposit.
- `docs/discovery/behavior/kas-masuk-keluar-pembayaran.md` — `Bayar Kredit` sebagai kanal kasir; dokumen piutang ditarik, tidak diketik manual; pembayaran piutang multi-dokumen.
- `docs/discovery/behavior/penjualan-kasir.md` — pelanggan dan jatuh tempo ada di layar kasir.
- `docs/discovery/behavior/migrasi-ekspor-data.md` — piutang berjalan dapat diekspor sebagai sisa per faktur; template pembuka berisi customer, nomor transaksi asal, tanggal, tanggal jatuh tempo, sisa, tipe.
- `docs/discovery/behavior/permission-hak-akses.md` — evidence pemisahan `mKasirAktifKredit` dan `mBayarPiutang`.
- `docs/decisions/0007-visibilitas-di-atas-pembatasan.md` — enforcement configurable; audit sebagai enforcement utama.
- `docs/decisions/0008-produk-pos-ritel-generik.md` — produk generik, tidak ada cap arbitrer atau hardcode spesifik toko.
- `docs/decisions/0009-payment-ppob-remote-visibility.md` — constraint gratis dan remote visibility.
- `docs/decisions/0010-payment-gate-refund-direction.md` — refund nyata nanti, permission-gated, kanal pengembalian eksplisit.
- `docs/specs/2026-12-02-kasir-pembayaran-sesi-laci.md` — payment slice implemented yang menjadi permukaan integrasi.
- Branch evidence desain, tidak di-merge oleh lane ini: `docs/anti-fraud-threat-model` → `docs/design/threat-model-anti-fraud.md`; `docs/piutang-reminder-design` → `docs/design/reminder-notifikasi-piutang.md`; `docs/migration-cutover-plan` → `docs/design/migrasi-cutover-plan.md`.
- Evidence praktik owner 2026-12-02: pelanggan kredit dominan institusi; tempo berbeda per pelanggan; penagihan sering lewat transfer langsung ke pemilik dan dicatat belakangan; reminder proaktif adalah diferensiasi; HOLD/block memang praktik nyata, tetapi pelanggan tepat waktu tidak boleh diganggu.

## Objective

Setelah prerequisite production-grade tersedia, kasir/owner dapat menjual sebagian atau seluruh transaksi secara kredit kepada counterparty yang jelas; sistem membuat piutang per faktur secara otomatis; cicilan partial dapat dialokasikan ke satu atau banyak faktur dari counter maupun backoffice mobile; setiap dokumen punya konsekuensi double-entry yang benar; dan owner mendapat audit trail serta data aging exact tanpa membuka ruang piutang/payment fiktif.

Pengguna utama:

- kasir: menjual dengan kanal kredit bila berpermission dan menerima pembayaran counter;
- owner/admin: mencatat pembayaran backoffice, melakukan override berpermission, membaca outstanding/aging, menginvestigasi penyalahgunaan;
- pelanggan/counterparty: pihak yang berutang dan membayar kemudian, dominan institusi.

## Keputusan owner final

Numbering mengikuti decision points spec lama. Ini bukan lagi pertanyaan terbuka.

1. **Semantics “Limit Hari Piutang”**: maksimum hari **lewat jatuh tempo** sebelum enforcement. Ini bukan payment term; payment term/due date adalah konsep terpisah.
2. **Nilai limit kosong/nol**: kosong berarti dimensi limit itu tidak dipakai/unlimited; nol adalah nol literal sesuai dimensi. “Tidak boleh kredit” tidak boleh di-encode sebagai nol magic; gunakan flag eksplisit seperti `credit_enabled=false`. UI memakai bahasa manusia eksplisit.
3. **Default enforcement**: overdue tetapi masih dalam toleransi hari menghasilkan warning/reminder; overdue melewati toleransi `limit_hari_piutang` atau melanggar limit nominal/jumlah dokumen memblokir kasir dari membuat kredit baru; owner/admin berpermission dapat override lewat approval; cash sale dan pembayaran piutang tetap boleh; semua mode `allow/warn/block` configurable per dimensi/tier/pelanggan.
4. **Scope enforcement**: ada default global; override per pelanggan wajib didukung. Tier/grup pelanggan boleh menjadi level konfigurasi. UI minimum harus bisa edit customer-level override.
5. **Override saat block**: owner/admin berpermission dapat override melalui approval/exception object berisi actor, approver, reason, waktu, dan before/after atau konteks cukup. Block hanya memblokir aksi kredit baru, bukan memblokir pelanggan total.
6. **Auth/permission prerequisite**: wajib production-grade sebelum piutang. Tidak ada core piutang production di atas client-asserted actor; permission server-side dengan coverage endpoint total.
7. **Pelanggan wajib untuk kredit**: configurable admin. Default rekomendasi tetap tidak ada kredit walk-in. Jika admin mengizinkan walk-in/non-registered credit, sistem tetap harus membuat/memakai counterparty record eksplisit karena double-entry dan audit membutuhkan pihak yang jelas.
8. **Jatuh tempo per transaksi**: due date wajib untuk kredit. Default awal global 10 hari, configurable. Default per pelanggan boleh menimpa global. Kasir/user boleh mengubah due date per transaksi hanya bila punya permission; perubahan tercatat.
9. **Semantics uang**: pisahkan `total_tendered` vs `total_financed`. Kredit adalah piutang, bukan uang masuk sekarang.
10. **Overpayment sale dengan kredit**: kelebihan menjadi kembalian tunai sesuai arithmetic, selama credit tidak melebihi total dan change keluar dari laci. Sistem tidak boleh mengarang niat user. Contoh final: total Rp100rb, cash Rp60rb, kredit Rp50rb berarti Rp10rb kembalian.
11. **Multi-tender cicilan**: fitur boleh ada, tetapi admin harus dapat mengatur enable/disable, permission user/role, kanal yang boleh digabung, dan skema kombinasinya. Jangan hardcode satu kebijakan.
12. **Uang lebih saat cicilan**: tender uang yang diterima dipisahkan dari allocation ke faktur. Tidak boleh diam-diam membuat piutang negatif atau deposit. Outcome harus eksplisit: kembalian tunai, ditolak, atau deposit bila modul deposit sudah ada. Untuk core piutang pertama: dukung cash change/ditolak sesuai policy; default rekomendasi cash change. Deposit ditunda sampai capability deposit nyata.
13. **Saldo awal piutang**: schema sejak awal menyiapkan opening balance resmi (`source_type`, referensi asal, tanggal, due date, sisa, tipe). Import/opening-balance UI adalah migration slice permission-gated dan teraudit.
14. **Admin UI limit**: UI customer+limit minimum harus dibangun. Tanpa itu fitur tidak operasional. UI ini berada di modul `customer-credit-policy`, tetapi merupakan prerequisite operasional `receivables-core`.
15. **Retur terhadap piutang**: direction final fleksibel/configurable — kembalikan cash, buat deposit, atau potong piutang — mengikuti evidence Ketoko (`Deposit`, `Tunai/DP`, `Pot Piutang`). Ini capability `deposits-returns-refunds` terpisah, bukan implementasi core sekarang.
16. **Aging report minimum**: simpan tanggal transaksi dan due date exact; hitung hari keterlambatan exact. Bucket aging configurable di `receivable-reporting` slice; jangan hardcode bucket fixed.
17. **Akuntansi formal**: chart-of-account/double-entry langsung, tanpa opsi operational-ledger-only. Accounting core adalah prerequisite. Piutang dan pembayaran piutang harus punya journal consequences yang benar terhadap akun piutang dan akun kas/bank.
18. **Scope pelanggan/lokasi**: risk/outstanding customer global across locations. Faktur memiliki origin location immutable. Pembayaran harus konsisten diatribusikan ke lokasi asal. Transfer langsung ke rekening pemilik pusat boleh dicatat sebagai backoffice payment terpusat, tetapi piutang tetap milik/teratribusi ke origin location. Transfer stok antar lokasi tidak memindahkan piutang.
19. **Sesi laci untuk cicilan**: pisahkan counter vs backoffice. Pembayaran counter yang menerima cash wajib open drawer session. Pembayaran backoffice transfer langsung ke pemilik boleh dicatat tanpa drawer. Kanal `affects_cash_drawer` tidak boleh diposting sebagai backoffice.
20. **Pembuatan pelanggan dari kasir**: kasir boleh membuat identitas minimal inline untuk throughput. Limit kredit, due date default, enforcement, dan `credit_enabled` tetap permukaan admin/permission yang diaudit.
21. **Permission kredit/piutang**: pisahkan capability `credit-sale` dan `receivable-payment`, mengikuti evidence Ketoko, tetapi implementasi server-side dan coverage total.
22. **Exact trigger HOLD**: HOLD/enforcement configurable. Default: reminder/warning untuk overdue dalam toleransi; block kredit baru hanya setelah tolerance/limit yang admin tetapkan dilampaui atau manual hold aktif. Jangan auto-hold permanen hanya karena satu overdue, karena pembayaran sering dicatat terlambat. HOLD/block hanya untuk kredit baru; sale tunai dan pembayaran piutang tetap boleh.
23. **Reminder recipient dan delivery**: final mengikuti lane desain reminder: V1 internal owner/admin/staff; in-app digest source of truth dan wajib; Windows Task Scheduler lokal opsional-primer; Telegram Bot opt-in sebagai kanal eksternal pertama; privacy mode ringkas default; email fallback opt-in/later; WhatsApp/SMS bukan inti; default jam 07:00 waktu lokal lokasi configurable; timezone IANA default `Asia/Jakarta`; aksi reminder: buka daftar, catat pembayaran, catat follow-up/promise-to-pay, snooze, hold/unhold berpermission. Implementasi reminder berada di modul `receivable-reminders`.
24. **Backdating pembayaran piutang**: user boleh mengisi `received_at` di masa lalu karena praktik transfer langsung ke pemilik nyata. `recorded_at` harus timestamp server immutable. Backdating harus audit; threshold/permission untuk tanggal terlalu lampau configurable.
25. **Tipe pelanggan institusi**: tipe/tier pelanggan configurable master data, bukan hanya dua tipe. Seed awal boleh menyediakan `individual`/`organization` sebagai contoh, tetapi admin harus bisa menambah/mengubah tipe/tier. Institusi/contact person first-class.

## Module boundary

### Dimiliki oleh spec ini

`receivables-core` memiliki:

- integrasi kanal kredit ke sale/payment dialog;
- pembuatan dokumen piutang system-generated dari sale dan jalur opening-balance resmi masa depan;
- pembayaran/cicilan piutang counter dan backoffice;
- tender vs allocation, multi-tender yang configurable, overpayment outcome eksplisit;
- atribusi origin location dan global customer risk;
- kontrak fakta/dokumen yang dibutuhkan accounting, reminder, reporting, deposit/retur/refund, dan migration;
- read model minimum open items, outstanding, due date exact, hari keterlambatan exact.

### Tidak dimiliki oleh spec ini

- authentication, user/role/permission registry, approval engine, audit framework → `identity-access`;
- COA, account mapping, journal service, reversal-only posting engine → `accounting-core`;
- master pelanggan, tipe/tier, credit-enabled, payment term default, limit dimensions, enforcement matrix, manual hold, UI customer+limit → `customer-credit-policy`;
- reminder engine/delivery/outbox/scheduler/Telegram/email → `receivable-reminders`;
- bucket aging configurable dan laporan investigasi lanjutan → `receivable-reporting`;
- deposit, retur, refund settlement → `deposits-returns-refunds`;
- UI/import opening balance dan cutover production → `migration-cutover`.

Pemecahan ini tidak menurunkan requirement. Artinya: fitur-fitur di luar boundary tetap wajib pada capability map, tetapi tidak boleh diimplementasikan secara samar sebagai bagian piutang core.

## Prinsip production-grade yang tidak boleh dilanggar

1. Piutang selalu berakar pada dokumen sumber nyata: sale posted atau opening-balance import resmi. Tidak ada dokumen piutang bebas yang diketik manual di alur pembayaran.
2. Kredit bukan uang masuk. `total_tendered` dan `total_financed` tidak boleh dicampur dalam laporan kas.
3. Sisa piutang dihitung per dokumen/faktur dari dokumen sumber, allocation pembayaran, dan reversal/correction resmi masa depan; bukan saldo manual yang bisa diedit.
4. Sale, movement inventory, payment allocation, dokumen piutang, journal posting, dan audit event bisnis yang diperlukan harus atomically konsisten.
5. Tidak ada posting piutang/payment tanpa journal double-entry balanced. Jika account mapping belum lengkap, dokumen tidak boleh diposting; jangan membuat journal kosmetik.
6. Dokumen posted immutable. Koreksi melalui reversal/correction berpermission, bukan edit/hapus.
7. Enforcement permission dan policy kredit terjadi server-side/domain boundary. UI hanya memberi visibilitas.
8. Risk customer global across locations; origin location piutang immutable; pembayaran tidak boleh memindahkan piutang ke lokasi lain.
9. Configurable harus eksplisit. Nilai kosong, nol, mode enforcement, channel combinations, dan overpayment outcome harus terbaca manusia.
10. Tidak ada fitur palsu: bila approval, journal, permission, audit, atau settlement belum nyata, fitur terkait tidak boleh tayang sebagai production capability.

## Kontrak prerequisite yang harus ada sebelum implementasi

### Dari `identity-access`

- Actor bernama dan terautentikasi, bukan client-asserted string.
- Authorization decision server-side untuk minimum capability `credit-sale` dan `receivable-payment`.
- Permission boolean + threshold + approval sederhana.
- Approval/exception object dengan actor, approver, reason, waktu, konteks dokumen, dan expiry/status yang jelas.
- Audit trail append-only untuk aksi sensitif, policy evaluation/override, backdating, perubahan due date, dan percobaan blocked.
- Coverage endpoint total, termasuk retrofit endpoint payment/inventory existing.

### Dari `accounting-core`

- COA dan posting rules untuk penjualan tunai/kredit, piutang, kas/bank, inventory/COGS, pajak bila ada, dan reversal.
- Journal service idempotent, balanced, immutable, reversal-only.
- Dimensi journal yang cukup untuk counterparty, origin location, location/device pembayaran, settlement bank, actor, dan dokumen sumber.
- Keputusan eksplisit tentang backfill/cutover transaksi existing.

### Dari `customer-credit-policy`

- Counterparty/customer record eksplisit, termasuk institusi dan contact person.
- Tipe/tier configurable; seed boleh `individual` dan `organization`.
- `credit_enabled` eksplisit, payment term default, due-date default, limit dimensions, enforcement matrix global/tier/customer, manual hold.
- Evaluasi policy projected-state yang dapat dipanggil sale posting transaction.
- UI admin minimum untuk customer+limit.

## Model data konseptual

Nama tabel belum final untuk implementation plan, tetapi kontrak konseptualnya harus dijaga.

### Payment channel dan sale

- `payment_channels`: data channel dengan perilaku eksplisit seperti `creates_receivable`, `affects_cash_drawer`, `requires_settlement_bank`, `usable_for_receivable_payment`, dan grouping/combination metadata untuk multi-tender. Jangan hardcode satu channel bernama `credit` di seluruh business logic.
- `sale_documents`: menyimpan counterparty/customer reference bila ada, `total_tendered`, `total_financed`, total sale, change, due-date snapshot untuk kredit, actor/location/device, dan journal reference.
- Allocation channel tetap menyimpan rincian tender/financing asal. `total_financed` adalah jumlah allocation pada channel `creates_receivable`; `total_tendered` adalah jumlah allocation uang nyata.

### Dokumen piutang

- `receivable_documents`: customer/counterparty, `source_type` (`sale`, `opening_balance`; extensible sebagai data bila ada sumber resmi baru), source reference/sale ref nullable sesuai tipe, tanggal dokumen exact, `due_date` exact, original amount, currency bila dipakai, origin location immutable, actor/device/system creator, posting journal ref, timestamps immutable.
- Outstanding/sisa adalah derived read model: original amount - allocation pembayaran - reversal/correction resmi masa depan. Tidak ada manual edit outstanding.
- Status lunas derived dari sisa nol. Tidak ada checkbox/manual `Lunas` bebas.
- Dokumen opening balance belum diimplementasikan di core, tetapi schema/contract harus menyiapkan jalur resmi agar migration tidak memaksa redesign.

### Pembayaran piutang

- `receivable_payment_documents`: customer/counterparty, collection context `counter`/`backoffice`, `received_at` user-supplied sebagai tanggal penerimaan ekonomis yang dinyatakan user, `recorded_at` server immutable sebagai fakta kapan sistem mencatat, recording location/device, drawer session reference bila counter/cash, actor, approval reference bila ada, idempotency key, posting journal ref. `received_at` dan `recorded_at` tidak boleh saling menimpa; laporan/audit harus dapat membedakan keterlambatan pencatatan dari keterlambatan pembayaran.
- `receivable_payment_tenders`: kanal/bank/nominal gross uang diterima, change outcome, dan referensi settlement. Tender dipisahkan dari allocation.
- `receivable_payment_allocations`: allocation positive amount ke dokumen piutang open milik customer yang sama; immutable; tidak boleh melebihi outstanding saat posting; total allocation tidak boleh nol.
- Setiap allocation mewarisi origin location dari invoice yang dibayar untuk reporting/journal attribution. Header pembayaran tetap mencatat location/device/actor tempat pencatatan terjadi. Satu pembayaran backoffice terpusat boleh menjangkau invoice dari beberapa origin location, tetapi tidak boleh memindahkan piutang dari lokasi asalnya.
- `receivable_payment_overpayment_outcomes` atau representasi eksplisit ekuivalen: `cash_change`, `rejected`, atau `deposit` masa depan. Tidak ada silent negative receivable/deposit.
- Policy snapshot/evaluation evidence untuk backdating, multi-tender, drawer context, dan channel combination harus cukup untuk menjawab “mengapa posting ini sah” setelah policy berubah.

### Policy evaluation pada sale

Simpan snapshot minimum pada sale/receivable: customer policy version/values yang relevan, due-date source (`global`, `customer`, `transaction_override`), evaluation result (`allowed`, `warned`, `blocked`, `override_approved`), limit dimensions yang terlanggar, actor/approver, dan reason. Snapshot tidak menggantikan audit event; ia membuat dokumen dapat dipahami tanpa menebak policy historis.

## Accounting consequences

Exact account mapping milik `accounting-core`; spec ini hanya mengikat semantic yang tidak boleh dilanggar.

1. Sale dengan financed portion meningkatkan akun piutang/control AR untuk bagian kredit, bukan kas/bank.
2. Bagian tendered mengikuti kanal uang nyata: cash drawer, bank settlement, atau clearing account yang diputuskan accounting-core.
3. Pembayaran piutang menurunkan piutang/customer AR dan meningkatkan kas/bank sesuai tender settlement.
4. Pada pembayaran lintas lokasi, sisi kas/bank mengikuti lokasi/rekening settlement tempat uang benar-benar diterima, sedangkan sisi piutang mengikuti origin location invoice yang dibayar. Journal dimensions harus sanggup membawa keduanya; jangan memaksa satu location header untuk dua fakta yang berbeda.
5. Cash change harus terlihat sebagai uang keluar dari laci bila memang terjadi; gross tender, allocation, dan change tidak boleh disembunyikan menjadi satu angka yang ambigu.
6. Reversal/correction harus memakai counter-entry/reversal journal yang menaut dokumen asal, bukan edit posted journal.
7. Semua journal harus balanced dan idempotent bersama dokumen bisnisnya. Tidak boleh ada mode “posting bisnis sukses, journal nanti menyusul” untuk core production kecuali accounting-core secara eksplisit mendesain outbox transaction yang masih atomically reliable; jangan menganggap outbox ada tanpa spec.

## Alur kerja normatif

### Menjual kredit

1. Kasir memilih pelanggan/counterparty atau membuat identitas minimal inline bila berpermission.
2. Kasir mengisi item seperti biasa.
3. Di payment dialog, kasir mengisi kanal uang nyata dan/atau kanal bertipe `creates_receivable`.
4. Jika financed amount > 0:
   - counterparty wajib valid sesuai policy admin;
   - `credit_enabled` harus true; `credit_enabled=false` berarti kasir hard-stop dan kredit baru tidak boleh diposting tanpa exception approval sekali pakai yang sah. Perubahan flag hanya lewat permukaan admin berpermission yang teraudit, bukan override transaksi diam-diam;
   - due date wajib terisi, default global 10 hari configurable, customer default dapat menimpa, perubahan per transaksi hanya berpermission dan tercatat;
   - server mengevaluasi projected state global customer setelah sale: outstanding nominal, jumlah dokumen open, overdue days/tolerance, manual hold, dan dimensi tambahan yang admin datakan.
5. Hasil evaluasi:
   - `allow`: lanjut;
   - `warn`: lanjut dengan warning terlihat dan event tercatat;
   - `block`: sale kredit ditolak total kecuali approval/exception object valid sudah ada;
   - cash sale tetap boleh, pembayaran piutang tetap boleh, dan pelanggan tidak diblokir total.
6. Server memposting sale, inventory movements, allocation, dokumen piutang, journal, dan audit atomically. Retry idempotent mengembalikan dokumen asal tanpa duplikasi.
7. Financed amount tidak boleh melebihi total sale. Overpayment arithmetic mengikuti keputusan owner: total Rp100rb, cash Rp60rb, kredit Rp50rb menghasilkan Rp10rb kembalian tunai dari laci.

### Membayar cicilan di counter

1. User memilih customer; sistem menampilkan open invoices global across locations, bukan hanya lokasi device saat ini.
2. User mengisi allocation positive amount per faktur, partial atau penuh, satu atau banyak faktur.
3. User memilih tender channels. Multi-tender hanya boleh bila enabled dan kombinasi kanal diizinkan policy.
4. Jika ada tender `affects_cash_drawer`, pembayaran wajib terikat open drawer session pada location/device counter.
5. Tender cash masuk expected cash sesi; cash change mengurangi expected cash. Non-tunai wajib settlement bank/channel sesuai channel metadata.
6. Server menolak allocation nol total, allocation ke customer lain, allocation melebihi sisa, channel `creates_receivable`, overpayment yang outcome-nya tidak sah, dan retry dengan payload berbeda.
7. Posting payment, allocation, journal, cash-session impact, dan audit atomically.

### Mencatat pembayaran backoffice

1. Owner/admin/user berpermission mencatat transfer/pembayaran yang uangnya tidak masuk laci kasir, misalnya transfer langsung ke rekening pemilik.
2. Collection context wajib `backoffice`; drawer session tidak diperlukan.
3. Channel `affects_cash_drawer` tidak boleh diposting sebagai backoffice.
4. `received_at` boleh di masa lalu sesuai praktik uang datang lebih dulu; `recorded_at` server immutable. Backdate melewati threshold configurable memerlukan permission/approval sesuai identity-access.
5. Backoffice payment tetap harus memilih settlement bank/channel yang jelas dan allocation faktur. Recording location/device/actor dicatat apa adanya, sedangkan attribution piutang/journal mengikuti origin location invoice yang dibayar.
6. UI harus nyaman di mobile karena konteks nyata penagihan sering terjadi di luar meja kasir.

### Overpayment cicilan

1. Tender gross dan allocation selalu direpresentasikan terpisah.
2. Jika tender melebihi total allocation, outcome harus eksplisit:
   - `cash_change` bila policy mengizinkan dan secara fisik change dapat keluar dari cash drawer;
   - `rejected` bila policy melarang overpayment atau change tidak mungkin diposting secara valid;
   - `deposit` hanya setelah modul deposit nyata ada; core pertama tidak boleh membuat deposit fiktif.
3. Default rekomendasi owner adalah cash change, tetapi default itu tidak boleh mengalahkan realitas konteks. Backoffice non-tunai tanpa drawer tidak boleh diam-diam mengaku mengeluarkan cash change; ia harus reject atau menunggu deposit capability sesuai policy.

### Manual hold dan override

1. Manual hold adalah data policy customer yang berpermission dan teraudit, dimiliki `customer-credit-policy`.
2. Hold/block hanya memblokir transaksi kredit baru. Cash sale dan pembayaran piutang tetap boleh.
3. Override block bukan catatan teks bebas. Ia harus approval/exception object yang valid, berisi actor/approver/reason/waktu/konteks, dan terhubung ke sale.
4. Untuk `credit_enabled=false`, exception harus transaction-bound dan sekali pakai:
   - POS membuat approval request yang terikat customer, amount, isi/hash transaksi, cashier, device/location, dan reason;
   - owner/admin melihat konteks itu dan approve/reject eksplisit;
   - sistem boleh menerbitkan one-time code sebagai transport/UX approval, tetapi kode hanya bukti/transport; authority tetap approval object server-side;
   - kode sekali pakai, cepat expired (default target 5–15 menit, configurable), terikat transaksi exact, invalid bila nominal/cart berubah, wrong attempts dibatasi, dan consume harus atomic;
   - tidak ada master code, reusable code, static override code, atau kode yang dibuat tanpa transaksi spesifik;
   - semua request/approve/reject/use/expired/revoked tercatat audit penuh;
   - setelah transaksi exception selesai, customer tetap `credit_enabled=false`.
5. Approval tidak boleh retroaktif ditulis seolah-olah block tidak pernah terjadi; evaluation awal dan override final keduanya tercatat.

## Threat model dan abuse cases wajib

Minimal abuse cases berikut harus masuk test/design implementation nanti, mengikuti threat model anti-fraud:

- **Piutang fiktif**: user mencoba membuat piutang tanpa sale/opening import resmi; endpoint/manual SQL path harus tidak ada.
- **Payment piutang fiktif**: user menandai faktur lunas/berkurang tanpa tender dan journal uang nyata; ditolak.
- **Double allocation/replay**: dua request atau retry menduplikasi allocation; idempotency + unique constraints harus menolak/mengembalikan original.
- **Piutang dibayar piutang**: channel `creates_receivable` dipakai sebagai tender payment; ditolak.
- **Negative/deposit diam-diam**: overpayment menciptakan saldo negatif/deposit tanpa dokumen; ditolak.
- **Backdating fraud**: user mengisi `received_at` lampau untuk mengubah aging/enforcement; audit + threshold/approval wajib.
- **Drawer leakage**: cicilan cash tidak masuk expected cash atau backoffice memakai cash channel tanpa laci; regression test wajib.
- **Override abuse**: approver/actor sama, approval expired/dipakai ulang, atau reason kosong; ditolak/tersingkap sesuai policy identity-access.
- **Cross-location laundering**: payment di lokasi lain dipakai memindahkan/mengaburkan piutang origin; origin immutable dan attribution konsisten.
- **Journal mismatch**: dokumen bisnis sukses tetapi journal tidak balanced/akun salah; posting harus rollback total.
- **Permission cosmetic**: UI menyembunyikan tombol tetapi endpoint masih menerima; server-side negative test wajib.

## API/read boundary yang direkomendasikan

Nama route belum final, tetapi boundary capability-nya:

- extend sale posting existing agar menerima channel allocation bertipe kredit, customer/counterparty, due-date input/override, idempotency key, dan approval reference bila block override;
- `GET open receivables` per customer/global dengan due date exact, outstanding exact, days overdue exact, origin location, dan status hold/policy summary non-sensitive;
- `GET receivable document detail` berisi source, allocation history, journal reference, audit-facing actor/location/device;
- `POST receivable payment` dengan collection context, allocations, tenders, received_at, settlement metadata, idempotency key;
- `GET receivable payment detail/history` per customer/faktur;
- error API harus membedakan validation input, unauthorized/forbidden, customer invalid/disabled, due-date missing, policy warn/block, approval required/invalid, channel combination invalid, drawer missing, settlement missing, allocation invalid, overpayment outcome invalid, journal/accounting not ready, dan conflict/idempotency mismatch.

## UI requirements

- Payment dialog menampilkan kanal kredit seperti kanal lain tetapi dengan indikasi sangat jelas “membuat piutang, bukan uang masuk”.
- Sebelum submit, UI dapat menampilkan hasil evaluasi/policy warning; error server tetap final.
- Due date, sumber defaultnya, dan permission override harus terlihat jelas.
- Screen piutang menampilkan sisa, due date exact, hari keterlambatan exact, origin location, dan status hold tanpa disembunyikan di hover.
- Screen pembayaran piutang harus usable di viewport mobile umum tanpa horizontal scrolling untuk aksi inti: pilih pelanggan, lihat open invoices, isi allocation, pilih kanal, isi received_at bila perlu, simpan.
- Backoffice dan counter harus terlihat sebagai konteks berbeda; user tidak boleh salah memilih tanpa memahami dampak drawer.
- Semua nilai policy memakai bahasa manusia: misalnya “kredit tidak aktif”, “tanpa batas”, “0 hari toleransi”, “blokir kredit baru”; bukan angka magic.
- Semua error uang memakai bahasa kasir yang jelas, bukan stack/database error.
- UI accessibility mengikuti gate slice payment: heading, label, focus ring, role status/alert, axe-core 0 violations.
- Evidence UI implementation nanti wajib mencakup desktop kasir dan mobile backoffice/payment.

## Acceptance criteria draft

### Prerequisite gate

- Tidak ada implementation PR receivables yang boleh dibuka sebelum owner menyetujui capability map, spec `identity-access`, spec `accounting-core`, dan spec `customer-credit-policy` atau owner secara eksplisit mengubah gerbang ini.
- Pada saat implementasi dimulai, permission enforcement server-side dan journal service harus sudah dapat dipakai sebagai dependency nyata, bukan mock kosmetik.

### Credit sale

- Sale kredit/split dapat diposting atomically dengan inventory movement, payment allocation, dokumen piutang, journal balanced, dan audit.
- `total_tendered` dan `total_financed` benar untuk cash-only, credit-only, dan split.
- Contoh owner total Rp100rb, cash Rp60rb, kredit Rp50rb menghasilkan kembalian Rp10rb dan piutang Rp50rb.
- Financed amount melebihi total sale ditolak.
- Sale tanpa counterparty valid untuk kredit ditolak sesuai policy; bila admin mengizinkan non-registered credit, counterparty record eksplisit tetap terbentuk/terpakai.
- Due date wajib; global default 10 hari configurable, customer override menang, transaction override hanya berpermission dan teraudit.
- Policy allow/warn/block bekerja pada projected state global dan sesuai matrix configurable.
- Block rollback total; approval override valid tercatat sebagai exception object; sale tunai tetap dapat dilakukan.
- Exception untuk `credit_enabled=false` hanya dapat dipakai sekali, terikat exact transaction, expired sesuai konfigurasi, invalid bila amount/cart berubah, membatasi wrong attempts, consume atomic, dan customer tetap `credit_enabled=false` sesudahnya.

### Pembayaran piutang

- Satu pembayaran dapat dialokasikan partial/penuh ke beberapa faktur.
- Over-allocation, allocation ke pelanggan lain, allocation nol total, allocation ke dokumen closed/nonexistent, channel kredit sebagai tender, dan retry berbeda payload ditolak.
- Multi-tender hanya bekerja bila enabled dan kombinasi kanal diizinkan policy.
- Counter cash masuk expected cash sesi laci; change tunai mengurangi expected cash; pembayaran backoffice tidak masuk expected cash laci.
- Channel `affects_cash_drawer` tidak dapat diposting sebagai backoffice.
- `received_at` dan `recorded_at` berbeda benar; backdating sesuai threshold/permission dan teraudit.
- Overpayment tidak pernah membuat piutang negatif/deposit diam-diam; outcome hanya cash change/reject sampai deposit capability nyata.
- Payment allocation dan receivable documents immutable; reversal/correction masa depan menaut dokumen asal.

### Accounting, audit, dan permission

- Setiap sale/payment piutang memiliki journal consequence balanced ke akun piutang dan kas/bank sesuai mapping accounting-core.
- Journal mismatch/akun belum dimapping menyebabkan posting bisnis ditolak, bukan journal palsu.
- Capability `credit-sale` dan `receivable-payment` terpisah; endpoint negative tests membuktikan server-side enforcement.
- Audit trail menjawab actor, approver, action, object, waktu, location/device, before/after/konteks, reason, dan request/idempotency reference untuk aksi sensitif.
- Owner break-glass dapat membaca audit dan drill-down ke dokumen/journal.

### Read model dan lokasi

- Open items menampilkan tanggal dokumen, due date exact, outstanding exact, hari keterlambatan exact, origin location immutable, dan histori pembayaran.
- Outstanding/risk customer dihitung global across locations.
- Payment dapat dicatat di lokasi lain/backoffice tanpa memindahkan origin piutang.
- Transfer stok antar lokasi tidak mengubah piutang.

### Migrasi dan reminder readiness

- Schema/contract menyiapkan `source_type`, referensi asal, tanggal, due date, sisa, tipe untuk opening balance resmi, tanpa membangun import UI di core.
- Read model menyediakan fakta exact yang dibutuhkan reminder H-7/H-1/overdue tanpa hardcode bucket aging.
- Reminder delivery tidak menjadi syarat receivables core; ia modul berikutnya.

### Verifikasi umum

- `npm run verify` hijau.
- Regression slice payment/inventory existing tetap hijau.
- Tests mencakup concurrency/retry, permission negative matrix, journal balanced, expected cash, backdating, cross-location attribution, dan floating-point/money precision.
- Screenshot evidence desktop dan mobile disediakan saat implementation PR nanti.

## Commands

- Full verification: `npm run verify`
- Typecheck saja: `npm run typecheck`
- Tests saja: `npm test`
- Build client: `npm run build`
- Dev API: `npm run dev:api`
- Dev client: `npm run dev:client`
- Git whitespace check: `git diff --check`

## Project structure yang relevan

- `docs/specs/` — spec dan capability map.
- `docs/decisions/` — ADR/owner decisions.
- `docs/discovery/behavior/` — evidence perilaku Ketoko/toko.
- `docs/design/` — design documents pendukung bila branch evidence di-merge nanti; saat ini dokumen threat/reminder/migration masih branch terpisah.
- `src/db/schema.ts` — migration/schema existing; perubahan masa depan hanya setelah prerequisite spec disetujui.
- `src/posting.ts` dan `src/payments.ts` — posting/payment implementation existing yang menjadi integration surface.
- `src/server/http.ts` — HTTP boundary existing.
- `src/client/screens/` — permukaan kasir/payment existing; screen piutang/backoffice ditentukan di implementation plan masa depan.
- `tests/` — regression suite existing; implementation masa depan wajib TDD.

## Code style

- TypeScript end-to-end, Node built-in test runner, SQLite `node:sqlite`.
- Domain validation eksplisit dan compact; error memakai bahasa operasional yang dapat ditampilkan ke kasir/admin.
- Posting uang/stok/piutang/journal berada di service/domain boundary, bukan tersebar di UI handler.
- Idempotency dan immutable document constraints ditegakkan di database, bukan hanya convention.

Contoh gaya validasi yang diharapkan:

```ts
function assertPositiveMoney(value: number, name: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be positive`);
  }
}
```

## Testing strategy

- TDD red-green-refactor untuk setiap implementation slice nanti; tidak ada implementasi tanpa failing test terlebih dahulu.
- Unit/domain tests untuk money arithmetic, due-date resolution, policy evaluation, tender-vs-allocation, overpayment outcome, aging exact, dan collection-context rules.
- Integration tests untuk atomicity sale/payment/journal/inventory/drawer dan idempotency.
- Permission matrix tests untuk setiap endpoint/command sensitif.
- Database constraint tests untuk immutability, positive allocation, customer match, origin immutable, unique idempotency.
- UI/browser evidence untuk payment dialog, open receivables, payment counter, payment backoffice mobile, error/warning/block/approval state.

## Boundaries

- Always: docs tetap selaras dengan owner decision package; validasi server-side; transaksi atomic untuk uang+inventory+piutang+journal; immutable documents; audit actor; TDD; `npm run verify`; screenshot evidence untuk UI implementation nanti.
- Ask first: memulai implementasi apa pun, menambah dependency, mengubah auth/permission model, mengubah COA/account mapping, import/migration data produksi, membangun UI admin penuh di luar minimum yang disetujui.
- Never: implementasi di lane ini; dokumen piutang manual bebas; delete/update allocation posted; reversal inventory dianggap refund; hardcode tepat tiga dimensi limit; magic kosong/nol untuk “tidak boleh kredit”; piutang dibayar piutang; negative/deposit diam-diam; operational-ledger-only; permission enforcement kosmetik client-side; journal tidak balanced atau kosmetik.

## Open questions yang harus diselesaikan di spec prerequisite, bukan diimplementasikan diam-diam

Tidak ada decision produk owner piutang yang masih terbuka dari 25 poin di atas. Yang tersisa adalah keputusan desain/teknis modul lain:

1. Mekanisme authentication/session/device identity, approval delivery, role seed, exact permission keys, threshold defaults → `identity-access`.
2. Struktur COA minimum, exact debit/credit rules, treatment PPN/COGS/discount, clearing/settlement accounts, backfill/cutover transaksi existing → `accounting-core`.
3. Field lengkap master customer, type/tier administration, exact resolution order global→tier→customer, UI minimum, manual hold lifecycle → `customer-credit-policy`.
4. Delivery/outbox/privacy Telegram/email/scheduler → `receivable-reminders`.
5. Bucket aging configurable dan investigasi lanjutan → `receivable-reporting`.
6. Deposit/retur/refund settlement matrix → `deposits-returns-refunds`.
7. Field import opening balance, reconciliation, dry-run, rollback → `migration-cutover`.

## Gerbang owner berikutnya

Owner diminta menilai capability map dan revised spec ini sebagai satu paket. Jika disetujui, lane berikutnya adalah menulis spec `identity-access`, lalu `accounting-core`. **Jangan merge atau memulai implementasi tanpa owner gate eksplisit.**

Klarifikasi owner 2026-12-03 sudah final: `credit_enabled=false` adalah hard stop untuk kasir, tetapi exception sekali pakai boleh terjadi melalui approval owner/admin yang transaction-bound. One-time code hanya transport/UX; authority tetap approval object server-side. Tidak ada master/reusable/static override code, dan customer tetap `credit_enabled=false` setelah exception selesai.
