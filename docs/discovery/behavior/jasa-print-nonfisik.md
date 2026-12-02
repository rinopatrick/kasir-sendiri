# Behavioral teardown — Item Jasa, Print, dan Nonfisik

Status evidence: **static behavioral evidence kuat dari BAML; observasi runtime terbatas dari eksplorasi 30 Nov**. Sumber: `view/master/item/masteritemae.baml`, `view/master/unitservice/*`, `view/penjualan/serviceorder/*`, `view/report/laporanservice/*`, `view/ecommerce/shareservice/*`, `view/popup/popupringkasanservice.baml`, dokumen wave-1 `daftar-item.md`, observasi runtime round-2. Binary: `KetokoD.exe`/`KetokoWPF` v2.3.0.0, SHA-256 `2d5686097a1716f366609f59eae6a461bed5a6d6d1c0893f3b6535fc3881062a`. Evidence REA artifact: `ev_8f1ce196d96f08dd3a56495280a36bb483b10ed18fea74589d87a9abb6023dbe`.

> Batasan: dokumentasi perilaku referensi. Konteks owner: toko cabang menjual jasa print/cetak foto/fotocopy, toko utama tidak.

## Dua jalur "jasa" yang berbeda di Ketoko

Evidence menunjukkan dua mekanisme terpisah yang sering tertukar:

### Jalur 1 — Item tipe `Jasa` (item master biasa)

Tipe item radio di master: `Barang`, **`Jasa`**, `Rakitan Proses`, `Rakitan Non Proses`, `Non Inventory`, `Biaya`, `Varian`. Item jasa adalah item master biasa yang dijual langsung di kasir seperti barang — punya harga jual, satuan, level harga — tetapi:

- field **`Opsi Barang Jasa` (`OptBrgJasa`)** dan **`BrgJasaRefCode`** ada di master,
- akun per-item meliputi **`ACC_JASA`** di samping `ACC_PENDAPATAN`, `ACC_HPP`, `ACC_PERSEDIAAN`, `ACC_NONINVENTORY`, `ACC_PERBAHANBAKU`, `ACC_BYOVERHEAD`, `ACC_BYTENAGAKERJA` — mapping akuntansi per item lengkap,
- observasi runtime 30 Nov: item jasa print tampil dengan **HPP = 0** di analisa laba, sehingga seluruh penjualan terbaca margin — konsisten dengan tidak adanya persediaan/HPP untuk jasa,
- tidak ada stok: item jasa tidak muncul sebagai objek stok opname/mutasi (inferensi dari struktur; tidak ada qty tracking untuk jasa di evidence manapun),
- field `KomisiSales` per item — komisi bisa dibedakan per item jasa.

Untuk print/fotocopy sederhana (harga per lembar/per pcs, tanpa proses), jalur ini cukup: jasa dijual secepat barang di kasir.

### Jalur 2 — Service Order (submodul terpisah)

Inventory layar:

- **`view/master/unitservice/`** (ae + list) — master unit service; ada report `lapdaftarunitservice`.
- **`view/penjualan/serviceorder/serviceorderae` + list + `serviceorderhistory`** — dokumen service order dengan histori status.
- **`view/popup/popupringkasanservice`** — ringkasan service.
- **Report `laporan service`**: `lapdaftarteknisi` (master teknisi!), **`lapbayarkomisiteknisi`** (komisi teknisi!), `detailstokalokasi`.
- Identifier `ServiceOrderOnline` — service order juga punya jalur online.

Ini modul bisnis service/reparasi: pekerjaan diterima sebagai order, dikerjakan teknisi, ada histori status, komisi teknisi dihitung dan dibayar. Detail kolom serviceorderae belum dianalisis mendalam (di luar budget wave ini) — kandidat follow-up jika print cabang ternyata butuh workflow order (misalnya cetak foto berikut editing, cetak besar yang diambil kemudian).

### Konten jasa untuk etalase — `shareservice`

Di modul Ketoko Share: service yang dipublikasikan online punya `Judul Service`, `Keterangan Service`, gambar 75×75. Ini konten marketing etalase, bukan mekanisme transaksi.

## Properti item yang relevan untuk jasa/nonfisik (dari `masteritemae`)

