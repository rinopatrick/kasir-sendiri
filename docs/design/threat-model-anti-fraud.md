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

### AC-09 — Mengedit atau menghapus transaksi posted

**Prekondisi.** Aktor memiliki akses edit/hapus pada transaksi penjualan, retur, pembayaran, kas, transfer, opname, atau dokumen lain yang sudah posted. Bila enforcement hanya di client, aktor bahkan tidak perlu diberi permission resmi.

**Aktor.** Admin paling mungkin; kasir bila permission salah; teknisi/developer bila melalui database atau endpoint tidak terlindungi.

**Dampak.** Semua kontrol deteksi runtuh karena fakta histori berubah. Sale dapat dihilangkan setelah uang diambil, retur fiktif dapat dihapus setelah investigasi dimulai, dan laporan tidak lagi merepresentasikan kejadian nyata.

**Evidence Ketoko.** List retur menampilkan Edit/Hapus; kas masuk/keluar memiliki `Hapus` aktif bahkan di form entry; sesi laci juga memiliki aksi hapus. Audit permukaan hanya `User1`/`User2`, tanpa alasan edit atau nilai sebelum. Permission model memiliki `medit`/`mdel`, tetapi ada 20 route sensitif di luar coverage matriks dan enforcement server masih pertanyaan terbuka.

**Kontrol pencegahan.**

- Dokumen posted immutable secara default; tidak ada delete fisik untuk transaksi bisnis.
- Permission “hapus” dipetakan menjadi void/reversal, dengan reason wajib.
- Edit hanya boleh untuk draft/pending; setelah posting koreksi harus reversal atau adjustment terpisah.
- Semua endpoint/command diuji memiliki permission key dan server-side enforcement.
- Operasi void/refund di atas threshold memerlukan approval.

**Kontrol deteksi.**

- Alert frekuensi void/reversal per actor dan per dokumen.
- Gap detection pada nomor dokumen dan ledger sequence.
- Laporan dokumen posted yang direversal dalam waktu singkat setelah posting atau setelah tutup sesi.

**Kontrol investigasi.**

- Reversal harus menaut dokumen asal, nilai asal, nilai pembalik, actor, alasan, approver, dan waktu.
- Audit registry membedakan edit draft, posting, void, reversal, dan adjustment.
- Investigasi dapat membandingkan laporan sebelum/sesudah reversal tanpa kehilangan fakta asal.

**Residual risk.** Direct database manipulation oleh teknisi tetap mungkin pada deployment lokal bila akses OS tidak dikendalikan. Risiko residual sedang; integritas aplikasi harus dilengkapi kontrol backup, hash/sequence audit, dan prosedur support.

### AC-10 — Koreksi stok atau nilai persediaan fiktif

**Prekondisi.** Aktor dapat menginput opname, mengimpor hitung fisik massal, menjalankan perbaikan saldo/alokasi, atau mengoreksi nilai persediaan tanpa review. Jalur ini dapat dipakai menyesuaikan sistem agar cocok dengan stok yang sudah dicuri.

**Aktor.** Admin gudang/toko; kasir bila permission salah; teknisi; kesalahan operasional juga sangat mungkin karena import massal dan tombol batch.

**Dampak.** Stok fisik hilang tetapi sistem cocok; shrinkage tidak pernah terlihat; HPP/nilai persediaan termanipulasi; laporan mutasi dan laba rugi salah.

**Evidence Ketoko.** Opname Ketoko adalah posting cepat per item atau import Excel, bukan sesi berlapis dengan count sheet/approval. Tidak ada field kategori alasan; list tidak menampilkan user. Hapus record opname tersedia tanpa edit. Perbaikan saldo/alokasi adalah operasi batch satu-klik tanpa preview yang terlihat. Perbaikan nilai secara eksplisit membuat record penyesuaian dan jurnal, dengan peringatan inline bahwa fitur berbahaya jika dipakai sembarangan.

**Kontrol pencegahan.**

- Adjustment stok/nilai wajib kategori alasan: rusak, hilang, expired, koreksi admin, selisih opname, selisih transfer, atau lainnya dengan catatan.
- Opname idealnya berbentuk sesi: daftar item/count sheet, input fisik, variance review, posting final; minimal V1 tetap mencatat actor dan alasan per adjustment.
- Import massal harus memiliki batch id, preview baris valid/invalid, ringkasan dampak qty/nilai, dan konfirmasi final.
- Operasi batch maintenance tidak boleh satu-klik tanpa preview; harus ada laporan rencana perubahan dan output hasil.
- Threshold qty/nilai; adjustment besar memerlukan approval.

**Kontrol deteksi.**

- Alert adjustment di luar sesi opname, adjustment item fast-moving, adjustment berulang untuk item sama, atau adjustment tepat menutup selisih kas/stok.
- Laporan shrinkage per alasan, lokasi, actor, item, dan nilai HPP.
- Rekonsiliasi transfer/retur/sale terhadap adjustment berurutan dalam waktu dekat.

**Kontrol investigasi.**

- Movement ledger menampilkan qty sebelum/sesudah, nilai sebelum/sesudah, actor, reason, dokumen sumber, batch/gudang.
- Import batch dapat dibuka ulang sebagai objek investigasi, bukan hanya hasil akhir.
- Audit harus membedakan opname fisik, koreksi manual, import, dan maintenance batch.

**Residual risk.** Owner/admin tetap memerlukan jalur koreksi sah; kontrol tidak dapat membuktikan kebenaran fisik. Risiko residual sedang; kunci utamanya adalah alasan, preview, approval, dan pola.

