# Threat Model Anti-Fraud KasirSendiri

Status: draft desain v0 — fondasi permission, audit, refund/retur, piutang, koreksi stok, sesi laci, dan laporan investigasi.

Tanggal: 2026-12-02

## 0. Tujuan, ruang lingkup, dan batasan

KasirSendiri tidak dibangun hanya untuk parity POS. Kebutuhan utamanya adalah memberi pemilik toko **visibilitas dan kontrol** atas manipulasi kasir/admin, sambil tetap cepat dipakai di kasir dan tetap menjadi produk POS ritel generik. Threat model ini menjawab pertanyaan desain berikut:

1. Aset apa yang harus dilindungi?
2. Siapa yang dapat menyalahgunakan sistem, dan bagaimana membedakan fraud dari kesalahan operasional?
3. Abuse case konkret apa yang harus diantisipasi?
4. Kontrol minimum apa yang harus ada sebelum produk dipakai toko nyata?
5. Keputusan apa yang harus diambil owner, dengan default yang disarankan?

Dokumen ini bukan implementasi. Evidence Ketoko dipakai hanya sebagai referensi perilaku dan bukti kebutuhan kontrol; tidak ada implementasi hasil decompile yang disalin.

Sumber utama yang dibaca:

- `AGENTS.md`
- `docs/decisions/0008-produk-pos-ritel-generik.md`
- `docs/decisions/0009-payment-ppob-remote-visibility.md`
- `docs/discovery/behavior/permission-hak-akses.md`
- `docs/discovery/behavior/kas-masuk-keluar-pembayaran.md`
- `docs/discovery/behavior/retur-penjualan-pembelian.md`
- `docs/discovery/behavior/stok-opname-koreksi-stok.md`
- `docs/discovery/behavior/piutang-pelanggan-kredit.md`
- `docs/specs/2026-12-02-kasir-pembayaran-sesi-laci.md`

Constraint produk yang mengikat threat model:

- KasirSendiri adalah POS ritel generik: tidak ada hardcode struktur toko, lokasi, kanal pembayaran, atau policy enforcement.
- Produk harus tetap gratis dijalankan toko; service eksternal tidak boleh menjadi syarat kontrol inti.
- Sistem saat ini berpostur local-first SQLite, tetapi otorisasi tetap harus berada di lapisan server/service/domain, bukan kosmetik UI.
- Remote visibility adalah requirement keras; mekanisme remote access tidak boleh mengorbankan audit atau kontrol akses.
- QRIS adalah pencatatan murni tanpa payment gateway. Karena itu risiko utama QRIS adalah **bukti bayar dan rekonsiliasi klaim**, bukan callback gateway.

## 1. Definisi fraud, kesalahan operasional, dan abuse

Dokumen ini membedakan tiga kategori kejadian:

| Kategori | Ciri | Respons desain |
|---|---|---|
| Kesalahan operasional | Tidak ada niat mengambil keuntungan; contoh salah qty, salah item, salah kanal bayar, lupa tutup sesi | Koreksi mudah tetapi berjejak; reversal/adjustment, bukan edit diam-diam |
| Insider threat | Kasir/admin/teknisi memakai akses sah untuk mengambil uang, stok, data, atau menutupi jejak | Prevention dengan least privilege, threshold, approval; detection dengan rekonsiliasi dan alert; investigation dengan audit immutable |
| Outsider threat | Pihak luar tanpa akses sah mencoba login, membaca data, mengambil backup, atau memanipulasi device/remote access | Authentication, device hardening, backup protection, minimasi data, audit login |

Banyak abuse case berada di zona abu-abu: satu retur salah bisa jadi kesalahan, tetapi pola retur kecil berulang oleh kasir yang sama pada jam sepi adalah indikasi fraud. Karena itu desain tidak cukup hanya memblokir; sistem juga harus menyimpan jejak yang cukup untuk membedakan kesalahan dan pola penyalahgunaan.

## 2. Aset yang dilindungi

### 2.1 Uang tunai

