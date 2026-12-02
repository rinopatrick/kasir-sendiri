# Sistem Permission / Hak Akses Ketoko

**Tanggal:** 2026-12-02
**Evidence:** chunk lazy-load `aksesuser` (chunk 278, 71KB — AksesUserAEModule, plaintext), `daftaruserlist`/`daftaruserae` (chunk 349/157), tabel route `nameaccess` di main.js (327 route), key konfigurasi `USR_APP_*` (wave 4)
**Metode:** static-only. Pertanyaan inti: bagaimana Ketoko memodelkan hak akses, supaya doktrin permissioning KasirSendiri ("fitur ada, akses diatur admin") bisa melampauinya tanpa kehilangan kesederhanaan.

---

## Bagian 1 — Model permission: matriks modul × 4 verb, per kelompok akses

### 1.1 Struktur grant (terbaca langsung dari kode client)

Layar `aksesuser` mengambil data lewat `aksesuser_show` ke tabel **`tbl_userakses1`** dan memetakan setiap baris modul ke **empat kolom hak**:

| Kolom DB | Verb | Arti |
|---|---|---|
| `mopen` | Buka | boleh membuka/melihat modul |
| `mnew` | Baru | boleh membuat data baru |
| `medit` | Edit | boleh mengubah |
| `mdel` | Hapus | boleh menghapus |

**Ini menjawab pertanyaan terbuka paling penting dari wave 2-3**: operasi `Hapus` yang terlihat di mana-mana (retur, kas, sesi laci) ternyata BISA dikunci per user lewat kolom `mdel` — granularitas delete ada di sistem permission, tinggal apakah toko menggunakannya. Begitu juga edit (`medit`).

Grant diorganisasikan per **kelompok modul** (`kelompok`: 1=master data, 4=pengaturan, dst. — kategori `DataHakAksesMaster`, `DataHakAksesSett`, …) dan user dikelola lewat **kelompok akses** (`KelompokList`, `getlistkelompok`, param `klpakses`, dialog "Edit Kelompok Akses" / "Hapus Kelompok") — model **role/group-based**: buat kelompok (mis. "Kasir", "Admin Gudang"), centang matriksnya, tugaskan user ke kelompok. Ada juga `aksesuserkelompokad/ed` — kelompok akses adalah entitas CRUD tersendiri.

### 1.2 Taksonomi 246 access key (terekstrak lengkap dari chunk aksesuser)

**A. Kunci visibilitas section/menu** — prefiks `mS*`: `mSMaster`, `mSPembelian`, `mSPenjualan`, `mSPerakitan`, `mSPersediaan`, `mSKasir`, `mSLaporan`, `mSPengaturan`, `mSPengaturanEcommerce`, `mSProsesData`, `mSService`, `mSTerminalHarga` — menu utama sendiri bisa disembunyikan per kelompok. (Ditampilkan sebagai opsi "Langsung Tampil Modul Kasir" / "Langsung Tampil Terminal Harga" / "Tampil Dashboard Service" / "Tampil Grafik Pada Dashboard" — termasuk landing default per user!)

**B. Kunci akses modul transaksi/master** — `mItem`, `mPelanggan`, `mSupplier`, `mJual`, `mBeli`, `mReturJual`, `mReturBeli`, `mBayarPiutang`, `mBayarHutang`, `mKasMasuk/Keluar/Transfer`, `mStokOpname`, `mRakit`, `mServiceOrder`, `mImportData`, `mBackup`, `mRestore`, `mClearDB` (!), dll. — berpasangan dengan route `nameaccess` (169 key di tabel route).

**C. Kunci capability halus — INI PERMATA SISTEMNYA:**

*Visibilitas harga & stok (kontrol informasi, bukan kontrol aksi):*
- `mTampilHP` / `mTampilHPMstDta` / `mTampilHPDataSheet` / `mTampilHPItemMasuk` / `mHppDasar` — siapa yang boleh **melihat harga pokok/HPP** di berbagai konteks
- `mTampilHJMstDta` / `mTampilHJCari` / `mTampilHJInfoItem` — siapa yang boleh melihat **harga jual** di master/pencarian/info item
- `mTampilSKUBarcodeCari`, `mTampilStok`, `mTampilGrafik` — visibilitas SKU/barcode, stok, grafik dashboard

