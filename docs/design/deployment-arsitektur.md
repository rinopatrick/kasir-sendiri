# Arsitektur Deployment dan Distribusi KasirSendiri

Status: draft riset arsitektur, 2026-12-02  
Scope: keputusan deployment/distribusi, bukan implementasi fitur.  
Constraint utama: fitur inti POS harus **gratis total**, berjalan local-first/offline, kasir non-teknis, owner dapat memantau dari luar kota, dan produk tetap generik untuk multi-lokasi sesuai ADR 0008/0009.

## Ringkasan rekomendasi

1. **Packaging utama: installer desktop Electron** untuk PC kasir Windows, berisi backend lokal Node+SQLite dan UI web yang sama. Browser tetap menjadi mode akses sekunder di jaringan toko. PWA bukan pengganti installer kasir karena printer/cash drawer, lifecycle service, dan update backend tidak berada dalam kendali browser.
2. **Auto-update: GitHub Releases + updater aplikasi**, tetapi update tidak pernah diam-diam di tengah shift. Update menunggu laci ditutup/toko tutup, membuat backup terverifikasi, lalu menjalankan migrasi schema dalam transaksi dengan fallback restore.
3. **Backup: snapshot SQLite memakai Online Backup API atau `VACUUM INTO`**, bukan copy file `.db`/`.sqlite` mentah. Rotasi lokal di PC + USB/NAS; offsite opsional terenkripsi dengan rclone `crypt` ke storage milik owner. Restore drill terjadwal adalah bagian produk, bukan dokumentasi saja.
4. **Remote access default: Tailscale Personal** dengan satu node per PC server toko dan perangkat owner. Ia bekerja tanpa membuka port router, toleran terhadap CGNAT karena NAT traversal/relay, dan tier Personal resmi gratis untuk 6 user. Cloudflare Tunnel private network adalah alternatif kuat tetapi lebih banyak konfigurasi Zero Trust/WARP; Oracle VPS+WireGuard adalah fallback teknis; port forwarding+DDNS tidak direkomendasikan.
5. **Print struk: lewati dialog print browser** untuk jalur kasir utama. Backend/device layer mengirim ESC/POS langsung ke printer atau memakai spooler OS; cash drawer dikick lewat printer ESC/POS. QZ Tray adalah opsi integrasi cepat tetapi bukan default karena biner gratisnya memunculkan trust dialog kecuali dukungan premium dibeli.
6. **Multi-lokasi: satu installation/system-of-record per lokasi fisik yang terpisah jaringan.** Tidak ada sinkronisasi transaksi antar-toko pada V1. Owner mengakses dashboard masing-masing toko lewat overlay network. Gudang yang satu gedung/LAN dengan utama dapat menjadi location di install yang sama; cabang luar gedung install sendiri.

## Inventaris lisensi dan biaya dependency