Uang tunai adalah aset paling langsung dicuri: modal laci, penerimaan tunai, kembalian, penarikan kas, kas masuk/keluar manual, dan selisih sesi. Kehilangan bisa terjadi tanpa mengubah total penjualan, misalnya dengan memanipulasi refund, membuka laci manual, atau menyembunyikan selisih.

Tujuan kontrol: setiap rupiah tunai harus masuk ke ledger yang dapat direkonsiliasi dengan hitung fisik per sesi/lokasi/device/kasir.

### 2.2 Uang non-tunai

Meliputi QRIS, transfer/debit, e-money, deposit pelanggan, dan settlement bank/e-money. Karena QRIS tidak terintegrasi, sistem tidak tahu kebenaran mutasi bank secara otomatis. Musuh utama adalah klaim bayar fiktif, double counting, atau alokasi settlement yang tidak sesuai bukti.

Tujuan kontrol: payment allocation immutable, kanal dan settlement bank wajib, bukti/attachment generik disiapkan, serta laporan rekonsiliasi per kanal/akun.

### 2.3 Stok dan nilai persediaan

Stok bisa dicuri secara fisik lalu disamarkan melalui koreksi stok, opname, retur fiktif, transfer fiktif, atau penjualan di bawah harga. Nilai persediaan juga bisa dimanipulasi tanpa mengubah qty melalui koreksi nilai/HPP.

Tujuan kontrol: movement ledger immutable, setiap adjustment berkategori alasan dan berdampak terlihat pada qty/nilai/jurnal, serta investigasi per item/gudang/batch bila relevan.

### 2.4 Piutang dan pembayaran piutang

Piutang adalah klaim masa depan atas uang pelanggan. Fraud tidak harus berupa penjualan fiktif besar; bisa berupa piutang fiktif, pembayaran fiktif, alokasi ganda, potongan pelunasan sembarangan, atau override status lunas.

Tujuan kontrol: piutang selalu lahir dari dokumen sumber atau saldo awal teraudit; pembayaran dialokasikan ke dokumen nyata; potongan/write-off terpisah dan berizin; status lunas dihitung, bukan dicentang bebas.

### 2.5 Harga, HPP, margin, dan informasi komersial

HPP/margin bukan sekadar data master. Jika kasir tahu margin, ia dapat memberi diskon tepat di bawah ambang, berkolusi dengan pelanggan, atau menjual di bawah HPP dengan cara sulit terdeteksi. Harga beli juga sensitif terhadap supplier.

Tujuan kontrol: data visibility minimization; kasir hanya melihat informasi minimum untuk menjual, sementara kontrol harga/diskon berada di server/service.

### 2.6 Data pelanggan dan hubungan kredit

Data pelanggan mencakup identitas, kontak, NPWP/NIK bila ada, limit kredit, histori belanja, piutang, deposit, dan perilaku pembayaran. Data ini dapat dipakai untuk piutang fiktif, kolusi, penyalahgunaan identitas, atau kebocoran privasi.

Tujuan kontrol: akses berdasarkan kebutuhan, perubahan limit/status pelanggan teraudit, dan verifikasi pelanggan yang memakai kredit.

### 2.7 Hak akses dan identitas

Permission adalah aset karena siapa pun yang dapat mengubah hak akses dapat membuka semua kontrol lain. Ini termasuk membuat user, mengubah kelompok akses, memberi hak edit/hapus, mengatur lokasi/gudang, dan menutup akses audit.

Tujuan kontrol: permission change harus selalu teraudit, default aman, dan selalu ada akun owner/break-glass yang tidak bisa dikunci keluar dari audit.

### 2.8 Audit trail, backup, dan integritas histori

Audit trail adalah aset independen. Fraud yang canggih tidak hanya mencuri uang tetapi menghapus jejak: edit/hapus transaksi posted, restore backup lama, clear database, atau mematikan akses log.

Tujuan kontrol: audit append-only, posting immutable, reversal bukan edit, backup/restore teraudit dan berizin tinggi, serta investigasi tetap mungkin setelah restore.

