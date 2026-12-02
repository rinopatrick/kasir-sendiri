# Draft Spec — Piutang, Pelanggan, dan Penjualan Kredit

Status: proposed for owner review, 2026-12-02. **Implementasi dilarang mulai sebelum owner menjawab decision points dan menyetujui scope.** Piutang menyentuh uang orang lain; spec-review adalah gerbang wajib.

## Evidence dan decision record yang mengikat

- `docs/discovery/behavior/piutang-pelanggan-kredit.md` — master pelanggan, tiga dimensi limit, cicilan multi-dokumen, saldo awal, aging, deposit.
- `docs/discovery/behavior/kas-masuk-keluar-pembayaran.md` — `Bayar Kredit` sebagai kanal kasir; dokumen piutang ditarik, tidak diketik manual; pembayaran piutang multi-dokumen.
- `docs/discovery/behavior/penjualan-kasir.md` — pelanggan dan jatuh tempo ada di layar kasir.
- `docs/discovery/behavior/migrasi-ekspor-data.md` — piutang berjalan dapat diekspor sebagai sisa per faktur; template pembuka berisi customer, no transaksi asal, tanggal, tanggal jatuh tempo, sisa, tipe.
- `docs/discovery/behavior/permission-hak-akses.md` — Ketoko memiliki permission granular `mKasirAktifKredit` untuk jual kredit dan `mBayarPiutang` untuk pembayaran piutang, di dalam matriks modul × open/new/edit/delete.
- `docs/decisions/0007-visibilitas-di-atas-pembatasan.md` — enforcement limit configurable; audit adalah enforcement utama.
- `docs/decisions/0008-produk-pos-ritel-generik.md` — tidak ada cap arbitrer; dimensi limit dan perilaku enforcement harus data/config, bukan konstanta.
- `docs/decisions/0009-payment-ppob-remote-visibility.md` — config-driven enforcement sejalan dengan doktrin owner.
- `docs/decisions/0010-payment-gate-refund-direction.md` — refund nyata nanti, permission-gated, kanal pengembalian eksplisit; reversal inventory bukan refund uang otomatis.
- `docs/specs/2026-12-02-kasir-pembayaran-sesi-laci.md` — slice payment yang sudah implemented; iterasi ini mengintegrasikan kanal kredit ke permukaan tersebut.
- Evidence owner 2026-12-02 yang dicatat langsung di spec ini: pelanggan kredit dominan institusi, tempo berbeda per pelanggan, penagihan sering lewat transfer langsung ke pemilik dan dicatat belakangan, reminder proaktif adalah diferensiasi yang diminta, dan enforcement praktik nyata adalah HOLD terhadap pelanggan bermasalah.

## Objective

Kasir dapat menjual sebagian atau seluruh transaksi secara kredit kepada pelanggan terdaftar — dominan institusi dalam praktik toko — sistem membuat piutang per faktur secara otomatis, pelanggan dapat membayar cicilan ke satu atau banyak faktur termasuk melalui jalur backoffice mobile saat transfer diterima pemilik, dan pemilik mendapat visibilitas sisa, jatuh tempo, serta reminder proaktif tanpa membuka ruang piutang fiktif.

Pengguna utama:

- kasir: memilih pelanggan, memakai kanal kredit, menerima cicilan;
- admin/owner: mengatur limit kredit, membaca piutang beredar, mengecek penyalahgunaan;
- pelanggan toko: pihak yang berutang dan membayar kemudian.

## Prinsip produk yang tidak boleh dilanggar

1. Piutang selalu berakar pada dokumen sumber nyata. Tidak ada dokumen piutang bebas yang diketik manual di alur pembayaran.
2. Sisa piutang dihitung per dokumen/faktur, bukan hanya saldo mengambang per pelanggan.
3. Cicilan partial adalah native; satu pembayaran dapat dialokasikan ke banyak dokumen.
4. Kanal kredit adalah data payment channel yang diberi perilaku `creates_receivable`, bukan hardcode khusus yang tidak extensible.
5. Tiga dimensi limit dari evidence menjadi seed awal, tetapi schema tidak boleh mengunci jumlah dimensi tetap tiga.
6. Perilaku enforcement (`allow`, `warn`, `block`) adalah config admin. Semua keputusan dan pelanggaran harus tercatat.
7. Dokumen uang dan allocation bersifat immutable; koreksi lewat reversal/correction berpermission, bukan edit/hapus.
8. Data pelanggan adalah personal data. Kumpulkan minimum yang dibutuhkan operasional; tidak ada telemetry pihak ketiga.
9. Pelanggan institusi adalah first-class, bukan improvisasi dari field individu. Tempo kredit wajib customizable per pelanggan.
10. Reminder dan enforcement harus menekan piutang bermasalah tanpa menghukum pelanggan yang masih dalam tempo dan konsisten membayar tepat waktu.

