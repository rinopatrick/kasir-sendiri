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

*(Bagian 2-3 menyusul — celah & evaluasi, doktrin untuk KasirSendiri.)*
