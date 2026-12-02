# Cetak Struk/Nota — Bedah Sistem Print Ketoko

**Tanggal:** 2026-12-02
**Evidence:** bundle web POS `pos.ketoko.co.id` (main.js 754KB + vendor.js 3.5MB, plaintext JavaScript) + binary desktop `KetokoD.exe` v2.3.0.0 (SHA-256 `2d5686…1062a`, artifact REA `ev_8f1ce196…`)
**Metode:** static-only, tanpa login produksi

---

## Bagian 1 — Arsitektur print web POS: masalah browser diakali dengan tiga+satukanal

### 1.1 Masalah fundamental

Browser tidak bisa mengakses printer thermal ESC/POS secara langsung — tidak ada raw USB/serial/network printing dari sandbox JavaScript. `window.print` hanya menghasilkan print dialog sistem ke printer PDF/kertas biasa, tidak cocok untuk struk thermal 58/80mm dengan autocutter dan cash drawer kick.

Bukti di bundle: **tidak ada satu pun** penggunaan `window.print`, jsPDF client-side, pdfmake, QZ Tray, WebUSB, WebBluetooth, atau WebSerial di seluruh bundle web POS. Vendor menyelesaikan masalah ini dengan arsitektur multi-kanal:

### 1.2 Kanal A — Ketoko POS Printer Service (bridge lokal HTTP)

Dari evidence plaintext di bundle:

```
Koneksi ke Ketoko POS Printer Service gagal, pastikan sudah terinstall dan aktif.
```

- **Service helper terinstall terpisah di mesin kasir**, expose HTTP endpoint di **`http://localhost:5488`**.
- Endpoint yang terlihat literal: `POST /readconf` — web client membaca konfigurasi printer **dari service lokal**, bukan dari cloud.
- Config printer bersifat **machine-local**: array JSON `{confname, confvalue}` disimpan service, disinkronkan ke app state saat boot (`ReadDataFromService`).
- Pengiriman print job memakai dua teknik:
  1. **XHR POST** (`sendDataAsyncPrint`, timeout 5 detik) — untuk komunikasi dua arah seperti readconf; berarti service mengirim header CORS yang mengizinkan origin `pos.ketoko.co.id`.
  2. **Hidden form POST ke iframe tersembunyi** (`sendPrint` membuat `<input name="data_print">` di form tak terlihat, `target="dummyframe"`) — teknik fire-and-forget yang **kebal CORS** karena tidak perlu membaca response. Form submit cross-origin selalu diizinkan browser.

### 1.3 Kanal B — notifikasi ke device mobile

```
Kirim Nota Notification berhasil, silahkan cek device mobile anda...
GAGAL Kirim Nota Notification, Pesan Error : ...
```

Print job bisa diteruskan sebagai **push notification ke aplikasi mobile** (keluarga Ketoko Shop) — pola yang masuk akal untuk printer thermal Bluetooth yang memang umumnya dipairing ke HP/tablet, bukan PC. Web client berperan sebagai sumber perintah; device mobile yang mengeksekusi print fisik.

### 1.4 Kanal C — PDF struk via WhatsApp (struk digital)

Ditemukan method `SendBuktiPDFWA` dengan field dialog: `nohp` (nomor HP), `NamaSupel` (nama pelanggan/supplier), `filerep` (file report), `modsql`. Artinya: **server cloud meng-generate PDF struk**, lalu dikirim ke nomor WhatsApp pelanggan — struk digital native, tanpa printer sama sekali. Ini kanal ketiga yang sekaligus fitur e-receipt.

### 1.5 Kanal D — laporan server-side

`onCetakClicked` membuka popup **"Pilihan Cetak"** dengan `ModulName="REP"` — laporan/printout dimodelkan sebagai modul report server-side yang dipilih user. Konsisten dengan `filerep`: rendering report terjadi di server, output kemungkinan PDF yang tampil di browser untuk kemudian di-print user lewat dialog browser biasa (untuk laporan A4/halaman, bukan struk thermal).

### 1.6 Peta arsitektur

```
┌─ web POS (browser sandbox) ─────────────────────┐
│                                                  │
│  struk thermal ──XHR/form POST──► localhost:5488 │──► printer USB/IP/BT + drawer kick + cutter
│  (Ketoko POS Printer Service, install terpisah)  │
│                                                  │
│  struk ──push notif──► aplikasi mobile ──────────┼──► printer BT thermal
│                                                  │
│  struk digital ──server PDF──► WhatsApp API ─────┼──► WA pelanggan
│                                                  │
│  laporan ──server REP──► PDF di browser ─────────┼──► print dialog biasa
└──────────────────────────────────────────────────┘
```

## Bagian 2 — Seberapa customizable template struk

### 2.1 Permukaan konfigurasi (11 key disinkronkan dari service lokal)

