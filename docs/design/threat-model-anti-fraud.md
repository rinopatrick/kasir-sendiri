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

## 6. Abuse cases konkret

Format setiap kasus: prekondisi, aktor, dampak, evidence Ketoko yang relevan, kontrol pencegahan, kontrol deteksi, kontrol investigasi, dan residual risk. Tingkat risiko mengasumsikan kontrol belum dibangun; rekomendasi residual mengasumsikan kontrol minimum V1 diterapkan.

### AC-01 — Diskon sembarangan

**Prekondisi.** Kasir/admin dapat mengisi potongan item atau potongan transaksi, baik karena memang ada fitur diskon maupun karena harga/potongan tidak dikunci. Diskon bisa kecil dan berulang sehingga tidak terlihat pada satu transaksi.

**Aktor.** Kasir sebagai pelaku utama; admin dapat melakukan dalam skala lebih besar; pelanggan dapat menjadi pihak luar yang diuntungkan.

**Dampak.** Margin hilang tanpa terlihat sebagai pencurian tunai; harga realisasi menjadi tidak konsisten; pelanggan tertentu dapat menerima perlakuan khusus; laporan laba menjadi menyesatkan.

**Evidence Ketoko.** Permission behavior menunjukkan key `mAktifPotJual` untuk mengaktifkan potongan penjualan, tetapi modelnya boolean. Retur mode flex juga membuat potongan editable. Tidak terlihat permission bernilai seperti “maksimal 10%” maupun approval workflow.

**Kontrol pencegahan.**

- Permission `sales.discount.create` terpisah dari kemampuan membuat sale.
- Threshold per item/per transaksi/per hari, misalnya diskon maksimal X% atau Rp Y tanpa approval.
- Di atas threshold masuk antrian approval supervisor/owner dengan alasan wajib.
- Diskon karena promo terpisah dari diskon manual; promo memakai definisi master/aturan yang teraudit.
- Server/service menghitung ulang diskon dan total; client tidak menjadi sumber kebenaran.

**Kontrol deteksi.**

- Laporan diskon manual per kasir, jam, pelanggan, item, dan persen diskon.
- Alert diskon berulang kecil yang agregatnya besar, diskon tepat di bawah threshold, atau diskon pada pelanggan tertentu.
- Perbandingan margin transaksi sebelum/sesudah diskon terhadap baseline item.

**Kontrol investigasi.**

- Audit nilai harga list, diskon, harga final, alasan, approver bila ada, dan actor.
- Drill-down dari agregat kasir ke dokumen sale dan reversal/refund terkait.
- Korelasi dengan pending transaction, retur, dan pelanggan berulang.

**Residual risk.** Kolusi owner/admin sah tetap dapat memberi diskon besar bila approval dilakukan oleh pihak yang sama. Risiko turun dari tinggi ke sedang bila threshold, approval, dan laporan pola tersedia.

### AC-02 — Mengubah harga jual secara tidak sah

**Prekondisi.** Kasir/admin dapat mengubah harga di kasir, mengubah master harga, atau memanfaatkan mekanisme update harga dari pembelian. Perubahan dapat dilakukan hanya untuk satu transaksi atau permanen di master.

**Aktor.** Kasir untuk manipulasi transaksi; admin untuk manipulasi master; teknisi bila mengubah database langsung.

**Dampak.** Margin hilang, harga antar lokasi tidak konsisten, pelanggan tertentu diuntungkan, dan histori harga tidak dapat dipercaya. Bila digabung dengan pembelian, harga jual bisa diubah otomatis tanpa review.

**Evidence Ketoko.** Permission behavior mencatat `mAktifHrgJual` untuk mengubah harga jual di transaksi, `mKunciHJJual` untuk mengunci harga jual, dan `mUpdateHJBeli` untuk memperbarui harga jual dari pembelian. Ini membuktikan kontrol harga sudah dikenali sebagai capability sensitif, tetapi tetap boolean.

**Kontrol pencegahan.**

