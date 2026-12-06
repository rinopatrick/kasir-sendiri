# Desain — Reminder Notifikasi Piutang Harian

- Status: draft riset desain, 2026-12-02
- Branch: `docs/piutang-reminder-design`

Batasan: dokumen ini hanya desain; tidak mengimplementasikan kode aplikasi.

## Ringkasan eksekutif

KasirSendiri membutuhkan pengingat piutang yang proaktif tetapi tetap sesuai misi produk: **gratis total, local-first, dan tidak bergantung pada subscription**. Masalah utamanya nyata: aplikasi web lokal tidak dapat mengirim push saat tidak dibuka. Karena itu tidak ada satu mekanisme browser murni yang cukup.

Rekomendasi desain V1 adalah kombinasi tiga lapis:

1. **Digest in-app saat aplikasi dibuka** — wajib, gratis, offline-capable, dan menjadi sumber kebenaran utama.
2. **Scheduler lokal Windows** — opsional tetapi sangat disarankan; memakai Windows Task Scheduler untuk menjalankan agen reminder harian saat aplikasi tertutup selama komputer kasir/server menyala.
3. **Telegram Bot sebagai kanal eksternal pertama** — opt-in, gratis, push mobile andal, dan tidak memerlukan server cloud milik KasirSendiri. Telegram hanya menerima salinan ringkas; database tetap lokal.

Web Push/PWA, WhatsApp resmi, SMS, dan email tidak direkomendasikan sebagai kanal utama V1 karena masing-masing memerlukan server/relay yang selalu hidup, biaya pesan, atau konfigurasi/deliverability yang rapuh. Rinciannya ada pada bagian kandidat delivery.

## Konteks produk dan fakta operasional

Dokumen ini mengambil konteks dari:

- `docs/discovery/behavior/piutang-pelanggan-kredit.md` — piutang harus tetap per dokumen sumber, punya sisa, jatuh tempo per dokumen, dan pembayaran cicil multi-dokumen.
- `docs/discovery/behavior/permission-hak-akses.md` — notifikasi per modul/user adalah fondasi yang layak ditiru, tetapi enforcement dan audit KasirSendiri harus lebih ketat.
- `docs/decisions/0008-produk-pos-ritel-generik.md` — tidak ada hardcode spesifik toko; semua policy harus configurable dan dependency berbayar tidak boleh menjadi syarat fitur inti.
- `docs/decisions/0009-payment-ppob-remote-visibility.md` — remote visibility dari mana saja adalah kebutuhan owner, tetapi arsitektur remote access masih pertanyaan terbuka.
- Konteks owner: pelanggan kredit dominan institusi/perusahaan, tempo umum 30 hari dan ada yang 10 hari, pembayaran sering terjadi setelah pelanggan menghubungi owner lalu transfer, pencatatan sering terlambat, dan pelanggan bermasalah biasanya di-hold dari transaksi baru.

Konsekuensi terpenting: reminder jangan diperlakukan sebagai fakta hukum mutlak "pelanggan belum bayar", melainkan **"per data aplikasi sampai waktu hitung tertentu"**. UI dan pesan harus membantu owner menindaklanjuti serta memperbaiki data dengan cepat.

## 1. Kandidat delivery dan evaluasi saat aplikasi tertutup

### Matriks keputusan