### AC-11 — Transfer stok fiktif

**Prekondisi.** Sistem memiliki transfer antar lokasi/gudang. Aktor dapat membuat transfer keluar yang tidak pernah diterima, transfer masuk fiktif, memanipulasi qty/item, atau memakai transfer sebagai penampung stok hilang.

**Aktor.** Admin gudang, kasir lintas lokasi bila diberi akses, kurir/pihak operasional luar sebagai kolaborator fisik.

**Dampak.** Stok berpindah di atas kertas tetapi hilang secara fisik; selisih tersebar antar lokasi sehingga sulit diatribusikan; lokasi tujuan dapat menerima stok fiktif untuk menutupi kekurangan.

**Evidence Ketoko.** Dokumen sumber wajib tidak memuat teardown khusus transfer stok, tetapi spec payment menyebut transfer instan slice sebelumnya dan kebutuhan Kartu Stok tetap hijau. Evidence retur/opname menunjukkan pola umum bahwa jejak user/alasan tidak selalu kuat. Karena itu kontrol transfer dirancang dari prinsip ledger investigasi, bukan dari copy implementasi.

**Kontrol pencegahan.**

- Transfer harus memiliki status jelas: draft, dikirim, diterima, selisih, direversal/void.
- Lokasi asal dan tujuan wajib; user dibatasi scope lokasi/gudang sesuai permission.
- Penerimaan tidak otomatis diasumsikan sama dengan pengiriman; qty diterima diinput dan selisih menjadi objek terpisah.
- Transfer posted tidak dihapus; koreksi dengan reversal.
- Transfer bernilai/qty besar atau antar lokasi tertentu dapat memerlukan approval.

**Kontrol deteksi.**

- Alert transfer dikirim lama tidak diterima, selisih transfer berulang, atau transfer pulang-pergi tanpa kebutuhan bisnis.
- Laporan per item/gudang: transfer keluar tanpa penerimaan, transfer masuk tanpa pengiriman, dan aging in-transit.
- Korelasi adjustment stok setelah transfer untuk mendeteksi penutupan selisih.

**Kontrol investigasi.**

- Satu dokumen transfer menaut movement keluar, movement in-transit, movement masuk, selisih, actor pengirim/penerima, dan alasan.
- Kartu stok per lokasi harus dapat menjelaskan transfer sebagai penyebab perubahan saldo.
- Bila batch/expiry relevan, batch ikut dilacak dalam transfer.

**Residual risk.** Aplikasi tidak dapat membuktikan kurir fisik mengirim barang; bukti serah terima/CCTV tetap kontrol operasional. Risiko residual sedang.

### AC-12 — Backup/restore untuk menghapus jejak

**Prekondisi.** Aktor dapat membuat backup, membawa file backup keluar, merestore backup lama, atau memakai clear database. Setelah restore, transaksi dan audit yang terjadi setelah backup bisa hilang dari sistem operasional.

**Aktor.** Admin dengan hak teknis; teknisi/developer; outsider yang mendapat akses device/file; owner yang tidak sadar dampaknya juga dapat melakukan kesalahan destruktif.

**Dampak.** Kehilangan seluruh audit/transaksi, manipulasi histori, kebocoran data pelanggan/HPP melalui backup, atau pemulihan ke keadaan sebelum fraud terlihat.

**Evidence Ketoko.** Permission inventory memiliki `mBackup`, `mRestore`, dan bahkan `mClearDB`; route `/restorebackup`, `/listbackup`, dan `/pengaturandb` termasuk route sensitif yang berada di luar matriks permission. Ada flag `USR_APP_RESTOREDB`, tetapi coverage tetap menjadi pelajaran utama.

**Kontrol pencegahan.**

- Backup, restore, export database, import massal, dan clear/reset data adalah permission level tertinggi; tidak ada route di luar registry.
- Restore wajib konfirmasi berlapis, menampilkan umur backup dan dampak, serta reason wajib.
- Restore mencatat pre-restore marker dan post-restore marker; idealnya sistem membuat backup pre-restore otomatis.
- Backup harus dilindungi akses file/credential; jika enkripsi dipilih, key management menjadi decision point owner.
- Tidak ada fitur “clear database” untuk produksi kecuali mode setup/maintenance yang diawasi owner.

**Kontrol deteksi.**

- Alert setiap backup/export/restore dan perubahan konfigurasi database.
- Laporan continuity: sequence audit/ledger sebelum dan sesudah restore.
- Alert backup yang dibuat tepat sebelum fraud window lalu restore setelahnya.

**Kontrol investigasi.**

- Audit operasional minimal harus survive di luar database utama atau dalam backup pre-restore.
- Registry backup menyimpan id, waktu, actor, lokasi penyimpanan logical, ukuran/hash bila tersedia.
- Setelah restore, sistem menampilkan banner/marker permanen bahwa continuity histori terputus.

**Residual risk.** Siapa pun dengan akses OS penuh dapat menyalin atau mengganti file SQLite di luar aplikasi. Risiko residual tinggi untuk aktor teknis tanpa kontrol perangkat; aplikasi harus jujur bahwa boundary OS tidak dapat diselesaikan hanya di POS.

### AC-13 — Perubahan permission oleh admin untuk membuka fraud

**Prekondisi.** Admin dapat mengubah kelompok akses, menambah user, memberi hak edit/hapus/diskon/retur/koreksi, atau mengubah scope lokasi/gudang. Perubahan dapat dilakukan sementara untuk melakukan fraud lalu dikembalikan.