*Kasir — kontrol aksi fraud-sensitive:*
- `mKasirPending` — boleh pending transaksi
- `mKasirSimpanCetak` — boleh simpan+cetak (finalisasi)
- `mKasirAktifKredit` — boleh jual kredit
- `mKsrEditItem` — boleh edit baris item di kasir
- `mKsrJualMinHPP` — **boleh jual di bawah HPP**
- `mKsrMinProfit` — terkait `MIN_PROFIT_JUAL` (wave 4): siapa boleh melewati profit minimum
- `mKsrKunciClose` — kasir terkunci tidak bisa tutup?
- `mOpenCDManual` — **boleh buka laci kas manual** (jawaban pertanyaan terbuka cetak-struk!)
- `mKunciHJJual` — kunci harga jual (tidak bisa ubah harga di kasir)
- `mKunciPelKasir` — kunci pelanggan di kasir
- `mKunciDftKasirTgl` — kunci tanggal kasir (berpasangan dengan `USR_APP_STSLOCKTGL`)

*Transaksi & integritas data:*
- `mButBukaTransaksi` — boleh membuka/membuka-kunci transaksi
- `mAktifPotJual` — boleh memberi potongan/diskon di penjualan
- `mAktifHrgJual` — boleh mengubah harga jual di transaksi
- `mUpdateHJBeli` — update harga jual dari pembelian
- `mKasSaldoMinus` — boleh kas bersaldo minus
- `mPerbaikanSaldo` / `mPerbaikanNilaiSaldo` — koreksi stok/nilai (operasi batch wave 2!)
- `mProsesTahun` — tutup buku tahunan

*Notifikasi per modul* — `mNotifBeli`, `mNotifJual`, `mNotifOrderJual`, `mNotifHutang`, `mNotifPiutang`, `mNotifKasMasuk`, `mNotifKasKeluar`, `mNotifVerPelanggan` — event apa yang memicu notifikasi ke user ini.

*Pengaturan & integrasi* — `mSettingUmum/Akun/Api/Cloud/MP/Mobile/NoTrs/PPOB/Periode/Point`, `mPengaturanDB`, `mPaymentGateway`, `mMiniPrinter`, `mUser`, `mUserAksesGdg` (**akses gudang per user** — pembatasan lokasi!).

*Laporan* — satu key per laporan: `mLapJual`, `mLapLabaJual`, `mLapLabaDetail`, `mLapKAS001-003`, `mLapBB001-003` (buku besar), `mLapLR001-003` (laba rugi), `mLapPERS001-011` (persediaan), `mLapPT001-007` (piutang), `mLapHT001-006` (hutang), `mLapKeuangan`, `mLapMaster/Mstr*`, `mLogAktivitas` (akses ke log audit sendiri bisa dikunci!).

**D. Kunci kanal/e-commerce** — `mShare*` (13 key Ketoko Share), `mPesananMarketplace`, `mListResetModulOL`, `mCetakOJMiniPrinter` (cetak order ke mini printer), `mCetakBarcode`.

### 1.3 Flag per-user (lapis kedua, di luar matriks kelompok)

Dari konfigurasi wave 4: `USR_APP_STSLOCKTGL`, `USR_APP_OPSIEMONEY`, `USR_APP_OPSIRAKIT`, `USR_APP_OPSISERVICE`, `USR_APP_AKTIFSNAP`, `USR_APP_AKTIFQRIS`, `USR_APP_RESTOREDB`, `USR_LOGIN_DEP` (binding departemen/lokasi), `USR_TGL_JATUHTEMPO` — toggle per-user untuk fitur/lokasi tertentu, di samping matriks kelompok. Jadi modelnya **dua lapis**: matriks kelompok (mopen/mnew/medit/mdel × modul) + flag personal.

---

## Bagian 2 — Evaluasi: kekuatan dan celah model Ketoko

### 2.1 Kekuatan yang layak ditiru

