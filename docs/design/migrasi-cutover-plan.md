# Rencana Migrasi dan Cutover Ketoko → KasirSendiri

- **Status:** draft runbook operasional untuk keputusan owner
- **Tanggal:** 2026-12-02
- **Sifat dokumen:** rencana migrasi/cutover, bukan implementasi dan bukan spesifikasi tool migrasi

**Sumber evidence utama:**

- `docs/discovery/behavior/migrasi-ekspor-data.md`
- `docs/discovery/behavior/daftar-item.md`
- `docs/discovery/behavior/daftar-pembelian.md`
- `docs/discovery/behavior/piutang-pelanggan-kredit.md`
- `docs/discovery/behavior/stok-opname-koreksi-stok.md`
- `docs/specs/2026-12-02-kasir-pembayaran-sesi-laci.md`
- `docs/decisions/0008-produk-pos-ritel-generik.md`
- `docs/decisions/0009-payment-ppob-remote-visibility.md`

---

## 0. Ringkasan eksekutif

Migrasi dari Ketoko ke KasirSendiri harus diperlakukan sebagai **proyek operasional toko**, bukan sekadar impor file. Ketoko menyediakan banyak template import tetapi hampir tidak menyediakan ekspor data umum; ekspor terstruktur native yang terbukti hanya e-Faktur pajak. Karena itu strategi yang realistis adalah:

1. keluarkan master data dan saldo berjalan melalui ekspor grid desktop/laporan,
2. rapikan ke format import KasirSendiri,
3. validasi berlapis melalui dry-run,
4. jalankan shadow pilot tanpa mengganggu operasional,
5. bekukan input Ketoko pada window pendek,
6. posting saldo pembuka ke KasirSendiri,
7. mulai operasional di KasirSendiri setelah owner menandatangani rekonsiliasi.

**Keputusan paling penting sebelum cutover:** histori transaksi detail kemungkinan tidak dapat dimigrasi massal secara bersih. Owner harus memilih secara eksplisit antara menerima kehilangan histori detail dengan arsip read-only, melakukan ekstraksi semi-manual terbatas, atau meminta ekspor langsung ke vendor.

**Prasyarat produk:** KasirSendiri belum boleh dipakai cutover penuh sebelum modul yang menjadi dependency data tersedia dan lulus uji. Evidence spec pembayaran menunjukkan kredit/piutang/pelanggan sengaja ditunda dari slice payment awal. Jadi cutover penuh minimal menunggu kemampuan master pelanggan, piutang per dokumen, stok pembuka, pembelian/hutang pembuka, dan pelaporan rekonsiliasi.

## 1. Prinsip cutover

1. **Tidak ada big bang tanpa dry-run.** Import final hanya boleh dilakukan setelah minimal dua dry-run berhasil dan satu shadow pilot selesai.
2. **Satu tanggal acuan.** Semua saldo pembuka memakai cut-off yang sama: akhir hari H-1 setelah toko tutup, kecuali owner memutuskan lain.
3. **Ketoko tetap sumber kebenaran sampai freeze.** KasirSendiri tidak menjadi sumber kebenaran sebelum owner sign-off.
4. **Tidak ada double counting.** Histori transaksi lama tidak boleh ikut membentuk ulang saldo pembuka. Saldo pembuka adalah posisi awal; histori hanya referensi/audit.
5. **Piutang dan hutang harus per dokumen sumber.** Jangan migrasikan hanya saldo total per pelanggan/supplier. Template Ketoko sendiri memakai nomor transaksi, tanggal, tanggal jatuh tempo, sisa, dan tipe.
6. **Stok pembuka adalah hasil hitung fisik terkontrol.** Angka sistem Ketoko menjadi pembanding, bukan satu-satunya kebenaran, karena opname Ketoko tidak memiliki kategori alasan dan jejak audit yang kuat.
7. **Operasional toko lebih penting daripada migrasi sempurna.** Data yang tidak layak dimigrasi tidak boleh menahan go-live selama ada arsip read-only dan keputusan owner.
8. **Semua gap harus terlihat.** Field yang hilang, baris yang ditolak, nilai yang dibulatkan, dan data yang dibiarkan manual harus masuk daftar exception yang disetujui owner.

## 2. Peran dan environment

| Peran | Tanggung jawab |
|---|---|
| Owner | decision maker, sign-off akhir, penentu toleransi selisih |
| Operator migrasi | mengekstrak, membersihkan, mengimpor, membuat bukti rekonsiliasi |
| Kasir/penanggung jawab toko | uji skenario operasional selama shadow pilot |
| Penanggung jawab gudang | hitung fisik dan verifikasi stok pembuka |
| Admin keuangan | rekonsiliasi piutang, hutang, deposit, kas/bank |

Environment minimal:

1. **Ketoko produksi** — sumber data, tetap berjalan sampai freeze.
2. **KasirSendiri staging/lokal uji** — untuk dry-run; boleh dihapus/di-reset.
3. **KasirSendiri pilot** — environment mendekati produksi untuk shadow pilot; data tidak dianggap final.
4. **KasirSendiri produksi** — hanya menerima import final setelah freeze.

Artefak wajib yang disimpan per tahap: file ekspor asli, file hasil bersih, log import/penolakan, ringkasan rekonsiliasi, daftar exception, screenshot/printout sampel, dan formulir sign-off owner.

## 3. Inventaris data yang harus pindah

### 3.1 Data wajib untuk go-live

| Kelompok | Isi | Prioritas | Alasan |
|---|---|---:|---|
| Master lokasi/gudang | kode, nama, cabang/gudang aktif | wajib | semua stok dan transaksi bergantung pada lokasi |
| Master satuan, jenis, merek, rak | referensi klasifikasi item | wajib | item tidak valid tanpa referensi ini |
| Master item | kode, barcode, nama, tipe item, satuan, status jual, HPP/harga pokok, harga jual, stok minimum, supplier utama, pajak | wajib | inti kasir dan persediaan |
| Multi-satuan/barcode | hingga 4 satuan berjenjang per item bila dipakai, konversi, barcode/SKU per satuan | wajib bila dipakai | kesalahan konversi langsung merusak stok dan harga |
| Harga level/grup pelanggan | hingga 6 level harga per satuan bila dipakai | wajib bila dipakai | harga pelanggan kredit/ritel/grosir tidak boleh berubah diam-diam |
| Qty-break pricing | hingga 4 tingkat jumlah per satuan/varian bila dipakai | wajib bila dipakai | memengaruhi harga kasir |
| Varian | ukuran + warna, barcode/SKU/harga per kombinasi bila dipakai | wajib bila dipakai | stok dan penjualan harus per kombinasi |
| Master pelanggan | identitas, grup, kontak, wilayah/sales bila dipakai, parameter kredit, data pajak | wajib | piutang pembuka tidak boleh mengambang |
| Master supplier | identitas, kontak, pajak, bank/rekening bila ada | wajib | hutang pembuka dan pembelian berikutnya |
| Master sales | kode/nama sales dan skema komisi bila dipakai | kondisional | dibutuhkan untuk pelanggan/piutang per sales |
| Master bank/e-money | settlement QRIS/transfer/debit | wajib | pembayaran KasirSendiri multi-kanal memerlukannya |
| Stok pembuka | qty per item/gudang/satuan/varian + harga perolehan/HPP | wajib | posisi persediaan awal |
| Piutang pembuka | per pelanggan, per faktur/dokumen, tanggal, jatuh tempo, sisa | wajib bila ada kredit | kelanjutan penagihan |
| Hutang pembuka | per supplier, per faktur/dokumen, tanggal, jatuh tempo, sisa | wajib bila ada hutang | kelanjutan pembayaran supplier |
| Deposit pembuka | deposit pelanggan dan supplier yang masih beredar | wajib bila ada | deposit adalah uang muka yang bisa dipakai transaksi |
| Saldo kas/bank pembuka | modal awal kasir dan saldo settlement | wajib operasional | dibutuhkan untuk rekonsiliasi sesi laci hari pertama |

### 3.2 Data penting tetapi opsional/terpisah