**Aktor.** Admin toko; owner yang salah konfigurasi; teknisi support; outsider yang mengambil alih akun admin.

**Dampak.** Semua kontrol prevention dapat dimatikan secara sah di permukaan. Fraud kemudian tampak dilakukan user biasa padahal permission telah dimanipulasi.

**Evidence Ketoko.** Permission Ketoko berbasis kelompok akses dan matriks modul × verb, plus flag per-user. Ini model yang kuat, tetapi tidak terlihat jejak permission-change audit; cakupan logaktivitas masih pertanyaan terbuka. Ada juga typo permission key di produksi, menunjukkan perlunya registry validation.

**Kontrol pencegahan.**

- Permission change adalah audit event wajib dengan old→new; tidak ada mode silent.
- Perubahan permission sensitif memerlukan approval owner atau setidaknya aktor berbeda dari penerima hak.
- Default kelompok baru tanpa delete/void, tanpa capability fraud-sensitive, dan tanpa akses audit admin penuh.
- Permission registry divalidasi: tidak ada typo, key yatim, route tanpa key, atau duplikat.
- Sesi aktif harus terevaluasi ulang sesuai policy saat permission dicabut; jangan bergantung pada login ulang yang tidak jelas.

**Kontrol deteksi.**

- Alert hak sensitif diberikan/dicabut dalam jendela pendek, terutama di luar jam kerja.
- Laporan user berhak tinggi: siapa bisa void/refund/koreksi/backup/permission.
- Diff permission harian per kelompok/user/lokasi.

**Kontrol investigasi.**

- Timeline permission harus dapat dikorelasikan dengan transaksi fraud: hak diberikan kapan, fraud terjadi kapan, hak dicabut kapan.
- Audit menyimpan actor pengubah, target, key, nilai lama/baru, alasan, dan approver.
- Owner dapat melihat effective access seorang user pada waktu tertentu, bukan hanya konfigurasi sekarang.

**Residual risk.** Owner yang memberi approval palsu tetap dapat membuka akses. Risiko residual sedang; kontrol terbaik adalah transparansi effective access dan review berkala.

### AC-14 — Audit log dihapus, dimatikan, atau dikunci dari owner

**Prekondisi.** Aktor memiliki hak administratif/audit/database. Ia dapat menghapus baris audit, mematikan logging, mengubah permission akses log, memakai clear database, atau merestore backup lama.

**Aktor.** Admin berhak tinggi, teknisi/developer, outsider dengan akses device/database; bukan kasir biasa bila permission benar.

**Dampak.** Investigasi berhenti, kontrol lain kehilangan nilai evidentiary, dan fraud sulit dibedakan dari kesalahan data. Ini adalah meta-attack terhadap seluruh threat model.

**Evidence Ketoko.** Ada key `mLogAktivitas`, artinya akses ke log audit sendiri dapat dikunci. Dokumen permission secara eksplisit memperingatkan bahwa admin tidak hati-hati dapat membuat sistem tanpa satu pun user operasional yang bisa audit. `mClearDB` juga ada sebagai permission key.

**Kontrol pencegahan.**

- Audit append-only secara desain; tidak ada UI delete/edit audit.
- Minimal satu akun owner/break-glass selalu bisa membaca audit dan tidak dapat dikunci oleh admin biasa.
- Permission `audit.manage` terpisah dari `audit.read`; mengubah konfigurasi audit sendiri diaudit.
- Audit event sensitif ditulis atomically dengan aksi bisnis; bila audit gagal, aksi sensitif gagal.
- Sequence/hash chain atau mekanisme integritas ringan dapat menjadi opsi nanti, tetapi V1 minimal harus mencegah edit melalui aplikasi.

**Kontrol deteksi.**

- Gap pada sequence audit, periode tanpa audit padahal ada transaksi, atau jam audit tidak konsisten.
- Alert akses/ubah permission audit, clear data, restore, atau direct maintenance mode.
- Heartbeat audit internal untuk membuktikan sistem masih mencatat.

**Kontrol investigasi.**

- Owner dapat mengekspor audit dalam format read-only untuk investigasi.
- Audit akses audit sendiri: siapa membaca/mengekspor/mengubah konfigurasi log.
- Marker restore/backup dan gap sequence ditampilkan sebagai fakta, bukan disembunyikan.

**Residual risk.** Aktor dengan kontrol penuh atas device/DB dapat memanipulasi file lokal. Risiko residual tinggi tanpa kontrol device dan salinan audit eksternal. Remote visibility masa depan dapat menjadi jalur evidence duplication bila dirancang aman.

### AC-15 — Eksploitasi visibilitas HPP, harga beli, dan margin

**Prekondisi.** Kasir atau user yang tidak membutuhkan informasi margin dapat melihat HPP, harga beli, laporan laba, atau margin per item/transaksi. Informasi itu dipakai untuk menentukan diskon maksimal yang masih aman, berkolusi, atau menyembunyikan fraud di dalam margin.

**Aktor.** Kasir, admin gudang, outsider yang melihat layar/backup, atau mantan pegawai yang masih memiliki akses.

**Dampak.** Fraud menjadi lebih presisi dan sulit terdeteksi; informasi komersial bocor ke kompetitor/supplier/pelanggan; insider dapat menjual tepat di atas HPP atau tepat di bawah threshold monitoring.