1. **Verb `mdel`/`medit` granular per modul** — operasi paling berbahaya (hapus/edit transaksi posted) bisa dimatikan per kelompok tanpa mematikan operasi lain. Ini kontrol anti-fraud struktural yang menjawab sebagian besar pain investigasi owner.
2. **Kontrol informasi, bukan hanya aksi** — visibilitas HPP/harga jual/stok diatur terpisah per konteks layar. Kasir bisa jualan tanpa pernah tahu margin.
3. **Capability keys kasir lengkap** — hampir semua celah fraud yang teridentifikasi di wave 2-3 punya tombol permission-nya: jual di bawah HPP, diskon, ubah harga, buka laci manual, pending, edit baris, kredit.
4. **Notifikasi per modul per user** — fondasi sistem alerting berbasis permission.
5. **Landing page per user** — "Langsung Tampil Modul Kasir/Terminal Harga/Dashboard Service" — UX role-based yang sederhana dan efektif.
6. **Pembatasan gudang per user** (`mUserAksesGdg` + `USR_LOGIN_DEP`) — multi-lokasi access scoping.

### 2.2 Celah yang terbukti dari evidence

1. **20 route tanpa `nameaccess`** — termasuk `/perbaikansaldo`, `/perbaikanstokalokasi` (koreksi stok batch!), `/restorebackup`, `/listbackup`, `/pengaturandb`, `/eksporcsv`, `/menulaporan`, `/startingdb`. Sebagian mungkin digerbang flag `USR_APP_*` (restore memang dicek `USR_APP_RESTOREDB` di client), tetapi secara struktural ada layar sensitif yang tidak masuk matriks permission sama sekali. **Produk permission sebagus apapun gagal jika coverage-nya tidak total.**
2. **Enforcement client-side** — pengecekan memakai `userauth.AllowAccess` di JavaScript client. Client web bisa dimodifikasi/di-bypass; otorisasi sejati harus server-side. Tidak bisa dibuktikan static apakah API server ikut menolak — **pertanyaan terbuka kritis** (lihat di bawah).
3. **Tidak ada evidensi approval workflow** — semua permission bersifat boleh/tidak mutlak. Tidak ada konsep "kasir boleh retur tapi harus approval supervisor" — yang ada hanya kunci total atau bebas total. Ini plafon modelnya.
4. **`mClearDB` ada sebagai permission key** — artinya kemampuan menghapus seluruh database memang fitur yang bisa diberikan ke non-developer. Berbahaya by design meski bisa dikunci.
5. **Log aktivitas dikunci permission** (`mLogAktivitas`) — admin yang tidak hati-hati bisa membuat sistem di mana tidak ada satu pun user operasional yang bisa audit.
6. **Inkonsistensi key** — `mPromosi` vs `mPrmosi` (typo), `mLapJLSsuplier` (typo) — key permission yang salah ketik tetap hidup di produksi; menunjukkan tidak ada validasi sistematis atas namespace permission.

### 2.3 Yang tidak terlihat sama sekali

- Tidak ada permission per-field/per-nilai (mis. "boleh diskon maksimal 10%") — hanya boolean per capability.
- Tidak ada permission per-cabang yang eksplisit di luar `mUserAksesGdg`/`USR_LOGIN_DEP`.
- Tidak ada time-bound atau session-bound permission (mis. hak koreksi hanya saat opname).
- Tidak ada jejak permission-change audit (siapa mengubah hak siapa) — `logaktivitas` mungkin mencakup, tidak terbukti.

## Bagian 3 — Doktrin permissioning untuk KasirSendiri

Doktrin owner: **"fitur ada, akses diatur admin"**. Rekomendasi berlapis, melampaui Ketoko tanpa kehilangan kesederhanaan:

