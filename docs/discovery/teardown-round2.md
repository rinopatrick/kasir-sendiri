# Teardown Round 2 — model data, struk, laba-rugi, dan cara Ketoko nyimpen stok

## Faktur_Jual1.mrt (124150 bytes)

Head: `{   "ReportGuid": "24256341f14aa612aaefdbf961846e99",   "ReportName": "Report",   "ReportAlias": "Invoice",   "ReportFil`

Field refs {..}:
- `Data_Detail.harga`
- `Data_Detail.jumlah`
- `Data_Detail.kodeitem`
- `Data_Detail.namaitem`
- `Data_Detail.nobaris`
- `Data_Detail.potongan`
- `Data_Detail.satuan`
- `Data_Detail.total`
- `Data_Header.alamat`
- `Data_Header.biayalain`
- `Data_Header.dp_pesanan`
- `Data_Header.infopoint`
- `Data_Header.jatuhtempo`
- `Data_Header.jmldebit`
- `Data_Header.jmlkk`
- `Data_Header.jmlkredit`
- `Data_Header.jmltunai`
- `Data_Header.kantordari`
- `Data_Header.kembalian`
- `Data_Header.keterangan`
- `Data_Header.kodesales`
- `Data_Header.namapel`
- `Data_Header.notransaksi`
- `Data_Header.pajak`
- `Data_Header.potfaktur`
- `Data_Header.subtotal`
- `Data_Header.tanggal`
- `Data_Header.totalakhir`
- `Data_Header.totalitem`
- `Data_Header.user1`
- `InfoFilter.InfoFilter1`
- `InfoFilter.InfoFilter2`
- `InfoFilter.InfoFilter3`
- `InfoFilter.NamaLaporan`
- `InfoReport.Alamat1`
- `InfoReport.Alamat2`
- `InfoReport.Fax`
- `InfoReport.NamaPerusahaan`
- `InfoReport.Telepon`

## Laporan_Laba_Rugi.mrt (26560 bytes)

Head: `﻿<?xml version="1.0" encoding="utf-8" standalone="yes"?> <StiSerializer version="1.02" type="Net" application="StiRepor`

Field refs {..}:
- `Data_Laporan.sub1`
- `Data_Laporan.sub2`
- `Data_Laporan.sub3`
- `Data_Laporan.sub4`
- `Data_Laporan.sub5`
- `Data_Laporan.sub6`
- `InfoFilter.NamaLaporan`
- `InfoReport.Alamat1`
- `InfoReport.Alamat2`
- `InfoReport.Fax`
- `InfoReport.NamaPerusahaan`
- `InfoReport.Telepon`

## Laporan_Laba_RugiYTD.mrt (26560 bytes)

Head: `﻿<?xml version="1.0" encoding="utf-8" standalone="yes"?> <StiSerializer version="1.02" type="Net" application="StiRepor`

Field refs {..}:
- `Data_Laporan.sub1`
- `Data_Laporan.sub2`
- `Data_Laporan.sub3`
- `Data_Laporan.sub4`
- `Data_Laporan.sub5`
- `Data_Laporan.sub6`
- `InfoFilter.NamaLaporan`
- `InfoReport.Alamat1`
- `InfoReport.Alamat2`
- `InfoReport.Fax`
- `InfoReport.NamaPerusahaan`
- `InfoReport.Telepon`

## Type names KetokoCore/KetokoWPF (12)

- `KetokoCore.Apps.Akuntansi.Penyusutan`
- `KetokoCore.Apps.Akuntansi.Penyusutan.PenyusutanProsesOnline`
- `KetokoCore.Apps.TrxTools`
- `KetokoCore.Apps.TrxTools.DiskonPromoOnline`
- `KetokoCore.Model.Master`
- `KetokoWPF.Properties`
- `KetokoWPF.Properties.Resources.resources`
- `KetokoWPF.Utils`
- `KetokoWPF.Utils.BrowserBehavior`
- `KetokoWPF.exe`
- `KetokoWPF.exe.licenses`
- `KetokoWPF.g.resources`

## UI identifiers (*Form/*Page/*Window/dll) (27)