**Evidence Ketoko.** Permission behavior memiliki banyak kunci visibilitas informasi: `mTampilHP`, `mTampilHPMstDta`, `mTampilHPDataSheet`, `mTampilHPItemMasuk`, `mHppDasar`, visibilitas harga jual, stok, grafik, dan laporan laba. Ini membuktikan kontrol informasi adalah bagian inti anti-fraud, bukan sekadar UI preference.

**Kontrol pencegahan.**

- Visibilitas HPP/margin/harga beli dipisah per konteks: master item, kasir, pencarian item, laporan, pembelian, dashboard.
- Kasir default tidak melihat HPP/margin; cukup melihat harga jual dan stok yang diperlukan.
- Laporan laba detail dan buku besar dibatasi owner/admin keuangan.
- Export data mengikuti permission visibilitas; jangan sampai user tanpa akses layar dapat mengekspor data yang sama.
- Pesan validasi tidak membocorkan HPP exact kepada user yang tidak berhak.

**Kontrol deteksi.**

- Alert user tanpa kebutuhan mencoba membuka laporan sensitif atau melakukan export.
- Audit akses report sensitif, bukan hanya perubahan data.
- Pola diskon tepat di bawah threshold atau tepat di atas HPP dapat menandakan kebocoran informasi.

**Kontrol investigasi.**

- Audit permission visibility change dan report access.
- Investigasi fraud diskon harus memeriksa apakah pelaku memiliki akses HPP/margin pada saat itu.
- Diff effective visibility per user/kelompok dari waktu ke waktu.

**Residual risk.** Informasi dapat bocor lewat layar yang terlihat publik, struk, export, atau komunikasi manusia. Risiko residual sedang; minimasi akses mengurangi skala tetapi tidak menghapus kebocoran sosial.

### AC-16 — Kas keluar, kas masuk, atau transfer kas fiktif

**Prekondisi.** Aktor dapat membuat dokumen kas manual atau transfer antar akun tanpa bukti/approval. Jalur ini dapat dipakai mengeluarkan uang, memindahkan saldo antar akun untuk menutupi selisih, atau membuat penerimaan fiktif.

**Aktor.** Admin/kasir yang memiliki akses kas manual; owner yang melakukan kesalahan input; teknisi bila akses langsung.

**Dampak.** Uang tunai/bank keluar tanpa dasar bisnis; selisih laci disamarkan; saldo akun kas/bank tidak cocok dengan bukti eksternal.

**Evidence Ketoko.** Kas masuk/keluar menggunakan satu akun kas/bank header dan banyak akun lawan; transfer kas adalah dokumen kelas-satu. Tombol hapus aktif di kas masuk/keluar, dan list kas tidak menampilkan user buat/edit. Ini membuat permukaan audit lebih tipis daripada retur.

**Kontrol pencegahan.**

- Kas masuk/keluar manual wajib kategori lawan yang valid, reason, dan attachment opsional/wajib berdasarkan threshold.
- Transfer kas memakai dokumen khusus dengan akun asal/tujuan berbeda dan validasi server.
- Posted tidak dihapus; reversal berjejak.
- Operasi di atas threshold atau tanpa bukti memerlukan approval.

**Kontrol deteksi.**

- Rekonsiliasi saldo sistem per akun terhadap hitung kas/settlement bank.
- Alert kas keluar manual berulang kecil, transfer bolak-balik, atau dokumen kas tepat sebelum tutup sesi.
- Laporan user/akun lawan/kategori paling sering dipakai.

**Kontrol investigasi.**

- Audit user, device, lokasi, reason, akun, attachment, reversal, dan approver.
- Link kas manual ke sesi laci bila `affects_cash_drawer`.
- Drill-down agregat akun ke dokumen sumber.

**Residual risk.** Tidak semua pengeluaran kecil punya bukti kuat; kebijakan terlalu ketat membebani operasional. Risiko residual sedang.

### AC-17 — Manipulasi pembayaran non-tunai tanpa integrasi

**Prekondisi.** QRIS/transfer/debit dicatat manual tanpa callback gateway. Kasir dapat mengklaim pembayaran QRIS padahal pelanggan tidak membayar, memakai QRIS pribadi, salah memilih settlement bank, atau menggunakan bukti pembayaran lama.

**Aktor.** Kasir; pelanggan yang berkolusi/berbohong; admin yang merekonsiliasi.

**Dampak.** Sale tampak lunas non-tunai tetapi uang tidak masuk rekening toko; settlement bank salah; rekonsiliasi pemilik menjadi manual dan lemah; tunai yang seharusnya ada dapat disembunyikan dengan mengubah kanal.

**Evidence Ketoko.** Keputusan owner menegaskan QRIS tetap pencatatan murni tanpa gateway; fitur payment gateway Ketoko tidak ditiru. Spec payment menyebut praktik nyata kasir memfoto bukti QRIS dan mengirim ke grup WhatsApp sebagai monitoring remote, tetapi attachment sengaja ditunda ke slice berikutnya.

**Kontrol pencegahan.**

- Payment allocation immutable per kanal; non-tunai wajib settlement bank/e-money.
- Attachment generik menjadi prioritas tepat setelah slice payment: bukti QRIS/transfer/nota dapat ditautkan.
- Perubahan kanal setelah posting tidak diizinkan; koreksi melalui reversal dengan reason.
- Nomor referensi/bukti dapat diminta sesuai konfigurasi kanal/nominal.

**Kontrol deteksi.**

- Rekonsiliasi harian total QRIS/transfer per settlement vs mutasi bank/e-money.
- Alert transaksi non-tunai tanpa attachment setelah fitur attachment aktif, nominal tidak wajar, atau kanal berubah melalui reversal.
- Laporan kanal per kasir untuk melihat bias tidak normal antara tunai/non-tunai.