## Scope V1 yang direkomendasikan

### A. Master pelanggan minimum

- Entity pelanggan dengan kode unik, nama, telepon opsional, alamat opsional, catatan opsional, status aktif/nonaktif.
- Pelanggan institusi harus terrepresentasikan dengan baik: nama institusi, contact person opsional, nomor kontak, dan tipe pelanggan. Tipe tidak boleh mengunci produk hanya pada “individu”; institusi/kantor/perusahaan adalah kasus dominan toko.
- Default jatuh tempo per pelanggan dalam hari adalah wajib customizable. Evidence toko: mayoritas 30 hari, ada yang 10 hari, dan variasi lain harus dimungkinkan tanpa mengubah kode.
- Parameter limit kredit per pelanggan.
- Tidak ada delete pelanggan; hanya deactivate. Dokumen historis tetap menunjuk ke pelanggan yang sama.
- Perubahan data kredit/limit pelanggan tercatat dengan aktor, waktu, before/after yang cukup untuk audit.
- Perubahan master/limit tidak retroaktif mengubah faktur yang sudah posted.
- Pelanggan nonaktif tidak boleh menerima kredit baru, tetapi piutang lamanya tetap harus bisa dibayar/dilacak.

### B. Kredit di payment dialog kasir

- Kanal `credit` muncul sebagai baris kanal pembayaran di dialog yang sudah ada.
- Kanal `credit` tidak memakai bank settlement, tidak memengaruhi cash drawer, dan membuat piutang.
- Jika nominal kredit > 0, pelanggan terdaftar wajib dipilih. Walk-in/umum tidak boleh kredit kecuali owner memutuskan sebaliknya.
- Sale dapat split: tunai/QRIS/transfer/debit + kredit dalam satu dokumen.
- Jatuh tempo faktur default dari pelanggan; apakah kasir boleh mengubah per transaksi adalah decision point.
- Validasi limit dilakukan server-side di transaksi posting yang sama; UI hanya memberi warning/informasi dan tidak pernah menjadi security boundary.
- Sale, movement inventory, payment allocation, dan dokumen piutang dibuat atomically. Tidak ada sale tanpa piutang atau piutang tanpa sale.

### C. Dokumen piutang per faktur

- Setiap sale yang memiliki allocation bertipe kredit membuat **satu dokumen piutang system-generated per sale/faktur**. Jika masa depan ada lebih dari satu kanal bertipe kredit, exposure tetap diagregatkan ke faktur itu; allocation channel tetap menyimpan rincian asal.
- Dokumen memuat: customer, sale ref, tanggal, jatuh tempo, nominal awal, location, actor/device pembuat, dan reference immutable.
- Outstanding/sisa tidak boleh menjadi angka yang bisa diedit manual. Sisa dihitung dari nominal awal - allocation pembayaran - correction/reversal berpermission masa depan.
- Status lunas derived dari sisa = 0. Tidak ada checkbox `Lunas` manual ala Ketoko di V1.
- Anti piutang-fiktif: dokumen piutang hanya dibuat system dari sale/posting/migration resmi, bukan endpoint input manual. UI pembayaran menarik daftar open receivables; server tetap memvalidasi existence, customer match, status open, dan sisa karena pilihan UI bukan security boundary.

### D. Cicilan multi-dokumen