- `CardView`
- `CollectionView`
- `CommonDialog`
- `DXRibbonWindow`
- `DXWindow`
- `FileDialog`
- `GetFirstSelectablePage`
- `GetFrame`
- `GetWindow`
- `IDForm`
- `InfoDialog`
- `ListView`
- `NamaItemView`
- `OpenFileDialog`
- `RibbonPage`
- `SaveFileDialog`
- `ScrollIntoView`
- `ShowDialog`
- `StackFrame`
- `StatusAktifView`
- `StiPage`
- `TableView`
- `TglLunasView`
- `TipeLabelView`
- `TitleWindow`
- `TotalPage`
- `TreeListView`

## SQL literals (cara akses data!) (0)


## Literal menyebut stok/qty (model stok) (0)


## Identifier field stok/qty/harga/saldo (84)

- `AktifHarga`
- `AktifHargaDept`
- `CekStokHabisSource`
- `DaftarSatuanHarga`
- `DataHarga`
- `Harga`
- `Harga1`
- `Harga2`
- `Harga3`
- `Harga4`
- `HargaDiskon`
- `HargaItem`
- `HargaJual`
- `HargaJual2`
- `HargaJual3`
- `HargaJual4`
- `HargaJual5`
- `HargaJual6`
- `HargaJualVisible`
- `HargaPokok`
- `HargaPokok2`
- `HargaPokok3`
- `HargaPokok4`
- `HargaPokokDasarVisible`
- `HargaPokokVisible`
- `HargaRO`
- `HargaSP`
- `HargaSetelahDiskon`
- `HargaTeb`
- `HargaTebus`
- `HargaVisible`
- `ImageHarga`
- `InfoSaldo`
- `IsShowStok`
- `IsVisibleHargaPokok`
- `KartuStokDetail`
- `KetStok`
- `LabelProductHargaJual`
- `LabelStok`
- `LevelHarga`
- `LevelHargaDept`
- `LevelHargaSource`
- `OpsiHargaRakitan`
- `PerbaikanNilaiSaldoDetail`
- `PerbaikanNilaiSaldoHeader`
- `PerbaikanSaldoHeader`
- `PerbaikanStokAlokasiHeader`
- `PrHargaJual1`
- `Saldo`
- `SaldoAkhir`
- `SaldoAwal`
- `SaldoDeposit`
- `SaldoKas`
- `SandiHargaJual`
- `SandiHargaJual2`
- `SandiHargaJual3`
- `SandiHargaJual4`
- `SandiHargaPokok`
- `SistemHargaJual`
- `Stok`
- `StokItem`
- `StokJual`
- `StokKosong`
- `StokMin`
- `StokMinDetail`
- `StokMinHeader`
- `StokMinimum`
- `StokServiceVisible`
- `StokVisible`
- `TampilHargaJualHide`
- `TampilStokNol`
- `TglSaldoAwal`
- `TipeHarga`
- `TipeHargaName`
- `TipeHargaSource`
- `UpdHarga`
- `VTampilHideHarga`
- `WarnaStok`
- `allowEditHarga`
- `allowEditHargaJual`
- `dataharga`
- `harga`
- `isVisibleHarga`
- `tipeharga`

## Identifier bisnis (Master*/Trx*/Data*/Kasir*) (64)

- `DataAsetModel`
- `DataColumn`
- `DataColumnCollection`
- `DataControlBase`
- `DataDetail`
- `DataDetailOri`
- `DataDetailPromo`
- `DataDetailRakitan`
- `DataHakAksesAkun`
- `DataHakAksesBeli`
- `DataHakAksesEcommerce`
- `DataHakAksesJual`
- `DataHakAksesLap`
- `DataHakAksesMaster`
- `DataHakAksesMenu`
- `DataHakAksesNotif`
- `DataHakAksesPrk`
- `DataHakAksesPrs`
- `DataHakAksesService`
- `DataHakAksesSett`
- `DataHarga`
- `DataImages`
- `DataImagesOne`
- `DataList`
- `DataListAktiva`
- `DataListAktivaSelected`
- `DataListHutang`
- `DataListKewajiban`
- `DataListPiutang`
- `DataListPromo`
- `DataListSAHupiSelected`
- `DataListSource`
- `DataObject1`
- `DataObject2`
- `DataPaymentGateway`
- `DataPaymentGatewayNew`
- `DataPelanggan`
- `DataPot`
- `DataPotongan`
- `DataPromoGratis`
- `DataRakitanBarang`
- `DataRakitanBiaya`
- `DataRakitanTenagaKerja`
- `DataRow`
- `DataRowCollection`
- `DataSatuan`
- `DataSet`
- `DataString1`
- `DataString2`
- `DataTable`
- `DataTableCollection`
- `DataTransaksi`
- `DataVarianUkuran`
- `DataVarianUkuranAll`
- `DataVarianWarna`
- `DataVarianWarnaAll`
- `DataViewBase`
- `KasirDetail`
- `KasirDetailDelete`
- `KasirDetailSelected`
- `KasirHeader`
- `KasirOnline`
- `TrxCode`
- `TrxCodeSource`

