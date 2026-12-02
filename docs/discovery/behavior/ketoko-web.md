# Behavioral teardown — Ketoko Web (storefront online, order online, payment gateway)

Status evidence: **static behavioral evidence dari sisi desktop kuat; web client hosted tidak bisa dianalisis static** (tidak ada bundle web di install dir). Sumber: resource WPF/BAML `view/ecommerce/*` (22 layar), `view/trxtools/bayartransaksijualonline.baml`, `bayartransaksijualsemionline.baml`, `historybayaronline.baml`, `view/popup/popupcarabayaronline.baml`, identifier managed (`SnapUrl`, `CoreWebView2`, `SH_*`, `*Online`), situs publik vendor ketoko.co.id. Binary: `KetokoD.exe`/`KetokoWPF` v2.3.0.0, SHA-256 `2d5686097a1716f366609f59eae6a461bed5a6d6d1c0893f3b6535fc3881062a`. Evidence REA artifact: `ev_8f1ce196d96f08dd3a56495280a36bb483b10ed18fea74589d87a9abb6023dbe`.

> Batasan: dokumentasi perilaku referensi. Tidak ada login ke akun produksi; tidak ada mutasi data. URL endpoint terenkripsi di binary sehingga alamat hosted exact tidak terbukti static.

## Jawaban atas pertanyaan artifact

**Tidak ada bundle web (HTML/JS) di install dir desktop.** Yang ada di disk: `Microsoft.Web.WebView2.*.dll` + `WebView2Loader.dll` — runtime browser embedded yang dipakai desktop untuk menampilkan konten web hosted. Identifier `CoreWebView2`, `EnsureCoreWebView2Async`, `CoreWebView2NavigationStartingEventArgs`, `CoreWebView2WebMessageReceivedEventArgs` membuktikan embedding aktif dengan jembatan pesan dua arah web↔desktop.

Dari situs publik vendor (tanpa login): Ketoko.co.id adalah produk **"Berbasis Website"** — aplikasi kasir versi browser (Chrome/Firefox/Safari/Opera/Edge) dengan halaman `Login Ketoko`/`Registrasi Ketoko` publik, di samping versi Desktop dan mobile (Android/iOS). Ada juga produk turunan: Ketoko Shop (mobile), Ketoko Shop Resto, Laundry by Ketoko.

Jadi "aplikasi web Ketoko" ada dua hal berbeda:

1. **Web client POS** — versi browser dari aplikasi kasir itu sendiri (login diperlukan; tidak bisa dianalisis tanpa akses).
2. **Ketoko Share storefront** — etalase web publik per toko yang dikelola dari dalam aplikasi desktop (evidence static-nya kaya, di bawah).

## Ketoko Share — etalase online yang dikelola dari desktop (22 layar `view/ecommerce/`)

### Share Info (`shareinfo`) — profil dan saklar etalase

Tab Data Umum berisi: `Nama Toko` (`SH_NAMAPERUSH`), **`ID Toko` (`SH_IDTOKO`, read-only — ditetapkan server hosted)**, Alamat 1/2, Telepon, Fax, Instagram (`SH_IG`), Facebook, Whatsapp, E-Mail. Lalu dua saklar penting dengan label penjelasan plaintext:

- **`Opsi Share`** — "Jika Aktif, produk bisa dilihat oleh umum."
- **`Bisa Order`** — "Jika Aktif, pelanggan bisa order langsung."
- **`Stok Share`** — combo gudang (`SH_KANTOR`): stok gudang mana yang ditampilkan online.

Kustomisasi tampilan hosted: `Layout Theme`, `Shop Theme`, `Product Theme` (masing-masing combo), `Color Theme` (color picker), `Banner Mode`, `Info Toko`, `Kategori Toko`, `Text Banner 1/2/3`, `ImageEdit` banner.

### Daftar Ketoko Share (`daftarketokoshare`) — checklist aktivasi

Label `PENTING` dengan ketentuan berstatus per item: (1) melengkapi logo perusahaan, (2) mengaktifkan Share Info, (3) menampilkan **minimal 5 item** yang akan di-share, (4) melengkapi Kategori Toko. Ada kolom Status — artinya aktivasi etalase digerbang oleh prasyarat yang dicek sistem.

### Share Item (`shareitem`) — kurasi item yang tampil online

