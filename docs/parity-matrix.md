# Parity Matrix Master — Ketoko → KasirSendiri

Dokumen ini inventaris hidup, bukan desain. Semua row mulai pada lifecycle `evidence` sampai ada modul/spec tersendiri yang mengubahnya.

## Lifecycle

`evidence → spec → built → verified-in-store`

- `evidence`: ada bukti fitur di teardown/observasi.
- `spec`: perilaku dan keputusan produk sudah ditulis.
- `built`: implementasi terverifikasi teknis.
- `verified-in-store`: terbukti dipakai/benar di toko nyata.

## Aturan evidence

- Sumber utama: `docs/discovery/teardown-ketoko.md` dari binary KetokoD.exe.
- Sumber runtime/toko: `docs/discovery/teardown-round2.md` dan `docs/discovery/what-i-understand.md`.
- Tidak ada fitur dari asumsi. Nama item mentah dipertahankan bila evidence berupa resource/config key.

## Rekonsiliasi cakupan

| Kategori | Target teardown | Rows matrix | Status |
|---|---:|---:|---|
| menu/resource | 76 | 76 | exact |
| laporan | 66 | 66 | exact |
| config key | 71 | 71 | exact |
| hardware feature | feature-level | 9 | distilled; lihat catatan |

## Matrix

| ID | Modul | Kategori | Item | Lifecycle | Evidence |
|---|---|---|---|---|---|