**Kontrol investigasi.**

- Link sale → allocation → settlement account → attachment → reversal/refund.
- Audit actor yang menginput kanal/nominal/referensi dan actor yang memeriksa rekonsiliasi.
- Status rekonsiliasi eksplisit: belum dicek, cocok, selisih, tidak ditemukan.

**Residual risk.** Tanpa integrasi bank, sistem tidak dapat membuktikan kebenaran pembayaran secara real-time. Risiko residual sedang-tinggi sampai attachment dan rekonsiliasi settlement rutin berjalan.

## 7. Matriks kontrol V1 vs iterasi berikutnya

Prinsip staging: **jangan menunggu semua kontrol sempurna**, tetapi jangan memakai produk di toko nyata tanpa control plane minimum. Minimum bukan berarti semua modul selesai; minimum berarti setiap modul yang diaktifkan tidak dapat dipakai untuk menghapus jejak atau memanipulasi uang/stok tanpa terlihat.

### 7.1 Definisi tahap

- **V1-minimum**: wajib ada sebelum KasirSendiri dipakai operasional toko nyata untuk modul terkait.
- **V1.5 / berikutnya**: kontrol tinggi nilai yang dapat menyusul setelah workflow dasar stabil.
- **Nanti / opsional**: penguatan evidentiary, otomatisasi, atau integrasi yang berguna tetapi tidak boleh menghambat fondasi.

### 7.2 Matriks kontrol

| Area kontrol | Abuse case utama | V1-minimum sebelum toko nyata | V1.5 / berikutnya | Nanti / opsional |
|---|---|---|---|---|
| Identitas user & sesi | Semua | User bernama; tidak ada akun kasir bersama; actor tercatat di sale/session/audit; role kasir/admin/owner | Device registration nyata; sesi login lebih ketat; review user berkala | MFA/Passkey untuk owner/remote; kebijakan lockout lanjutan |
| Permission registry & enforcement | AC-09, AC-13, AC-14 | Matriks modul × buka/baru/edit/void; capability sensitif; enforcement server/service; coverage 100% route/command; registry tervalidasi | Effective access viewer; permission diff report; approval untuk permission sensitif | Time-bound permission; temporary elevation; policy simulation |
| Threshold & approval | AC-01..AC-06, AC-10, AC-16 | Threshold untuk diskon/override/retur/koreksi/potongan piutang; reason wajib; approval sederhana untuk exception | Antrian approval persisted dengan status lengkap; notifikasi owner; escalation | SLA approval, delegasi approval, multi-level approval |
| Immutable posting & reversal | AC-04, AC-06, AC-09 | Sale/payment/movement/kas/piutang posted immutable; koreksi dengan reversal/counter-entry; tidak ada delete fisik | Void/reversal report lintas modul; reversal reason taxonomy | Hash/sequence integrity chain; external evidence copy |
| Audit append-only | AC-09, AC-12..AC-14 | Audit actor/action/object/waktu/device/lokasi/old→new untuk aksi sensitif; tidak ada UI edit/delete audit; owner break-glass access | Audit search/export investigasi; integrity gap report | Hash chaining, tamper-evident replica, SIEM-like export |
| Sesi laci & rekonsiliasi kas | AC-07, AC-08, AC-16 | Modal awal; expected cash; counted cash wajib; difference tercatat; actor pembuka/penutup; buka manual audited; kas manual masuk sesi | Blind count/second count optional; cash variance digest; session timeline visual | Integrasi sensor/printer drawer feedback bila hardware mendukung |
| Pembayaran non-tunai | AC-17 | Allocation immutable; kanal dan settlement wajib; reversal tidak otomatis mengarang kanal; laporan per settlement | Attachment bukti generik; status rekonsiliasi bank/e-money; exception queue | Rekonsiliasi semi-otomatis dari mutasi bank yang diimpor manual |
| Harga, diskon, HPP/margin | AC-01..AC-03, AC-15 | Harga kasir default locked; diskon manual dibatasi; jual di bawah HPP default blokir/approval; HPP/margin hidden dari kasir | Margin exception report; promo engine teraudit; price change preview | Price approval workflow penuh; simulation dampak margin |
| Retur/refund | AC-04, AC-09 | Retur default terikat sale asal; qty tidak melebihi sisa; settlement eksplisit; retur posted reversal-only; exception approval | Attachment/bukti retur; retur tanpa referensi dengan workflow khusus; pola retur per pelanggan | Integrasi serial/batch verification; customer return profile |
| Piutang/kredit | AC-05, AC-06 | Pelanggan wajib terdaftar/terverifikasi; piutang per dokumen; cicilan multi-dokumen; limit configurable; lunas dihitung; potongan/write-off berizin | Credit limit override approval; aging digest; double allocation invariant test/write audit | Scoring risiko pelanggan; integrasi reminder; dedup pelanggan |
| Opname, adjustment, transfer stok | AC-10, AC-11 | Adjustment berkategori alasan; actor/qty/nilai before-after; import batch preview; transfer status kirim/terima/selisih | Opname session/count sheet/variance review; transfer in-transit aging | Blind count multi-user; barcode/batch-guided count; variance analytics |
| Backup/restore/export | AC-12, AC-14 | Owner/admin tertinggi only; restore reason+warning+audit; pre-restore backup/marker; export permission aware | Backup registry/hash; restore continuity report; export audit per dataset | Encrypted backup dengan key escrow yang diputuskan owner; off-device audit copy |
| Alert & laporan investigasi | Semua | Minimal laporan deterministik: selisih kas, void/refund, diskon/override, koreksi stok, permission change, backup/restore, non-tunai belum rekonsiliasi | Daily owner digest; drill-down temuan → dokumen → actor → audit | Alert real-time remote; anomaly scoring; watchlist pelanggan/item/user |
| Remote visibility | AC-13..AC-15, outsider | Read-only owner visibility lebih aman sebagai awal; login audited; minimasi data; tidak ada operasi admin sensitif sebelum kontrol sesi kuat | MFA/Passkey; device/session list; revoke session; granular remote read scopes | Zero-trust tunnel/relay gratis yang dievaluasi eksplisit; audit replication |
| Teknisi/support | AC-09, AC-12, AC-14 | Tidak ada shared credential; perubahan data lewat aplikasi/endpoint teraudit; owner paham batas kontrol direct DB | Support mode time-bound dengan approval owner dan audit | Signed support actions, tamper-evident maintenance log, database access broker |