- Electron: open source berlisensi MIT dan disebut gratis untuk pemakaian komersial maupun personal. Referensi: [Electron license](https://github.com/electron/electron/blob/main/LICENSE), [why Electron](https://github.com/electron/electron/blob/main/docs/why-electron.md).
- Tauri: open source dengan lisensi MIT atau Apache-2.0 sesuai komponen. Referensi: [Tauri architecture/license](https://github.com/tauri-apps/tauri/blob/dev/ARCHITECTURE.md), [Tauri LICENSE.spdx](https://github.com/tauri-apps/tauri/blob/dev/LICENSE.spdx).
- SQLite: public domain; boleh dipakai/didistribusikan untuk tujuan komersial tanpa royalti. Referensi: [SQLite copyright](https://sqlite.org/copyright.html).
- rclone: free software berlisensi MIT. Referensi: [rclone licence](https://rclone.org/licence/).
- QZ Tray: open source LGPL 2.1, tetapi binary resmi qz.io memiliki restriction yang mendorong premium support; lihat bagian printing sebelum memilihnya.
- Google Account menyertakan sampai 15 GB storage tanpa biaya yang dibagi Drive/Gmail/Photos. Ini dapat menjadi offsite opsional, bukan dependency fitur inti. Referensi: [Google storage](https://support.google.com/drive/answer/9312312).
- Tailscale Personal dan Cloudflare Zero Trust Free adalah free tier layanan pihak ketiga, bukan lisensi self-hosted. Karena itu keduanya boleh menjadi opsi deployment, tetapi aplikasi POS tidak boleh berhenti berfungsi jika akun/free tier berubah.

**Prinsip:** dependency open-source gratis boleh menjadi bagian inti; layanan cloud/free tier hanya boleh menjadi lapisan akses/backup opsional. Jika owner menolak dependency eksternal sama sekali, fallback self-host WireGuard/backup lokal harus tetap tersedia walau lebih sulit dioperasikan.

---

## 1. Packaging di toko: browser+server lokal vs desktop wrapper vs PWA

### Opsi dibandingkan

| Kriteria | Browser + server lokal | Desktop wrapper Electron | Desktop wrapper Tauri | PWA |
|---|---|---|---|---|
| Gratis | Ya; stack open source. | Ya, tetapi ukuran installer/runtime besar. | Ya; binary kecil, tetapi menambah toolchain Rust. | Ya. |
| Offline resilience | Sangat baik jika server dan browser di PC sama. | Sangat baik; backend dan UI dapat dibundle/dikontrol. | Sangat baik, tetapi integrasi backend Node perlu sidecar/desain ulang. | Frontend bisa offline via service worker, tetapi data POS tetap memerlukan backend lokal. |
| Install non-teknis | Sulit jika kasir harus menjalankan server, browser, dan service terpisah. | Paling mudah: satu installer, auto-start, ikon desktop, lifecycle jelas. | Juga mudah bagi user; lebih kompleks bagi tim kecil. | Instalasi terasa mudah, tetapi tidak menyelesaikan service backend/startup/print. |
| Printer/cash drawer | Browser biasa andal hanya lewat print dialog/spooler; akses device langsung terbatas. | Kuat: main process Node dapat mengakses spooler/serial/USB/network printer. | Kuat di Rust/IPC atau sidecar, tetapi integrasi library POS lebih kompleks. | Terbatas; WebUSB/WebSerial tidak universal dan tetap tidak memberi lifecycle device-service yang stabil. |
| Update | Harus mengupdate server terpisah dari frontend. | Satu mekanisme update aplikasi desktop. | Satu mekanisme updater Tauri. | Service worker hanya mengupdate aset web, bukan migrasi backend/database. |

Electron secara resmi membundel Chromium dan Node.js dalam binary, dan main process memang berjalan di Node.js. Itu mahal dari ukuran/memori, tetapi sangat cocok dengan codebase web+Node+SQLite yang sudah ada dan kebutuhan integrasi hardware. Referensi: [Electron introduction](https://www.electronjs.org/docs/latest), [Electron process model](https://www.electronjs.org/docs/latest/tutorial/process-model).

Tauri memakai WebView sistem dan core Rust, sehingga installer kecil. Namun core memiliki akses penuh OS dan frontend berkomunikasi lewat IPC; backend Node yang ada harus dijadikan sidecar/proses terpisah atau dipindahkan ke Rust. Ini menambah risiko engineering untuk tim/produk awal. Referensi: [Tauri architecture](https://v2.tauri.app/concept/architecture/), [Tauri process model](https://v2.tauri.app/concept/process-model/), [Tauri IPC](https://v2.tauri.app/concept/inter-process-communication/).

PWA berguna sebagai pengalaman browser yang cache-friendly, tetapi service worker pada dasarnya meng-cache/mengupdate aset frontend; ia tidak mengelola service Windows, SQLite, migrasi database, printer service, atau startup PC. Ada juga batasan deployment penting: service worker memerlukan secure context. `localhost` umumnya aman, tetapi akses PWA ke `http://192.168.x.x` di LAN toko tidak setara dengan localhost dan dapat memaksa sertifikat/hostname internal yang sulit untuk pemilik non-teknis. Referensi: [MDN offline operation](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation), [MDN service worker update](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerRegistration/update).

### Rekomendasi arsitektur

**Pilih Electron sebagai packaging utama PC kasir**, dengan batasan tegas:

- Satu UI web yang sama dipakai oleh desktop wrapper dan browser LAN; jangan membuat dua frontend.
- Backend lokal tetap menjadi boundary utama. Electron main/parent process boleh menjadi host/orchestrator, tetapi domain logic POS tetap di backend yang testable dan tidak bergantung pada Electron.
- App harus auto-start setelah boot, auto-restart backend bila crash, menampilkan status service/printer/backup dalam bahasa kasir, dan membuka UI fullscreen/kiosk opsional.
- Browser+server lokal tetap didukung sebagai mode backoffice/second screen pada tablet/PC lain di LAN, tetapi bukan jalur instalasi pertama untuk kasir non-teknis.
- Jangan memilih Tauri sekarang hanya karena installer kecil. Tauri layak dievaluasi ulang jika ukuran/resource Electron terbukti masalah nyata atau jika backend dipindah ke Rust/Go.

**Decision points owner**

1. Apakah target perangkat kasir pertama memang Windows PC/mini-PC? Jika Android tablet menjadi target utama, keputusan packaging harus dibuka lagi.
2. Apakah owner menerima installer Electron yang besar sebagai harga integrasi hardware/update yang lebih sederhana?
3. Apakah browser LAN perlu didukung resmi sejak awal, atau cukup desktop kasir + akses owner remote?

---

## 2. Auto-update gratis, migrasi database, dan rollback

Electron menyediakan autoUpdater untuk macOS/Windows, dan Electron juga mendokumentasikan `update.electronjs.org` sebagai webservice gratis/open-source untuk aplikasi yang memakai repo GitHub publik dan GitHub Releases; macOS mensyaratkan code signing. Referensi: [Electron updating applications](https://www.electronjs.org/docs/latest/tutorial/updates), [Electron autoUpdater](https://www.electronjs.org/docs/latest/api/auto-updater). Tauri updater juga gratis dan dapat memakai static JSON/update server, dengan signature wajib yang tidak dapat dimatikan. Referensi: [Tauri updater](https://v2.tauri.app/plugin/updater/).

Masalah utama POS bukan mengunduh installer; masalahnya adalah **schema SQLite berubah sementara data toko tidak boleh rusak**.

### Pipeline update yang aman

1. App membaca manifest update dari GitHub Releases/static endpoint melalui HTTPS.
2. Update hanya ditawarkan setelah:
   - tidak ada sale draft yang belum final;
   - sesi laci sudah ditutup, atau user memilih mode “update setelah tutup laci”;
   - backup pre-update berhasil dan lolos verifikasi cepat.
3. Installer baru di-download dan hash/signature diverifikasi sebelum diterapkan.
4. Saat aplikasi baru pertama start:
   - buat backup snapshot pre-migration;
   - jalankan migrasi dalam transaksi SQLite per versi;
   - catat `schema_version`, app version, waktu, dan hasil migrasi;
   - jalankan smoke check database dan service.
5. Jika migrasi gagal: jangan lanjut menjalankan POS. Tampilkan layar recovery, restore snapshot pre-migration, dan jalankan kembali binary versi lama bila masih tersedia.
6. Rollback schema tidak diandalkan pada “down migration” untuk setiap kasus. Untuk POS, rollback terpercaya adalah **binary lama + snapshot pre-upgrade**. Down migration hanya dipakai bila perubahan benar-benar reversible.
7. Pola schema harus backward-compatible bila memungkinkan (expand/contract): tambah tabel/kolom nullable/default dulu, baru fitur memakainya; perubahan destruktif dilakukan pada release terpisah setelah data lama aman.

### Batas gratis dan risiko

- GitHub Releases dapat menjadi hosting artifact gratis, tetapi ini bergantung pada repo publik dan Terms/limits GitHub; bukan jaminan infrastruktur sendiri.
- Code signing OS tingkat publik bisa berbiaya. Windows unsigned installer dapat menimbulkan SmartScreen warning; macOS auto-update resmi mensyaratkan signed app. Ini bukan biaya fitur inti, tetapi memengaruhi UX install pertama.
- Tauri mewajibkan private signing key; jika key hilang, update untuk user lama tidak dapat diterbitkan. Jika memilih Electron updater yang tidak mewajibkan signature artifact, kita tetap harus menambahkan verifikasi hash/signature di release process agar kompromi hosting tidak langsung menjadi kompromi semua toko.

**Decision points owner**

1. Apakah repo produk akan publik? Jika harus privat, update endpoint perlu static hosting gratis lain atau GitHub Release private tidak cocok untuk updater publik.
2. Apakah warning Windows SmartScreen dapat diterima pada fase awal, atau owner bersedia membeli code-signing certificate walau melanggar semangat “gratis total”?
3. Apakah auto-update default `notify-only` di awal, atau auto-download tetapi install selalu menunggu konfirmasi/toko tutup? Rekomendasi: **notify + download manual/auto background, install hanya setelah tutup laci**.
4. Berapa lama binary installer versi sebelumnya disimpan lokal untuk rollback? Rekomendasi: minimal 1 versi sebelumnya.

---

## 3. Backup otomatis bodoh-proof

SQLite resmi memperingatkan bahwa copy file database secara eksternal dapat bermasalah bila database sedang dipakai dan copy terputus. Online Backup API membuat destination menjadi snapshot konsisten dari source saat copy dimulai dan tidak mengunci source terus-menerus. `VACUUM INTO` juga merupakan jalur SQL resmi untuk menghasilkan copy database. Referensi: [SQLite Online Backup API](https://sqlite.org/backup.html), [SQLite VACUUM](https://www.sqlite.org/lang_vacuum.html), [SQLite WAL](https://www.sqlite.org/wal.html).

### Desain backup produk

1. **Jangan copy `.sqlite`, `.sqlite-wal`, dan `.sqlite-shm` sebagai file mentah** untuk backup operasional. Dalam WAL mode, state terbaru dapat berada di WAL; copy setengah jalan dapat menghasilkan backup rusak.
2. Backend membuat snapshot konsisten memakai Online Backup API. `VACUUM INTO` boleh menjadi fallback sederhana, tetapi perlu diukur karena rewrite database dapat lebih berat.
3. Snapshot ditulis ke file baru `backup-YYYYMMDD-HHmmss.sqlite`, lalu:
   - buka file hasil backup;
   - jalankan `PRAGMA integrity_check`;
   - jalankan smoke query count pada tabel kritis (`sale`, payment allocation, item/ledger);
   - baru tandai backup `verified`.
4. Retensi default:
   - setiap jam operasional: simpan 24–48 terakhir;
   - harian: 14 hari;
   - mingguan: 8 minggu;
   - sebelum update/migrasi: jangan pernah dirotasi otomatis selama versi itu masih menjadi rollback target.
5. Lokasi lokal minimal dua: disk internal PC + USB/NAS. USB tidak boleh bergantung pada inisiatif kasir; UI harus memperlihatkan status “backup terakhir berhasil/gagal” besar dan tidak ambigu.
6. Offsite opsional terenkripsi. Rclone `crypt` melakukan client-side encryption sehingga data tersimpan terenkripsi di backend storage. Referensi: [rclone crypt](https://rclone.org/crypt/), [rclone Google Drive](https://rclone.org/drive/). Google Account menyertakan sampai 15 GB storage tanpa biaya bersama Gmail/Photos, sehingga dapat menjadi opsi awal bila kuota owner cukup. Referensi: [Google storage](https://support.google.com/drive/answer/9312312). Owner juga dapat memilih OneDrive/NAS lain. Storage eksternal harus opsional: POS tetap penuh tanpa cloud.
7. Kunci/password backup disimpan terpisah dari database. Recovery key harus dicetak/disimpan owner; jika hilang, backup terenkripsi tidak dapat dipulihkan.
8. Restore drill: seminggu/bulan sekali aplikasi melakukan restore uji ke file sementara, membuka snapshot, integrity check, dan menampilkan hasil. Minimal sekali per periode owner melakukan restore latihan ke environment non-produksi.

### Kegagalan yang harus terlihat kasir/owner

UI harus membedakan:

- backup belum pernah berhasil;
- backup terakhir gagal;
- backup lokal berhasil tetapi USB/offsite tertunda;
- backup ada tetapi belum pernah diverifikasi;
- storage hampir penuh.

“Backup bodoh-proof” berarti kasir tidak perlu tahu cara copy file. Jika backup gagal berulang, POS tetap boleh menjual (offline resilience), tetapi banner merah dan notifikasi owner harus tidak bisa dilewatkan.

**Decision points owner**

1. Apakah setiap PC kasir wajib punya USB backup khusus, atau satu NAS/PC server per toko?
2. Provider offsite apa yang owner sudah punya gratis (Google Drive/OneDrive/lainnya)? Jangan mengunci produk pada satu provider.
3. Berapa RPO yang dapat diterima: kehilangan maksimal 1 jam transaksi, 15 menit, atau mendekati nol? Semakin kecil RPO, semakin penting USB/NAS/offsite yang selalu terhubung.
4. Apakah backup boleh memuat attachment bukti bayar masa depan dalam format file terpisah, atau attachment harus dimasukkan ke SQLite sebagai blob? Ini memengaruhi ukuran backup.

---

## 4. Remote access tanpa cloud berbayar — keputusan paling penting

### Evaluasi opsi

| Opsi | Gratis? | CGNAT/internet toko | Setup non-teknis | Keamanan | Risiko/kelemahan | Penilaian |
|---|---|---|---|---|---|---|
| **Tailscale Personal** | Resmi Personal $0, hingga 6 user dan unlimited user devices menurut pricing saat riset; pricing juga menyebut sampai 50 tagged resources awal. | Baik: NAT traversal; bila direct gagal, relay DERP/peer relay tetap end-to-end encrypted. | Relatif mudah: install client di server toko dan device owner; identity login. | WireGuard end-to-end; ACL/tag dapat membatasi device. | Bergantung pada control plane/relay Tailscale; batas 6 user/50 tagged resources; perubahan pricing masa depan. | **Default rekomendasi.** |
| **Cloudflare Tunnel private network + WARP** | Zero Trust Free mencakup sampai 50 user menurut dokumentasi billing; tunnel outbound-only. | Sangat baik; tidak perlu inbound port/firewall change. | Lebih sulit: Zero Trust org, tunnel, routes, enrollment WARP, split tunnel. Dokumentasi setup bahkan menyebut input payment details meski Free tidak dicharge. | Kuat bila policy benar; WARP menjadi client. | Lebih banyak bagian; akses private IP tidak sama dengan publish web app. Private route tidak mensyaratkan public hostname, sedangkan publish application tetap butuh domain aktif di Cloudflare. | **Alternatif kuat**, terutama bila owner sudah memakai Cloudflare. |
| **Oracle Always Free + WireGuard relay** | Always Free ada, tetapi kapasitas/region tidak selalu tersedia dan operasional VPS tetap tanggung jawab owner. | Baik jika VPS publik stabil dan semua lokasi connect keluar. | Sulit untuk non-teknis. | WireGuard kuat, tetapi hardening VPS/key rotation/firewall/update manual. | Operasional berat, single point of failure, risiko reclaim/kapasitas, keamanan server jadi tanggung jawab kita. | Fallback teknis, bukan default produk. |
| **Port forwarding + DDNS** | Bisa gratis jika ISP memberi IP publik dan owner punya domain/DDNS gratis. | Sering gagal pada CGNAT; IP dinamis. | Sulit dan berbeda tiap router/ISP. | Membuka POS ke Internet; misconfiguration berbahaya. | Serangan internet, sertifikat, router berbeda, ISP berubah. | Tidak direkomendasikan kecuali darurat dengan IP allowlist/VPN tambahan. |

Referensi utama:

- [Tailscale pricing](https://tailscale.com/pricing) dan [free plans](https://tailscale.com/docs/account/manage-plans/free-plans-discounts): Personal free, saat riset 6 user.
- [Tailscale connection types](https://tailscale.com/docs/reference/connection-types) dan [DERP servers](https://tailscale.com/docs/reference/derp-servers): direct/relay tetap encrypted WireGuard.
- [Cloudflare Zero Trust Free 50 users](https://developers.cloudflare.com/changelog/product/billing/) serta [Cloudflare device-to-network](https://developers.cloudflare.com/cloudflare-one/setup/replace-vpn/device-to-network/): tunnel outbound-only, tidak perlu inbound firewall change, client memakai Cloudflare One Client/WARP.
- [Cloudflare Connect an IP/CIDR](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/private-net/cloudflared/connect-cidr/): route private network memerlukan Cloudflare One Client dan split tunnel configuration.
- [Cloudflare Tunnel public app prerequisites](https://developers.cloudflare.com/tunnel/get-started/): publish application memerlukan domain di Cloudflare.
- [Oracle Always Free resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) dan [OCI Free Tier](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier.htm): resource Always Free ada, tetapi capacity/akun/region tetap risiko.
- [WireGuard quick start](https://www.wireguard.com/quickstart/): setup manual key/interface/endpoint.

### Desain remote access yang direkomendasikan

1. Setiap lokasi memiliki **satu server POS lokal** yang menjalankan backend dan database.
2. Server POS menjalankan Tailscale sebagai service. Node diberi tag per lokasi, misalnya `tag:store-main`, `tag:store-branch`, bukan memakai identitas kasir personal.
3. Owner memakai Tailscale di laptop/HP. Kasir tidak perlu akun remote.
4. Backend tetap bind ke localhost/LAN/private interface sesuai kebutuhan. Remote access tidak boleh berarti backend terbuka ke internet publik.
5. POS tetap memiliki authentication/authorization aplikasi. Tailscale adalah network access control, bukan pengganti login POS.
6. ACL default: owner device hanya boleh mengakses port UI/API server toko; tidak ada akses antar kasir atau antar toko kecuali dinyatakan perlu. Remote desktop/SSH dibatasi device admin.
7. Mode visibility awal harus read-only atau role owner yang sangat dibatasi; tidak ada mutasi transaksi dari remote sebelum audit/permission matang.
8. Jika internet mati, POS lokal tetap berjalan penuh. Remote visibility memang tidak tersedia saat itu; ini konsekuensi local-first yang benar, bukan kegagalan sistem.

Mengapa bukan Cloudflare sebagai default? Untuk owner teknis, Cloudflare private network sangat valid. Tetapi setup Zero Trust org, tunnel route, enrollment WARP, dan split tunnel lebih rumit daripada “install Tailscale lalu login”. Selain itu, model public hostname yang mudah dipahami justru memerlukan domain dan dapat terekspos publik bila Access policy salah. Produk untuk pemilik toko non-teknis harus meminimalkan jumlah konsep jaringan.

**Decision points owner**

1. Apakah owner bersedia memakai akun Tailscale pribadi/bisnis kecil sebagai dependency control-plane gratis? Ini bukan recurring cost, tetapi tetap dependency eksternal.
2. Berapa orang yang perlu akses remote dan berapa node toko yang akan ditag? Jika lebih dari 6 user atau mendekati 50 tagged resources, Tailscale Personal tidak cukup dan harus memilih Cloudflare Free/self-host/keputusan biaya.
3. Apakah owner keberatan Cloudflare meminta detail pembayaran saat onboarding Free walau tidak dicharge? Ini penting bila memilih alternatif Cloudflare.
4. Apakah akses remote murni read-only dulu? Rekomendasi: ya.
5. Apakah IP/hostname LAN kasir perlu tetap diakses device lain di toko, atau cukup satu layar kasir lokal? Ini menentukan bind backend dan firewall.

---

## 5. Implikasi print struk dan cash drawer

Browser print dialog tidak cocok sebagai jalur utama kasir karena: dialog memperlambat antrian, default printer/ukuran kertas bisa berubah, margin CSS rawan salah, dan cash drawer kick bukan bagian dari print HTML standar.

QZ Tray memang dibuat untuk printing industri dari browser dan mendukung ESC/POS/raw printing. Softwarenya open source LGPL 2.1, tetapi dokumentasi lisensinya menyatakan binary qz.io membawa restriction yang mendorong premium support; premium certificate menekan warning dialog. Referensi: [QZ licensing](https://qz.io/docs/Licensing), [QZ raw printing](https://qz.io/docs/raw). Karena warning dialog adalah masalah UX kasir dan premium support berbayar, QZ bukan default yang sesuai constraint gratis total.

### Desain printing rekomendasi

1. Backend/device layer menghasilkan ESC/POS bytes atau memakai driver printer OS.
2. Electron main/device service dapat mengakses:
   - printer network TCP `9100` bila printer thermal mendukung;
   - printer USB melalui driver/spooler OS;
   - serial/USB serial bila hardware mengharuskan.
3. Cash drawer dibuka dengan command ESC/POS kick melalui printer, bukan diasumsikan selalu berhasil. UI menampilkan “perintah laci terkirim”, bukan “laci pasti terbuka”, kecuali hardware memberi status.
4. Struk dirender ke model data netral (header, item, total, payment allocation, footer). Dari model itu ada renderer teks ESC/POS dan renderer preview HTML/PDF.
5. Reprint tidak bergantung pada browser print; struk tersimpan immutable dari data transaksi dan dapat dirender ulang.
6. Printer failover: jika printer utama offline, antrian tetap tercatat dan kasir mendapat pilihan jelas “coba lagi / pilih printer lain / lanjut tanpa struk sesuai permission”.

**Decision points owner**

1. Printer target pertama apa: USB thermal 58mm/80mm, network thermal, atau printer biasa untuk fotocopy/cabang?
2. Apakah cash drawer terhubung melalui printer thermal standar? Bila tidak, perlu hardware-interface terpisah.
3. Apakah struk wajib keluar untuk setiap sale, atau boleh no-print/digital dalam kondisi tertentu? Ini memengaruhi permission dan audit.
4. Apakah owner menerima dependency native open-source seperti `escpos`/serialport di Electron, dengan risiko build native Windows?

---

## 6. Multi-lokasi utama/cabang/gudang

ADR 0008 menetapkan produk ritel generik tanpa cap arbitrer dan assortment per lokasi sebagai capability masa depan. Itu tidak berarti V1 harus menjadi distributed multi-master database.

### Model deployment yang disarankan

- **Satu install per jaringan fisik/lokasi operasional.** Toko utama dan gudang yang berada dalam satu LAN/gedung dapat menjadi dua `location` dalam satu install bila mereka berbagi server yang sama dan operasionalnya memang saling bergantung real-time.
- **Cabang luar gedung adalah install terpisah dengan database sendiri.** Cabang harus tetap bisa jualan walau internet atau koneksi ke utama mati.
- **Tidak ada sinkronisasi transaksi antar-toko pada V1.** Owner membuka masing-masing dashboard lewat Tailscale. Ini menjawab pain monitoring tanpa membangun distributed consensus/conflict resolution.
- **Jangan membuat sync kasual berbasis copy database/file.** Ledger inventory/payment immutable tidak aman digabung dengan file copy atau merge sederhana.
- Masa depan dapat menambah **hub read-only/aggregator**: setiap toko mengirim snapshot/event append-only ke hub yang owner kontrol. Hub untuk reporting konsolidasi, bukan sumber kebenaran transaksi. Bahkan ini harus optional dan tidak boleh membuat fitur inti bergantung pada cloud.

### Mengapa sync penuh tidak direkomendasikan sekarang

Distributed sync membawa pertanyaan yang jauh lebih mahal daripada remote access:

- konflik item/stock yang sama di dua lokasi;
- nomor transaksi dan clock skew;
- transfer stok in-transit;
- piutang/pelanggan lintas lokasi;
- permission dan audit per lokasi;
- resolusi offline partition tanpa kehilangan/duplikasi ledger.

Itu adalah produk distributed-system tersendiri, bukan detail deployment. Untuk requirement owner “bisa melihat dari luar kota”, overlay network per store lebih kecil risikonya dan tetap memenuhi constraint gratis.

**Decision points owner**

1. Apakah gudang berada dalam gedung/LAN yang sama dengan utama? Jika ya, modelkan sebagai location dalam install utama; jika tidak, install terpisah.
2. Apakah owner membutuhkan laporan konsolidasi semua toko dalam satu layar segera, atau cukup cepat berpindah dashboard per toko? Ini menentukan prioritas aggregator read-only.
3. Apakah transfer stok utama↔cabang harus tercatat double-entry lintas database masa depan? Jika ya, itu perlu desain sync/event khusus, bukan copy database.
4. Apakah item assortment/harga boleh berbeda antar lokasi? Sudah diarahkan configurable oleh ADR 0008, tetapi prioritas UI/admin belum ditentukan.

---

## Risiko utama dan mitigasi

| Risiko | Mitigasi |
|---|---|
| Free tier Tailscale/Cloudflare berubah | Abstraksi remote-access di deployment docs/runbook; tidak hardcode asumsi ke logic POS. Evaluasi ulang sebelum dependency masuk installer. |
| Internet toko mati | POS lokal tetap full; remote visibility memang offline. Jangan pernah membuat transaksi lokal menunggu cloud. |
| Backup ada tetapi tidak bisa direstore | Verifikasi integrity dan restore drill otomatis/terjadwal. |
| Update merusak database | Backup pre-migration terverifikasi, install setelah tutup laci, rollback binary+snapshot. |
| SmartScreen/unsigned installer mengganggu onboarding | Dokumentasi installer jelas; pertimbangkan certificate hanya sebagai keputusan biaya owner, bukan dependency fitur inti. |
| Port printer/hardware berbeda antar toko | Printer profile configurable per location/device; jangan hardcode model printer. |
| Cloudflare/Tailscale salah konfigurasi membuka akses | Default deny, ACL minimum, backend tetap auth, tidak publish public hostname tanpa review. |

## Rekomendasi keputusan akhir

**Adopsi arsitektur “local server per store + Electron kiosk + Tailscale owner access + snapshot backup terenkripsi”.** Ini adalah kombinasi paling kecil yang memenuhi seluruh constraint: gratis untuk fitur inti, local-first/offline, kasir non-teknis, printer/cash drawer realistis, dan owner dapat mengakses dari luar kota tanpa membuka POS ke internet publik.

Tahapan implementasi arsitektur yang disarankan:

1. Rancang service boundary backend lokal dan health/status endpoint.
2. Prototype Electron shell yang menjalankan backend lokal, auto-start, dan menampilkan status service.
3. Prototype printing ESC/POS pada hardware target paling umum.
4. Prototype Tailscale satu toko + device owner, termasuk ACL read-only owner.
5. Prototype backup snapshot/restore drill sebelum auto-update.
6. Baru kemudian rancang auto-update dengan migrasi database dan rollback.

Keputusan yang belum boleh diimplentasikan tanpa gerbang owner: target device kasir, jumlah user remote, apakah repo publik, apakah warning unsigned installer diterima, printer target pertama, serta apakah konsolidasi lintas toko cukup berupa akses per-store atau butuh aggregator read-only.