- Default kasir: harga jual terkunci; override harga memerlukan permission khusus.
- Threshold perubahan transaksi, misalnya maksimal turun X% dari harga list.
- Perubahan master harga memakai audit old→new dan dapat mewajibkan approval bila dampaknya luas.
- Perubahan otomatis dari pembelian harus memiliki mode review/preview, bukan selalu langsung aktif.
- Riwayat harga immutable; sale menyimpan harga yang dipakai saat posting.

**Kontrol deteksi.**

- Laporan perubahan harga master dan override harga transaksi per actor.
- Alert harga di bawah floor/minimum, perubahan mendekati jam tutup, atau perubahan lalu transaksi besar.
- Diff harga aktif per lokasi/item dibanding snapshot sebelumnya.

**Kontrol investigasi.**

- Audit harus menunjukkan nilai lama, nilai baru, actor, device/lokasi, waktu, dan dokumen pertama yang memakai harga baru.
- Jejak transaksi harus membedakan harga dari master, harga override, diskon, dan promo.
- Bila override direversal, reversal tidak menghapus fakta override awal.

**Residual risk.** Admin/owner yang sah dapat mengubah harga untuk keperluan bisnis; sistem tidak bisa membedakan niat tanpa konteks. Risiko residual sedang, terutama untuk kolusi, tetapi jejak old→new membuat penyembunyian sulit.

### AC-03 — Menjual di bawah HPP atau margin minimum

**Prekondisi.** Sistem mengizinkan harga final di bawah HPP/margin minimum, baik melalui override harga, diskon, promo salah konfigurasi, atau permission khusus. HPP bisa berubah karena moving average sehingga pelaku memanfaatkan momen nilai rendah/tinggi.

**Aktor.** Kasir/admin; pelanggan penerima manfaat; kadang kesalahan admin saat mengatur promo atau update harga.

**Dampak.** Toko menjual dengan kerugian langsung; stok keluar tanpa kontribusi margin; pola dapat menjadi transfer value ke pelanggan tertentu atau jalur mengosongkan stok secara sah di permukaan.

**Evidence Ketoko.** Ada key `mKsrJualMinHPP` untuk boleh jual di bawah HPP dan `mKsrMinProfit` terkait profit minimum; keputusan owner juga mencatat config behavioral seperti `MIN_PROFIT_JUAL` dan `METHOD_HPP` sebagai referensi doctrine configurable. Artinya kontrol ini memang kebutuhan nyata POS, bukan teori.

**Kontrol pencegahan.**

- Validasi server/service saat posting: harga final per item dan margin transaksi dibanding HPP/floor.
- Tiga mode configurable: blokir, izinkan dengan permission khusus, atau izinkan dengan approval.
- Override di bawah HPP wajib alasan dan tercatat terpisah dari diskon biasa.
- Kasir tidak perlu melihat HPP untuk sistem dapat menolak; pesan error tidak membocorkan HPP exact bila visibilitas HPP dimatikan.

**Kontrol deteksi.**

- Laporan transaksi/item dengan margin negatif atau di bawah floor.
- Alert pola: repeat item, repeat pelanggan, repeat kasir, waktu berdekatan dengan perubahan harga/HPP.
- Agregasi kerugian estimasi per actor dan per lokasi.

**Kontrol investigasi.**

- Snapshot HPP/margin saat posting harus tersimpan bersama sale line, karena HPP bergerak.
- Investigasi harus dapat melihat apakah kerugian berasal dari diskon, override harga, promo, atau kesalahan HPP.
- Audit perubahan HPP/master item harus dapat dikorelasikan dengan transaksi anomali.

**Residual risk.** HPP moving-average yang salah dapat membuat alert false-positive/negative. Risiko residual sedang sampai kontrol integritas HPP/koreksi nilai matang.

### AC-04 — Refund/retur fiktif

**Prekondisi.** Aktor dapat membuat retur/refund tanpa barang benar-benar kembali, tanpa referensi transaksi asal, atau dengan harga/qty tidak sesuai. Settlement dapat berupa tunai, deposit, atau potong piutang sehingga uang/klaim keluar meski barang fiktif.