### 7.3 Minimum control plane yang direkomendasikan sebelum toko nyata

Minimum ini adalah gerbang go-live. Bila salah satu belum ada, modul terkait sebaiknya belum dipakai untuk uang/stok nyata.

1. **User bernama dan role-based access.** Tidak ada kasir berbagi akun; kasir/admin/owner memiliki permission berbeda.
2. **Server/service-side enforcement dengan coverage 100%.** Client menyembunyikan UI, tetapi service menolak aksi tidak sah. Tidak ada route/command sensitif di luar permission registry.
3. **Posted immutable + reversal-only correction.** Sale, payment allocation, movement stok, retur, pembayaran piutang, kas manual, dan opname/adjustment tidak bisa dihapus fisik setelah posted.
4. **Audit append-only untuk aksi sensitif.** Minimal mencatat actor, action, object, waktu, device/lokasi, nilai lama/baru, alasan, dan approver bila ada.
5. **Owner break-glass audit access.** Tidak ada konfigurasi yang membuat owner kehilangan akses membaca audit.
6. **Sesi laci dengan hitung fisik wajib.** Expected cash, counted cash, difference, actor pembuka/penutup, dan event buka manual tercatat.
7. **Kontrol harga/diskon/HPP.** Harga kasir default locked; diskon manual dibatasi; jual di bawah HPP default blokir/approval; HPP/margin tidak terlihat oleh kasir.
8. **Retur/refund terikat dokumen asal.** Qty tidak melebihi sisa yang dapat diretur; exception tanpa referensi memerlukan approval; settlement eksplisit.
9. **Koreksi stok/nilai berkategori alasan dan before-after.** Import massal dan operasi batch harus ada preview/batch audit.
10. **Piutang per dokumen dengan pembayaran teralokasi aman.** Tidak ada piutang/payment fiktif lewat input manual bebas; status lunas dihitung; potongan/write-off berizin.
11. **Backup/restore/export sebagai permission tertinggi.** Restore berwarning, reason, audit, dan pre-restore marker/backup.
12. **Laporan investigasi dasar.** Owner dapat melihat selisih kas, refund/void, diskon/override, koreksi stok, permission change, backup/restore, dan pembayaran non-tunai belum rekonsiliasi.

## 8. Decision points untuk owner

Setiap poin memerlukan keputusan eksplisit agar threat model tidak menjadi prinsip abstrak. Rekomendasi default dipilih untuk postur aman yang tetap realistis untuk toko kecil.

### D1. Seberapa ketat model permission awal?

**Pertanyaan:** Apakah KasirSendiri memakai boolean saja seperti Ketoko, atau boolean + threshold + approval?

**Rekomendasi default:** **boolean + threshold + approval sederhana**. Boolean tetap menjadi permukaan yang mudah dipahami; threshold hanya untuk aksi bernilai; approval bukan workflow engine besar, cukup antrian/persetujuan teraudit.

### D2. Apakah transaksi posted boleh dihapus?

**Pertanyaan:** Apakah tetap menyediakan “hapus” untuk transaksi posted demi familiarity?

**Rekomendasi default:** **Tidak ada delete fisik.** Label UI boleh memakai “batalkan/void”, tetapi secara data berarti reversal/counter-entry. Draft/pending boleh dihapus.

### D3. Default hak kasir untuk diskon manual?

**Pertanyaan:** Apakah kasir boleh memberi diskon manual tanpa approval?

**Rekomendasi default:** **Tidak boleh pada awal go-live**, atau maksimal persen kecil yang diputuskan owner. Diskon promo sah didefinisikan terpusat. Pengecualian memakai approval admin/owner.

### D4. Apakah kasir boleh mengubah harga jual?

**Pertanyaan:** Apakah harga di kasir terkunci atau dapat diubah?

**Rekomendasi default:** **Terkunci.** Override harga adalah hak khusus dengan threshold dan audit. Perubahan master harga tetap mungkin untuk admin/owner, tetapi old→new tercatat.

### D5. Kebijakan jual di bawah HPP/margin minimum?

**Pertanyaan:** Blokir total, warning, atau boleh dengan permission?

**Rekomendasi default:** **Blokir untuk kasir; admin/owner dapat approve exception.** Jangan hanya warning karena warning cepat menjadi kebiasaan klik-lanjut.

### D6. Apakah kasir boleh melihat HPP/margin?

**Pertanyaan:** Apakah visibilitas HPP/margin dibuka untuk kasir agar memahami diskon?