## Semua identifier mengandung stok/Stock (0)


## Field-ish qty (0)


## Method-ish verbs (load/save/hitung/cetak/sync) (143)

- `DeleteDetailPenyusutan`
- `DeleteRow`
- `DownloadFileAsync`
- `DownloadFileTaskAsync`
- `DownloadProgressChangedEventArgs`
- `DownloadProgressChangedEventHandler`
- `GetAllNetworkInterfaces`
- `GetArrayRank`
- `GetAssemblies`
- `GetAwaiter`
- `GetBaseDefinition`
- `GetBytes`
- `GetCallingAssembly`
- `GetCell`
- `GetCellDisplayText`
- `GetCellValue`
- `GetChars`
- `GetChildRowCount`
- `GetChildRowHandle`
- `GetComInterfaceForObject`
- `GetComponentByName`
- `GetConstructor`
- `GetCurrentMethod`
- `GetCurrentProcess`
- `GetCustomAttributes`
- `GetDecoder`
- `GetDelegateForFunctionPointer`
- `GetDirectoryName`
- `GetElementType`
- `GetEnumerator`
- `GetEnvironmentVariables`
- `GetExecutingAssembly`
- `GetExtension`
- `GetField`
- `GetFieldFromHandle`
- `GetFieldType`
- `GetFields`
- `GetFileName`
- `GetFileNameWithoutExtension`
- `GetFiles`
- `GetFirstSelectablePage`
- `GetFocusedRow`
- `GetFocusedRowCellValue`
- `GetFolderPath`
- `GetFrame`
- `GetFunctionPointer`
- `GetGenericArguments`
- `GetGenericTypeDefinition`
- `GetHashCode`
- `GetHtml`
- `GetILGenerator`
- `GetImageDecoders`
- `GetIsNetworkAvailable`
- `GetLastWin32Error`
- `GetLength`
- `GetManifestResourceStream`
- `GetMaxByteCount`
- `GetMaxCharCount`
- `GetMember`
- `GetMethod`
- `GetMethods`
- `GetNamaHari`
- `GetName`
- `GetNativeSystemInfo`
- `GetParameters`
- `GetPhysicalAddress`
- `GetPixel`
- `GetProcAddress`
- `GetProductInfo`
- `GetProperties`
- `GetProperty`
- `GetPropertyValue`
- `GetPublicKeyToken`
- `GetResult`
- `GetRow`
- `GetSelectedRowHandles`
- `GetSheet`
- `GetSheetName`
- `GetSpacing`
- `GetString`
- `GetSystemInfo`
- `GetSystemMetrics`
- `GetType`
- `GetTypeFromHandle`
- `GetTypes`
- `GetUnderlyingType`
- `GetValue`
- `GetValueOrDefault`
- `GetVersiUpdate`
- `GetVersionEx`
- `GetWindow`
- `LoadComponent`
- `LoadLibrary`
- `LoadingVisible`
- `PrintDocument`
- `PrintWithWpf`
- `PrinterSettings`
- `ProsesDetail`
- `ProsesRakitDetail`
- `ProsesRakitDetailDelete`
- `ProsesRakitDetailSelected`
- `ProsesRakitHeader`
- `ProsesRakitJadiDetail`
- `ProsesRakitJadiDetailDelete`
- `ProsesRakitJadiDetailSelected`
- `ProsesRakitJadiHeader`
- `SaveFileDialog`
- `SetAt`
- `SetCellValue`
- `SetEnabled`
- `SetError`
- `SetException`
- `SetHtml`
- `SetLength`
- `SetPropertyValue`
- `SetResult`
- `SetSpacing`
- `SetStateMachine`
- `SetText`
- `SetValue`
- `SettingNomor`
- `SettingNomorAset`
- `SettingNomorDetail`
- `SettingNomorItem`
- `SettingNomorKaryawan`
- `SettingNomorPel`
- `SettingNomorSP`
- `SettingNomorSls`
- `SettingNomorSupp`
- `Settings`
- `SettingsBase`
- `Synchronize`
- `Synchronized`
- `UpdateApplicationThemeName`
- `UpdateLayout`
- `UpdateVersi`
- `getDiskonPeriode`
- `getListDiskonPeriode`
- `getListDiskonPeriodeDanPromo`
- `getListPeriodePromo`
- `getPeriodePromo`
- `getPeriodePromoTebus`
- `setsub`