| Kandidat | Bisa berjalan saat app web tertutup? | Biaya recurring | Keandalan mobile | Risiko/catatan utama | Rekomendasi |
|---|---:|---:|---:|---|---|
| Digest saat app dibuka | Tidak; baru muncul saat dibuka | Gratis | Baik jika app dibuka | Tidak proaktif | **Wajib V1** |
| Task Scheduler Windows + agen lokal | **Ya, selama Windows/PC menyala** | Gratis | Tidak langsung; butuh kanal keluar | PC mati/tidak ada internet berarti tidak kirim | **V1 opsional-primer** |
| Windows Service | Ya, selama service berjalan | Gratis | Tidak langsung; butuh kanal keluar | Instalasi/permission/service lifecycle lebih kompleks | Roadmap |
| PWA notification + Web Push | Umumnya tidak jika browser/app benar-benar tertutup; push harus lewat push service + application server | Infrastruktur/relay biasanya perlu server | Bervariasi per platform | Butuh server publik/VAPID/push subscription; tidak cocok local-first murni | Bukan V1 |
| PWA badging | Tidak proaktif saat tidak ada proses app/service worker | Gratis | Baik sebagai indikator | Hanya badge, bukan delivery | Pelengkap |
| Email SMTP gratis | Ya jika agen lokal berjalan | Gratis terbatas | Baik | App password/OAuth, spam folder, batas kirim, deliverability | Fallback opsional |
| Telegram Bot | Ya jika agen lokal berjalan | **Gratis** | **Sangat baik** | Bot harus dipairing; data ringkas keluar ke Telegram | **V1 kanal eksternal utama** |
| WhatsApp Business API resmi | Ya jika agen lokal berjalan | **Berbayar per pesan/percakapan** | Sangat baik | Melanggar constraint gratis total | Ditolak untuk inti |
| WhatsApp automation tidak resmi | Teknis mungkin, tetapi tidak stabil/melanggar risiko terms | Tidak jelas | Tidak andal | Risiko akun diblokir | Ditolak |
| SMS gateway | Ya jika agen lokal berjalan | Berbayar | Baik | Biaya per SMS | Ditolak untuk inti |
| ntfy/Gotify self-hosted atau public instance | Ya jika agen lokal berjalan | Gratis jika self-hosted/public | Baik | Butuh server publik atau mempercayakan data ke instance publik | Roadmap teknis |

### Evaluasi teknis per kandidat

#### A. Digest saat aplikasi dibuka

Ini satu-satunya kanal yang sepenuhnya sesuai local-first: tidak ada data keluar, tidak ada dependency eksternal, dan tetap bekerja tanpa internet. Setiap kali aplikasi dibuka atau berganti hari saat aplikasi hidup, reminder engine menghitung ulang dokumen beredar dan menampilkan digest.

Keterbatasannya jelas: tidak proaktif. Jika owner tidak membuka POS, tidak ada pengingat. Karena itu digest ini adalah baseline wajib, bukan solusi penuh.

#### B. Windows Task Scheduler + agen lokal