| Kelompok | Isi | Rekomendasi |
|---|---|---|
| Histori penjualan | invoice detail, item, qty, harga, diskon, pajak, kanal pembayaran | jangan blocking go-live; arsip minimal, migrasi hanya bila ada jalur bersih |
| Histori pembelian | invoice supplier detail, qty, harga, batch/expired bila ada | jangan blocking; arsip laporan atau migrasi ringkas bila layak |
| Histori pembayaran piutang/hutang | cicilan per dokumen | opsional; yang wajib adalah sisa per dokumen |
| Kartu stok/movement historis | semua mutasi stok | tidak dimigrasikan sebagai ledger live kecuali ada tool dan validasi khusus |
| Serial number | serial aktif/terjual/tersedia | migrasikan hanya serial tersedia/beredar bila modul serial sudah siap |
| Poin pelanggan | saldo poin berjalan | migrasikan sebagai saldo pembuka bila fitur poin dipakai |
| Akuntansi/COA/jurnal | COA, saldo awal perkiraan, jurnal historis | diputuskan terpisah; POS go-live tidak boleh menunggu akuntansi penuh |
| Item rakitan | komponen barang, tenaga kerja, overhead | wajib hanya jika toko aktif memakai rakitan; bila tidak, dokumentasikan excluded |
| Gambar/share item | maksimal 5 gambar per item, metadata share | tidak blocking; migrasi manual/bertahap bila dibutuhkan |

### 3.3 Data yang tidak ikut sebagai transaksi operasional

- Template/design laporan custom Ketoko.
- Konfigurasi internal/setting toko Ketoko.
- User dan permission Ketoko.
- Backup cloud Ketoko, karena restore-only dan tidak dapat diunduh sebagai format portabel.
- Histori yang tidak terverifikasi atau hanya tersedia sebagai PDF visual.

Data tersebut tetap dapat menjadi referensi, tetapi tidak boleh dianggap migrasi data live.

## 4. Jalur ekstraksi, format, kualitas, gap, dan remediasi per entitas

### 4.1 Matriks ringkas

| Entitas | Jalur ekstraksi Ketoko | Format sumber | Kualitas awal | Gap utama | Remediasi |
|---|---|---|---|---|---|
| Item dasar | ekspor grid desktop daftar item / laporan master item | Excel/CSV hasil grid | sedang | grid belum tentu memuat semua kolom template | lengkapi dari laporan master item full atau input manual exception |
| Multi-satuan | laporan master item full / layar detail satuan | Excel/PDF/visual | risiko | exact barcode-per-satuan dan konversi belum runtime-proof | sampel 20 item multi-satuan; verifikasi manual di UI sebelum massal |
| Harga level | laporan master item full | Excel/PDF/visual | risiko tinggi | 6 level harga belum tentu tampil lengkap di grid standar | bila tidak terekspor, ekstraksi per grup/level atau keputusan owner menyederhanakan level |
| Qty-break | laporan master item full / template lama bila ada | Excel/PDF/visual | risiko tinggi | struktur 4 tingkat × 4 satuan kompleks | prioritaskan item aktif; item lama yang tidak dipakai boleh disederhanakan |
| Varian | master item/laporan varian | Excel/visual | risiko | dimensi tetap ukuran+warna; kombinasi bisa meledak | ekspansi kombinasi aktif saja; nonaktifkan kombinasi kosong |
| Supplier | ekspor grid/laporan master supplier | Excel/CSV | cukup | field pajak/bank mungkin tidak tampil | lengkapi manual untuk supplier aktif |
| Pelanggan | ekspor grid/laporan master pelanggan | Excel/CSV | cukup | parameter kredit dan dokumen pajak mungkin tersebar | audit sampel; lengkapi pelanggan kredit aktif lebih dulu |
| Sales | ekspor grid/laporan master sales | Excel/CSV | cukup | skema komisi belum tentu relevan di V1 | migrasikan identitas; komisi keputusan owner |
| Stok pembuka | laporan stok per gudang + hitung fisik | Excel + count sheet | time-sensitive | stok sistem bisa berbeda dari fisik; batch tidak jelas | hitung fisik freeze; selisih didokumentasikan dan disetujui |
| HPP/harga perolehan | laporan stok/kartu stok/master item | Excel/PDF | parsial | moving average historis sulit direkonstruksi penuh | pakai HPP terakhir/AVG per cut-off sebagai opening valuation setelah owner setuju |
| Piutang pembuka | laporan buku piutang transaksi/umur piutang | Excel/PDF | baik untuk sisa berjalan | referensi faktur/tanggal/jatuh tempo harus lengkap | normalisasi ke format per dokumen; hubungi pelanggan untuk sengketa |
| Hutang pembuka | laporan buku hutang transaksi/umur hutang | Excel/PDF | baik | sama seperti piutang | normalisasi per dokumen; konfirmasi supplier untuk nilai besar |
| Deposit | laporan deposit pelanggan/supplier | Excel/PDF | parsial | saldo deposit bisa bercampur pelanggan/supplier | pisahkan jenis DBIN/DBOU atau saldo net per pihak sesuai desain KasirSendiri |
| Poin | laporan poin pelanggan | Excel/PDF | parsial | program loyalitas belum tentu dipakai di V1 | jangan blocking; bila dipakai, import saldo poin pembuka |
| Histori penjualan | e-Faktur CSV/XML + laporan penjualan detail | CSV/XML/PDF | buruk/parsial | hanya penjualan kena pajak; bukan ekspor umum | arsip read-only; ekstraksi manual terbatas; atau minta vendor export |
| Histori pembelian | laporan pembelian detail | PDF/visual | buruk | tidak ada ekspor massal terstruktur | arsip per periode/supplier; jangan blocking |
| Serial number | laporan serial/history serial | PDF/visual | risiko | status serial dan lokasi sulit diverifikasi | migrasikan hanya serial aktif yang masih di stok; sisanya arsip |
| Akuntansi | laporan neraca/perkiraan/buku besar | Excel/PDF | parsial | butuh keputusan COA dan tanggal pembuka | proyek terpisah setelah POS stabil |

### 4.2 Item dan struktur harga

**Ekstraksi yang disarankan:**

1. Ambil daftar item aktif dari desktop dengan filter `Semua`/tipe relevan dan status masih dijual.
2. Ambil laporan master item full bila tersedia; ini jalur terbaik untuk melihat harga level, qty-break, multi-satuan, dan SKU.
3. Ambil sampel item dari tiap tipe: barang, jasa, rakitan proses, rakitan non-proses, non-inventory, biaya, dan varian.
4. Untuk item jasa/non-inventory/biaya, pastikan flag tipe ikut, karena perilaku stok dan akun berbeda.
5. Untuk item pajak, pastikan jenis/sistem pajak, kode referensi barang/jasa, dan opsi barang/jasa tidak hilang.

**Gap yang harus ditambal:**

- kode item/barcode/SKU duplikat atau kosong;
- satuan dasar tidak konsisten;
- konversi satuan nol/negatif;
- harga jual kosong pada level yang sebenarnya dipakai;
- item discontinued tetapi masih punya stok/piutang terkait;
- item jasa ikut memiliki stok pembuka;
- varian tidak punya kombinasi ukuran+warna yang jelas;
- supplier utama hilang padahal dipakai reorder/pembelian.

**Remediasi:**

- Buat daftar exception per baris, jangan memperbaiki diam-diam di file final.
- Gunakan aturan default yang eksplisit: harga kosong boleh diisi hanya dari level lain jika owner menyetujui; jangan menebak HPP.
- Jasa/non-inventory/biaya tidak boleh menerima stok pembuka kecuali owner menyatakan mereka salah klasifikasi.
- Item yang sudah tidak dijual tetapi masih ada stok harus diputuskan: dijual habis, retur, write-off, atau tetap aktif sementara.

### 4.3 Pelanggan dan parameter kredit

Pelanggan kredit adalah data paling sensitif dalam migrasi master karena piutang harus terhubung ke dokumen sumber.

Field minimum yang harus dibawa:

- kode dan nama pelanggan;
- grup pelanggan/tipe potongan bila memengaruhi harga;
- kontak/alamat yang masih dipakai penagihan;
- default jatuh tempo;
- limit hari piutang, limit jumlah piutang, dan maksimum nominal kredit bila dipakai;
- data pajak untuk pelanggan yang membutuhkan faktur pajak.

Karena enforcement limit exact di Ketoko belum terbukti static, jangan menyalin makna limit secara membabi buta. Migrasi harus mencatat nilai asli dan memetakan enforcement KasirSendiri secara eksplisit: blokir, warning, atau override berpermission.

### 4.4 Supplier dan pembelian

Supplier diekstrak dari grid/laporan master supplier. Untuk supplier aktif, lengkapi kontak, data pajak, rekening, dan termin. Histori pembelian tidak harus ikut, tetapi informasi harga beli terakhir berguna untuk reorder. Bila laporan harga beli/historyHB bisa diekspor, simpan sebagai referensi; jangan jadikan syarat go-live.

### 4.5 Stok pembuka dan nilai persediaan

Stok pembuka bukan sekadar copy saldo sistem Ketoko. Jalur yang benar:

1. ambil laporan stok sistem per gudang pada cut-off;
2. siapkan count sheet fisik per gudang;
3. hitung fisik saat freeze;
4. bandingkan fisik vs sistem;
5. owner memutuskan angka final per exception;
6. import stok pembuka final ke KasirSendiri dengan qty dan nilai/harga perolehan.

Alasan: evidence opname Ketoko menunjukkan opname adalah posting cepat per item/import Excel tanpa count sheet berlapis, tanpa kategori alasan, tanpa jejak user di list, dan tanpa approval. Dengan kata lain, saldo sistem lama bisa menyimpan masalah akumulatif. Cutover adalah kesempatan terakhir untuk membersihkan stok secara terkontrol.

Nilai persediaan pembuka harus dihitung dengan satu metode yang disetujui owner. Rekomendasi default: gunakan HPP rata-rata/terakhir per item-gudang pada cut-off sebagai nilai pembuka, lalu dokumentasikan total nilai persediaan. Jangan mencoba merekonstruksi seluruh moving average historis kecuali histori movement lengkap tersedia dan tervalidasi.

### 4.6 Piutang pembuka

Template Ketoko untuk saldo awal piutang memakai struktur per dokumen: kode pelanggan, nomor transaksi penjualan, tanggal, tanggal jatuh tempo, sisa, dan tipe. KasirSendiri harus mengikuti pola yang sama secara konseptual.

Data minimum per baris:

- kode pelanggan;
- nomor dokumen/faktur asli;
- tanggal dokumen;
- tanggal jatuh tempo;
- nilai asli bila tersedia;
- sisa terutang pada cut-off;
- mata uang bila dipakai;
- sales/wilayah bila dipakai untuk monitoring.

Jangan membuat satu piutang agregat per pelanggan karena akan merusak umur piutang, cicilan multi-dokumen, dan investigasi sengketa.

### 4.7 Hutang pembuka

Hutang pembuka mengikuti pola yang sama dengan piutang, tetapi untuk supplier dan faktur pembelian. Data minimum: kode supplier, nomor faktur/transaksi, tanggal, jatuh tempo, sisa, dan tipe. Faktur yang sudah lunas tidak perlu dibawa sebagai saldo pembuka; arsipkan saja.

### 4.8 Deposit, poin, dan kas/bank

- Deposit pelanggan/supplier harus dimigrasikan sebagai saldo pembuka terpisah, bukan dicampur dengan piutang/hutang.
- Poin pelanggan hanya dimigrasikan jika fitur poin KasirSendiri siap dan program loyalitas memang dilanjutkan.
- Kas/bank pembuka diperlukan agar sesi laci pertama dan rekonsiliasi settlement QRIS/transfer tidak dimulai dari angka nol yang menyesatkan.

### 4.9 Histori transaksi

Evidence menunjukkan histori transaksi adalah area paling rentan hilang. Jalur yang tersedia:

1. e-Faktur CSV/XML — terstruktur tetapi hanya subset penjualan kena pajak dan berorientasi pajak;
2. laporan detail penjualan/pembelian — lengkap secara visual tetapi bukan ekspor data massal;
3. struk/nota PDF per dokumen — manual, tidak massal;
4. permintaan ekspor langsung ke vendor — di luar produk, belum terbukti dilayani.

Karena itu histori transaksi **opsional dan terpisah** dari cutover operasional. Jangan mengorbankan akurasi saldo pembuka hanya demi memasukkan histori yang tidak lengkap.

## 5. Urutan migrasi yang benar dan dependency

### 5.1 Prinsip dependency

Urutan migrasi ditentukan oleh referensi data, bukan oleh urutan layar di Ketoko. Master referensi harus ada sebelum data yang menunjuknya. Saldo pembuka hanya boleh masuk setelah master terkait valid. Histori transaksi tidak boleh diposting sebelum saldo pembuka stabil, dan idealnya tidak diposting sebagai transaksi operasional sama sekali.

### 5.2 Urutan wajib

| Urutan | Tahap | Isi | Dependency | Gate keluar |
|---:|---|---|---|---|
| 0 | Persiapan cutover | tanggal cut-off, daftar gudang, keputusan scope histori, toleransi selisih, template mapping | keputusan owner | daftar keputusan ditandatangani |
| 1 | Referensi struktural | lokasi/gudang, satuan, jenis, subjenis, merek, rak, pajak, akun, bank/e-money, kanal pembayaran, grup pelanggan | tidak bergantung master transaksi | count referensi cocok; tidak ada kode kosong/duplikat |
| 2 | User dan permission | akun user KasirSendiri, peran, hak approval | desain permission baru | uji login/permission per peran |
| 3 | Master pihak | supplier, pelanggan, sales | grup pelanggan, wilayah bila ada, referensi pajak | count cocok; pelanggan/supplier aktif lengkap |
| 4 | Master item dasar | item barang/jasa/rakitan/non-inventory/biaya/varian | satuan, jenis, merek, rak, pajak, supplier | count item cocok; tipe dan status jual benar |
| 5 | Detail item lanjutan | multi-satuan, barcode per satuan, SKU, konversi, harga level, qty-break, varian ukuran×warna, komposisi rakitan | item dasar | sampel harga/konversi benar; exception disetujui |
| 6 | Stok pembuka | qty fisik final per item-gudang-satuan/varian dan nilai pembuka | item, lokasi, satuan/varian; hitung fisik freeze | nilai/qty stok rekonsiliasi dan owner sign-off |
| 7 | Piutang pembuka | dokumen piutang beredar per pelanggan | pelanggan, tanggal cut-off | total per pelanggan dan total global cocok |
| 8 | Hutang pembuka | dokumen hutang beredar per supplier | supplier, tanggal cut-off | total per supplier dan total global cocok |
| 9 | Deposit dan poin pembuka | deposit pelanggan/supplier, saldo poin bila dilanjutkan | pelanggan/supplier, fitur terkait | saldo per pihak cocok |
| 10 | Kas/bank pembuka | modal laci awal, saldo bank settlement awal | master bank/kas, sesi laci | saldo kasir pertama siap |
| 11 | Histori transaksi opsional | arsip/read-only import histori bila diputuskan | master item/pihak; keputusan owner | tidak memengaruhi saldo pembuka; rekonsiliasi terpisah |
| 12 | Go-live operasional | transaksi baru di KasirSendiri | semua gate wajib hijau | smoke test hari-H berhasil |

### 5.3 Mengapa urutan ini tidak boleh dibalik

1. **Item tanpa satuan/pajak/klasifikasi akan menghasilkan data ambigu.** Referensi harus ada dulu.
2. **Stok tanpa item dan gudang tidak memiliki makna.** Stok pembuka juga memerlukan keputusan varian/satuan agar konversi tidak salah.
3. **Piutang/hutang tanpa master pelanggan/supplier tidak dapat ditagih/dibayar dengan benar.**
4. **Deposit dan poin bergantung pada pihak yang sama** tetapi tidak menentukan stok, sehingga masuk setelah piutang/hutang.
5. **Histori transaksi paling akhir** karena hanya bernilai referensi. Jika dimigrasikan terlalu awal, ada risiko transaksi historis ikut mengubah stok/piutang/hutang yang sudah ditetapkan sebagai saldo pembuka.
6. **Kas/bank pembuka dilakukan paling dekat dengan go-live** karena saldo laci dan settlement berubah setiap hari.

