# Desain — Reminder Notifikasi Piutang Harian

Status: draft riset desain, 2026-12-02  
Branch: `docs/piutang-reminder-design`  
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

**Terpilih:** in-app digest wajib + scheduler lokal opsional + Telegram opt-in.  
**Pelengkap murah:** badge/count in-app dan copy/print digest.  
**Fallback:** email opt-in bila owner menolak Telegram.  
**Ditolak sebagai inti:** WhatsApp berbayar/tidak resmi, SMS berbayar, cloud push wajib.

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