| Key | Fungsi | Catatan |
|---|---|---|
| `PRT_TIPE_KONEKSI` | jenis koneksi printer | default `"1"`; cluster PRT_* punya IP+port, USB device, dan **Bluetooth address+name** — tiga transport didukung |
| `PRT_UKURAN_KERTAS` | ukuran kertas | kemungkinan 58/80mm |
| `PRT_JML_PRINT_NOTA` | jumlah copy struk per transaksi | default `1` |
| `PRT_JML_BARIS_KOSONG` | baris kosong di akhir struk | default `2` — ruang sobek/feed |
| `PRT_KETERANGAN` | **teks footer custom** | default `"Terima Kasih telah berbelanja di toko kami."` — user bisa ganti |
| `PRT_ALIGN_HEADER` / `PRT_ALIGN_FOOTER` | alignment header/footer | default `"2"`/`"1"` — kiri/tengah/kanan terpisah per zona |
| `PRT_LOGO_AKTIF` | logo di struk on/off | terkait `CMP_LOGO_KASIR` + `CMP_LOGO_KASIR_RATIO` (skala logo) |
| `PRT_AUTOCUTTER` | cutter otomatis | hardware thermal |
| `PRT_CASHDRAWER` | kick laci kasir | drawer terbuka lewat printer (standar ESC/POS `ESC p`) |
| `PRT_OPSI_BARIS` | opsi baris | detail layout baris item |

Identitas toko di header datang dari master perusahaan (`CMP_NAMA`, `CMP_ALAMAT1/2`, `CMP_TELP`, dsb.) — satu sumber untuk semua output.

### 2.2 Penilaian kustomisasi: template struk **setengah-terstruktur**

Yang bisa dikustomisasi user: footer text bebas, alignment zona, logo + rasio, identitas toko (via master), jumlah copy, trailing blank lines, ukuran kertas. Yang **tidak** terlihat bisa diubah user: struktur body struk (urutan kolom item, posisi total/potongan/pajak, format baris) — tidak ada evidence template layout editor untuk struk thermal di bundle web.

**Kontras dengan laporan:** desktop binary mengandung tipe `ReportDesigner*` lengkap (`ReportDesignerBusinessObjects`, `ReportDesignerDataSources`, `ReportDesignerDictionaryActions` — penamaan khas engine report pihak ketiga, kemungkinan Stimulsoft/FastReport). Ditambah key `DESIGN_REPORT` di konfigurasi — **laporan (bukan struk) punya designer template penuh** di desktop. Struk thermal sengaja dijaga tetap sederhana/terstruktur; laporan yang boleh dikustomisasi bebas.

### 2.3 Hardware pendukung lain di evidence

- **Customer display** (pole display): tipe managed `custdisplay`, `CustDispSetData`, `rbCustDisplay`, `tabCustDisplay` di desktop + 4 layar `custdisplay/` (device, setting, kasir monitor display, test display). Kasir monitor display berarti ada layar kedua opsional menghadap pelanggan.
- **Timbangan digital** (`FLAG_TIMBANGAN`, `DIGIT_FLAG_TIMBANGAN`) — integrasi timbangan untuk item timbang.
- **Mini printer settings** — route `/miniprinter` khusus di web + modul `PengaturanMiniPrinterModule`.

---

## Bagian 3 — Implikasi untuk KasirSendiri (web-based)

### 3.1 Keputusan arsitektur yang harus ditiru

1. **Print thermal dari browser WAJIB lewat bridge lokal atau perantara device** — tidak ada jalan lain. Ketoko membuktikan pola bridge HTTP localhost bekerja di produksi. Untuk KasirSendiri: service/helper lokal kecil (atau companion app) yang expose endpoint localhost, web app POST struk ke sana.
2. **Konfigurasi printer milik mesin, bukan cloud/akun** — printer adalah properti fisik workstation. Ketoko menyimpannya di service lokal dan web app membaca via readconf. Menyimpan PRT_* di cloud per-user akan salah sasaran: kasir berganti mesin berarti printer berbeda.
3. **Teknik pengiriman:** XHR dengan CORS di service untuk yang butuh response; form POST tersembunyi ke iframe untuk fire-and-forget. Dua-duanya terbukti di produksi.
4. **Pisahkan struk thermal dari laporan.** Struk: template terstruktur-setengah-fixed, cepat, raw ESC/POS via bridge. Laporan: render server-side → PDF → print dialog browser biasa sudah cukup — tidak perlu bridge.

### 3.2 Yang bisa diperbaiki dari desain Ketoko

1. **Kanal digital sebagai first-class citizen.** Ketoko punya WhatsApp PDF + push ke mobile, tapi keduanya terlihat sebagai tambahan, bukan jalur utama. KasirSendiri bisa menjadikan struk digital (WA/link/QR di struk fisik) jalur default — mengurangi ketergantungan hardware sama sekali. Ini sekaligus diferensiasi.
2. **Ketergantungan service terinstal adalah friction.** "pastikan sudah terinstall dan aktif" adalah pesan error yang pasti sering muncul di lapangan — service mati/tidak terinstall = kasir tidak bisa print. Alternatif modern yang layak dievaluasi untuk KasirSendiri:
   - **WebUSB/WebSerial** untuk printer yang mendukung (Chrome, tanpa install apa pun) — keterbatasan: tidak semua printer thermal expose profil yang kompatibel, dan tidak berlaku untuk printer network/shared Windows.
   - **RawBT-style intent** hanya berlaku Android.
   - Bridge tetap dibutuhkan sebagai fallback universal — tapi bisa dibuat zero-config dengan auto-reconnect dan status indikator di UI kasir.