### 5.4 Circular dependency item-supplier

Master item dapat menunjuk supplier utama, sedangkan supplier mungkin ingin menampilkan daftar item terkait. Karena itu gunakan pendekatan dua-pass:

1. import supplier minimal terlebih dahulu;
2. import item dengan referensi supplier;
3. bila ada data supplier yang bergantung pada statistik/item, lengkapi setelah item valid.

### 5.5 Aturan saldo pembuka vs histori

Saldo pembuka adalah posisi pada cut-off. Histori transaksi adalah penjelasan masa lalu. Keduanya tidak boleh dihitung ganda.

Contoh: piutang pembuka Rp2.000.000 untuk faktur A sudah merupakan sisa pada cut-off. Jika invoice historis faktur A juga diposting sebagai penjualan live, sistem akan menganggap piutang baru muncul lagi. Karena itu histori hanya boleh masuk ke area arsip/read-only atau dimuat dengan flag non-posting.

## 6. Validasi dan rekonsiliasi

### 6.1 Level validasi

1. **Validasi file** — format, encoding, kolom wajib, tipe data, duplikat kode.
2. **Validasi referensial** — setiap item punya satuan/jenis valid; setiap piutang punya pelanggan; setiap stok punya item+gudang valid.
3. **Validasi bisnis** — tidak ada qty negatif tanpa alasan, konversi nol, harga kosong untuk item aktif, tanggal jatuh tempo sebelum tanggal dokumen tanpa penjelasan.
4. **Validasi finansial** — total piutang, hutang, deposit, nilai persediaan, kas/bank cocok dengan sumber atau exception.
5. **Validasi operasional** — kasir dapat menjual item dengan harga/satuan benar; pembayaran multi-kanal dan sesi laci berjalan; item jasa tidak memotong stok.
6. **Validasi sampel dokumen** — struk/faktur/pembelian/piutang tertentu dibandingkan satu per satu dengan sumber.

### 6.2 Rekonsiliasi minimum

| Area | Kontrol yang dibandingkan | Toleransi rekomendasi |
|---|---|---|
| Master item | count sumber aktif vs count KasirSendiri; count per tipe item | 0 selisih setelah exception disetujui |
| Multi-satuan | count satuan per item; sampel konversi | 0 selisih untuk item aktif yang dijual |
| Harga | sampel harga level/qty-break; checksum total harga bila memungkinkan | 0 selisih untuk sampel; semua exception terdokumentasi |
| Pelanggan | count master; count pelanggan kredit aktif | 0 selisih untuk pelanggan dengan piutang |
| Supplier | count master; count supplier dengan hutang | 0 selisih untuk supplier dengan hutang |
| Stok qty | total baris stok; qty per item-gudang-varian; total unit fisik | 0 selisih pada file final; selisih fisik vs sistem harus ada keputusan tertulis |
| Nilai persediaan | total nilai pembuka vs valuasi sumber/keputusan owner | idealnya 0; pembulatan maksimal Rp1 per baris dan total maksimal Rp1.000 atau 0,01% dari total, mana yang lebih kecil |
| Piutang | total sisa per pelanggan dan per dokumen | 0 selisih rupiah untuk dokumen beredar; perbedaan tanggal/jatuh tempo harus diperbaiki |
| Hutang | total sisa per supplier dan per dokumen | 0 selisih rupiah |
| Deposit | saldo per pelanggan/supplier | 0 selisih rupiah |
| Kas/bank | modal laci dan saldo settlement pembuka | 0 selisih rupiah |
| Histori opsional | count dan total per periode bila dimigrasi | hanya untuk rekonsiliasi arsip; tidak menjadi gate go-live bila owner memutuskan histori tidak blocking |

### 6.3 Sampel wajib

Minimal sampel berikut dibandingkan manual:

- 20 item aktif atau 1% item aktif, mana yang lebih besar;
- 10 item multi-satuan, jika ada;
- 10 item dengan harga level/qty-break, jika ada;
- 10 varian ukuran×warna, jika ada;
- 5 item jasa/non-inventory, jika ada;
- 10 pelanggan dengan piutang terbesar;
- 10 supplier dengan hutang terbesar;
- 5 faktur piutang lama/mendekati jatuh tempo;
- 5 faktur hutang lama/mendekati jatuh tempo;
- 10 struk penjualan acak dari minggu shadow pilot;
- 5 faktur pembelian acak, bila histori/referensi pembelian dipakai.

### 6.4 Bukti rekonsiliasi

Setiap tahap harus menghasilkan satu paket bukti bernama konsisten, misalnya `rekonsiliasi-<area>-<tanggal>.xlsx/pdf`, berisi:

1. count sumber;
2. count hasil import;
3. count ditolak;
4. count exception disetujui;
5. total qty/nilai/rupiah;
6. daftar 10 selisih terbesar;
7. nama pemeriksa;
8. keputusan owner.

Tanpa paket bukti ini, tahap dianggap belum selesai walaupun import teknis sukses.

### 6.5 Sign-off owner

Owner menandatangani tiga gerbang berbeda:

1. **Sign-off data master** — master item/pelanggan/supplier dan harga siap.
2. **Sign-off saldo pembuka** — stok, piutang, hutang, deposit, kas/bank benar per cut-off.
3. **Sign-off go-live** — pilot cukup stabil dan toko boleh berpindah.

Sign-off tidak berarti tidak ada exception; sign-off berarti owner memahami dan menyetujui daftar exception yang tersisa.

## 7. Dry-run import
 import

### 7.1 Jumlah dan environment

Minimal dua dry-run penuh di environment staging/lokal uji, ditambah dry-run ketiga bila ada kegagalan material atau perubahan mapping besar.

- **Dry-run 1 — discovery:** fokus menemukan masalah format, field hilang, duplikasi, dan volume exception. Boleh gagal; output utama adalah daftar perbaikan.
- **Dry-run 2 — rehearsal:** memakai data yang sudah dibersihkan dan prosedur final. Harus selesai end-to-end tanpa intervensi improvisasi.
- **Dry-run 3 — final rehearsal:** wajib jika dry-run 2 masih menghasilkan exception kritikal, jika file sumber berubah signifikan, atau jika durasi import belum memenuhi freeze window.

Dry-run tidak dilakukan di produksi. Data produksi KasirSendiri hanya menerima import final setelah freeze dan setelah backup/baseline awal dibuat.

### 7.2 Data yang dicek pada setiap dry-run

1. Semua count master dan count per tipe.
2. Semua row yang ditolak beserta alasan.
3. Duplikat kode item/barcode/SKU/pelanggan/supplier.
4. Item aktif tanpa harga jual atau satuan.
5. Item stok-tracked yang keliru menjadi non-tracked, dan sebaliknya.
6. Multi-satuan dengan konversi nol/negatif.
7. Pelanggan kredit tanpa default jatuh tempo atau tanpa mapping limit.
8. Piutang/hutang tanpa nomor dokumen/tanggal/jatuh tempo.
9. Stok pembuka untuk item tidak dikenal atau gudang tidak dikenal.
10. Total nilai persediaan, total piutang, total hutang, total deposit.
11. Sampel kasir: scan barcode, ubah satuan, harga level, split payment, kembalian, tutup sesi laci.
12. Sampel laporan: stok, piutang umur, hutang, nilai persediaan.

### 7.3 Kriteria lulus dry-run

Dry-run dianggap lulus hanya jika:

- 100% baris kritikal masuk atau memiliki exception yang disetujui owner;
- tidak ada row piutang/hutang beredar yang hilang tanpa penjelasan;
- tidak ada item aktif dengan barcode/satuan yang salah pada sampel;
- total finansial sesuai toleransi;
- durasi end-to-end masuk ke freeze window dengan cadangan minimal 30%;
- prosedur rollback/replay diuji, bukan hanya ditulis;
- daftar masalah dry-run sebelumnya sudah ditutup.