**Rekomendasi default:** **Tidak.** Kasir cukup melihat harga jual, stok yang relevan, dan aturan diskon. HPP/margin hanya owner/admin keuangan.

### D7. Bagaimana retur tanpa struk/transaksi asal ditangani?

**Pertanyaan:** Apakah retur tanpa referensi dilarang atau tetap dilayani?

**Rekomendasi default:** **Tetap dimungkinkan sebagai exception**, tetapi memerlukan permission/approval, alasan, dan batas nilai. Retur normal harus terikat dokumen asal dan qty sisa.

### D8. Apakah tutup sesi laci memakai blind count?

**Pertanyaan:** Apakah kasir melihat expected cash sebelum menginput hitung fisik?

**Rekomendasi default V1:** **Wajib input hitung fisik; expected boleh disembunyikan dari kasir bila secara UX memungkinkan, tetapi minimal selisih dicatat dan tidak dapat diubah setelah submit.** Blind count/second count dapat menjadi opsi iterasi berikutnya.

### D9. Siapa boleh buka laci manual?

**Pertanyaan:** Apakah kasir memerlukan buka manual untuk operasional printer/laci?

**Rekomendasi default:** **Default mati untuk kasir; admin/owner boleh dengan reason.** Semua event tetap audit dan masuk timeline sesi.

### D10. Bagaimana piutang dan limit kredit ditegakkan?

**Pertanyaan:** Saat limit pelanggan terlampaui, apakah sistem blokir, warning, atau approval?

**Rekomendasi default:** **Blokir untuk kasir; owner/admin dapat approve override dengan alasan.** Kredit hanya untuk pelanggan terdaftar/terverifikasi. Walk-in tidak boleh kredit.

### D11. Bagaimana potongan pelunasan/write-off piutang dikontrol?

**Pertanyaan:** Apakah potongan pembayaran piutang dianggap diskon biasa atau write-off?

**Rekomendasi default:** **Jenis alokasi terpisah.** Nilai kecil boleh oleh admin dalam threshold; di atas itu approval owner. Selalu ada alasan dan tidak boleh tercampur sebagai uang tunai masuk.

### D12. Apakah status lunas piutang boleh dioverride manual?

**Pertanyaan:** Apakah perlu checkbox lunas manual seperti Ketoko?

**Rekomendasi default:** **Tidak.** Status lunas dihitung dari alokasi dan reversal. Bila ada kasus hukum/operasional khusus, gunakan write-off/adjustment berdokumen, bukan checkbox bebas.

### D13. Bagaimana opname dan koreksi stok dimodelkan?

**Pertanyaan:** Apakah tetap cepat per item seperti Ketoko, atau sesi opname berlapis?

**Rekomendasi default:** **V1 adjustment harus ber-alasan dan ber-actor; target desain penuh adalah sesi opname dengan count sheet, variance review, lalu posting.** Bila sesi penuh terlalu besar untuk slice awal, jangan aktifkan import massal/batch repair sebelum preview dan audit batch ada.

### D14. Apakah operasi batch maintenance stok boleh ada?

**Pertanyaan:** Apakah fitur seperti perbaikan saldo/alokasi satu-klik tetap disediakan?

**Rekomendasi default:** **Tidak untuk user operasional.** Bila diperlukan, jadikan maintenance mode berpermission tinggi dengan preview, output perubahan, audit, dan idealnya approval owner.

### D15. Bagaimana backup/restore diproduksi?

**Pertanyaan:** Siapa boleh backup/export/restore, dan apakah restore boleh dilakukan tanpa jejak kontinuitas?

**Rekomendasi default:** **Owner-only atau owner-approved.** Restore wajib warning, reason, audit, pre-restore backup/marker. Export database/audit tidak boleh lebih luas daripada permission layar.

### D16. Bagaimana audit dilindungi?

**Pertanyaan:** Apakah cukup append-only di SQLite lokal, atau perlu hash chain/replika eksternal?

**Rekomendasi default:** **V1 append-only + owner break-glass + integrity gap detection.** Hash chain dan replika eksternal dinilai setelah remote visibility architecture diputuskan, karena keduanya bergantung pada boundary yang sama.

### D17. Bagaimana remote visibility dibuka tanpa memperluas risiko?

**Pertanyaan:** Apakah remote access awal hanya read-only atau langsung admin penuh?

**Rekomendasi default:** **Read-only owner visibility dulu.** Jangan buka operasi permission/backup/restore/koreksi melalui remote access sebelum session/device control dan approval kuat. MFA/passkey menjadi prioritas begitu remote access nyata.

### D18. Bagaimana bukti QRIS/transfer ditangani?

**Pertanyaan:** Apakah attachment bukti wajib untuk semua non-tunai atau hanya di atas nominal tertentu?

**Rekomendasi default:** **Attachment generik menjadi slice tepat setelah payment.** Untuk operasional nyata, wajibkan attachment untuk non-tunai di atas threshold; idealnya semua bila UX cukup cepat. Jangan memakai payment gateway berbayar hanya untuk masalah ini.

### D19. Bagaimana approval dieksekusi di toko kecil?

**Pertanyaan:** Approval harus asynchronous queue, PIN supervisor di tempat, atau keduanya?

**Rekomendasi default:** **Keduanya dengan model data yang sama.** Supervisor dapat approve langsung di device kasir dengan kredensial/PIN, dan owner dapat approve asynchronous dari daftar approval. Yang penting keputusan tercatat sebagai objek approval, bukan sekadar “admin mengetik password”.

### D20. Seberapa ketat alert awal?