- Screen pembayaran piutang memilih pelanggan lalu menampilkan dokumen open berisi no transaksi, tanggal, jatuh tempo, umur/keterlambatan, nominal awal, sudah dibayar, dan sisa.
- Kasir dapat mengisi alokasi partial per dokumen, membayar penuh satu/semua dokumen, atau mengosongkan alokasi.
- Satu dokumen pembayaran piutang dapat menjangkau banyak faktur.
- Pembayaran memakai kanal uang nyata yang sudah ada (`cash`, `qris`, `transfer_debit`, dan kanal masa depan), dengan settlement bank bila kanal memintanya. Kanal bertipe `creates_receivable` tidak boleh dipakai sebagai tender pembayaran piutang; piutang tidak boleh “dibayar” dengan piutang baru.
- Pembayaran piutang sering terjadi di luar momen uang datang: pelanggan menghubungi pemilik lalu transfer, kemudian pemilik mencatat pembayaran belakangan. Dokumen pembayaran harus membedakan `received_at` yang dinyatakan user dan `recorded_at` yang dibuat sistem; keduanya audit. Exact permission untuk backdating adalah decision point.
- UI pembayaran piutang harus nyaman dibuka dan dipakai dari mobile, karena konteks penagihan pemilik tidak selalu di depan kasir desktop.
- Jika kanal memengaruhi laci, allocation masuk expected cash sesi laci yang sama dan pembayaran counter wajib terikat open drawer session. Rekonsiliasi laci harus mencakup cicilan piutang, bukan hanya sale.
- Pembayaran backoffice/non-tunai seperti transfer langsung ke rekening pemilik harus bisa dicatat tanpa open drawer session karena uang tidak masuk laci kasir; collection context wajib tercatat agar jalur ini tidak menjadi loophole.
- Dokumen pembayaran piutang immutable dan idempotent. Retry tidak menduplikasi allocation atau uang masuk.
- Allocation tidak boleh melebihi sisa dokumen. Total allocation tidak boleh nol.

### E. Limit kredit configurable

Seed awal tiga dimensi evidence Ketoko:

1. limit nominal piutang beredar per pelanggan;
2. limit jumlah dokumen piutang terbuka per pelanggan;
3. limit hari/umur piutang per pelanggan — exact semantics masih decision point karena evidence ambigu.

Desain schema yang direkomendasikan: normalized dimension table + nilai limit per pelanggan+dimension, bukan tiga kolom fixed. Ini menjaga visi “tidak ada cap arbitrer”; dimensi baru dapat ditambah sebagai data.

Praktik nyata toko adalah HOLD: pelanggan dengan piutang bermasalah ditahan untuk transaksi kredit baru sampai piutangnya beres. Mode `block` karena itu bukan teori; itu praktik operasional. Namun evidence owner juga menegaskan pelanggan yang selalu bayar tepat waktu tidak boleh “diganggu”. Karena itu exact trigger HOLD — setiap piutang open, hanya yang lewat tempo, atau kondisi macet lain — harus diputuskan eksplisit dan configurable.

Setiap dimensi memiliki mode enforcement configurable: `allow`, `warn`, atau `block`. Evaluasi memakai projected state setelah sale baru di dalam transaksi database, bukan hanya saldo sebelumnya di UI. Mode default awal adalah decision point. Semua pelanggaran yang di-`allow`/`warn` wajib tercatat. Untuk `block`, dokumen sale harus rollback total; pencatatan percobaan blocked membutuhkan audit terpisah di luar transaksi sale dan tidak boleh mengubah hasil rollback.

### F. Reminder piutang proaktif harian

Ini requirement diferensiasi baru dari owner, bukan parity Ketoko. Ketoko hanya menyediakan laporan pull-based; KasirSendiri harus mendorong informasi piutang yang membutuhkan tindakan.

Reminder minimum yang diminta:

- jatuh tempo 7 hari lagi;
- jatuh tempo 1 hari lagi;
- sudah lewat jatuh tempo.

Reminder harus dihitung dari data open receivables dan deduplicated per dokumen/bucket/hari agar tidak menjadi noise. Evaluasi reminder harus dipisahkan dari delivery channel agar digest in-app, WhatsApp manual, atau kanal eksternal masa depan tidak mengubah logic aging. Evaluasi memakai hari kalender lokal toko dan dijalankan saat startup serta selama app berjalan. Penerima reminder, apakah owner/admin internal atau juga pelanggan, adalah decision point.

Keterbatasan arsitektur harus ditulis jujur: aplikasi local-first tidak dapat “push” saat aplikasi tidak dibuka/dijalankan. Kandidat desain yang harus diputuskan owner:

1. digest saat app dibuka — gratis dan sederhana, tetapi tidak benar-benar push bila app tidak dibuka;
2. reminder saat app sedang berjalan — berguna di toko, tetapi tetap bukan push background;
3. digest yang mudah disalin/dikirim manual ke WhatsApp — sesuai praktik toko, tanpa dependency berbayar;
4. kanal eksternal otomatis — paling mendekati push nyata, tetapi menimbulkan pertanyaan biaya, credential, privasi, dan dependency yang harus kompatibel dengan constraint produk gratis.

### G. Read model piutang minimum

- Daftar piutang open per pelanggan dan per dokumen.
- Total outstanding per pelanggan.
- Umur piutang dan/atau hari keterlambatan per dokumen.
- Histori pembayaran piutang per dokumen.
- Aging bucket penuh ala Ketoko, buku pembantu detail, per-sales, per-wilayah, dan remote dashboard tidak masuk V1 kecuali owner memperluas scope.