### 7.4 Aturan reset environment

Setiap dry-run harus dapat di-reset agar tidak ada residu import. Bila reset penuh belum tersedia di KasirSendiri, gunakan database/file environment baru per dry-run. Jangan mengandalkan penghapusan manual karena berisiko meninggalkan saldo ganda.

## 8. Shadow pilot / parallel run

### 8.1 Tujuan

Shadow pilot membuktikan bahwa KasirSendiri dapat meniru hasil operasional Ketoko tanpa membahayakan toko. Selama pilot, **Ketoko tetap system of record**. KasirSendiri tidak dipakai untuk keputusan stok, penagihan, atau kas harian sampai owner sign-off.

### 8.2 Model pilot yang direkomendasikan

Gunakan model **replay terkendali**, bukan double-entry di depan pelanggan:

1. Toko beroperasi normal di Ketoko.
2. Di akhir hari atau pada jam sepi, operator memasukkan ulang/replay transaksi terpilih ke KasirSendiri pilot.
3. Transaksi yang direplay minimal mencakup penjualan tunai, QRIS, transfer/debit, split payment, retur bila ada, pembelian/stok masuk bila modul siap, pembayaran piutang, dan koreksi stok.
4. Hasil harian dibandingkan: total penjualan, total per kanal pembayaran, kembalian, expected cash sesi, stok item sampel, piutang baru/cicilan.

Model ini lebih aman daripada meminta kasir melayani pelanggan dua kali di dua sistem secara real-time. Double-entry real-time hanya boleh dilakukan untuk satu kasir terlatih dan volume kecil bila owner ingin menguji UX langsung.

### 8.3 Durasi

Rekomendasi default: **3–5 hari kerja normal** plus satu hari ramai/peak bila memungkinkan. Durasi boleh lebih pendek hanya jika volume transaksi kecil dan semua skenario penting sudah tercakup.

### 8.4 Skenario yang wajib muncul selama pilot

- Penjualan tunai pas, kurang tidak boleh final, dan lebih/kembali.
- Split payment tunai + QRIS dan/atau transfer/debit.
- QRIS dicatat sebagai kanal terpisah dengan settlement bank.
- Buka/tutup sesi laci dengan hitung fisik dan selisih.
- Penjualan item multi-satuan dan barcode per satuan.
- Penjualan item dengan harga level/grup pelanggan bila dipakai.
- Penjualan item qty-break bila dipakai.
- Penjualan item jasa tanpa memotong stok.
- Penjualan kredit partial/full bila modul kredit sudah menjadi scope go-live.
- Pembayaran piutang partial untuk beberapa dokumen.
- Penerimaan pembelian yang menambah stok dan/atau hutang.
- Koreksi/opname kecil dengan alasan dan jejak audit.
- Retur/koreksi bila fitur sudah masuk scope operasional.

### 8.5 Perbandingan harian

Buat tabel harian sederhana:

| Kontrol | Ketoko | KasirSendiri | Selisih | Keputusan |
|---|---:|---:|---:|---|
| Total penjualan gross | | | | |
| Total diskon/potongan | | | | |
| Total pajak bila relevan | | | | |
| Total net sales | | | | |
| Tunai diterima | | | | |
| QRIS per settlement bank | | | | |
| Transfer/debit per bank | | | | |
| Kredit baru | | | | |
| Cicilan piutang | | | | |
| Expected cash laci | | | | |
| Counted cash laci | | | | |
| Qty keluar item sampel | | | | |
| Qty masuk pembelian | | | | |

### 8.6 Kriteria keberhasilan pilot

Pilot dianggap berhasil bila selama minimal dua hari berturut-turut:

- total penjualan dan pembayaran cocok dalam toleransi;
- expected cash KasirSendiri dapat dijelaskan sampai ke allocation payment;
- tidak ada sale ganda/hilang karena retry/idempotency;
- tidak ada item jasa yang memotong stok;
- tidak ada harga salah pada sampel barcode/satuan/level;
- laporan akhir hari dapat dipakai owner tanpa interpretasi manual berlebihan;
- tidak ada blocker UX yang membuat kasir tidak dapat menyelesaikan transaksi dalam waktu wajar.

### 8.7 Kondisi menghentikan pilot

Hentikan pilot dan perbaiki dulu bila terjadi salah satu:

- total pembayaran/penjualan berbeda material dan tidak bisa dijelaskan;
- stok bergerak salah arah atau item jasa memotong stok;
- kasir tidak dapat menyelesaikan split payment/kembalian dengan benar;
- piutang tidak terbentuk per dokumen sumber;
- sesi laci tidak dapat ditutup atau expected cash tidak masuk akal;
- data pilot corrupt/tidak dapat direplay ulang.

## 9. Freeze window cutover

### 9.1 Definisi freeze

Freeze adalah periode ketika input operasional di Ketoko dihentikan agar saldo akhir dapat diekstrak, dimigrasikan, dan direkonsiliasi tanpa berubah. Freeze bukan berarti toko tutup total; artinya sistem lama berhenti menjadi tempat input. Bila toko tetap melayani pelanggan selama masa transisi, transaksi dicatat manual sementara dan direplay ke KasirSendiri setelah sistem baru aktif.

### 9.2 H-14 sampai H-7 — penguncian persiapan

Selesaikan sebelum H-7:

- scope migrasi dan scope yang tidak dimigrasi disetujui owner;
- daftar modul KasirSendiri yang menjadi prasyarat go-live sudah hijau;
- dry-run 1 dan dry-run 2 selesai;
- shadow pilot selesai atau sedang dalam hari terakhir dengan hasil memenuhi kriteria;
- mapping user/permission KasirSendiri disetujui;
- daftar exception master data sudah bersih atau punya keputusan;
- tidak ada perubahan besar struktur harga/item yang direncanakan masuk saat minggu cutover.

Larangan mulai H-7:

- tidak membuat skema harga baru kecuali emergency;
- tidak mengubah struktur satuan/konversi item aktif;
- tidak membuat gudang/cabang baru;
- tidak menghapus/menggabung pelanggan atau supplier yang masih punya saldo;
- tidak melakukan perbaikan batch saldo/alokasi di Ketoko kecuali ada keputusan tertulis, karena efeknya tidak transparan.

### 9.3 H-7 — final rehearsal dan kesiapan orang

Checklist H-7:

1. Jalankan dry-run final di staging memakai data mendekati final.
2. Ukur durasi tiap tahap dan pastikan total masuk freeze window dengan cadangan minimal 30%.
3. Uji rollback rehearsal: bagaimana kembali ke Ketoko jika import final gagal.
4. Siapkan count sheet stok per gudang/rak.
5. Tetapkan PIC per area: item/harga, stok, piutang, hutang, kas/bank, kasir.
6. Latih kasir pada skenario utama KasirSendiri.
7. Umumkan ke staf: kapan input Ketoko berhenti, apa yang dilakukan saat sistem down, dan siapa yang berhak memutuskan abort.
8. Kunci daftar item/pelanggan/supplier yang boleh berubah setelah H-1.

### 9.4 H-2 — penyelesaian transaksi menggantung

- Kejar faktur pembelian yang sudah diterima tetapi belum diinput.
- Pastikan retur, cicilan piutang, pembayaran hutang, deposit, dan kas kecil sudah masuk Ketoko.
- Klarifikasi piutang/hutang yang disengketakan.
- Tandai dokumen yang tidak akan selesai sebelum cut-off; dokumen tersebut tetap menjadi saldo pembuka.
- Cetak/arsipkan laporan besar yang dibutuhkan sebagai referensi read-only.

### 9.5 H-1 — hari terakhir Ketoko

Pagi/siang:

1. Umumkan cut-off final ke semua kasir.
2. Input semua transaksi administratif yang tertunda.
3. Tutup pembelian/penerimaan barang yang sudah fisik masuk.
4. Pastikan semua pembayaran piutang/hutang yang sudah diterima/dibayar tercatat.
5. Tidak ada transaksi backdate setelah jam cut-off disepakati.

Setelah toko tutup:

1. Tutup sesi kasir/laci Ketoko seperti prosedur normal.
2. Bekukan input Ketoko. Setelah titik ini, tidak ada sale, pembelian, retur, pembayaran piutang/hutang, opname, atau master data baru di Ketoko.
3. Ambil ekspor/laporan final:
   - stok per gudang;
   - nilai persediaan/HPP per item-gudang;
   - piutang per transaksi dan aging;
   - hutang per transaksi dan aging;
   - deposit pelanggan/supplier;
   - penjualan hari itu dan total pembayaran per kanal;
   - master delta bila ada perubahan sejak snapshot terakhir.
4. Lakukan hitung fisik stok sesuai count sheet. Bila full count tidak selesai semalam, gunakan rencana bertahap yang sudah disetujui owner, tetapi area fast-moving/high-value wajib selesai.
5. Bandingkan fisik vs sistem dan buat daftar exception.
6. Owner memutuskan angka final stok pembuka.
7. Siapkan file final import KasirSendiri.

### 9.6 H-hari sebelum toko buka — final import dan go/no-go

1. Buat baseline/backup environment produksi KasirSendiri sebelum import final.
2. Import referensi/master final bila ada delta.
3. Import stok pembuka final.
4. Import piutang pembuka final.
5. Import hutang pembuka final.
6. Import deposit/poin/kas-bank pembuka.
7. Jalankan rekonsiliasi final dan bandingkan dengan bukti H-1.
8. Jalankan smoke test operasional tanpa pelanggan:
   - buka sesi laci dengan modal awal;
   - scan/jual sampel item multi-satuan;
   - split payment tunai+QRIS;
   - hitung kembalian;
   - batalkan/void hanya lewat jalur reversal yang benar bila diuji;
   - tutup sesi uji di environment/mode yang tidak mengotori data produksi, atau gunakan transaksi reversal resmi sesuai desain sistem;
   - cek laporan stok/piutang/hutang.
9. Bersihkan transaksi smoke test sesuai prosedur resmi agar tidak tercampur dengan transaksi nyata.
10. Owner memberi keputusan **go/no-go**.
11. Jika go: buka sesi laci pertama KasirSendiri dan mulai input transaksi baru hanya di KasirSendiri.

### 9.7 Kapan input berhenti di Ketoko dan mulai di KasirSendiri

- **Input Ketoko berhenti:** setelah toko tutup H-1 dan semua transaksi hari H-1 sudah diposting. Titik ini adalah cut-off.
- **Input KasirSendiri mulai:** setelah import final, rekonsiliasi, smoke test, dan sign-off owner selesai pada H-hari sebelum transaksi nyata pertama.
- **Jeda input:** bila ada jeda antara cut-off dan go-live, transaksi darurat dicatat manual di form cadangan, lalu direplay ke KasirSendiri setelah aktif. Tidak boleh diinput balik ke Ketoko karena akan merusak cut-off.

### 9.8 H+1 sampai H+7 — stabilisasi

1. Rekonsiliasi harian penjualan/payment channel/expected cash.
2. Pantau item fast-moving untuk stok dan harga.
3. Pantau piutang/hutang yang jatuh tempo.
4. Kunci Ketoko menjadi read-only/reference; jangan input transaksi baru.
5. Kumpulkan masalah UX kasir tanpa mengubah data secara manual.
6. Putuskan kapan masa rollback praktis berakhir dan cutover dinyatakan selesai.

## 10. Rollback plan

### 10.1 Prinsip rollback

Rollback bukan tombol teknis tunggal. Karena Ketoko dan KasirSendiri adalah dua sistem operasional, rollback adalah keputusan bisnis untuk mengembalikan system of record ke Ketoko dan membawa balik perubahan yang terlanjur terjadi di KasirSendiri. Semakin lama KasirSendiri dipakai live, semakin mahal rollback.

Karena itu ada tiga zona berbeda:

1. **Zona A — sebelum input Ketoko dibekukan:** abort murah; cukup batalkan migrasi.
2. **Zona B — setelah freeze tetapi sebelum transaksi nyata pertama di KasirSendiri:** abort masih relatif aman; Ketoko dibuka kembali, KasirSendiri produksi di-reset/diarsip.
3. **Zona C — setelah transaksi nyata di KasirSendiri:** rollback harus membawa balik transaksi baru ke Ketoko atau memutuskan cut-off baru. Ini berisiko dan harus menjadi keputusan owner.

### 10.2 Kondisi abort

Abort wajib dipertimbangkan bila terjadi salah satu:

- total piutang/hutang/stok/nilai persediaan final tidak cocok di luar toleransi dan penyebabnya belum ditemukan;
- baris kritikal hilang: pelanggan dengan piutang, supplier dengan hutang, item aktif dengan stok, atau dokumen beredar;
- kasir tidak dapat menyimpan penjualan dengan benar;
- split payment/kembalian/expected cash salah;
- item jasa atau non-inventory memotong stok;
- harga/satuan/barcode salah untuk item aktif material;
- piutang baru tidak terbentuk per dokumen sumber;
- data produksi corrupt, duplikat massal, atau tidak dapat diaudit;
- sistem tidak cukup stabil untuk melayani pelanggan pada jam operasional;
- printer/perangkat critical path tidak bekerja dan tidak ada prosedur manual cadangan.

### 10.3 Prosedur abort Zona A/B

1. Umumkan abort kepada PIC; hentikan semua import.
2. Bekukan sementara input di kedua sistem selama penilaian.
3. Simpan evidence: file import, log, database/backup KasirSendiri, rekonsiliasi terakhir.
4. Jika belum ada transaksi nyata di KasirSendiri, buka kembali Ketoko sebagai system of record.
5. Input transaksi manual darurat yang terjadi selama freeze ke Ketoko bila transaksi itu belum pernah masuk sistem mana pun.
6. Reset atau arsipkan environment produksi KasirSendiri agar tidak dipakai separuh jalan.
7. Catat root cause, perbaikan, dan tanggal percobaan ulang.

### 10.4 Prosedur abort Zona C — setelah transaksi nyata

1. Umumkan freeze input pada KasirSendiri dan jangan langsung membuka Ketoko sebelum delta terkendali.
2. Ekspor/catat semua transaksi yang terjadi di KasirSendiri sejak go-live:
   - penjualan per invoice beserta item/qty/harga/diskon/pajak;
   - payment allocation per kanal/bank;
   - kembalian dan sesi laci;
   - penjualan kredit baru dan cicilan piutang;
   - pembelian/penerimaan stok dan hutang baru;
   - pembayaran hutang;
   - retur/koreksi/opname;
   - perubahan master item/pelanggan/supplier/harga.
3. Tentukan metode carry-back:
   - **itemized re-entry** bila volume kecil dan akurasi lebih penting;
   - **ringkasan harian + lampiran detail** bila volume besar dan owner menerima detail tidak masuk Ketoko satu per satu;
   - **cut-off baru** bila Ketoko tidak realistis diperbaiki dan keputusan sebenarnya adalah melanjutkan KasirSendiri/fix-forward, bukan rollback.
4. Masukkan delta ke Ketoko sesuai metode yang dipilih.
5. Rekonsiliasi ulang stok, piutang, hutang, kas/bank di Ketoko.
6. Baru setelah rekonsiliasi cocok, Ketoko dibuka lagi untuk operasional.
7. KasirSendiri dibekukan/reset agar tidak ada dua system of record.

### 10.5 Data yang wajib dibawa balik ke Ketoko

| Data | Mengapa wajib |
|---|---|
| Penjualan dan item detail | memengaruhi stok, laporan penjualan, pajak, dan audit |
| Payment allocation per kanal | memengaruhi kas/bank/QRIS settlement |
| Sesi laci dan hitung fisik | memengaruhi kontrol kasir dan selisih kas |
| Piutang baru dan cicilan | memengaruhi penagihan pelanggan |
| Hutang baru dan pembayaran | memengaruhi kewajiban supplier |
| Pembelian/penerimaan barang | memengaruhi stok dan hutang |
| Retur/koreksi/opname | memengaruhi qty dan nilai persediaan |
| Master data baru/berubah | diperlukan agar transaksi balik valid |

