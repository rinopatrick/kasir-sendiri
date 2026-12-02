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