## 3. Actor model

### 3.1 Kasir

Aktor operasional paling sering menyentuh uang dan transaksi. Kapabilitas tipikal: membuat penjualan, menerima pembayaran, memberi kembalian, memarkir pending transaction, mungkin retur/refund, membuka/menutup sesi laci, dan melihat data item tertentu.

Motivasi fraud: mengambil uang tunai, memberi keuntungan ke pelanggan tertentu, menutupi kehilangan stok, atau membantu orang lain. Keterbatasan: seharusnya tidak memiliki hak master data, koreksi stok, permission, backup/restore, atau audit.

### 3.2 Admin toko / supervisor

Aktor operasional senior. Kapabilitas tipikal: mengelola master data, harga, pelanggan, retur, koreksi, approval, laporan, dan mungkin mengelola user operasional. Admin adalah aktor paling berbahaya karena aksesnya luas tetapi bukan pemilik akhir.

Motivasi fraud: manipulasi sistemik, kolusi dengan kasir/pelanggan/supplier, atau menutupi fraud bawahan. Kontrol harus mengasumsikan admin pun dapat menjadi pelaku; owner tidak boleh bergantung pada audit yang bisa dimatikan admin.

### 3.3 Owner / pemilik toko

Aktor bisnis tertinggi dan auditor utama. Kapabilitas yang diinginkan: melihat laporan dari mana saja, mengatur policy, menyetujui pengecualian, menelusuri investigasi, mengelola permission, dan melakukan break-glass bila perlu.

Owner juga bisa menjadi sumber risiko operasional jika memakai akun bersama, mematikan kontrol demi kecepatan, atau melakukan restore tanpa memahami dampaknya. Desain tetap harus membuat tindakan owner berjejak.

### 3.4 Teknisi / developer / support

Aktor teknis yang bisa menyentuh database, backup, deployment, konfigurasi perangkat, atau remote support. Ia mungkin bukan pegawai toko. Kapabilitasnya dapat melampaui semua permission aplikasi jika tidak dibatasi proses operasional.

Risiko: mengubah data langsung di database, membaca data pelanggan/HPP, menghapus log, atau memasang backdoor. Kontrol aplikasi harus dilengkapi jejak akses teknis, prinsip least privilege, mode support yang teraudit, dan pemisahan antara akun aplikasi dan akses database/backup.

### 3.5 Outsider

Pihak luar: mantan pegawai, orang yang menemukan backup, pencuri device, penyerang remote, atau pelanggan yang berkolusi. Ia tidak memiliki hak sah tetapi dapat memanfaatkan password lemah, perangkat tidak terkunci, remote access terbuka, atau file backup tidak terlindungi.

Risiko utama: credential stuffing/password reuse, pencurian database/backup, akses remote tidak sah, dan manipulasi bukti non-tunai.

### 3.6 Insider threat vs kesalahan operasional

| Dimensi | Insider threat | Kesalahan operasional |
|---|---|---|
| Niat | Menguntungkan diri/pihak lain atau menutupi kerugian | Tidak ada niat mengambil keuntungan |
| Pola | Berulang, tersembunyi, terkonsentrasi pada aktor/jam/item/pelanggan tertentu | Acak, terkait beban kerja/pelatihan, mudah diakui saat ditanya |
| Kontrol utama | Least privilege, threshold, approval, anomaly detection, audit immutable | Validasi input, UX jelas, reversal mudah, laporan koreksi harian |
| Respons bisnis | Investigasi dan pembatasan akses | Perbaikan proses/pelatihan |

Sistem tidak boleh mencoba membuktikan niat secara otomatis. Sistem hanya perlu membuat niat sulit dieksekusi dan pola sulit disembunyikan.

## 4. Trust boundary dan permukaan serangan

