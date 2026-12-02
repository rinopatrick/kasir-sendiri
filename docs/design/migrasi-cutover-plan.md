# Rencana Migrasi dan Cutover Ketoko → KasirSendiri

**Status:** draft runbook operasional untuk keputusan owner  
**Tanggal:** 2026-12-02  
**Sifat dokumen:** rencana migrasi/cutover, bukan implementasi dan bukan spesifikasi tool migrasi  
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