| M001 | sistem | menu/resource | `dd.png` | evidence | `docs/discovery/teardown-ketoko.md:15` |
| M002 | sistem | menu/resource | `kun_bukubesar.png` | evidence | `docs/discovery/teardown-ketoko.md:16` |
| M003 | sistem | menu/resource | `kun_depositpel.png` | evidence | `docs/discovery/teardown-ketoko.md:17` |
| M004 | sistem | menu/resource | `kun_depositsup.png` | evidence | `docs/discovery/teardown-ketoko.md:18` |
| M005 | sistem | menu/resource | `kun_jurnal.png` | evidence | `docs/discovery/teardown-ketoko.md:19` |
| M006 | sistem | menu/resource | `kun_kaskeluar.png` | evidence | `docs/discovery/teardown-ketoko.md:20` |
| M007 | sistem | menu/resource | `kun_kasmasuk.png` | evidence | `docs/discovery/teardown-ketoko.md:21` |
| M008 | sistem | menu/resource | `kun_kastrf.png` | evidence | `docs/discovery/teardown-ketoko.md:22` |
| M009 | sistem | menu/resource | `kun_saldoawal.png` | evidence | `docs/discovery/teardown-ketoko.md:23` |
| M010 | sistem | menu/resource | `kun_settingperk.png` | evidence | `docs/discovery/teardown-ketoko.md:24` |
| M011 | sistem | menu/resource | `ssets_64.png` | evidence | `docs/discovery/teardown-ketoko.md:25` |
| M012 | sistem | menu/resource | `ssets_sub_64.png` | evidence | `docs/discovery/teardown-ketoko.md:26` |
| M013 | sistem | menu/resource | `ackup.png` | evidence | `docs/discovery/teardown-ketoko.md:27` |
| M014 | sistem | menu/resource | `ank.png` | evidence | `docs/discovery/teardown-ketoko.md:28` |
| M015 | sistem | menu/resource | `arcode_64.png` | evidence | `docs/discovery/teardown-ketoko.md:29` |
| M016 | sistem | menu/resource | `ayar_hutang.png` | evidence | `docs/discovery/teardown-ketoko.md:30` |
| M017 | sistem | menu/resource | `ustdisplay.png` | evidence | `docs/discovery/teardown-ketoko.md:31` |
| M018 | sistem | menu/resource | `atabasebackup.png` | evidence | `docs/discovery/teardown-ketoko.md:32` |
| M019 | sistem | menu/resource | `atasheet.png` | evidence | `docs/discovery/teardown-ketoko.md:33` |
| M020 | sistem | menu/resource | `elete.png` | evidence | `docs/discovery/teardown-ketoko.md:34` |
| M021 | sistem | menu/resource | `iskon.png` | evidence | `docs/discovery/teardown-ketoko.md:35` |
| M022 | sistem | menu/resource | `ownload.png` | evidence | `docs/discovery/teardown-ketoko.md:36` |
| M023 | sistem | menu/resource | `dit.png` | evidence | `docs/discovery/teardown-ketoko.md:37` |
| M024 | sistem | menu/resource | `money.png` | evidence | `docs/discovery/teardown-ketoko.md:38` |
| M025 | sistem | menu/resource | `xcel.png` | evidence | `docs/discovery/teardown-ketoko.md:39` |
| M026 | sistem | menu/resource | `xit.png` | evidence | `docs/discovery/teardown-ketoko.md:40` |
| M027 | sistem | menu/resource | `opay.png` | evidence | `docs/discovery/teardown-ketoko.md:41` |
| M028 | sistem | menu/resource | `roup.png` | evidence | `docs/discovery/teardown-ketoko.md:42` |
| M029 | sistem | menu/resource | `udang.png` | evidence | `docs/discovery/teardown-ketoko.md:43` |
| M030 | sistem | menu/resource | `ome.png` | evidence | `docs/discovery/teardown-ketoko.md:44` |
| M031 | sistem | menu/resource | `nformasi.png` | evidence | `docs/discovery/teardown-ketoko.md:45` |
| M032 | sistem | menu/resource | `tem.png` | evidence | `docs/discovery/teardown-ketoko.md:46` |
| M033 | sistem | menu/resource | `tem_keluar.png` | evidence | `docs/discovery/teardown-ketoko.md:47` |
| M034 | sistem | menu/resource | `tem_masuk.png` | evidence | `docs/discovery/teardown-ketoko.md:48` |
| M035 | sistem | menu/resource | `tem_opename.png` | evidence | `docs/discovery/teardown-ketoko.md:49` |
| M036 | sistem | menu/resource | `tem_saldoawal.png` | evidence | `docs/discovery/teardown-ketoko.md:50` |
| M037 | sistem | menu/resource | `tem_stok_min.png` | evidence | `docs/discovery/teardown-ketoko.md:51` |
| M038 | sistem | menu/resource | `abatan.png` | evidence | `docs/discovery/teardown-ketoko.md:52` |
| M039 | sistem | menu/resource | `enis.png` | evidence | `docs/discovery/teardown-ketoko.md:53` |
| M040 | sistem | menu/resource | `enis_sub.png` | evidence | `docs/discovery/teardown-ketoko.md:54` |
| M041 | sistem | menu/resource | `artu_stok.png` | evidence | `docs/discovery/teardown-ketoko.md:55` |
| M042 | sistem | menu/resource | `asir.png` | evidence | `docs/discovery/teardown-ketoko.md:56` |
| M043 | sistem | menu/resource | `etokoappl2.png` | evidence | `docs/discovery/teardown-ketoko.md:57` |
| M044 | sistem | menu/resource | `aporan.png` | evidence | `docs/discovery/teardown-ketoko.md:58` |
| M045 | sistem | menu/resource | `og-data.png` | evidence | `docs/discovery/teardown-ketoko.md:59` |
| M046 | sistem | menu/resource | `ogout.png` | evidence | `docs/discovery/teardown-ketoko.md:60` |
| M047 | sistem | menu/resource | `erek.png` | evidence | `docs/discovery/teardown-ketoko.md:61` |
| M048 | sistem | menu/resource | `nu_pengaturan.png` | evidence | `docs/discovery/teardown-ketoko.md:62` |
| M049 | sistem | menu/resource | `ngkir.png` | evidence | `docs/discovery/teardown-ketoko.md:63` |
| M050 | sistem | menu/resource | `elanggan.png` | evidence | `docs/discovery/teardown-ketoko.md:64` |
| M051 | sistem | menu/resource | `embelian.png` | evidence | `docs/discovery/teardown-ketoko.md:65` |
| M052 | sistem | menu/resource | `enjualan.png` | evidence | `docs/discovery/teardown-ketoko.md:66` |
| M053 | sistem | menu/resource | `enjualan_point.png` | evidence | `docs/discovery/teardown-ketoko.md:67` |
| M054 | sistem | menu/resource | `erakitan.png` | evidence | `docs/discovery/teardown-ketoko.md:68` |
| M055 | sistem | menu/resource | `eriode.png` | evidence | `docs/discovery/teardown-ketoko.md:69` |
| M056 | sistem | menu/resource | `esanan.png` | evidence | `docs/discovery/teardown-ketoko.md:70` |
| M057 | sistem | menu/resource | `oint.png` | evidence | `docs/discovery/teardown-ketoko.md:71` |
| M058 | sistem | menu/resource | `rintmob.png` | evidence | `docs/discovery/teardown-ketoko.md:72` |
| M059 | sistem | menu/resource | `eturbeli.png` | evidence | `docs/discovery/teardown-ketoko.md:73` |
| M060 | sistem | menu/resource | `eturjual.png` | evidence | `docs/discovery/teardown-ketoko.md:74` |
| M061 | sistem | menu/resource | `ales.png` | evidence | `docs/discovery/teardown-ketoko.md:75` |
| M062 | sistem | menu/resource | `atuan.png` | evidence | `docs/discovery/teardown-ketoko.md:76` |
| M063 | sistem | menu/resource | `ervice_order.png` | evidence | `docs/discovery/teardown-ketoko.md:77` |
| M064 | sistem | menu/resource | `hare_128.png` | evidence | `docs/discovery/teardown-ketoko.md:78` |
| M065 | sistem | menu/resource | `hareinfo.png` | evidence | `docs/discovery/teardown-ketoko.md:79` |
| M066 | sistem | menu/resource | `ticky_note.png` | evidence | `docs/discovery/teardown-ketoko.md:80` |
| M067 | sistem | menu/resource | `upplier.png` | evidence | `docs/discovery/teardown-ketoko.md:81` |
| M068 | sistem | menu/resource | `eknisi.png` | evidence | `docs/discovery/teardown-ketoko.md:82` |
| M069 | sistem | menu/resource | `erminal.png` | evidence | `docs/discovery/teardown-ketoko.md:83` |
| M070 | sistem | menu/resource | `ransfer_item.png` | evidence | `docs/discovery/teardown-ketoko.md:84` |
| M071 | sistem | menu/resource | `nit_service.png` | evidence | `docs/discovery/teardown-ketoko.md:85` |
| M072 | sistem | menu/resource | `pdate.png` | evidence | `docs/discovery/teardown-ketoko.md:86` |
| M073 | sistem | menu/resource | `pload.png` | evidence | `docs/discovery/teardown-ketoko.md:87` |
| M074 | sistem | menu/resource | `serakses01.png` | evidence | `docs/discovery/teardown-ketoko.md:88` |
| M075 | sistem | menu/resource | `ilayah.png` | evidence | `docs/discovery/teardown-ketoko.md:89` |
| M076 | sistem | menu/resource | `.png` | evidence | `docs/discovery/teardown-ketoko.md:90` |
| R001 | laporan | laporan | `aporan` | evidence | `docs/discovery/teardown-ketoko.md:94` |
| R002 | akuntansi-kas | laporan | `aporan Buku Bantu Hutang` | evidence | `docs/discovery/teardown-ketoko.md:95` |
| R003 | akuntansi-kas | laporan | `aporan Buku Besar` | evidence | `docs/discovery/teardown-ketoko.md:96` |
| R004 | penjualan | laporan | `aporan Buku Pembantu Piutang` | evidence | `docs/discovery/teardown-ketoko.md:97` |
| R005 | akuntansi-kas | laporan | `aporan Daftar Perkiraan` | evidence | `docs/discovery/teardown-ketoko.md:98` |
| R006 | service | laporan | `aporan Daftar Teknisi` | evidence | `docs/discovery/teardown-ketoko.md:99` |
| R007 | service | laporan | `aporan Daftar Unit Service` | evidence | `docs/discovery/teardown-ketoko.md:100` |
| R008 | akuntansi-kas | laporan | `aporan Data Aset` | evidence | `docs/discovery/teardown-ketoko.md:101` |
| R009 | akuntansi-kas | laporan | `aporan Data Jurnal` | evidence | `docs/discovery/teardown-ketoko.md:102` |
| R010 | akuntansi-kas | laporan | `aporan Deposit` | evidence | `docs/discovery/teardown-ketoko.md:103` |
| R011 | penjualan | laporan | `aporan Deposit Pelanggan` | evidence | `docs/discovery/teardown-ketoko.md:104` |
| R012 | pembelian | laporan | `aporan Deposit Supplier` | evidence | `docs/discovery/teardown-ketoko.md:105` |
| R013 | akuntansi-kas | laporan | `aporan Grafik Kas` | evidence | `docs/discovery/teardown-ketoko.md:106` |
| R014 | penjualan | laporan | `aporan Grafik Penjualan Harian` | evidence | `docs/discovery/teardown-ketoko.md:107` |
| R015 | akuntansi-kas | laporan | `aporan Hutang` | evidence | `docs/discovery/teardown-ketoko.md:108` |
| R016 | akuntansi-kas | laporan | `aporan Hutang Beredar` | evidence | `docs/discovery/teardown-ketoko.md:109` |
| R017 | inventory | laporan | `aporan Item Keluar` | evidence | `docs/discovery/teardown-ketoko.md:110` |
| R018 | inventory | laporan | `aporan Item Masuk` | evidence | `docs/discovery/teardown-ketoko.md:111` |
| R019 | inventory | laporan | `aporan Item Opname` | evidence | `docs/discovery/teardown-ketoko.md:112` |
| R020 | inventory | laporan | `aporan Item Tidak Laku` | evidence | `docs/discovery/teardown-ketoko.md:113` |
| R021 | inventory | laporan | `aporan Item Transfer` | evidence | `docs/discovery/teardown-ketoko.md:114` |
| R022 | akuntansi-kas | laporan | `aporan Kas` | evidence | `docs/discovery/teardown-ketoko.md:115` |
| R023 | akuntansi-kas | laporan | `aporan Kas Keluar` | evidence | `docs/discovery/teardown-ketoko.md:116` |
| R024 | akuntansi-kas | laporan | `aporan Kas Masuk` | evidence | `docs/discovery/teardown-ketoko.md:117` |
| R025 | akuntansi-kas | laporan | `aporan Kas Transfer` | evidence | `docs/discovery/teardown-ketoko.md:118` |
| R026 | akuntansi-kas | laporan | `aporan Keuangan` | evidence | `docs/discovery/teardown-ketoko.md:119` |
| R027 | penjualan | laporan | `aporan Komisi Sales` | evidence | `docs/discovery/teardown-ketoko.md:120` |
| R028 | service | laporan | `aporan Komisi Teknisi` | evidence | `docs/discovery/teardown-ketoko.md:121` |
| R029 | laporan | laporan | `aporan Laba Jual` | evidence | `docs/discovery/teardown-ketoko.md:122` |
| R030 | master-data | laporan | `aporan Master` | evidence | `docs/discovery/teardown-ketoko.md:123` |
| R031 | akuntansi-kas | laporan | `aporan Mutasi Hutang` | evidence | `docs/discovery/teardown-ketoko.md:124` |
| R032 | inventory | laporan | `aporan Mutasi Item` | evidence | `docs/discovery/teardown-ketoko.md:125` |
| R033 | penjualan | laporan | `aporan Mutasi Piutang` | evidence | `docs/discovery/teardown-ketoko.md:126` |
| R034 | akuntansi-kas | laporan | `aporan Pembayaran E-Money` | evidence | `docs/discovery/teardown-ketoko.md:127` |
| R035 | akuntansi-kas | laporan | `aporan Pembayaran Hutang` | evidence | `docs/discovery/teardown-ketoko.md:128` |
| R036 | akuntansi-kas | laporan | `aporan Pembayaran Kartu Bayar` | evidence | `docs/discovery/teardown-ketoko.md:129` |
| R037 | penjualan | laporan | `aporan Pembayaran Komisi Sales` | evidence | `docs/discovery/teardown-ketoko.md:130` |
| R038 | penjualan | laporan | `aporan Pembayaran Piutang` | evidence | `docs/discovery/teardown-ketoko.md:131` |
| R039 | pembelian | laporan | `aporan Pembelian` | evidence | `docs/discovery/teardown-ketoko.md:132` |
| R040 | pembelian | laporan | `aporan Pembelian Per Item` | evidence | `docs/discovery/teardown-ketoko.md:133` |
| R041 | penjualan | laporan | `aporan Penjualan` | evidence | `docs/discovery/teardown-ketoko.md:134` |
| R042 | penjualan | laporan | `aporan Penjualan per Item` | evidence | `docs/discovery/teardown-ketoko.md:135` |
| R043 | pembelian | laporan | `aporan Penjualan per Supplier` | evidence | `docs/discovery/teardown-ketoko.md:136` |
| R044 | akuntansi-kas | laporan | `aporan Penyusutan` | evidence | `docs/discovery/teardown-ketoko.md:137` |
| R045 | inventory | laporan | `aporan Perakitan` | evidence | `docs/discovery/teardown-ketoko.md:138` |
| R046 | inventory | laporan | `aporan Perakitan Per Item` | evidence | `docs/discovery/teardown-ketoko.md:139` |
| R047 | inventory | laporan | `aporan Persediaan` | evidence | `docs/discovery/teardown-ketoko.md:140` |
| R048 | inventory | laporan | `aporan Pesanan Item Transfer` | evidence | `docs/discovery/teardown-ketoko.md:141` |
| R049 | pembelian | laporan | `aporan Pesanan Pembelian` | evidence | `docs/discovery/teardown-ketoko.md:142` |
| R050 | penjualan | laporan | `aporan Pesanan Penjualan` | evidence | `docs/discovery/teardown-ketoko.md:143` |
| R051 | inventory | laporan | `aporan Pesanan Perakitan` | evidence | `docs/discovery/teardown-ketoko.md:144` |
| R052 | penjualan | laporan | `aporan Piutang` | evidence | `docs/discovery/teardown-ketoko.md:145` |
| R053 | penjualan | laporan | `aporan Piutang Beredar` | evidence | `docs/discovery/teardown-ketoko.md:146` |
| R054 | penjualan | laporan | `aporan Piutang Per Sales` | evidence | `docs/discovery/teardown-ketoko.md:147` |
| R055 | penjualan | laporan | `aporan Piutang Per Wilayah` | evidence | `docs/discovery/teardown-ketoko.md:148` |
| R056 | penjualan | laporan | `aporan Point Pelanggan` | evidence | `docs/discovery/teardown-ketoko.md:149` |
| R057 | inventory | laporan | `aporan Proses Jadi` | evidence | `docs/discovery/teardown-ketoko.md:150` |
| R058 | inventory | laporan | `aporan Proses Jadi Per Item` | evidence | `docs/discovery/teardown-ketoko.md:151` |
| R059 | pembelian | laporan | `aporan Retur Pembelian` | evidence | `docs/discovery/teardown-ketoko.md:152` |
| R060 | penjualan | laporan | `aporan Retur Penjualan` | evidence | `docs/discovery/teardown-ketoko.md:153` |
| R061 | service | laporan | `aporan Riwayat Unit Service` | evidence | `docs/discovery/teardown-ketoko.md:154` |
| R062 | service | laporan | `aporan Service` | evidence | `docs/discovery/teardown-ketoko.md:155` |
| R063 | service | laporan | `aporan Service Order (SPK)` | evidence | `docs/discovery/teardown-ketoko.md:156` |
| R064 | inventory | laporan | `aporan Stok Alokasi` | evidence | `docs/discovery/teardown-ketoko.md:157` |
| R065 | akuntansi-kas | laporan | `aporan Umur Hutang` | evidence | `docs/discovery/teardown-ketoko.md:158` |
| R066 | penjualan | laporan | `aporan Umur Piutang` | evidence | `docs/discovery/teardown-ketoko.md:159` |
| C001 | hardware | config key | `ustDispSetData.KASIR_CUSTDISP_AKTIF` | evidence | `docs/discovery/teardown-ketoko.md:163` |
| C002 | hardware | config key | `ustDispSetData.KASIR_CUSTDISP_DEVICE` | evidence | `docs/discovery/teardown-ketoko.md:164` |
| C003 | hardware | config key | `ustDispSetData.KASIR_CUSTDISP_DISPNAME` | evidence | `docs/discovery/teardown-ketoko.md:165` |
| C004 | hardware | config key | `ustDispSetData.KASIR_CUSTDISP_DISPNAME_PR` | evidence | `docs/discovery/teardown-ketoko.md:166` |
| C005 | hardware | config key | `ustDispSetData.KASIR_CUSTDISP_INTERFACE` | evidence | `docs/discovery/teardown-ketoko.md:167` |
| C006 | hardware | config key | `ustDispSetData.KASIR_CUSTDISP_KETR1` | evidence | `docs/discovery/teardown-ketoko.md:168` |
| C007 | hardware | config key | `ustDispSetData.KASIR_CUSTDISP_KETR2` | evidence | `docs/discovery/teardown-ketoko.md:169` |
| C008 | hardware | config key | `ustDispSetData.KASIR_CUSTDISP_OPTION` | evidence | `docs/discovery/teardown-ketoko.md:170` |
| C009 | hardware | config key | `ustDispSetData.KASIR_CUSTDISP_PARITY` | evidence | `docs/discovery/teardown-ketoko.md:171` |
| C010 | hardware | config key | `ustDispSetData.KASIR_CUSTDISP_PORT` | evidence | `docs/discovery/teardown-ketoko.md:172` |
| C011 | hardware | config key | `iniPrinterData.CMP_LOGO_KASIR_RATIO` | evidence | `docs/discovery/teardown-ketoko.md:173` |
| C012 | config | config key | `engaturanUmumData.CFG_AKTIF_PEMBULATAN_VIEW` | evidence | `docs/discovery/teardown-ketoko.md:174` |
| C013 | master-data | config key | `engaturanUmumData.CFG_ITEM_PEMBULATAN` | evidence | `docs/discovery/teardown-ketoko.md:175` |
| C014 | akuntansi-kas | config key | `engaturanUmumData.CFG_PILIHAN_BIAYA` | evidence | `docs/discovery/teardown-ketoko.md:176` |
| C015 | penjualan | config key | `engaturanUmumData.CFG_TAMPILHUPI_VIEW` | evidence | `docs/discovery/teardown-ketoko.md:177` |
| C016 | akuntansi-kas | config key | `engaturanUmumData.DEFAULT_PAJAK` | evidence | `docs/discovery/teardown-ketoko.md:178` |
| C017 | config | config key | `engaturanUmumData.DEF_JATUH_TEMPO` | evidence | `docs/discovery/teardown-ketoko.md:179` |
| C018 | config | config key | `engaturanUmumData.DEF_PEL_UMUM` | evidence | `docs/discovery/teardown-ketoko.md:180` |
| C019 | master-data | config key | `engaturanUmumData.DESIGN_REPORT_VIEW` | evidence | `docs/discovery/teardown-ketoko.md:181` |
| C020 | inventory | config key | `engaturanUmumData.DIGIT_BERAT_TIMBANGAN` | evidence | `docs/discovery/teardown-ketoko.md:182` |
| C021 | inventory | config key | `engaturanUmumData.DIGIT_FLAG_TIMBANGAN` | evidence | `docs/discovery/teardown-ketoko.md:183` |
| C022 | inventory | config key | `engaturanUmumData.DIGIT_KD_ITEM_TIMBANGAN` | evidence | `docs/discovery/teardown-ketoko.md:184` |
| C023 | inventory | config key | `engaturanUmumData.FLAG_TIMBANGAN1` | evidence | `docs/discovery/teardown-ketoko.md:185` |
| C024 | inventory | config key | `engaturanUmumData.FLAG_TIMBANGAN2` | evidence | `docs/discovery/teardown-ketoko.md:186` |
| C025 | inventory | config key | `engaturanUmumData.FLAG_TIMBANGAN3` | evidence | `docs/discovery/teardown-ketoko.md:187` |
| C026 | inventory | config key | `engaturanUmumData.FLAG_TIMBANGAN_STATUS_VIEW` | evidence | `docs/discovery/teardown-ketoko.md:188` |
| C027 | master-data | config key | `engaturanUmumData.ITEM_MODE_BARIS` | evidence | `docs/discovery/teardown-ketoko.md:189` |
| C028 | master-data | config key | `engaturanUmumData.ITEM_MODE_EDIT` | evidence | `docs/discovery/teardown-ketoko.md:190` |
| C029 | master-data | config key | `engaturanUmumData.ITEM_MODE_TAMPIL` | evidence | `docs/discovery/teardown-ketoko.md:191` |
| C030 | inventory | config key | `engaturanUmumData.ITEM_TBG_GR` | evidence | `docs/discovery/teardown-ketoko.md:192` |
| C031 | inventory | config key | `engaturanUmumData.ITEM_TBG_KG` | evidence | `docs/discovery/teardown-ketoko.md:193` |
| C032 | master-data | config key | `engaturanUmumData.JML_DIGIT_HARGA` | evidence | `docs/discovery/teardown-ketoko.md:194` |
| C033 | master-data | config key | `engaturanUmumData.JML_DIGIT_JUMLAH` | evidence | `docs/discovery/teardown-ketoko.md:195` |
| C034 | akuntansi-kas | config key | `engaturanUmumData.JML_DIGIT_PAJAK` | evidence | `docs/discovery/teardown-ketoko.md:196` |
| C035 | penjualan | config key | `engaturanUmumData.JML_DIGIT_POT` | evidence | `docs/discovery/teardown-ketoko.md:197` |
| C036 | master-data | config key | `engaturanUmumData.LIMIT_PAGE_SEARCH` | evidence | `docs/discovery/teardown-ketoko.md:198` |
| C037 | penjualan | config key | `engaturanUmumData.MIN_PROFIT_JUAL` | evidence | `docs/discovery/teardown-ketoko.md:199` |
| C038 | config | config key | `engaturanUmumData.MODE_DEPOSIT_DEPT` | evidence | `docs/discovery/teardown-ketoko.md:200` |
| C039 | penjualan | config key | `engaturanUmumData.MODE_INPUT_HUPI` | evidence | `docs/discovery/teardown-ketoko.md:201` |
| C040 | penjualan | config key | `engaturanUmumData.MODE_INPUT_KASIR` | evidence | `docs/discovery/teardown-ketoko.md:202` |
| C041 | penjualan | config key | `engaturanUmumData.MODE_INPUT_KODEITEM_BARCODE` | evidence | `docs/discovery/teardown-ketoko.md:203` |
| C042 | inventory | config key | `engaturanUmumData.MODE_INPUT_TRF_ITEM` | evidence | `docs/discovery/teardown-ketoko.md:204` |
| C043 | config | config key | `engaturanUmumData.MODE_LACI_STATUS_VIEW` | evidence | `docs/discovery/teardown-ketoko.md:205` |
| C044 | config | config key | `engaturanUmumData.MODE_MODUL_TERBUKA` | evidence | `docs/discovery/teardown-ketoko.md:206` |
| C045 | config | config key | `engaturanUmumData.MODE_PILIH_ITEM_TRS` | evidence | `docs/discovery/teardown-ketoko.md:207` |
| C046 | config | config key | `engaturanUmumData.MODE_PISAH_NOTRANS_VIEW` | evidence | `docs/discovery/teardown-ketoko.md:208` |
| C047 | penjualan | config key | `engaturanUmumData.MODE_POT_RET_HUPI` | evidence | `docs/discovery/teardown-ketoko.md:209` |
| C048 | master-data | config key | `engaturanUmumData.MSTR_EDIT_SHOW_VIEW` | evidence | `docs/discovery/teardown-ketoko.md:210` |
| C049 | penjualan | config key | `engaturanUmumData.OPSI_CEK_POTBAYAR_KREDIT` | evidence | `docs/discovery/teardown-ketoko.md:211` |
| C050 | config | config key | `engaturanUmumData.OPSI_TAMPIL_STS_BYR_LNS_VIEW` | evidence | `docs/discovery/teardown-ketoko.md:212` |
| C051 | penjualan | config key | `engaturanUmumData.OPSI_TERMHRG_TAMPILGAMBAR_VIEW` | evidence | `docs/discovery/teardown-ketoko.md:213` |
| C052 | inventory | config key | `engaturanUmumData.OPSI_TERMHRG_TAMPILSTOK_VIEW` | evidence | `docs/discovery/teardown-ketoko.md:214` |
| C053 | config | config key | `engaturanUmumData.OPSI_TMPL_LABELSUPEL_VIEW` | evidence | `docs/discovery/teardown-ketoko.md:215` |
| C054 | config | config key | `engaturanUmumData.PIL_OPSI_NILAI_PEMBULATAN` | evidence | `docs/discovery/teardown-ketoko.md:216` |
| C055 | akuntansi-kas | config key | `engaturanUmumData.PJKPPN_TO_HPP` | evidence | `docs/discovery/teardown-ketoko.md:217` |
| C056 | inventory | config key | `engaturanUmumData.SET_AKUN_PERS_GUDANG_VIEW` | evidence | `docs/discovery/teardown-ketoko.md:218` |
| C057 | config | config key | `engaturanUmumData.SET_ALAMAT_LOGIN_KANTOR_VIEW` | evidence | `docs/discovery/teardown-ketoko.md:219` |
| C058 | akuntansi-kas | config key | `engaturanUmumData.SET_JENIS_PAJAK` | evidence | `docs/discovery/teardown-ketoko.md:220` |
| C059 | akuntansi-kas | config key | `engaturanUmumData.SET_TIPE_PPN` | evidence | `docs/discovery/teardown-ketoko.md:221` |
| C060 | config | config key | `engaturanUmumData.SHOW_IMAGE_TRS_VIEW` | evidence | `docs/discovery/teardown-ketoko.md:222` |
| C061 | inventory | config key | `engaturanUmumData.STOK_CEK_HABIS` | evidence | `docs/discovery/teardown-ketoko.md:223` |
| C062 | config | config key | `engaturanUmumData.TIME_ZONE` | evidence | `docs/discovery/teardown-ketoko.md:224` |
| C063 | inventory | config key | `engaturanUmumData.TRS_BATCHEXP_VIEW` | evidence | `docs/discovery/teardown-ketoko.md:225` |
| C064 | config | config key | `engaturanUmumData.TRS_EDIT_SHOW_VIEW` | evidence | `docs/discovery/teardown-ketoko.md:226` |
| C065 | config | config key | `engaturanUmumData.TRS_ITEM_ACCPNOL` | evidence | `docs/discovery/teardown-ketoko.md:227` |
| C066 | penjualan | config key | `engaturanUmumData.TRS_JUAL_GNTI_PEL` | evidence | `docs/discovery/teardown-ketoko.md:228` |
| C067 | penjualan | config key | `engaturanUmumData.TRS_JUAL_KONFIRM_HP_VIEW` | evidence | `docs/discovery/teardown-ketoko.md:229` |
| C068 | config | config key | `engaturanUmumData.TRS_KETDET_VIEW` | evidence | `docs/discovery/teardown-ketoko.md:230` |
| C069 | inventory | config key | `engaturanUmumData.TRS_KONFIRM_STOK_HABIS` | evidence | `docs/discovery/teardown-ketoko.md:231` |
| C070 | config | config key | `engaturanUmumData.TRS_MEREK_VIEW` | evidence | `docs/discovery/teardown-ketoko.md:232` |
| C071 | config | config key | `engaturanUmumData.TRS_SALES_VIEW` | evidence | `docs/discovery/teardown-ketoko.md:233` |
| H001 | hardware | hardware | Cetak/desain barcode produk | evidence | `docs/discovery/teardown-ketoko.md:315`, `:329`, `:334`, `:339`, `:344` |
| H002 | hardware | hardware | Cetak barcode diskon/periode promo | evidence | `docs/discovery/teardown-ketoko.md:335`, `:336` |
| H003 | hardware | hardware | Kode barcode per satuan item | evidence | `docs/discovery/teardown-ketoko.md:313`, `:322-327`, `:343` |
| H004 | hardware | hardware | Barcode timbangan berat | evidence | `docs/discovery/teardown-ketoko.md:182-188`, `:342` |
| H005 | hardware | hardware | Customer display kasir | evidence | `docs/discovery/teardown-ketoko.md:163-172`, `:316`, `:338`, `:345-351` |
| H006 | hardware | hardware | Cash drawer / kas laci | evidence | `docs/discovery/teardown-ketoko.md:317`, `:328`, `:330-333` |
| H007 | hardware | hardware | Printer thermal POS untuk struk | evidence | `docs/discovery/teardown-ketoko.md:314`, `:318`, `:337`, `:340-341`; `docs/discovery/what-i-understand.md:26`, `:29` |
| H008 | hardware | hardware | Printer besar untuk faktur | evidence | `docs/discovery/what-i-understand.md:27`, `:29` |
| H009 | hardware | hardware | Barcode scanner sebagai input kasir | evidence | `docs/discovery/what-i-understand.md:28-29` |

## Catatan rekonsiliasi

- **Menu/resource 76 exact.** Beberapa resource adalah ikon aksi/UI umum (`add.png`, `edit.png`, `x.png`), bukan fitur bisnis independen. Tetap dimasukkan karena teardown menghitung resource PNG sebagai peta menu/fitur; matrix adalah inventaris evidence, bukan kurasi desain.
- **Laporan 66 exact.** Satu row adalah label generik `Laporan`; 65 sisanya nama laporan spesifik. Label generik tetap dimasukkan agar rekonsiliasi dengan teardown exact.
- **Config key 71 exact.** Config key belum berarti fitur user-facing satu-ke-satu; beberapa key adalah opsi teknis/view. Mereka tetap inventory permukaan kustomisasi.
- **Hardware 9 distilled, bukan 40.** Angka 40 di teardown adalah jumlah string evidence mentah, bukan fitur. String itu berisi duplikat, label UI, config fragment, resource path, dan fungsi printer. Matrix men-distill menjadi fitur hardware yang punya evidence, plus observasi hardware toko di `what-i-understand.md`.
- Semua row berstatus `evidence`. Tidak ada desain/spec yang dibuat di modul ini.