1. **UI kasir/admin ↔ service/domain lokal.** UI tidak pernah menjadi otoritas. Semua permission, threshold, validasi posting, dan approval dievaluasi ulang di server/service.
2. **Service/domain ↔ database SQLite.** Ledger dan audit harus ditulis atomically bersama transaksi bisnis. Tidak ada transaksi posted yang berubah tanpa reversal.
3. **Aplikasi ↔ file backup/export.** Backup adalah salinan penuh aset; harus dianggap data sensitif, diberi izin tinggi, teraudit, dan tidak bisa menjadi mekanisme menghapus jejak tanpa terdeteksi.
4. **Aplikasi ↔ remote visibility.** Remote access memperluas permukaan serangan dari LAN/device menjadi internet. Autentikasi, sesi, rate limiting, audit login, dan minimasi data wajib diperlakukan serius.
5. **Aplikasi ↔ perangkat/laci/struk/printer.** Buka laci manual dan identitas device adalah boundary fisik. Device id tidak boleh mudah ditulis tangan; peristiwa fisik harus dicatat sebagai event.
6. **Aplikasi ↔ bukti eksternal.** QRIS/transfer bergantung pada bukti bank/e-money di luar sistem. Sistem harus memodelkan klaim, bukti, dan status rekonsiliasi, bukan menganggap input kasir sebagai kebenaran mutlak.
7. **Aplikasi ↔ impor massal.** Import Excel/opname/master data dapat memposting banyak perubahan sekaligus. Perlu preview, validasi, batch id, dan audit.

## 5. Prinsip desain kontrol

### 5.1 Permission boolean vs threshold vs approval workflow

Ketoko menunjukkan kekuatan model matriks modul × buka/baru/edit/hapus dan capability boolean. Tetapi boolean saja punya plafon: kasir boleh diskon total atau tidak sama sekali; admin boleh koreksi total atau tidak sama sekali. KasirSendiri menggunakan tiga tingkat kontrol:

1. **Boolean** untuk akses fitur dan verb berbahaya: buka, baru, edit, hapus/void, export, backup, restore, permission, audit.
2. **Threshold numerik** untuk kontrol bernilai: diskon maksimal, total void/refund, koreksi stok/nilai, potongan pelunasan, dan jual di bawah HPP. Threshold adalah data/config per kelompok atau lokasi, bukan konstanta hardcode.
3. **Approval** untuk pengecualian: boleh dilakukan tetapi harus disetujui aktor berwenang. V1 tidak memerlukan workflow engine besar; cukup antrian approval sederhana berstatus `pending/approved/rejected/expired` dengan approver, alasan, dan jejak keputusan.

Aturan desain: boolean menjawab “boleh membuka fitur ini atau tidak”; threshold menjawab “sampai seberapa besar tanpa eskalasi”; approval menjawab “pengecualian sah dengan pertanggungjawaban siapa”.

### 5.2 Immutable ledger dan reversal-only correction

Transaksi yang sudah posted tidak diedit atau dihapus secara fisik. Koreksi dilakukan dengan reversal/counter-entry yang menaut ke dokumen asal, aktor, alasan, dan waktu. Ini berlaku untuk sale, payment allocation, movement stok, retur, pembayaran piutang, kas masuk/keluar, transfer kas, dan opname/adjustment.

Void/hapus di UI bila ada harus berarti “membuat reversal/void record”, bukan delete. Permission lama bernama hapus dapat dipetakan ke `void` atau `reverse` agar bahasa pengguna tetap familiar tetapi integritas ledger tidak rusak.

### 5.3 Audit append-only dan investigasi-first

Audit adalah event stream append-only yang mencatat siapa, apa, kapan, dari device/lokasi mana, objek apa, nilai lama/baru bila relevan, alasan, dan idempotency/request reference. Audit bukan hanya log teknis; harus dapat dipakai owner menjawab:

- siapa memberi diskon/refund/koreksi;
- siapa mengubah permission atau harga;
- nilai sebelum dan sesudah;
- dokumen mana yang terdampak;
- apakah tindakan itu berdiri sendiri atau bagian dari pola.