## Out of scope eksplisit untuk V1

- Refund/retur penjualan dan kanal pengembalian uang. Iterasi terpisah sesuai ADR 0010; spec ini hanya menjaga agar model piutang tidak menutup jalan.
- Deposit pelanggan/supplier, termasuk membayar piutang memakai deposit.
- Potongan pelunasan, write-off, diskon piutang, denda, dan bunga. Ini permukaan berbahaya dan harus menunggu permission model yang jelas.
- Checkbox/manual override `Lunas`.
- Workflow verifikasi pelanggan terpisah.
- Pengiriman reminder customer-facing otomatis. Reminder internal adalah requirement; apakah pelanggan ikut dinotifikasi adalah decision point.
- Pajak/e-faktur pelanggan, NPWP/NIK/NITKU, paspor, dan kepatuhan pajak lanjutan.
- Loyalty/poin pelanggan.
- Opening balance/saldo awal piutang, multi-currency, dan import Excel saldo awal.
- Jurnal akuntansi double-entry/chart-of-account penuh. V1 adalah ledger operasional piutang/uang; kebutuhan akuntansi formal menjadi decision point.
- Laporan piutang per sales/wilayah dan dashboard remote.
- Admin UI konfigurasi penuh. Capability enforcement tetap harus ada di data/config; permukaan admin minimalnya menjadi decision point.
- Payment gateway/QR dinamis. QRIS tetap pencatatan murni.

## Model data konseptual yang direkomendasikan

Nama tabel belum final untuk implementation plan, tetapi kontrak konseptualnya harus dijaga:

- `customers`: identity pelanggan, kontak minimal, status aktif, default due days.
- `customer_credit_limit_dimensions`: daftar dimensi limit sebagai data.
- `customer_credit_limits`: nilai limit per pelanggan+dimension. Perlu semantic eksplisit untuk “tidak dibatasi” vs “nol berarti tidak boleh kredit sama sekali”.
- `credit_enforcement_policies`: mode enforcement per dimensi/scope. Scope storewide vs per-customer override adalah decision point.
- `credit_limit_events`: jejak evaluasi/pelanggaran limit dengan sale ref/customer/dimension/nilai/mode/actor; untuk blocked attempt, event dapat berada di audit terpisah karena sale rollback.
- `customer_audit_events` atau audit master-data ekuivalen: before/after perubahan customer dan limit.
- `payment_channels`: tambah flag perilaku seperti `creates_receivable`; jangan hardcode channel `credit` di seluruh business logic.
- `sale_documents`: perlu relasi customer nullable dan pemisahan semantic uang diterima vs nominal yang dibiayai kredit.
- `receivable_documents`: dokumen piutang system-generated, immutable, terhubung ke sale/sumber.
- `receivable_payment_documents`: header pembayaran piutang, immutable dan idempotent, dengan `received_at` vs `recorded_at`, collection context (counter/backoffice), location/device/cash-session bila relevan.
- `receivable_reminder_events` atau jejak ekuivalen: reminder yang dihasilkan/ditampilkan/dikirim per dokumen, bucket, tanggal, recipient/channel.
- `receivable_payment_allocations`: allocation pembayaran ke dokumen piutang, immutable.
- `receivable_payment_tenders` atau reuse/generalization allocation uang: kanal/bank/nominal uang yang benar-benar diterima.
- View/read model `receivable_open_items` menghitung sisa per dokumen dari dokumen + allocation + future correction, bukan saldo edit-able.

## Integrasi dengan payment slice yang sudah merge

Payment slice saat ini memakai `total_paid` sebagai jumlah seluruh allocation. Kredit bukan uang yang diterima, jadi iterasi ini harus membuat semantic eksplisit:

- tendered money = allocation kanal yang tidak membuat piutang;
- financed amount = allocation kanal `creates_receivable`;
- sale valid bila tendered money + financed amount dapat menutup total sesuai aturan overpayment/kembalian yang diputuskan owner;
- expected cash hanya berubah oleh kanal `affects_cash_drawer` dan kembalian tunai, tidak oleh financed amount.

Decision point penting: apakah `total_paid` dipertahankan sebagai jumlah seluruh allocation untuk kompatibilitas, atau dipisah menjadi `total_tendered` + `total_financed` agar laporan uang tidak bohong. Rekomendasi: pisahkan semantic di schema/read model, sambil menjaga compatibility shell bila perlu.