### 10.6 Batas waktu rollback

Rekomendasi default:

- rollback Zona B boleh diputuskan kapan pun sebelum transaksi nyata pertama;
- rollback Zona C hanya realistis sampai **akhir hari pertama go-live** atau sampai volume transaksi masih dapat direplay itemized tanpa mengorbankan operasional;
- setelah itu, postur default adalah **fix-forward** di KasirSendiri, kecuali ada kegagalan catastrophic yang membuat sistem tidak dapat dipakai sama sekali.

Batas exact harus diputuskan owner sebelum freeze, bukan saat krisis.

## 11. Data yang tidak bisa atau belum layak dimigrasi

### 11.1 Tidak bisa dimigrasi lewat jalur produk Ketoko

| Data | Alasan | Perlakuan |
|---|---|---|
| Backup cloud Ketoko | restore-only ke sistem Ketoko; tidak ada unduhan portabel | tidak dipakai untuk migrasi; minta arsip laporan saja |
| Konfigurasi/setting toko | tidak ada ekspor terstruktur | dokumentasikan manual keputusan yang masih relevan; jangan menyalin config 1:1 |
| User dan permission | tidak ada ekspor; model permission KasirSendiri harus lebih jelas | petakan ulang user/peran secara manual |
| Template/design laporan custom | tidak ada jalur ekspor | desain ulang hanya bila masih dibutuhkan |
| Audit trail historis | bukan data yang tersedia sebagai ekspor terstruktur | mulai audit trail baru di KasirSendiri |
| Histori movement/kartu stok lengkap | laporan visual/semi-manual; rekonstruksi berisiko | arsip read-only; jangan diposting ulang sebagai ledger live |
| Histori pembayaran detail lintas dokumen | mungkin tersedia lewat laporan, tetapi massal tidak bersih | yang wajib adalah sisa per dokumen; histori jadi arsip |

### 11.2 Belum layak dimigrasi untuk go-live pertama

| Data | Mengapa belum layak | Rekomendasi |
|---|---|---|
| Histori penjualan detail seluruh periode | ekspor massal tidak tersedia; e-Faktur hanya subset pajak | arsip laporan/e-Faktur; migrasi opsional setelah POS stabil |
| Histori pembelian detail seluruh periode | hanya laporan visual | arsip per tahun/supplier; ambil harga beli terakhir bila perlu |
| Serial number historis | status serial sulit diverifikasi massal | migrasikan serial yang masih tersedia/beredar saja bila modul serial siap |
| Poin pelanggan | bergantung kelanjutan program loyalitas dan kesiapan fitur | jangan blocking; import saldo pembuka hanya setelah owner memutuskan program berlanjut |
| Gambar dan metadata share item | tidak memengaruhi kasir inti | migrasi bertahap untuk item aktif prioritas |
| Komposisi rakitan kompleks | perlu validasi labor/overhead dan efek stok | migrasikan hanya rakitan yang aktif dipakai; sisanya arsip |
| Akuntansi lengkap/COA/jurnal historis | proyek akuntansi terpisah dari POS cutover | mulai dengan saldo pembuka akuntansi pada tanggal terpisah bila diminta |

### 11.3 Keputusan manual yang pasti dibutuhkan

Keputusan berikut tidak bisa dijawab tool migrasi:

1. **Duplikat item/pelanggan/supplier** — mana yang bertahan, mana yang digabung, dan bagaimana referensi lama disimpan.
2. **Item discontinued tetapi masih ada stok** — jual habis, retur, write-off, atau aktifkan sementara.
3. **Pelanggan lama tanpa piutang** — ikut dimigrasi atau diarsipkan.
4. **Supplier lama tanpa hutang** — ikut dimigrasi atau diarsipkan.
5. **Harga level/qty-break yang tidak lengkap** — dilengkapi manual, disederhanakan, atau fitur dimatikan untuk item tertentu.
6. **Piutang sangat lama/bermasalah** — tetap dibuka, ditandai sengketa, atau write-off sebelum cutover.
7. **Hutang yang tidak lagi diakui supplier** — tetap dibuka atau diselesaikan/dikoreksi sebelum cutover.
8. **Selisih stok fisik vs sistem** — angka mana yang menjadi stok pembuka dan siapa menanggung selisih.
9. **HPP pembuka** — memakai HPP rata-rata/terakhir Ketoko atau nilai hasil penilaian ulang.
10. **Batch/expired/serial** — apakah fitur tersebut dipakai sejak hari pertama atau ditunda.
11. **Program poin** — dilanjutkan, dihentikan dengan penebusan terakhir, atau direset.
12. **Histori transaksi** — arsip read-only, ekstraksi manual terbatas, atau permintaan vendor export.
13. **Akuntansi** — apakah go-live POS boleh mendahului migrasi akuntansi lengkap.
14. **Retensi Ketoko** — berapa lama instalasi/akses lama disimpan untuk referensi read-only dan siapa yang masih boleh membukanya.

### 11.4 Verifikasi terbuka sebelum freeze

Evidence static menyisakan pertanyaan yang harus dijawab sebelum final runbook dianggap executable:

1. Apakah `menulapmasteritemfull` benar-benar memuat seluruh harga level, qty-break, dan SKU?
2. Apakah ekspor grid desktop tersedia konsisten di semua layar list yang dibutuhkan?
3. Bagaimana schema exact sampel CSV/XML e-Faktur dari installasi toko ini?
4. Apakah `datasheet` dapat menjadi jalur ekspor/impor item format penuh?
5. Apakah vendor bersedia menyediakan ekspor data manual bila diminta?
6. Apakah barcode melekat pada item atau pada tiap satuan dalam data aktual toko?
7. Bagaimana perlakuan batch/expired/serial pada data stok aktual?

Setiap jawaban harus dicatat dengan bukti file/laporan, bukan asumsi.

## 12. Decision points owner dan rekomendasi default

| ID | Keputusan owner | Opsi | Rekomendasi default | Batas waktu |
|---|---|---|---|---|
| D1 | Scope histori transaksi | (a) tidak migrasi, arsip read-only; (b) ekstraksi manual terbatas; (c) minta vendor export; (d) kombinasi | **(d) arsip lengkap + coba vendor export paralel, tetapi jangan blocking go-live** | sebelum dry-run 2 |
| D2 | Tanggal cut-off | akhir bulan, awal bulan, hari sepi, atau tanggal operasional lain | **akhir hari sepi setelah toko tutup; hindari tanggal gajian/peak** | H-21 |
| D3 | Scope gudang/cabang hari pertama | semua lokasi sekaligus atau bertahap | **semua lokasi yang saling berbagi stok/pelanggan harus satu cutover; jangan setengah lokasi untuk entitas yang sama** | H-21 |
| D4 | Hitung fisik stok | full count atau ABC/parsial | **full count untuk item aktif bernilai/fast-moving; ABC hanya bila full count tidak mungkin** | H-7 |
| D5 | Metode nilai persediaan pembuka | HPP rata-rata/terakhir Ketoko atau penilaian ulang | **HPP rata-rata/terakhir pada cut-off, dengan exception tertulis** | H-7 |
| D6 | Kelengkapan harga level/qty-break | migrasikan penuh, sederhanakan, atau matikan sebagian | **migrasikan penuh untuk item/pelanggan yang masih aktif memakai; sederhanakan hanya data mati** | sebelum dry-run 2 |
| D7 | Enforcement limit kredit | blokir, warning, atau override berpermission | **warning + blokir saat melewati batas keras; override hanya owner/manager berpermission** | sebelum pilot |
| D8 | Piutang lama bermasalah | tetap buka, tandai sengketa, atau write-off | **tetap buka per dokumen kecuali owner memutus write-off; jangan hilangkan diam-diam** | H-7 |
| D9 | Hutang lama bermasalah | tetap buka, konfirmasi supplier, atau koreksi | **konfirmasi supplier untuk nilai besar; sisanya tetap buka sampai keputusan tertulis** | H-7 |
| D10 | Program poin pelanggan | lanjut, tebus akhir, atau reset | **jangan blocking; default reset/hentikan kecuali program aktif dan fitur KasirSendiri siap** | H-14 |
| D11 | Serial/batch/expired | aktif sejak hari pertama atau ditunda | **aktif hanya bila modul dan data bersih siap; jika tidak, tunda resmi dan jangan input setengah jalan** | H-14 |
| D12 | Scope akuntansi | POS dulu atau POS+akuntansi bersamaan | **POS dulu; akuntansi saldo pembuka menyusul sebagai proyek terpisah** | H-14 |
| D13 | Durasi shadow pilot | 1 hari, 3–5 hari, atau lebih | **3–5 hari kerja + satu hari ramai bila memungkinkan** | H-21 |
| D14 | Toleransi selisih | ketat atau longgar per area | **nol rupiah untuk piutang/hutang/deposit; pembulatan sangat kecil hanya untuk valuasi persediaan** | sebelum dry-run 2 |
| D15 | Batas rollback | sebelum transaksi pertama, akhir hari pertama, atau lebih lama | **akhir hari pertama go-live; setelah itu fix-forward kecuali catastrophic failure** | sebelum freeze |
| D16 | Retensi Ketoko | uninstall cepat atau simpan read-only | **simpan akses/read-only minimal 90 hari atau sesuai kebutuhan pajak/audit** | H+7 |
| D17 | Penanganan duplicate master | gabung, biarkan, atau arsip | **gabung hanya dengan mapping eksplisit; jangan hapus entitas yang punya saldo/dokumen** | sebelum dry-run 2 |
| D18 | Go-live bila modul kredit belum siap | tunda cutover atau larang kredit baru sementara | **tunda cutover penuh jika kredit adalah operasional material; jangan memaksa toko berhenti menerima kredit mendadak** | sebelum pilot |
| D19 | QRIS/payment gateway | integrasi atau pencatatan murni | **tetap pencatatan murni sesuai decision 0009; bukan decision migrasi baru** | sudah ditetapkan |
| D20 | Sign-off akhir | owner sendiri atau delegasi | **owner sendiri untuk saldo pembuka dan go-live; delegasi hanya untuk checklist teknis** | H-hari |