3. **Kustomisasi struk setengah-terstruktur adalah batas yang masuk akal untuk ditiru** — footer/alignment/logo/copy count cukup untuk 95% toko; full template designer untuk struk thermal adalah kompleksitas yang tidak perlu (Ketoko sendiri hanya menyediakan designer untuk laporan). Rekomendasi: template struk fixed-terstruktur + zona custom (header identitas, footer bebas multi-baris, logo, alignment) persis seperti Ketoko, plus satu kelebihan: **multi-template bernama** (mis. template toko utama vs cabang, atau template dengan/tanpa harga untuk gift receipt).

### 3.3 Checklist fitur parity cetak untuk KasirSendiri

| Fitur | Evidence Ketoko | Prioritas tiru |
|---|---|---|
| Bridge print lokal (localhost HTTP) | `localhost:5488` + readconf | wajib |
| Konfigurasi per-mesin (koneksi IP/USB/BT, ukuran kertas, cutter, drawer) | 11 key PRT_* | wajib |
| Footer custom + alignment + logo + jumlah copy + baris kosong | `PRT_KETERANGAN` dll. | wajib |
| Kick cash drawer lewat printer | `PRT_CASHDRAWER` | wajib |
| Autocutter | `PRT_AUTOCUTTER` | wajib |
| Struk digital WhatsApp/PDF | `SendBuktiPDFWA` + `filerep` | tinggi — perbaiki jadi first-class |
| Print via device mobile (BT thermal) | notifikasi mobile | sedang — tergantung strategi companion app |
| Laporan server-side → PDF | popup "Pilihan Cetak", ModulName="REP" | wajib |
| Template designer laporan end-user | ReportDesigner* desktop | rendah/b backlog — kompleksitas besar |
| Customer display (pole/second screen) | `custdisplay/*` desktop | backlog |
| Timbangan digital | `FLAG_TIMBANGAN` | backlog |

## Pertanyaan terbuka

1. Apakah payload `data_print` berisi ESC/POS mentah yang dikomposisi client-side, atau data terstruktur yang dirender service? — tidak terbukti static; memengaruhi di mana logika template struk hidup. Dugaan: terstruktur, karena komposisi template lebih mungkin di service/desktop yang sama keluarganya.
2. Format exact endpoint print job di `localhost:5488` selain `/readconf` — path tidak literal di bundle (dibangun dinamis). Perlu observasi network saat print nyata atau analisis binary service-nya.
3. **Sebagian terjawab:** install dir desktop hanya berisi `KetokoD.exe` + uninstaller — **Ketoko POS Printer Service bukan bagian installer desktop**, artifact terpisah (kemungkinan unduhan terpisah atau terbundel jalur lain). Printing desktop sendiri memakai `DevExpress.Printing.v16.2` — jadi ada dua implementasi print berbeda: DevExpress printing (desktop) dan service bridge HTTP (web/mobile). Yang belum terjawab: apakah keduanya berbagi logika template struk.
4. Auto-print setelah transaksi kasir vs selalu manual — tidak terbukti static di web (satu hit `setelah…cetak` tidak cukup kuat).
5. Isi exact `PRT_OPSI_BARIS` dan `PRT_OPSI_PELSES` — detail layout baris item.
6. Apakah cash drawer kick bisa dipicu tanpa print (buka laci manual)? — umumnya ada di kasir, tidak terlihat static.
7. Report designer desktop: engine persisnya (Stimulsoft vs FastReport vs DevExpress) dan apakah template laporan custom ikut tersinkron ke web/cloud.

## Temuan paling mengejutkan

1. **Tidak ada satu pun browser-native printing di seluruh web POS** — bahkan untuk struk. Semua lewat bridge lokal, device mobile, atau PDF server. Vendor sama sekali tidak percaya `window.print` untuk operasional kasir.
2. **Struk digital sudah ada sejak lama**: PDF via WhatsApp (`SendBuktiPDFWA`) + push notifikasi ke device mobile — fitur yang terasa "modern" ternyata sudah native di produk ini.
3. **Konfigurasi printer disimpan di mesin lokal dan disinkronkan saat boot** — keputusan arsitektur yang benar dan mudah terlewat: printer adalah milik workstation, bukan akun.
4. **Struk sengaja setengah-fixed, laporan yang dapat designer penuh** — vendor secara eksplisit memisahkan kompleksitas kustomisasi: template bebas hanya untuk output yang memang butuh (laporan), bukan untuk struk thermal yang harus cepat dan konsisten.