## Alur kerja V1

### Menjual kredit

1. Kasir memilih pelanggan atau membiarkan pelanggan kosong untuk sale tunai biasa.
2. Kasir mengisi item seperti biasa.
3. Di payment dialog, kasir mengisi kanal uang dan/atau kanal kredit.
4. Jika kredit > 0, server memvalidasi pelanggan aktif, limit, jatuh tempo wajib ada, dan total allocation.
5. Dalam satu transaksi database, sistem membuat sale, movement inventory, payment allocations, dokumen piutang, dan credit-limit events yang relevan.
6. UI menampilkan ref sale, sisa kredit yang dibuat, warning limit yang tercatat, dan kembalian tunai bila ada.

### Membayar cicilan

1. Kasir membuka screen Piutang dan memilih pelanggan.
2. Server menarik daftar dokumen open dengan sisa terbaru.
3. Kasir mengisi allocation per dokumen atau memakai aksi bayar penuh/semua.
4. Kasir memilih kanal uang dan settlement bank bila wajib.
5. Server memvalidasi ulang sisa pada saat posting; stale UI tidak boleh menyebabkan over-allocation.
6. Dalam satu transaksi database, sistem membuat dokumen pembayaran, allocation per faktur, tender uang, dan efek cash drawer.
7. UI menampilkan sisa per faktur setelah posting.

## Threat model dan abuse cases wajib

- Kasir membuat piutang manual tanpa sale — harus impossible di API normal.
- Kasir memakai kredit untuk pelanggan umum/walk-in — harus ditolak kecuali owner mengizinkan.
- Kasir tanpa hak menjual kredit atau menekan pembayaran piutang — capability permission harus dimodelkan meski enforcement auth penuh masih decision point.
- Kasir membayar piutang memakai kanal kredit sehingga piutang berpindah/berlipat tanpa uang masuk — harus ditolak.
- Kasir menaikkan limit pelanggan lalu berjualan kredit — perubahan limit harus audit dan permission/admin surface menjadi decision point.
- Kasir membayar faktur yang sama dua kali lewat retry/double-click — idempotency harus mencegah duplikasi.
- Dua kasir membayar sisa faktur yang sama bersamaan — validasi database harus mencegah outstanding negatif.
- Kasir mengalokasikan pembayaran ke faktur pelanggan lain — constraint harus menolak.
- Owner/kasir mencatat transfer yang belum benar-benar datang — audit actor, `received_at` vs `recorded_at`, settlement bank, dan attachment masa depan menjadi kontrol; sistem tidak boleh menganggap pencatatan sebagai bukti transfer bank nyata.
- Backdating pembayaran untuk memanipulasi aging/performance — user-supplied `received_at` harus audit dan permission policy-nya diputuskan.
- User menandai pembayaran sebagai backoffice/non-drawer untuk menghindari rekonsiliasi laci padahal uang tunai masuk laci — collection context harus terlihat di audit.
- Kasir memasukkan uang cicilan tunai tetapi tidak masuk expected cash laci — regression test wajib.
- Kasir menandai lunas tanpa uang — tidak ada manual `Lunas` di V1.
- Kasir/admin menghapus dokumen piutang atau pembayaran — immutable trigger harus menolak; koreksi reversal saja.
- Identitas masih client-asserted (`cashierId` string) sampai auth dibuat; ini batas keamanan besar yang harus disadari owner.

## API/read boundary yang direkomendasikan

Kontrak final dibuat pada implementation plan, tetapi boundary yang perlu ada:

- `GET/POST/PATCH /api/customers` — master pelanggan; tidak ada delete.
- `GET /api/customers/:id/receivables` — open items dan histori ringkas.
- `GET /api/receivables/open` — daftar piutang beredar untuk monitoring.
- `GET/PATCH /api/credit-enforcement` atau config endpoint ekuivalen — perilaku enforcement harus benar-benar configurable, bukan hanya konstanta seed.
- `POST /api/receivable-payments` — posting cicilan multi-dokumen dengan idempotency key.
- Bootstrap/read model kasir perlu membawa pelanggan yang relevan atau endpoint pencarian pelanggan keyboard-first.

Error API harus membedakan validasi input, pelanggan tidak valid, limit blocked, dokumen piutang tidak open/stale, dan idempotency-key reuse dengan payload berbeda.

## UI requirements