List item master dengan filter kata kunci/jenis/tipe item (Barang, **Jasa**, Rakitan Proses/Non Proses, Non Inventory, Varian)/gudang/urutan dan toggle "Tampil yang di share saja". Tombol **`Aktifkan`**/**`Non Aktifkan`** — kurasi bulk per item. Kolom/binding: `SH_Kantor` (gudang sumber stok online), **`SH_Kondisi_Barang`** (kondisi, mis. baru/bekas), **`SH_Link_Share`** — link publik per item. Shortcut F4/F5/F6/F8/F9/F10, CTRL+D/CTRL+Q.

### Modul konten etalase lainnya

- `sharebanner` (list+ae) — banner/promo etalase.
- `shareblog` — konten blog/artikel toko; identifier `SH_SHAREBLOG_TITLE1/2`.
- `sharecontent` — konten bebas.
- `sharekategori` — kategori produk versi online (terpisah dari jenis item internal; ada `ShareKategoriDetail`).
- `sharelabel` — label/tag online.
- **`shareservice`** — layanan/jasa yang ditampilkan online (relevan untuk modul jasa/print).
- `sharespecialmerek`/`sharespecialproduct` — kurasi merek/produk unggulan.
- `sharetopcollection` — koleksi unggulan.
- `sharesubscriber` — daftar subscriber/pelanggan etalase online.
- `shareinfo` identifier `SH_SHARE_VIEW`, `SH_SHARE`, `ShLinkShare`.

## Order online masuk ke desktop

Identifier `PesanJualOnline`, `KasirOnline`/`kasirOnline`, `ServiceOrderOnline`, `DatasheetOnline`, `DiskonPromoOnline`, `PenyusutanProsesOnline` membuktikan ada jalur dokumen online untuk penjualan, service order, datasheet, dan promo. Layar pembayaran:

### `bayartransaksijualonline` — pembayaran order online

Berbeda dari pembayaran kasir biasa: ada `Metode`, **`Tampil Qris`** (tombol menampilkan QRIS ke pelanggan), **`Cancel Payment`**, `Refresh` status, indikator `Status`/`StatusBayar` dengan `StatusBGColor`/`StatusTextColor`, tombol **`Simpan & Checkout`** di samping `Simpan + Cetak`/`Kembali`. Artinya pembayaran online bersifat asynchronous: QR ditampilkan, status di-refresh, bisa dibatalkan sebelum settlement.

### `bayartransaksijualsemionline` — mode semi-online

Hibrida: tombol kanal klasik masih ada (`TextButTunai`, `TextButDebit`, `TextButKK`, `TextButKredit`, `TextButDeposit`, `TextButEmoney`, `butKredit`) plus `ButDPSO` (DP/service order?). Dipakai saat jalur gateway tidak tersedia/order campuran — inferensi dari nama; exact split tidak terlihat static.

### `historybayaronline` — histori pembayaran gateway

Grid dengan filter kata kunci/periode/gudang dan kolom: `No Pembayaran` (`NoTrsBayar`), **`PGID` (ID payment gateway)**, **`Payment Gateway`**, **`PaymentType`**, `Metode Bayar`, `Tanggal`, `Total`, `StatusBayar` dengan warna baris per status. Bukti kuat multi-channel gateway dengan rekonsiliasi status di desktop.

### `popupcarabayaronline` — detail satu pembayaran online

Field: `Payment ID`, `Reference ID`, `TransactionID` (vocab gateway eksternal), `Payment Method`, `Payment Channel`, `Account Number`, `Amount`, `Date_Description`.

### Payment gateway exact

Identifier **`SnapUrl`** adalah terminologi **Midtrans Snap** (URL halaman pembayaran hosted). Didukung `NotificationUrl`/`CALLBACK_URL` (webhook settlement), `QrCodeUrl`/`QrCode_Url`, `Pdf_Url`, `ImgUrl`, `DataPaymentGateway`/`DataPaymentGatewayNew`. Kesimpulan behavioral: integrasi payment gateway hosted dengan QRIS + channel lain, settlement notification masuk lewat callback. **Vendor gateway exact tidak 100% pasti static** — SnapUrl mengarah kuat ke Midtrans, tapi bisa juga aggregator lain yang meniru vocab.

## Alur kerja yang terlihat (rekonstruksi behavioral)

1. Pemilik melengkapi Share Info (profil toko, tema, kategori) dan memenuhi 4 prasyarat checklist.
2. Pemilik mengkurasi item/jasa/konten yang tampil online (Aktifkan/Non Aktifkan, kategori online, banner, blog, koleksi).
3. Etalase publik tayang di hosted service dengan stok dari gudang `Stok Share`; `SH_Link_Share` adalah link publik per item.
4. Jika `Bisa Order` aktif, pelanggan order langsung dari etalase.
5. Order masuk ke desktop sebagai pesan jual online; kasir memproses pembayaran lewat layar online: tampilkan QRIS → tunggu/refresh status → settlement via callback gateway → `Simpan & Checkout`; atau cancel.
6. Semua pembayaran gateway terekam di histori dengan PGID/status untuk rekonsiliasi.

## Pertanyaan terbuka / apa yang dibutuhkan untuk melanjutkan

**Yang tidak bisa dijawab tanpa akses:**

- Struktur web client POS versi browser (menu, fitur, parity vs desktop) — hosted sepenuhnya, tidak ada artifact static. **Dibutuhkan: salah satu dari** (a) izin owner untuk browsing read-only memakai akunnya dengan dia yang login sendiri, (b) akun demo/trial terpisah yang tidak menyentuh data toko (registrasi publik tersedia — bahkan ada "Daftar Gratis"; bisa dibicarakan dengan owner), atau (c) ekspor HAR/screenshot manual oleh owner.
- URL etalase publik toko ini dan tampilannya (apakah toko pemilik mengaktifkan Share?) — `SH_Link_Share` ada per item tapi base URL terenkripsi; owner bisa diminta membuka link share dari desktopnya sekali saja.
- Apakah data desktop toko ini tersinkron ke cloud vendor (web client menampilkan data yang sama?) — identifier sync/backup belum dianalisis; ini pertanyaan penting untuk strategi migrasi data.
- Vendor payment gateway pasti (Midtrans?) dan skema biaya/settlement.
- Bagaimana pesanan online mengubah stok: apakah stok etalase real-time dari gudang `Stok Share` atau snapshot berkala.
- `OpsiShareItem` dan `isCkShareInfo` — setting granularity per item yang belum terpetakan.
- Apakah order online punya alur fulfilment khusus (pickup/delivery) — ada modul `datapengiriman` di penjualan yang mungkin terkait.

## Runtime capture

Tidak ada — sengaja, sesuai instruksi tanpa login produksi. Semua evidence static BAML/managed + halaman publik vendor.