### 12.1 Keputusan yang tidak boleh diambil diam-diam oleh operator

- mengubah angka stok/piutang/hutang agar “cocok”;
- menggabung pelanggan/supplier/item tanpa mapping;
- menghapus dokumen beredar yang sulit dimigrasi;
- mengubah tanggal cut-off setelah freeze dimulai;
- memasukkan histori transaksi sebagai posting live;
- membuka kembali input Ketoko setelah freeze tanpa keputusan abort;
- menurunkan toleransi rekonsiliasi setelah melihat selisih.

## 13. Critical path cutover

Critical path adalah rangkaian yang bila terlambat akan menggeser go-live, bukan sekadar daftar semua pekerjaan.

| ID | Aktivitas critical path | Bergantung pada | Output gate |
|---|---|---|---|
| C1 | Kesiapan modul KasirSendiri untuk scope go-live | implementasi produk di luar dokumen ini | payment, stok, pelanggan/piutang, pembelian/hutang, laporan minimum siap |
| C2 | Verifikasi jalur ekstraksi Ketoko pada data nyata | akses desktop/laporan produksi | bukti master item full, grid export, piutang/hutang, stok, e-Faktur/datasheet |
| C3 | Keputusan owner D1–D20 | C1 dan evidence kualitas data | scope, toleransi, rollback limit, histori ditetapkan |
| C4 | Ekstraksi dan cleansing master | C2 | file master bersih + exception log |
| C5 | Dry-run 1 | C4 | daftar gap teknis/data tertutup |
| C6 | Dry-run 2/rehearsal | perbaikan C5 | end-to-end import lulus dan durasi masuk freeze window |
| C7 | Shadow pilot 3–5 hari | C6 dan modul operasional siap | dua hari berturut-turut cocok dalam toleransi |
| C8 | Freeze operasional Ketoko | C7 + sign-off rencana | input Ketoko berhenti pada cut-off |
| C9 | Hitung fisik dan keputusan stok final | C8 | stok pembuka final disetujui owner |
| C10 | Import final saldo pembuka | C9 + file final piutang/hutang/deposit/kas | semua saldo pembuka masuk produksi |
| C11 | Rekonsiliasi final dan smoke test | C10 | tidak ada selisih material; skenario kasir berhasil |
| C12 | Owner sign-off go-live | C11 | KasirSendiri menjadi system of record |
| C13 | Stabilisasi H+1/H+7 | C12 | rekon harian bersih; Ketoko read-only; cutover dinyatakan selesai |

Pekerjaan penting tetapi tidak di critical path go-live: migrasi gambar item, metadata share, histori transaksi detail, akuntansi lengkap, poin bila tidak dipakai, dan data serial historis. Pekerjaan tersebut boleh berjalan paralel atau setelah stabilisasi asalkan tidak mengubah saldo live.

Risiko critical path terbesar:

1. modul piutang/pelanggan belum siap padahal kredit operasional material;
2. harga level/qty-break tidak terekspor lengkap;
3. hitung fisik memakan waktu lebih lama dari freeze window;
4. piutang/hutang tidak memiliki referensi dokumen yang konsisten;
5. keputusan histori transaksi diambil terlambat;
6. smoke test pembayaran gagal pada split payment/kembalian/expected cash;
7. rollback tidak diputuskan cepat sehingga dua sistem sama-sama berubah.

## 14. Paket artefak akhir cutover

Pada akhir cutover, folder evidence final harus berisi minimal:

1. keputusan owner D1–D20 yang sudah diisi;
2. file ekspor asli Ketoko;
3. file import final KasirSendiri;
4. log baris gagal/ditolak dan exception log;
5. rekonsiliasi master;
6. rekonsiliasi stok qty dan nilai persediaan;
7. rekonsiliasi piutang per pelanggan/dokumen;
8. rekonsiliasi hutang per supplier/dokumen;
9. rekonsiliasi deposit/poin/kas/bank;
10. count sheet fisik bertanda tangan;
11. hasil shadow pilot harian;
12. bukti dry-run final;
13. bukti smoke test H-hari;
14. formulir sign-off master, saldo pembuka, dan go-live;
15. catatan rollback/abort bila sempat terjadi;
16. daftar akses Ketoko read-only dan lokasi arsip.

Tanpa paket ini, migrasi dianggap selesai secara teknis tetapi belum selesai secara tata kelola.

## 15. Template keputusan go/no-go H-hari

| Pertanyaan | Ya/Tidak | Catatan |
|---|---|---|
| Master item/pelanggan/supplier final sudah sign-off? | | |
| Count item aktif dan harga sampel benar? | | |
| Stok pembuka sudah sesuai keputusan hitung fisik? | | |
| Total nilai persediaan dalam toleransi? | | |
| Piutang per pelanggan dan per dokumen cocok? | | |
| Hutang per supplier dan per dokumen cocok? | | |
| Deposit/kas/bank pembuka cocok? | | |
| Smoke test penjualan tunai/QRIS/split payment berhasil? | | |
| Buka/tutup sesi laci dipahami kasir? | | |
| Rollback owner contact dan batas keputusan sudah jelas? | | |
| Prosedur transaksi manual darurat sudah siap? | | |
| Owner menyetujui go-live? | | |

**Keputusan H-hari:** GO / NO-GO / GO dengan exception bernomor dan batas penyelesaian.

## 16. Postur akhir rencana

Rencana ini sengaja konservatif. Kualitas migrasi tidak diukur dari berapa banyak data lama berhasil dipindahkan, tetapi dari apakah toko dapat beroperasi keesokan hari dengan stok, piutang, hutang, kas, dan harga yang dapat dipertanggungjawabkan. Data historis tetap bernilai, tetapi tidak boleh membajak critical path bila kebenaran saldo pembuka belum aman.

Implementasi tool migrasi, mapper file, atau import engine berada di luar dokumen ini. Dokumen ini menjadi runbook operasional dan bahan keputusan owner; setiap spesifikasi teknis turunan harus ditulis terpisah dan tetap mengikuti ownership gate.