**Aktor.** Kasir untuk retur tunai kecil; admin untuk retur besar/mode bebas; pelanggan atau orang luar sebagai penerima uang/barang.

**Dampak.** Uang tunai keluar, deposit/piutang dimanipulasi, stok tercatat naik padahal fisik tidak ada, dan histori pelanggan dipalsukan. Ini salah satu jalur fraud paling kuat karena menyentuh kas dan stok sekaligus.

**Evidence Ketoko.** Retur standar memiliki referensi transaksi asal dan jangkar qty terjual, tetapi mode flex menghilangkan jangkar tersebut serta membuat harga/potongan editable. Edit/hapus retur tersedia dari list tanpa approval yang terlihat. Settlement dapat melalui deposit, tunai/DP, atau potong piutang. Tidak terbukti static bahwa qty retur dibatasi ≤ qty asal.

**Kontrol pencegahan.**

- Default retur harus memilih dokumen penjualan asal dan qty tidak boleh melebihi qty yang masih dapat diretur.
- Retur tanpa referensi adalah exception berpermission tinggi/approval, dengan alasan wajib.
- Settlement tunai, deposit, dan potong piutang dimodelkan eksplisit; reversal stok tidak otomatis dianggap refund uang.
- Retur posted tidak dihapus; koreksi memakai reversal.
- Bila batch/expiry relevan, retur harus memilih batch yang valid.

**Kontrol deteksi.**

- Alert retur tanpa referensi, retur melebihi pola normal, retur tunai berturut-turut, atau retur setelah shift sepi.
- Laporan retur per kasir/pelanggan/item dan rasio retur terhadap penjualan.
- Rekonsiliasi stok fisik vs stok retur masuk; alert item yang sering diretur tetapi tidak pernah terlihat fisik.

**Kontrol investigasi.**

- Link wajib: retur → sale asal → payment allocation → reversal inventory → settlement uang/piutang/deposit.
- Audit aktor, approver, alasan, qty, harga, batch, device/lokasi, dan waktu.
- Bukti fisik/attachment opsional untuk retur bernilai besar atau tanpa referensi.

**Residual risk.** Retur sah memang sering tidak membawa struk; terlalu ketat dapat mengganggu layanan. Risiko residual sedang; dikendalikan dengan threshold dan approval, bukan larangan total.

### AC-05 — Piutang fiktif

**Prekondisi.** Aktor dapat membuat sale kredit atau saldo awal piutang untuk pelanggan fiktif/kolusi, atau mengubah parameter pelanggan agar limit tidak menghalangi. Piutang fiktif dapat dipakai menyembunyikan uang tunai yang sebenarnya sudah diambil atau mengeluarkan stok tanpa niat penagihan nyata.

**Aktor.** Kasir bila boleh jual kredit; admin yang menguasai master pelanggan/limit/saldo awal; pelanggan luar sebagai kolaborator.

**Dampak.** Stok keluar tanpa prospek pembayaran, laporan piutang mengembung, uang tunai dapat disamarkan sebagai “belum dibayar”, dan write-off masa depan menjadi jalur penghapusan beban.

**Evidence Ketoko.** Kredit di kasir adalah kanal pembayaran dan bisa partial. Master pelanggan memiliki limit hari, jumlah, nominal, dan jatuh tempo default. Saldo awal piutang dapat diinput/import. Pembayaran piutang menarik dokumen beredar, yang merupakan kontrol anti-fiktif dari sisi pembayaran.

**Kontrol pencegahan.**

- Sale kredit wajib pelanggan terverifikasi; walk-in/customer umum tidak bisa kredit.
- Limit tiga dimensi per pelanggan tetap configurable: umur, jumlah dokumen, nominal; pelanggaran memakai mode blokir/warning/approval.
- Perubahan limit/jatuh tempo pelanggan teraudit dan bila berdampak besar memerlukan approval.
- Saldo awal piutang adalah batch migrasi berizin tinggi dengan bukti sumber, bukan input bebas harian.
- Piutang lahir hanya dari sale posted, reversal/penyesuaian terdokumentasi, atau saldo awal teraudit.

**Kontrol deteksi.**