Windows Task Scheduler adalah komponen bawaan Windows untuk menjalankan task pada waktu/trigger tertentu, termasuk menjalankan task saat user logon atau berdasarkan jadwal. Dokumentasi resmi Microsoft menjelaskan task dapat berjalan berdasarkan trigger dan action yang terdaftar, dan dapat dikonfigurasi berjalan apakah user sedang logon atau tidak, tergantung principal/credential task tersebut.[Microsoft Task Scheduler](https://learn.microsoft.com/en-us/windows/win32/taskschd/task-scheduler-start-page) / [Task security context](https://learn.microsoft.com/en-us/windows/win32/taskschd/security-contexts-for-running-tasks)

Untuk KasirSendiri, pendekatan paling sederhana adalah **user-level scheduled task** yang menjalankan CLI lokal, misalnya `kasir-sendiri-reminders.exe --daily`, pada jam operasional. CLI membaca database lokal yang sama, menghitung due reminder, lalu mengirim keluar melalui kanal yang diaktifkan.

Keunggulan dibanding Windows Service:

- tidak perlu installer service/account service;
- lebih mudah diperiksa owner lewat Task Scheduler;
- dapat dibatasi hanya saat user tertentu logon;
- dapat dibuat/diubah/dihapus dari setup wizard;
- cocok untuk POS kecil single-PC.

Keterbatasan keras: scheduler tidak berjalan saat PC mati, sleep total, atau database sedang tidak dapat diakses. Ini bukan kegagalan desain; ini batas fisik local-first. Pesan digest in-app berikutnya harus menunjukkan bahwa jadwal eksternal terlewat.

#### C. Windows Service

Windows Service lebih tepat jika nanti KasirSendiri punya mode server toko yang memang harus selalu hidup. Ia lebih rapi untuk multi-user atau proses 24/7, tetapi V1 membayar kompleksitas instalasi, permission, recovery, logging, upgrade, dan uninstall. Karena constraint produk adalah sederhana dan gratis, service ditunda ke roadmap.

#### D. PWA notification, Web Push, dan badging

Web Push memang dirancang agar aplikasi web dapat menerima pesan dari server melalui service worker, bahkan ketika halaman tidak sedang terbuka. Namun arsitekturnya tetap memerlukan **application server yang mengirim push ke push service browser**; browser/client kemudian membangunkan service worker.[MDN Push API](https://developer.mozilla.org/en-US/docs/Web/API/Push_API) / [Push API overview web.dev](https://web.dev/articles/push-notifications-overview)

Ini tidak menyelesaikan masalah local-first KasirSendiri:

1. Jika POS web ditutup dan tidak ada proses lokal yang berjalan, tidak ada aplikasi yang dapat memutuskan piutang mana yang harus diingatkan.
2. Agar push sampai saat app ditutup, harus ada server/relay yang menerima data piutang dan memicu push. Itu berarti data operasional keluar dari device dan/atau infrastruktur harus selalu online.
3. Implementasi dan dukungan berbeda antar browser/OS; izin, instalasi PWA, baterai, dan policy platform ikut memengaruhi deliverability.

Badging API hanya mengatur badge ikon aplikasi dan tidak menggantikan notifikasi; spesifikasi W3C memosisikannya sebagai mekanisme badge aplikasi, bukan kanal delivery.[W3C Badging API](https://w3c.github.io/badging/)

Kesimpulan: PWA notification/badging boleh menjadi pelengkap saat app/installed PWA aktif, tetapi bukan jawaban utama untuk "harus ingatkan saya walau app tidak dibuka".

#### E. Email gratis

Email dapat dikirim oleh agen lokal lewat SMTP. Namun "gratis" di sini berarti memakai akun email existing, bukan infrastruktur email transactional yang andal. Gmail/Google memiliki batas pengiriman dan kebijakan autentikasi; akun biasa bukan mesin notifikasi transactional.[Google sending limits](https://support.google.com/a/answer/166852) / [Google app passwords](https://support.google.com/accounts/answer/185833)

Risiko praktis: credential SMTP/app password tersimpan lokal; provider dapat memblokir atau throttle pengiriman otomatis; email masuk spam; owner mungkin tidak membaca email secepat chat; setup berbeda antar provider. Email layak sebagai fallback opt-in, bukan kanal utama.

#### F. Telegram Bot

Telegram Bot API gratis dan menyediakan `sendMessage` serta mekanisme update/webhook/polling.[Telegram Bot API](https://core.telegram.org/bots/api) Bot tidak dapat mengirim pesan pertama ke sembarang pengguna; pengguna harus memulai chat dengan bot atau bot harus ditambahkan ke grup terlebih dahulu.[Telegram bot introduction](https://core.telegram.org/bots#4-how-are-bots-different-from-humans)

Untuk KasirSendiri ini justru kontrol privasi yang baik: penerima harus pairing secara sadar. Agen lokal hanya perlu koneksi HTTPS keluar ke Telegram; tidak perlu IP publik, port forwarding, atau server cloud sendiri. Telegram mobile kemudian memberi push notification yang jauh lebih nyata dibanding email/PWA lokal.

Keterbatasan: pesan hanya terkirim saat agen lokal berjalan dan internet tersedia; bot token harus dijaga; data piutang ringkas keluar ke layanan eksternal. Karena itu kanal ini wajib opt-in dan default memakai mode ringkas.

#### G. WhatsApp resmi dan kanal berbayar

WhatsApp Business Platform resmi menggunakan pricing berbasis pesan/percakapan/kategori yang dikelola Meta.[Meta WhatsApp pricing](https://developers.facebook.com/docs/whatsapp/pricing/) Ini bertentangan dengan kebutuhan "gratis total tanpa recurring cost". Mengotomatisasi WhatsApp Web/pribadi secara tidak resmi berisiko melanggar terms, tidak stabil, dan dapat membahayakan akun owner. SMS juga berbiaya per pesan. Keduanya tidak boleh menjadi dependency fitur inti.

### Keputusan kandidat V1

- **Terpilih:** in-app digest wajib + scheduler lokal opsional + Telegram opt-in.
- **Pelengkap murah:** badge/count in-app dan copy/print digest.
- **Fallback:** email opt-in bila owner menolak Telegram.
- **Ditolak sebagai inti:** WhatsApp berbayar/tidak resmi, SMS berbayar, cloud push wajib.

## 2. Semantik reminder

### Definisi tanggal dan bucket

- `due_date` adalah tanggal jatuh tempo per dokumen piutang, bukan per saldo pelanggan. Ini mengikuti evidence Ketoko bahwa `TanggalJt` dilacak per dokumen.
- `outstanding_amount` adalah sisa piutang dokumen pada saat evaluasi. Dokumen dengan sisa nol, void, atau dibatalkan tidak menghasilkan reminder baru.
- Zona waktu disimpan sebagai konfigurasi tenant/lokasi memakai nama IANA, default rekomendasi `Asia/Jakarta`. Indonesia punya WIB/WITA/WIT, jadi zona waktu tidak boleh hardcode offset `+7` selamanya.
- Hari bisnis `D` ditentukan oleh tanggal lokal zona waktu lokasi, bukan UTC mentah.
- **H-7:** dokumen masuk bucket bila `due_date - D = 7` hari kalender.
- **H-1:** bila `due_date - D = 1` hari kalender.
- **Overdue:** bila `D > due_date` dan masih ada sisa.
- Dokumen yang jatuh tempo hari ini tidak termasuk overdue; ia tampil sebagai "jatuh tempo hari ini" di digest in-app. Ini menghindari label negatif sebelum hari berakhir.

### Kapan dihitung

Engine yang sama dipakai tiga cara:

1. **Run terjadwal harian**, default 07:00 waktu lokal lokasi, dijalankan scheduler Windows.
2. **Run saat aplikasi dibuka**, untuk membuat digest in-app dan mengejar run yang terlewat.
3. **Revalidasi tepat sebelum kirim**, supaya dokumen yang baru lunas tidak ikut pesan eksternal.

Konfigurasi jadwal harus per tenant/lokasi, bukan konstanta global. Untuk multi-lokasi, rekomendasi V1 tetap satu jam kirim per tenant agar digest tidak pecah menjadi banyak notifikasi.

### Exactly-once logis

Unik dedupe minimal:

`tenant_id + location_id + invoice_id + bucket + business_date + recipient_id + channel`

Pencatatan dilakukan dalam tabel outbox/notification event dengan unique constraint pada kunci tersebut. Pola transaksi:

1. hitung kandidat dalam transaksi baca;
2. tulis outbox `pending` dengan unique key;
3. revalidasi sisa dan status dokumen tepat sebelum kirim;
4. kirim channel;
5. catat `sent`, `skipped_paid`, `skipped_cancelled`, atau `failed` beserta waktu dan error ringkas.

Yang dapat dijanjikan secara jujur adalah **exactly-once logis di database lokal** untuk satu dokumen/bucket/hari/penerima/kanal. Pengiriman jaringan eksternal pada dasarnya at-least-once: crash setelah API sukses tetapi sebelum status `sent` tersimpan dapat menyebabkan retry duplikat. Mitigasi V1: retry dibatasi, digest digabung, dan pesan memuat tanggal bisnis sehingga duplikat mudah dikenali. Jangan menjanjikan exactly-once end-to-end ke Telegram/email.

### Menghindari spam dan reminder basi

- Maksimal **satu digest per penerima per hari**, bukan satu pesan per faktur. Faktur dikelompokkan per bucket, lokasi, dan pelanggan.
- H-7 dan H-1 masing-masing hanya sekali per dokumen.
- Overdue boleh muncul harian sesuai kebutuhan owner, tetapi tetap dalam satu digest harian; owner dapat snooze dokumen/pelanggan.
- Jika pembayaran dicatat sebelum run, item tidak masuk sama sekali. Jika dicatat setelah outbox dibuat tetapi sebelum kirim, status menjadi `skipped_paid`.
- Jika pembayaran sudah terjadi di dunia nyata tetapi belum dicatat, pesan memakai frasa **"per data aplikasi pukul HH:mm"** dan digest menyediakan aksi cepat "catat pembayaran". Ini mengakui praktik pencatatan belakangan tanpa membuat reminder terasa salah besar.
- Perubahan `due_date` membatalkan item pending lama dan menghitung ulang bucket pada run berikutnya; kunci dedupe memakai bucket, sehingga H-7/H-1 tidak terkirim dua kali untuk tanggal yang sama.
- Retensi delivery log default 90 hari; fakta bisnis reminder/acknowledgement boleh disimpan lebih lama bila dipakai audit follow-up.

## 3. Privasi dan keamanan

### Prinsip data minimization

Kanal eksternal bukan database. Telegram/email hanya menerima informasi minimum untuk memutuskan tindakan. Default V1 adalah **mode ringkas**:

- jumlah dokumen per bucket;
- total nominal per bucket dan total keseluruhan;
- nama lokasi/cabang;
- nama pelanggan atau alias singkat maksimal satu baris per pelanggan prioritas;
- waktu hitung dan label "per data aplikasi";
- link/aksi membuka aplikasi.

Yang tidak boleh keluar dalam mode ringkas: rincian item barang/jasa, HPP, margin, catatan internal, nomor telepon pelanggan, rekening, alamat lengkap, lampiran, dan histori pembayaran detail.

**Mode detail** opt-in per penerima boleh menambah nomor dokumen, tanggal jatuh tempo, umur overdue, dan sisa per dokumen. Mode ini hanya untuk owner/admin/finance yang terauntentikasi dan sebaiknya hanya di chat privat, bukan grup.

### Autentikasi penerima dan pairing

Telegram recipient tidak cukup "nomor HP owner". Pairing V1:

1. admin membuat/menempel token bot dari BotFather;
2. sistem membuat kode pairing sekali pakai pendek dengan masa berlaku pendek;
3. penerima membuka bot, menekan `/start`, lalu mengirim kode;
4. sistem menyimpan `chat_id` terenkripsi/terlindungi dan menampilkan nama akun Telegram untuk konfirmasi;
5. penerima dapat dicabut kapan saja; token bot dapat dirotasi.

Untuk grup Telegram, default harus mode ringkas dan semua anggota grup dianggap melihat pesan. Izin menambahkan bot ke grup harus merupakan keputusan admin eksplisit.

### Keamanan lokal

- Token bot/SMTP disimpan tidak plaintext bila platform menyediakan proteksi (mis. DPAPI Windows); minimal file permission dibatasi dan token tidak masuk log.
- Delivery log tidak menyimpan isi lengkap sensitif; cukup hash/metadata/error.
- URL aksi tidak membawa nominal atau token permanen. Bila remote access belum ada, link dapat berupa alamat lokal/app route; bila nanti remote access tersedia, auth tetap wajib.
- Aksi destruktif/berdampak finansial tidak boleh terjadi hanya karena seseorang meneruskan pesan. Mutasi tetap memerlukan sesi aplikasi atau callback yang terauntentikasi dan confirmation.

## 4. Mobile UX owner

Skenario utama: owner sedang di luar kota, membaca Telegram di HP, lalu memutuskan tindakan. Pesan harus bisa dipindai kurang dari 15 detik:

```text
Piutang per data aplikasi 07:00 WIB — 2 Des 2026
H-7: 3 dokumen • Rp12.400.000
H-1: 1 dokumen • Rp2.100.000
Overdue: 4 dokumen • Rp18.750.000
Prioritas: PT Maju (2 dok, Rp9.800.000, overdue 12 hari)
[Buka Piutang] [Catat Pembayaran] [Tindaklanjuti]
```

Aksi inti setelah membaca reminder:

1. **Buka daftar piutang terfilter** sesuai bucket/pelanggan.
2. **Catat pembayaran** karena mayoritas uang masuk lewat transfer setelah pelanggan menghubungi owner.
3. **Catat follow-up/promise-to-pay** singkat: dihubungi, janji bayar tanggal X, minta invoice ulang, disput, atau tidak respons.
4. **Snooze dokumen/pelanggan** untuk kasus yang sudah ditangani agar digest tidak bising.
5. **Hold/unhold transaksi kredit baru** sesuai permission. V1 tidak boleh auto-hold hanya karena overdue; reminder dapat merekomendasikan hold, tetapi keputusan tetap manusia/policy yang terpisah.
6. **Hubungi pelanggan** melalui kontak yang tersimpan; aplikasi tidak perlu mengirim pesan ke pelanggan pada V1.

Jika link aplikasi tidak dapat diakses dari luar jaringan, reminder tetap berfungsi sebagai awareness. Itu bukan alasan menaruh seluruh data di Telegram. Aksi berat dapat menunggu owner membuka aplikasi. Roadmap callback Telegram dapat menambahkan aksi ringan, tetapi selalu dengan confirmation dan permission server-side.

## 5. Relasi multi-lokasi dan permission

Reminder harus mengikuti scope data, bukan sekadar role global:

- owner/admin pusat boleh menerima semua lokasi;
- finance/manager lokasi hanya menerima lokasi dalam scope aksesnya;
- kasir biasa default tidak menerima reminder piutang eksternal;
- salesperson/account manager adalah roadmap, mengingat evidence laporan piutang per sales di referensi;
- penerima grup harus dipetakan eksplisit ke lokasi/perusahaan, bukan asumsi.

Permission key yang disarankan:

- `piutang.reminder.view` — melihat digest/inbox reminder.
- `piutang.reminder.configure` — mengatur jadwal, bucket aktif, kanal, mode privasi.
- `piutang.reminder.manage_recipients` — pairing/mencabut penerima.
- `piutang.payment.create` — catat pembayaran dari hasil reminder.
- `piutang.followup.create` — catat janji/disput/tindak lanjut.
- `customer.credit_hold.write` — hold/unhold kredit pelanggan.

Semua enforcement tetap server-side. Digest di client hanya menyembunyikan UI; CLI/scheduler pun harus memakai aturan scope yang sama. Setiap perubahan recipient, mode detail, snooze, dan hold harus teraudit: actor, waktu, nilai lama/baru, lokasi.

## 6. Rekomendasi arsitektur V1 dan roadmap

### Arsitektur V1 yang gratis dan sederhana

```text
SQLite lokal
   │
   ▼
Reminder Engine bersama ── saat app dibuka ──▶ In-app digest/inbox
   │                                                │
   └─ saat Task Scheduler run ─▶ Outbox lokal ──────┤
                                  │                ▼
                                  ├─ Telegram adapter    Audit/log
                                  └─ Email adapter (opt-in fallback)
```

Komponen logis, bukan permintaan implementasi sekarang:

1. **Reminder engine** — satu pure domain service untuk menghitung bucket, dedupe, snooze, dan revalidasi. Dipakai aplikasi dan CLI scheduler agar perilaku tidak bercabang.
2. **Reminder configuration** — jadwal, timezone, bucket aktif, jam kirim, mode ringkas/detail, quiet day, recipient, scope lokasi.
3. **Outbox/notification event** — penyimpanan dedupe dan status delivery; menjadi sumber audit dan retry.
4. **In-app digest** — inbox/banner/dashboard piutang dengan filter dan aksi inti.
5. **CLI reminder agent** — executable kecil lokal yang dapat dipanggil Task Scheduler; tidak perlu Windows Service V1.
6. **Telegram adapter** — kirim digest `sendMessage` HTTPS keluar; polling callback bukan kebutuhan inti V1.
7. **Email adapter** — fallback opt-in bila owner menolak Telegram.
8. **Scheduler setup wizard** — membuat/update/menghapus task Windows, test run, menampilkan status terakhir, dan menjelaskan keterbatasan PC mati/sleep.

### Perilaku operasional V1

- In-app digest selalu tersedia meskipun Telegram/email/scheduler tidak dikonfigurasi.
- Telegram/email adalah **opsional**; POS tetap berfungsi penuh tanpa internet.
- Jika run gagal, UI menampilkan status terakhir: belum pernah jalan, sukses, gagal, atau terlewat karena PC mati.
- Retry maksimal terbatas pada hari yang sama; jangan mengirim digest kemarin sebagai pesan baru kecuali dengan label jelas "run terlewat".
- CLI tidak melakukan mutasi piutang apa pun selain status/outbox reminder. Pembayaran, hold, dan koreksi tetap melalui use case bisnis aplikasi.
- Semua konfigurasi disimpan sebagai data, bukan hardcode, sesuai decision produk generik.

### Setup Telegram yang direkomendasikan

1. Owner membuat bot gratis lewat BotFather.
2. Wizard meminta token sekali, lalu uji koneksi.
3. Admin pairing penerima dengan kode sekali pakai.
4. Owner memilih mode ringkas/detail, jam kirim, lokasi scope, dan recipient.
5. Wizard membuat scheduled task dan menjalankan test digest dummy/non-sensitif.
6. UI menampilkan kanal aktif, recipient terverifikasi, waktu kirim terakhir, dan error terakhir.

### Roadmap opsi lanjutan

1. **V1.1 — callback Telegram ringan** untuk snooze/acknowledge dengan confirmation; mutasi finansial tetap membuka aplikasi.
2. **V1.2 — Windows Service** bila mode server toko 24/7 terbukti dibutuhkan.
3. **V1.3 — ntfy/Gotify self-hosted** untuk pengguna teknis yang ingin notifikasi tanpa Telegram, dengan catatan self-hosting memerlukan server/VM sendiri.
4. **V1.4 — integrasi remote visibility** yang diputuskan di decision 0009; link reminder menjadi actionable dari luar kota.
5. **V2 — customer-facing reminders** ke pelanggan institusi. Ini domain berbeda: consent, template resmi, bahasa bisnis, bukti faktur, dan risiko relasi pelanggan. Tidak boleh dicampur dengan reminder internal owner.
6. **V2 — escalation policy** berbasis umur overdue, promise-to-pay yang lewat, dan auto-recommend hold.
7. **Bukan roadmap inti:** WhatsApp resmi/SMS karena recurring cost; dapat dipertimbangkan hanya sebagai add-on opsional yang tidak pernah menjadi syarat fitur inti.

## 7. Decision points untuk owner

| # | Pertanyaan owner | Rekomendasi default |
|---:|---|---|
| 1 | Apakah kanal eksternal pertama Telegram? | **Ya, opt-in.** In-app tetap wajib; Telegram gratis dan mobile push paling realistis. |
| 2 | Apakah scheduler lokal Windows masuk V1? | **Ya, opsional-primer.** User-level Task Scheduler; Windows Service ditunda. |
| 3 | Jam kirim harian? | **07:00 waktu lokal lokasi**, configurable. |
| 4 | Zona waktu? | **`Asia/Jakarta` default**, disimpan sebagai IANA timezone per tenant/lokasi. |
| 5 | Definisi overdue? | **`D > due_date`**, dokumen due hari ini tidak disebut overdue. |
| 6 | Frekuensi overdue? | **Maksimal sekali per hari dalam satu digest**, dengan snooze. |
| 7 | Mode privasi default? | **Ringkas**; detail hanya opt-in untuk owner/admin/finance di chat privat. |
| 8 | Siapa penerima default? | Owner/admin semua lokasi; finance/manager hanya lokasi scope-nya; kasir tidak menerima eksternal. |
| 9 | Aksi yang tersedia dari reminder? | Buka daftar, catat pembayaran, catat follow-up/promise-to-pay, snooze, hold/unhold berpermission. |
| 10 | Apakah overdue otomatis hold pelanggan? | **Tidak di V1.** Reminder merekomendasikan; hold tetap keputusan berpermission agar tidak merusak relasi/operasional karena data pembayaran sering terlambat dicatat. |
| 11 | Apakah grup Telegram boleh? | **Boleh tetapi bukan default**, hanya mode ringkas dan setelah admin sadar semua anggota grup melihat. |
| 12 | Retensi log delivery? | **90 hari** untuk detail/error teknis; audit bisnis follow-up dapat lebih lama. |
| 13 | Apakah email disediakan? | **Fallback opt-in**, bukan prioritas build pertama. |
| 14 | Apakah WhatsApp/SMS disiapkan? | **Tidak untuk inti** karena recurring cost/risiko; hanya add-on masa depan opsional. |
| 15 | Apakah reminder dikirim ke pelanggan? | **Tidak di V1.** V1 hanya internal owner/staff. Customer-facing perlu desain consent/template terpisah. |

## Risiko utama dan mitigasi

1. **PC toko mati/sleep saat jadwal** — mitigasi: status terlewat terlihat, digest saat app dibuka, opsi catch-up run berlabel jelas.
2. **Pembayaran sudah terjadi tetapi belum dicatat** — mitigasi: frasa "per data aplikasi", aksi cepat catat pembayaran, revalidasi pre-send.
3. **Telegram bocor/diteruskan** — mitigasi: mode ringkas default, pairing allowlist, cabut recipient, tanpa detail transaksi sensitif.
4. **Bot token dicuri** — mitigasi: proteksi lokal, tidak masuk log, rotasi token, hak bot dibatasi hanya mengirim ke chat pairing.
5. **Reminder fatigue** — mitigasi: digest gabungan, sekali per hari, snooze, prioritas nominal/umur, bukan pesan per faktur.
6. **Permission bocor lewat CLI** — mitigasi: satu authorization service/server-side untuk aplikasi dan agent.
7. **Owner mengira notifikasi dijamin sampai** — mitigasi: UI menampilkan status delivery terakhir; Telegram/email adalah best-effort, in-app inbox tetap authoritative.

## Kesimpulan rekomendasi akhir

Desain yang paling sesuai constraint adalah **local-first hybrid yang jujur terhadap batas fisik**:

- in-app digest sebagai authoritative reminder;
- Task Scheduler lokal untuk menutup kondisi aplikasi tertutup;
- Telegram Bot gratis sebagai kanal mobile opt-in;
- email sebagai fallback, bukan dependency;
- tidak memakai WhatsApp/SMS/Web Push wajib karena biaya atau kebutuhan server.

Keputusan ini tidak menyelesaikan remote visibility penuh dari decision 0009, tetapi tidak bergantung padanya. Reminder tetap bernilai sebagai awareness harian, sedangkan aksi berat menunggu aplikasi dapat diakses. Jika nanti remote access tersedia, arsitektur ini langsung menjadi lebih kuat tanpa mengubah semantik reminder.

## Sumber teknis utama

- Microsoft Task Scheduler: https://learn.microsoft.com/en-us/windows/win32/taskschd/task-scheduler-start-page
- Microsoft task security context: https://learn.microsoft.com/en-us/windows/win32/taskschd/security-contexts-for-running-tasks
- MDN Push API: https://developer.mozilla.org/en-US/docs/Web/API/Push_API
- web.dev Push Notifications overview: https://web.dev/articles/push-notifications-overview
- W3C Badging API: https://w3c.github.io/badging/
- Telegram Bot API: https://core.telegram.org/bots/api
- Telegram bot capabilities/limits: https://core.telegram.org/bots#4-how-are-bots-different-from-humans
- Meta WhatsApp pricing: https://developers.facebook.com/docs/whatsapp/pricing/
- Google sending limits: https://support.google.com/a/answer/166852
- Google app passwords: https://support.google.com/accounts/answer/185833
- IANA Time Zone Database: https://www.iana.org/time-zones