- Dense, keyboard-first, konsisten dengan shell Kasir saat ini.
- Customer picker cepat berbasis kode/nama/telepon; bukan dropdown berat.
- Payment dialog menampilkan kanal kredit seperti kanal lain tetapi dengan indikasi jelas “membuat piutang”.
- Warning limit terlihat sebelum submit bila memungkinkan; error server tetap final.
- Screen Piutang menampilkan sisa dan jatuh tempo secara menonjol; aging tidak boleh tersembunyi di hover.
- Screen pembayaran piutang harus usable di viewport mobile umum tanpa horizontal scrolling untuk aksi inti: pilih pelanggan, lihat open invoices, isi allocation, pilih kanal, simpan.
- Reminder digest harus ringkas dan bisa dibaca mobile; bukan laporan desktop padat yang dipaksa ke layar kecil.
- Semua error uang memakai bahasa kasir yang jelas, bukan stack/database error.
- UI accessibility mengikuti gate slice payment: heading, label, focus ring, role status/alert, axe-core 0 violations.

## Acceptance criteria draft

- Sale cash-only tetap berjalan tanpa customer.
- Sale dengan credit tanpa customer ditolak atomically.
- Split cash + QRIS + credit membuat satu sale, allocation benar, dan dokumen piutang system-generated sesuai keputusan modeling.
- Retry sale kredit dengan idempotency key yang sama tidak menduplikasi sale, movement, allocation, atau piutang.
- Limit nominal/jumlah/hari dievaluasi server-side sesuai config enforcement.
- Mode `allow` dan `warn` tetap mencatat pelanggaran; mode `block` menolak sale tanpa partial writes.
- Dokumen piutang tidak dapat dibuat manual lewat endpoint pembayaran.
- Pembayaran partial satu faktur mengurangi sisa faktur itu.
- Satu pembayaran dapat dialokasikan ke beberapa faktur.
- Over-allocation, allocation ke pelanggan lain, allocation nol, dan retry berbeda payload ditolak.
- Pembayaran tunai piutang masuk expected cash sesi laci; kembalian/change sesuai decision owner.
- Pembayaran transfer backoffice yang dicatat belakangan tidak masuk expected cash laci, tetapi settlement bank/channel/actor/received_at/recorded_at tercatat.
- Reminder H-7, H-1, dan overdue muncul tepat satu kali per dokumen/bucket/hari pada mekanisme delivery yang dipilih owner.
- Evidence UI mencakup viewport mobile untuk pembayaran piutang dan reminder digest.
- Payment allocation dan receivable documents immutable di database.
- Pelanggan nonaktif ditolak untuk kredit baru tetapi masih dapat membayar piutang lama.
- Perhitungan uang tidak menimbulkan artefak floating-point pada total, sisa, limit, kembalian, dan expected cash.
- Test Kartu Stok, transfer instan, payment tunai/QRIS/transfer, dan sesi laci existing tetap hijau.
- Evidence screenshot customer picker, payment dialog dengan kredit, screen piutang/cicilan, dan open receivables tersedia untuk gerbang owner.

## Commands

- Verify: `npm run verify`
- Build: `npm run build`
- Dev API: `npm run dev:api`
- Dev client: `npm run dev:client`

## Project structure yang relevan

- `src/db/schema.ts` — migration/schema baru.
- `src/payments.ts` atau modul baru `src/receivables.ts` — business logic piutang/kredit.
- `src/server/http.ts` — HTTP boundary.
- `src/read-models.ts` atau modul read model baru — open receivables/aging/customer balances.
- `src/client/screens/KasirScreen.tsx` — integrasi kanal kredit.
- `src/client/screens/` — screen Piutang/master pelanggan bila disetujui.
- `tests/` — node:test unit/integration/HTTP tests.

## Code style dan testing strategy

- TypeScript end-to-end, Node built-in test runner, SQLite `node:sqlite`.
- TDD red-green-refactor tanpa kecuali untuk semua logic.
- Test atomicity dengan failure injection/negative cases, bukan hanya happy path.
- Idempotency tests memakai payload hash dan double-submit probe untuk UI bila menyentuh submit uang.
- Database immutability dites di level SQL trigger.
- `npm run verify` harus hijau sebelum checkpoint/merge.

## Boundaries

- Always: validasi server-side, transaksi atomic untuk uang+inventory+piutang, immutable documents, audit actor.
- Always: TDD, `npm run verify`, screenshot evidence untuk UI.
- Ask first: auth/permission model baru, dependency baru, import/migration data produksi, UI admin penuh.
- Never: dokumen piutang manual bebas, delete/update allocation posted, reversal inventory dianggap refund, hardcode tepat tiga dimensi limit, payment gateway/QR dinamis, permission enforcement yang hanya kosmetik client-side.