- Aging piutang dan mutasi per pelanggan/sales/wilayah/lokasi.
- Alert piutang baru untuk pelanggan baru, limit berubah tepat sebelum transaksi, atau pelanggan yang tidak pernah membayar.
- Laporan piutang tanpa aktivitas pembayaran atau dengan alamat/telepon duplikat antar pelanggan.

**Kontrol investigasi.**

- Piutang harus drill-down ke dokumen sumber, actor pembuat, approver limit bila ada, dan histori perubahan master pelanggan.
- Audit saldo awal harus menyimpan batch id, file/import reference, nilai per dokumen, dan actor.
- Write-off/potongan harus terpisah dari pembayaran normal.

**Residual risk.** Owner sendiri dapat menyetujui pelanggan berisiko sebagai keputusan bisnis. Risiko residual sedang; sistem tidak menghilangkan risiko kredit, hanya membuatnya sadar dan terdokumentasi.

### AC-06 — Pembayaran piutang fiktif atau double allocation

**Prekondisi.** Aktor dapat menginput pembayaran piutang tanpa uang benar-benar diterima, mengalokasikan satu pembayaran ke beberapa dokumen secara keliru/curang, memberi potongan pelunasan berlebihan, atau menandai lunas manual.

**Aktor.** Kasir penerima pembayaran; admin back-office; pelanggan yang ingin statusnya dibersihkan.

**Dampak.** Piutang hilang tanpa uang masuk; kas/bank tidak cocok dengan pembukuan; pelanggan kolusi terbebas dari tagihan; uang pembayaran pelanggan lain dapat dipakai menutupi piutang pihak ketiga.

**Evidence Ketoko.** Pembayaran piutang menarik dokumen beredar, mendukung cicilan partial dan multi-dokumen, serta memiliki potongan per dokumen. Checkbox `Lunas` enabled manual dan menjadi celah kontrol yang eksplisit disebut evidence. Tombol hapus ada meskipun collapsed di form.

**Kontrol pencegahan.**

- Dokumen piutang tidak boleh diketik manual; harus diambil dari open receivable.
- Total alokasi tidak boleh melebihi pembayaran; satu dokumen tidak boleh dialokasikan melebihi sisa; concurrency/idempotency mencegah double allocation.
- Potongan pelunasan/write-off adalah jenis alokasi terpisah dengan permission/threshold/approval.
- Status lunas selalu dihitung dari alokasi dan reversal; tidak ada checkbox manual bebas.
- Pembayaran posted tidak diedit/dihapus; koreksi dengan reversal yang memilih kanal uang secara eksplisit.

**Kontrol deteksi.**

- Rekonsiliasi pembayaran piutang per kas/bank/kanal terhadap kas masuk dan settlement.
- Alert potongan tinggi, pembayaran pas jam tutup, reversal pembayaran, atau pelanggan yang lunas tanpa cash movement.
- Laporan double allocation/over-allocation yang seharusnya nol; bila muncul berarti integritas rusak dan harus critical alert.

**Kontrol investigasi.**

- Link pembayaran → dokumen piutang → sale asal → kas/bank settlement → reversal bila ada.
- Audit perubahan alokasi, actor, alasan, nominal potongan, dan approver.
- Riwayat status lunas dihitung ulang dan dapat dibandingkan dengan status yang tampil kepada pelanggan.

**Residual risk.** Bila bukti bank tidak diverifikasi, pembayaran non-tunai fiktif tetap bisa tercatat. Risiko residual sedang sampai attachment/rekonsiliasi settlement matang.

### AC-07 — Membuka laci manual tanpa transaksi sah

**Prekondisi.** Laci kasir dapat dibuka manual melalui printer/perangkat atau tombol aplikasi. Kasir dapat mengambil uang tanpa transaksi penjualan/refund yang sah.

**Aktor.** Kasir; orang lain yang mendapat akses ke perangkat kasir saat kasir lengah; admin/teknisi yang menguji device.

**Dampak.** Kehilangan tunai langsung dan investigasi sulit karena tidak ada dokumen bisnis. Bila event tidak dicatat, selisih kas terlihat seperti kesalahan hitung.