Minimal satu akun owner/break-glass selalu dapat membaca audit. Tidak boleh ada konfigurasi yang membuat semua user operasional kehilangan akses audit.

### 5.4 Server-side enforcement sebagai satu-satunya otoritas

Evidence Ketoko menunjukkan enforcement permission terlihat di client JavaScript, sementara apakah server menolak belum terbukti. KasirSendiri tidak boleh mengulang ambiguitas ini. Client boleh menyembunyikan tombol untuk UX, tetapi service/domain tetap menolak aksi tidak sah. Ini berlaku juga ketika aplikasi berjalan lokal/offline: “server-side” berarti boundary service/domain yang tidak dapat diedit pengguna UI, bukan harus cloud.

### 5.5 Cash session reconciliation

Sesi laci adalah control plane utama untuk uang tunai. Sistem wajib mencatat modal awal, penerimaan tunai, kembalian, kas masuk/keluar yang memengaruhi laci, penarikan kas, expected cash, counted cash, difference, aktor pembuka/penutup, lokasi/device, dan waktu. Tutup sesi tanpa input hitung fisik ditolak.

Tujuan bukan menghukum setiap selisih kecil, tetapi membuat selisih tidak bisa disembunyikan. Selisih harus menjadi objek investigasi: nominal, aktor, sesi, transaksi terkait, kas masuk/keluar manual, refund, buka laci manual, dan histori pola aktor.

### 5.6 Data visibility minimization

Visibilitas adalah kontrol terpisah dari aksi. Kasir dapat menjual tanpa melihat HPP, margin, harga beli, atau laporan laba. Admin gudang dapat mengelola stok tanpa melihat piutang atau laporan keuangan. Owner dapat melihat semua, tetapi aksesnya tetap teraudit.

Namespace permission harus memisahkan tiga jenis key: visibilitas menu, akses modul+verb, dan capability khusus. Ini menghindari daftar raksasa sulit diaudit seperti 246 key yang tercampur di evidence Ketoko.

### 5.7 Alert anomali dan laporan investigasi

Alert tidak harus real-time atau machine learning. V1 cukup laporan/alert deterministik yang dapat dibaca owner:

- selisih kas di atas ambang atau berulang;
- diskon/refund/void per kasir per hari;
- penjualan di bawah HPP atau margin rendah;
- retur tanpa referensi transaksi asal;
- pembayaran piutang dengan potongan besar;
- koreksi stok/nilai di luar jam opname;
- perubahan permission/harga/HPP;
- login/aktivitas admin sensitif;
- backup/restore/export.

Setiap alert harus drill-down ke dokumen sumber, bukan hanya angka agregat.

### 5.8 Coverage permission 100%

Celah terbesar Ketoko bukan model permissionnya, melainkan coverage: ada route sensitif seperti koreksi stok batch, restore backup, pengaturan database, dan ekspor yang berada di luar matriks. Aturan arsitektur KasirSendiri: tidak ada endpoint/command/job/import/export/admin tool yang tayang tanpa permission key. Permission registry harus divalidasi agar tidak ada typo/duplikasi dan tidak ada route yatim.

### 5.9 Evidence attachment dan rekonsiliasi eksternal

Attachment tidak dipaksakan masuk slice payment awal, tetapi model payment allocation/sale harus siap menerima attachment generik. Untuk QRIS/transfer, bukti foto/file menjadi kontrol penting karena tidak ada callback gateway. Bukti harus terhubung immutable ke transaksi/payment allocation dan punya hak akses/retensi yang jelas.

### 5.10 Backup/restore sebagai operasi sensitif

Backup dan restore adalah fitur operasional yang sah, tetapi juga jalur menghapus jejak. Restore harus menjadi operasi berizin tinggi, teraudit, menampilkan peringatan dampak, dan mencatat baseline/post-restore marker. Setelah restore, sistem harus tetap dapat menjawab: backup apa, dibuat kapan, oleh siapa, direstore kapan, oleh siapa, dan transaksi apa yang hilang karena rollback waktu bila dapat dibandingkan.