## KONFIRMASI RUNTIME (testimoni pemilik, 29 Nov)

**Ketoko tidak bisa jalan offline.** — dikonfirmasi Patrick dari pemakaian nyata di toko.

Ini mengunci hipotesis analisis statis:
- Client WPF = cangkang tipis; nol identifier stok/qty, nol tabel item di SQLite lokal
- Kelas transaksi semuanya suffixed Online (KasirOnline, PesanJualOnline, ...)
- Backend PHP di psx-svc-001.ketoko.id memegang data + logika bisnis

Konsekuensi bisnis yang dialami nyata: **internet toko mati = kasir berhenti = revenue berhenti.**
Dan subscription mati = aplikasi mati total, walaupun komputer+printer+datanya physically ada di toko.

Ini justifikasi utama keputusan arsitektur KasirSendiri: offline-first + movement log + antrian sync.
Bukan fitur mewah — serangan langsung ke pain point yang dialami tiap hari.

## EVIDENCE — Laporan Kasir Ketoko (screenshot 30 Nov, produksi live)

Dari Daftar Kasir + dialog Laporan Kasir, user ADMIN, dept UTM, periode Nov 2026:

Format laporan kasir per periode/user/dept/shift:
- JML. TRS (jumlah transaksi), TOT. POT (potongan/diskon), TOT. PAJAK, TOT. BIAYA, TOT. RETUR
- TOTAL penjualan, lalu pecahan per tipe bayar: TUNAI, KREDIT, DEBIT, KKREDIT, EMONEY, DEPOSIT, KEMBALI
- Bagian RETUR PENJUALAN: RET.TUNAI / RET.KREDIT / RET.DEPOSIT
- Filter: Periode + User + Dept/Gudang + **Shift** — bukti konsep shift kasir ada
- No transaksi format: 48811/JL/UTM/1126 (JL=jual, UTM=dept, 1126=bulan/tahun)
- Tipe bayar di daftar: TUNAI, KARTU DEBIT, dst.
- Skala riil toko: ~Rp 258jt/bulan, TUNAI 154jt + KREDIT 46jt + DEBIT 57jt

**Ini persis laporan yang tiap sore diketik ulang ke Excel.**
-> Modul tutup kasir KasirSendiri (F2) sekarang punya spec input konkret: field-field di atas
   + sumber luar POS (listrik/token/PDAM) + uang keluar, lalu cocokkan laci.

## EVIDENCE RUNTIME — Laporan Laba (eksplorasi Patrick, 30 Nov siang)

Menu Laporan Laba Jual punya 3 varian (semua AVG = modal rata-rata):
1. Laba Jual AVG -> REKAP saja (total/harian/per bulan). Bukan per item. Filter bahkan tidak punya item.
2. Analisa Laba Jual Detail AVG -> berjalan: baris PER TRANSAKSI-LINE
   (No Transaksi, Tanggal, Kode Item, Nama Item, Hpp Dasar AVG, Pajak, Total, Laba).
   1 bulan = 270 HALAMAN. Tidak ada agregasi per item -> menjawab "item X laba sebulan"
   butuh menjumlahkan manual ratusan halaman.
3. Grafik Laba Jual per Item AVG -> top-N (default 10) berbentuk grafik/teks, filter merek/jenis.

KESIMPULAN PARITY (penting, nuanced):
Data laba ADA di Ketoko, tapi terfragmentasi: detail terlalu granular (per baris transaksi),
grafik terlalu dangkal (top-10 chart). Pertanyaan operasional persisnya —
"item X total laba bulan ini, sortable, lengkap" — JATUH DI ANTARA KEDUANYA.
Pain Patrick #3 ternyata setengah-justified: bukan fitur hilang total, tapi jawaban
tidak pernah dirakit jadi satu laporan yang menjawab langsung.
Kebutuhan desain KasirSendiri: laporan laba per item per periode, teragregasi, sortable. Itu spec.

Observasi tambahan: item jasa (Jasa Print Hitam Putih) HPP=0 -> margin murni;
toko jual voucher pulsa (Voucher Telkomsel) — item non-fisik dalam mix.