1. **Tiru persis matriks modul × (buka/baru/edit/hapus) per kelompok** — terbukti cukup sederhana untuk dipahami pemilik toko non-teknis, dan cukup kuat untuk 90% kebutuhan. Jangan bikin model yang lebih rumit dari ini di permukaan.
2. **Wajibkan coverage 100% route/fitur** — celah terbesar Ketoko bukan modelnya tapi kelengkapannya. Aturan arsitektur KasirSendiri: tidak ada endpoint yang bisa tayang tanpa key permission; enforcement **server-side** sebagai satu-satunya otoritas (client hanya menyembunyikan UI).
3. **Naik satu tingkat untuk aksi fraud-critical: tambah dimensi nilai & approval.** Ketoko boolean; KasirSendiri cukup menambah dua hal kecil dengan payoff besar:
   - ambang numerik opsional per capability (diskon maksimal %, void maksimal Rp, jual di bawah HPP ya/tidak/≤x%),
   - status "perlu approval" sebagai nilai ketiga selain boleh/tidak — diimplementasikan sebagai antrian approval sederhana, bukan workflow engine.
4. **Pisahkan tiga jenis key secara eksplisit dalam namespace**: visibilitas section, akses modul+verb, capability halus — supaya layar pengaturan bisa menyajikan tiga tab sederhana: Menu, Modul, Hak Khusus. Ketoko mencampur semuanya dalam satu daftar raksasa 246 key — sulit diaudit.
5. **Permission-change harus selalu teraudit** — siapa mengubah hak siapa, kapan, nilai lama→baru; dan `logaktivitas` tidak boleh bisa dikunci untuk minimal satu akun owner (break-glass auditor).
6. **Default aman**: kelompok baru mulai tanpa `mdel` di semua modul transaksi dan tanpa capability fraud-sensitive — admin menyalakan, bukan mematikan.
7. **Pertahankan flag per-user untuk personalisasi ringan** (landing page, lokasi, notifikasi) — dua lapis ini terbukti berguna; yang salah adalah menaruh hal sensitif di lapis personal.

## Pertanyaan terbuka

1. **Apakah server menolak request tanpa hak, atau enforcement murni client-side?** — menentukan apakah permission Ketoko keamanan nyata atau sekadar kosmetik UI. Cara uji (read-only, sesi live berikutnya): login user terbatas, coba akses URL modul terlarang langsung.
2. Bagaimana user dipetakan ke kelompok — satu user satu kelompok, atau multi? (`USR_LOGIN_DEP` menunjukkan atribut user disimpan terpisah.)
3. Apakah `mopen` dimatikan berarti modul hilang dari menu atau tampil tapi tertolak.
4. Apakah perubahan permission berlaku realtime atau perlu login ulang (sesi caching).
5. Cakupan `logaktivitas` — apakah perubahan permission tercatat.
6. Apakah `mKsrKunciClose` berarti kasir tidak bisa menutup sesi laci tanpa otorisasi lebih tinggi — jika ya, itu satu-satunya evidence approval-like behavior.
7. Apakah verb `mnew`/`medit`/`mdel` benar-benar diterapkan di semua grid modul, atau hanya modul tertentu (coverage verb juga bisa bocor).

## Temuan paling mengejutkan

1. **Celah fraud wave 2-3 ternyata punya tombol permission-nya semua** — hapus/edit/diskon/jual di bawah HPP/buka laci manual/pending/koreksi stok. Sistem Ketoko sudah menyediakan alat pengamanan yang dibutuhkan owner; persoalan owner kemungkinan besar adalah konfigurasi, bukan kapabilitas — pola yang sama dengan visibilitas remote.
2. **20 route sensitif berada di luar matriks sepenuhnya** — termasuk koreksi stok batch, restore backup, dan pengaturan database. Coverage, bukan model, adalah kelemahan sesungguhnya.
3. **`mClearDB` — hapus seluruh database — adalah permission key yang bisa dicentang** untuk user biasa.
4. **Typo hidup di namespace permission produksi** (`mPrmosi`, `mLapJLSsuplier`) — bukti tidak ada validasi sistematis, dan pengingat bahwa key permission adalah API yang harus dijaga seperti API publik.
5. **Enforcement di client JavaScript** — jika server tidak ikut memvalidasi, seluruh matriks ini bisa dilompati siapa pun dengan DevTools. Pertanyaan nomor satu untuk sesi live berikutnya.