**Evidence Ketoko.** Permission behavior memiliki `mOpenCDManual`, bukti bahwa buka laci manual adalah capability sensitif yang memang dipisahkan. Spec KasirSendiri juga memodelkan sesi laci dan kasir bernama.

**Kontrol pencegahan.**

- Permission `cashdrawer.open_manual` terpisah dan default mati untuk kasir biasa.
- Buka manual wajib alasan cepat dari daftar kategori + catatan opsional.
- Event dikaitkan ke sesi aktif, kasir, device, lokasi, dan waktu; bila tidak ada sesi aktif, event tetap dicatat sebagai security event.
- Untuk perangkat yang tidak memberi feedback hardware, UI mencatat intent/perintah buka laci dengan honest limitation.

**Kontrol deteksi.**

- Alert frekuensi buka manual per kasir/device, buka tanpa transaksi berdekatan, dan buka di luar jam normal.
- Rekonsiliasi event buka manual terhadap selisih kas sesi.

**Kontrol investigasi.**

- Timeline sesi menunjukkan sale, refund, kas masuk/keluar, ambil kas, dan buka manual dalam satu urutan waktu.
- Audit mencatat actor login, bukan hanya nama device.

**Residual risk.** Aplikasi tidak dapat membuktikan laci fisik benar-benar terbuka bila hardware tidak melaporkan status. Risiko residual sedang; kontrol terbaik adalah pola event + rekonsiliasi selisih.

### AC-08 — Selisih kasir disembunyikan

**Prekondisi.** Sistem tidak meminta hitung fisik, aktor dapat menghapus sesi/transaksi, mencatat kas masuk/keluar fiktif, mengubah identitas device, atau mengatur angka agar selisih tampak kecil.

**Aktor.** Kasir sebagai pelaku utama; admin yang membantu menutupi; teknisi bila mengubah data langsung.

**Dampak.** Kecurangan kecil berulang tidak pernah menjadi investigasi; owner kehilangan kepercayaan pada laporan kas; fraud refund/buka laci menjadi sulit dipisahkan dari kesalahan hitung.

**Evidence Ketoko.** Ketoko memiliki siklus kas laci dengan modal awal, masuk/keluar, saldo akhir, user, shift, dan komputer. Tetapi tidak terlihat input hitung fisik/blind count; saldo akhir tampak murni saldo sistem. Sesi dapat dihapus dari list tanpa bukti static adanya kunci, dan `CompName` editable. Spec KasirSendiri secara eksplisit memilih hitung fisik dan selisih sebagai diferensiasi.

**Kontrol pencegahan.**

- Tutup sesi wajib input counted cash; sistem menghitung expected cash dan difference.
- Sesi dan transaksi kas tidak dapat dihapus; koreksi dengan reversal/adjustment berjejak.
- Identitas device berasal dari registrasi device/system, bukan input manual.
- Kas masuk/keluar/ambil kas yang memengaruhi laci harus masuk expected cash dan berkategori.
- Selisih di atas threshold dapat memerlukan catatan/approval penutup kedua.

**Kontrol deteksi.**

- Alert selisih absolut/persen di atas ambang, selisih berulang kecil, dan pola selisih selalu negatif/positif per kasir.
- Laporan selisih per kasir/lokasi/device/shift dan korelasi dengan refund, buka manual, atau kas keluar.
- Alert sesi terlalu panjang/tidak ditutup atau penutupan massal oleh admin.

**Kontrol investigasi.**

- Laporan detail sesi: modal awal, allocation tunai, kembalian, kas manual, penarikan, expected, counted, difference, actor pembuka/penutup.
- Drill-down ke seluruh transaksi dan audit event dalam rentang sesi.
- Snapshot closure immutable sehingga angka tidak berubah setelah investigasi dimulai.

**Residual risk.** Hitung fisik dapat dimanipulasi bila kasir menghitung sendiri tanpa pengawasan. Risiko residual sedang; blind count/second count dan CCTV/prosedur toko adalah kontrol non-aplikasi pelengkap.