**Pertanyaan:** Apakah owner ingin alert real-time untuk setiap anomali atau digest harian?

**Rekomendasi default:** **Digest harian + critical alert segera.** Critical meliputi restore/backup, permission change sensitif, selisih kas besar, double allocation/invariant breach, dan audit gap. Sisanya masuk digest agar owner tidak lelah alert.

### D21. Bagaimana perlakuan teknisi/support?

**Pertanyaan:** Apakah teknisi boleh mengakses database/perangkat untuk support?

**Rekomendasi default:** **Tidak ada shared credential dan tidak ada perubahan data bisnis langsung di database sebagai praktik normal.** Support sensitif harus time-bound, disetujui owner, dan teraudit. Untuk akses OS/database langsung, toko perlu prosedur operasional di luar aplikasi.

### D22. Apakah akun owner boleh melakukan semua hal?

**Pertanyaan:** Apakah owner superuser mutlak atau tetap dibatasi demi keselamatan operasional?

**Rekomendasi default:** **Owner boleh melihat dan menyetujui semua, tetapi tindakan destruktif tetap melalui konfirmasi, reason, dan audit.** “Bisa melakukan” tidak berarti “tanpa jejak”. Break-glass untuk pemulihan harus ada, bukan jalur kerja harian.

## 9. Rekomendasi arsitektur data investigasi

Agar kontrol di atas benar-benar dapat dipakai, model data perlu menyediakan hubungan berikut secara eksplisit:

1. `actor/user` terpisah dari nama tampilan; actor tidak pernah null untuk event bisnis.
2. `location` dan `device` sebagai master/registry, bukan string bebas.
3. `business document` immutable dengan status draft/posted/voided/reversed.
4. `ledger entry` untuk inventory movement, payment allocation, cash movement, receivable allocation, dan adjustment.
5. `approval` sebagai objek: requester, approver, action type, subject, threshold evaluation, reason, decision, expiry.
6. `audit event` append-only dengan reference ke document/approval/session/device/location.
7. `cash drawer session` dan seluruh cash movement terkait.
8. `attachment` generik yang dapat menaut ke sale, payment allocation, retur, kas manual, opname, transfer, dan backup/restore bila relevan.
9. `reconciliation status` untuk non-tunai dan kas/bank.
10. `import/maintenance batch` sebagai first-class object agar perubahan massal dapat diaudit sebagai satu batch maupun per baris.

Tanpa hubungan ini, kontrol detection dan investigation hanya akan menjadi daftar laporan terpisah yang sulit dipertanggungjawabkan.

## 10. Prinsip implementasi bertahap yang aman

1. **Aktifkan modul hanya bersama kontrol minimalnya.** Jangan mengaktifkan retur sebelum retur anchor/reversal/audit ada; jangan mengaktifkan kredit sebelum limit/allocations/write-off terkontrol.
2. **Uji invariant, bukan hanya happy path.** Contoh invariant: total allocation tidak melebihi pembayaran, payment tidak double allocated, qty retur tidak melebihi sisa, expected cash benar, posted tidak berubah, audit ada untuk aksi sensitif.
3. **Fraud control harus tetap cepat di kasir.** Bila kontrol membuat antrean lambat, kasir akan mencari jalan pintas. Approval harus ringan, keyboard-first, dan jelas.
4. **Laporan owner harus drill-down.** Angka agregat tanpa dokumen sumber tidak cukup untuk investigasi.
5. **Konfigurasi generik, default aman.** Toko lain dapat mengatur threshold/approval sesuai risikonya, tetapi default produk tidak boleh longgar hanya karena toko pertama mempercayai semua pegawai.
6. **Jangan meniru celah Ketoko yang sudah terbukti.** Route tanpa permission, enforcement client-side, sesi laci tanpa hitung fisik, opname tanpa alasan, batch repair tanpa preview, dan akses audit yang bisa hilang adalah anti-pattern yang harus dicegah sejak data model.

## 11. Kesimpulan

Threat terbesar KasirSendiri bukan serangan teknis canggih, melainkan **penyalahgunaan fitur sah oleh insider** yang kemudian ditutupi dengan edit/hapus, restore, koreksi stok, atau hilangnya akses audit. Evidence Ketoko menunjukkan banyak capability kontrol sebenarnya sudah dikenali oleh POS tradisional, tetapi sering berhenti sebagai permission boolean, coverage tidak penuh, enforcement tidak jelas, dan audit permukaan terlalu tipis.

Arah desain yang direkomendasikan:

- pertahankan kesederhanaan matriks permission yang dipahami pemilik toko;
- tambahkan threshold dan approval hanya pada aksi fraud-critical;
- jadikan immutable ledger dan append-only audit fondasi semua modul uang/stok/piutang;
- pisahkan visibilitas informasi dari hak aksi, terutama HPP/margin;
- jadikan sesi laci dan rekonsiliasi non-tunai sebagai kontrol operasional harian;
- perlakukan permission change, backup/restore, export, dan audit sebagai serangan meta terhadap seluruh sistem;
- bangun laporan investigasi yang bisa drill-down ke dokumen, actor, approval, dan audit.

Dengan minimum control plane pada bagian 7.3, KasirSendiri sudah jauh lebih aman daripada parity POS biasa tanpa harus menunggu semua fitur lanjutan. Tanpa minimum itu, produk berisiko hanya mengulang masalah yang membuat owner membutuhkan sistem baru: transaksi ada, tetapi kebenaran ekonominya tidak dapat dipertahankan saat terjadi perselisihan.