## Decision points yang harus dijawab owner sebelum implementasi

1. **Semantics “Limit Hari Piutang”.** Apakah maksudnya maksimum umur faktur sejak tanggal transaksi, maksimum hari lewat jatuh tempo, atau maksimum term pembayaran yang boleh diberikan? Evidence Ketoko ambigu.
2. **Nilai limit kosong/nol.** Apakah kosong berarti unlimited dan nol berarti tidak boleh kredit sama sekali? Rekomendasi: eksplisit seperti itu, bukan magic implicit.
3. **Default enforcement awal.** Untuk toko owner, tiap dimensi default `allow`, `warn`, atau `block`? Evidence praktik menunjukkan HOLD/block nyata untuk piutang bermasalah. Rekomendasi draft direvisi: `block` untuk kondisi macet/overdue yang disepakati, sedangkan limit preventif lain dapat mulai `warn`; exact matrix tetap keputusan owner.
4. **Scope enforcement.** Storewide saja atau perlu override per pelanggan? Rekomendasi schema menyiapkan override, UI hanya storewide dulu.
5. **Override saat `block`.** Apakah block benar-benar berhenti, atau admin/supervisor dapat override berpermission? Jika override wajib ada, auth/permission menjadi prerequisite yang lebih besar.
6. **Auth/permission prerequisite.** Apakah owner menerima V1 piutang dengan actor masih client-asserted seperti slice payment, atau modul auth/permission minimal harus dibangun dulu? Rekomendasi jujur: core piutang dapat dibangun dulu hanya bila owner sadar identitas masih trust-based; write-off/override/manual correction tidak boleh masuk sebelum permission nyata. Jika permission ikut dibangun, otoritasnya wajib server-side dan coverage endpoint harus total; UI hanya menyembunyikan, bukan mengamankan.
7. **Pelanggan wajib untuk kredit.** Rekomendasi: ya, tidak ada kredit walk-in. Mohon konfirmasi.
8. **Jatuh tempo per transaksi.** Apakah kasir boleh mengubah default due date pelanggan saat sale? Jika pelanggan belum punya default, apakah kasir wajib mengisi atau sale ditolak? Rekomendasi: due date wajib untuk kredit; kasir boleh mengisi/mengubah sebagai data tercatat, tanpa cap hardcoded; batas operasional configurable bila dibutuhkan.
9. **Semantics `total_paid`.** Setujukah pemisahan `total_tendered` vs `total_financed` agar kredit tidak dianggap uang masuk? Rekomendasi: ya.
10. **Overpayment sale dengan kredit.** Contoh total Rp100rb, kredit Rp50rb, tunai diterima Rp60rb: apakah Rp10rb menjadi kembalian tunai seperti arithmetic saat ini? Rekomendasi: ya, selama kredit tidak melebihi total dan semua change keluar dari laci.
11. **Multi-tender cicilan.** Apakah satu pembayaran piutang boleh split cash+transfer/QRIS seperti sale, atau satu metode per dokumen pembayaran? Rekomendasi: boleh split karena infrastruktur payment sudah multi-kanal.
12. **Uang lebih saat cicilan.** Jika pelanggan membayar lebih dari total allocation ke faktur, apakah kelebihan menjadi kembalian tunai, ditolak, atau menjadi deposit? Deposit out of scope; rekomendasi V1: catat gross tender dan kembalian tunai seperti sale, tidak pernah menambah piutang negatif/deposit diam-diam.
13. **Saldo awal piutang.** Apakah V1 harus sudah mendukung migrasi piutang lama, atau cukup transaksi baru dulu? Evidence migrasi terbaru menunjukkan piutang berjalan bisa keluar dari Ketoko sebagai sisa per faktur dengan referensi asal, sehingga migrasi sangat feasible. Rekomendasi: schema piutang sejak awal menyiapkan `source_type`/jalur opening-balance resmi, tetapi UI/import pembuka tetap migration slice permission-gated karena opening balance adalah permukaan piutang-fiktif paling sensitif.
14. **Admin UI limit.** Apakah slice ini membangun UI kecil edit customer+limit, atau cukup data/config/API dulu sesuai doktrin “admin UI saat ada evidence”? Rekomendasi: UI customer+limit minimum diperlukan, karena tanpa itu fitur tidak operasional.
15. **Retur terhadap piutang.** Untuk iterasi retur nanti, apakah retur sebelum pelunasan default memotong piutang, membuat deposit, atau kasir memilih eksplisit? Evidence Ketoko punya `Pot Piutang`; spec refund nanti harus menjawab ini.
16. **Aging report minimum.** Cukup umur/hari keterlambatan per dokumen, atau harus bucket aging fixed/configurable di V1? Rekomendasi: tampilkan hari keterlambatan dulu; bucket configurable menyusul saat reporting slice.
17. **Akuntansi formal.** Apakah piutang V1 cukup operational ledger seperti arsitektur sekarang, atau harus sudah terhubung chart-of-account/double-entry dengan akun piutang dan akun kas? Rekomendasi: operational ledger dulu; accounting module terpisah.
18. **Scope pelanggan/lokasi.** Apakah limit dan outstanding pelanggan dihitung global across semua lokasi, atau per lokasi? Rekomendasi: global untuk risk customer, dengan origin location tetap tercatat per faktur untuk reporting; pembayaran dapat dilakukan di lokasi mana pun selama audit location/device jelas.
19. **Sesi laci untuk cicilan.** Evidence baru memaksa dua konteks: pembayaran counter yang menerima cash harus terikat open drawer session, tetapi pembayaran backoffice transfer langsung ke pemilik harus bisa dicatat tanpa drawer. Setujukah pemisahan `counter` vs `backoffice` ini? Rekomendasi: ya, dengan rule kanal `affects_cash_drawer` tidak boleh diposting sebagai backoffice.
20. **Pembuatan pelanggan dari kasir.** Apakah kasir boleh membuat pelanggan baru inline saat transaksi, atau pelanggan hanya dibuat lewat master/admin? Rekomendasi: kasir boleh membuat identitas minimal inline untuk throughput, tetapi limit kredit/enforcement hanya lewat permukaan admin yang diaudit.
21. **Permission kredit/piutang.** Evidence Ketoko memiliki `mKasirAktifKredit` dan `mBayarPiutang` sebagai permission terpisah. Apakah KasirSendiri mengikuti pemisahan ini? Rekomendasi: ya, modelkan capability `credit-sale` dan `receivable-payment` terpisah walau enforcement auth nyata mungkin slice prerequisite/berikutnya.
22. **Exact trigger HOLD.** Apakah HOLD berarti setiap piutang open, hanya piutang lewat tempo, atau kondisi macet lain? Dan apakah HOLD memblokir semua transaksi atau hanya transaksi kredit baru? Evidence memiliki tensi: “piutang berjalan di-hold” tetapi “pelanggan yang tepat waktu tidak diganggu”. Rekomendasi: blokir hanya transaksi kredit baru, hanya saat ada overdue/macet atau limit dilampaui; sale tunai tetap boleh dan piutang current yang belum tempo tidak menghukum pelanggan baik.
23. **Reminder recipient dan delivery.** Apakah reminder ditujukan ke owner/admin internal, kasir, atau juga pelanggan? Mekanisme apa yang dipilih untuk V1: digest saat app dibuka, reminder saat app berjalan, digest copy-paste WhatsApp, atau kanal eksternal otomatis? Rekomendasi V1: internal digest saat app dibuka + tampilan saat app berjalan + tombol salin/share manual, karena gratis dan honest terhadap batas local-first; integrasi eksternal otomatis menjadi slice berikutnya bila owner menerima credential/risiko dependency.
24. **Backdating pembayaran piutang.** Karena uang sering datang lewat transfer langsung ke pemilik dan dicatat belakangan, apakah user boleh mengisi `received_at` di masa lalu? Rekomendasi: boleh sebagai data terpisah dari `recorded_at`, dengan audit dan permission untuk tanggal yang terlalu lampau; server timestamp tidak boleh bisa dipalsukan.
25. **Tipe pelanggan institusi.** Apakah master cukup memakai tipe sederhana `individual`/`organization`, atau tipe pelanggan harus configurable master data juga? Rekomendasi: mulai dua tipe yang jelas, dengan contact person; generalisasi bila evidence toko lain membutuhkan.

## Asumsi desain yang dipakai hanya untuk menyusun draft, bukan keputusan final

- Tidak ada implementasi yang dimulai dari asumsi ini sebelum owner menjawab decision points.
- Rekomendasi default dipilih untuk menjaga audit dan mencegah piutang fiktif, bukan untuk memperlambat kasir.
- Jika owner memilih scope lebih kecil, potongan pertama yang bisa ditunda adalah aging/report lanjutan dan saldo awal; bukan anti-fraud, atomicity, atau cicilan per dokumen.