- Satuan dan harga bertingkat: multi-satuan grid, `Harga Jml 1-4` (harga per qty-break), `Harga Level 1-6` per **Grup Pelanggan** — harga print bisa dibedakan per tier pelanggan.
- `DetailPotongan`/Edit Potongan — diskon bertingkat per item.
- Pajak per item: `SistemPajak`, `JenisPajak`, tab Data Pendukung Pajak.
- `Poin` — poin loyalitas per item.
- `Rak`, `SKU`, `Berat`, dimensi — metadata fisik (tidak relevan untuk jasa murni tapi satu form).
- `Bisa beli tidak dijual` — flag item yang hanya untuk pembelian.
- `Item dapat dishare` — flag tayang di etalase online.
- Gambar max 5 dengan batas upload.

## Konsep assortment per lokasi — evidence jujur

**Tidak ditemukan evidence mekanisme assortment per lokasi di master item.** Yang ada:

- filter `Dept` di list item (wave-1) — hanya filter tampilan,
- `SH_Kantor` di share-item — memilih gudang sumber stok untuk etalase online, bukan pembatasan item per toko,
- gudang/dept (`Kantor`) adalah dimensi stok dan filter di mana-mana, tetapi item master sendiri **tidak punya flag "tersedia di cabang X"** yang terlihat static.

Inferensi hati-hati: diferensiasi "cabang jual print, utama tidak" kemungkinan dioperasikan lewat (a) database/instalasi terpisah per toko, (b) disiplin manual — item print hanya dibuat di master cabang, atau (c) pengaturan hak akses. **Tidak ada bukti enforcement sistemik per lokasi.** Ini pertanyaan terbuka penting karena berdampak pada desain KasirSendiri: jika assortment per lokasi diinginkan, itu fitur yang harus dibangun baru, bukan parity.

## Validasi yang terlihat static

- Tipe item radio memaksa satu tipe; pemilihan tipe memengaruhi akun relevan.
- Jasa dapat punya harga level/qty-break sama seperti barang — tidak dibedakan di struktur harga.
- HPP jasa tidak dipaksa — runtime membuktikan 0.

## Pertanyaan terbuka

- Apakah item jasa bisa punya HPP non-nol (misalnya kertas+tinta dialokasikan) — atau memang selalu 0? Ada `ACC_HPP` di master tapi untuk jasa mungkin tidak dipakai.
- Bagaimana cara mengaitkan konsumsi bahan (kertas/tinta) ke penjualan print — apakah lewat `Rakitan Proses` (bill of materials dengan `DataRakitanBarang` + biaya overhead + tenaga kerja) dipakai untuk itu di lapangan?
- Detail alur serviceorderae: status apa saja, bagaimana penagihannya (DP dulu? `ButDPSO`/TextButDPSO di pembayaran semi-online mengindikasikan DP service order), dan bagaimana komisi teknisi dihitung.
- Apakah `BrgJasaRefCode` berarti item barang bisa ditautkan ke item jasa (misalnya paket print+bingkai)?
- Apakah item jasa muncul di laporan stok sama sekali, dan bagaimana perlakuannya di retur.
- Bagaimana cabang print saat ini benar-benar mengoperasikan print: item jasa polos atau rakitan proses — pertanyaan untuk owner, bukan untuk binary.

## Relevansi untuk KasirSendiri

- Jasa sederhana (print per lembar) cukup dimodelkan sebagai item tanpa stok dengan HPP 0 — parity dengan Ketoko.
- Untuk margin print yang jujur, bahan habis pakai (kertas/tinta) butuh pemodelan terpisah — Ketoko menyediakan rakitan proses (BOM + overhead + tenaga kerja) tapi belum terbukti dipakai untuk print.
- Service order (order → teknisi → histori → komisi) adalah modul besar tersendiri; masukkan ke backlog hanya jika cabang benar-benar memakai workflow order.
- Assortment per lokasi **tidak ada di Ketoko** — jika KasirSendiri membutuhkannya (print di cabang saja), itu fitur diferensiasi baru.

## Runtime capture

Tidak ada capture runtime baru; evidence static plus observasi HPP=0 dari eksplorasi 30 Nov.
