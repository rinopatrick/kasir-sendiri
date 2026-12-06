# Arsitektur Deployment dan Distribusi KasirSendiri

- Status: draft riset arsitektur, 2026-12-02
- Scope: keputusan deployment/distribusi, bukan implementasi fitur.

Constraint utama: fitur inti POS harus **gratis total**, berjalan local-first/offline, kasir non-teknis, owner dapat memantau dari luar kota, dan produk tetap generik untuk multi-lokasi sesuai ADR 0008/0009.

## Ringkasan rekomendasi

1. **Packaging utama: installer desktop Electron** untuk PC kasir Windows, berisi backend lokal Node+SQLite dan UI web yang sama. Browser tetap menjadi mode akses sekunder di jaringan toko. PWA bukan pengganti installer kasir karena printer/cash drawer, lifecycle service, dan update backend tidak berada dalam kendali browser.
2. **Auto-update: GitHub Releases + updater aplikasi**, tetapi update tidak pernah diam-diam di tengah shift. Update menunggu laci ditutup/toko tutup, membuat backup terverifikasi, lalu menjalankan migrasi schema dalam transaksi dengan fallback restore.
3. **Backup: snapshot SQLite memakai Online Backup API atau `VACUUM INTO`**, bukan copy file `.db`/`.sqlite` mentah. Rotasi lokal di PC + USB/NAS; offsite opsional terenkripsi dengan rclone `crypt` ke storage milik owner. Restore drill terjadwal adalah bagian produk, bukan dokumentasi saja.
4. **Remote access default: NetBird Cloud Free** karena €0 untuk sampai 5 user/100 machine, WireGuard end-to-end, toleran CGNAT, tidak perlu membuka port router/domain, dan mendukung setup key untuk enrolment server toko. **Cloudflare Zero Trust private hostname + WARP adalah alternatif compliance-safe paling kuat** bila butuh sampai 50 user atau owner sudah memakai Cloudflare, tetapi setupnya jauh lebih kompleks dan onboarding Free meminta detail pembayaran. **Tailscale Personal ditolak untuk POS komersial** karena dokumentasi/pricing resminya menyatakan non-commercial use. Oracle VPS+WireGuard adalah fallback bebas control-plane tetapi operasional berat; port forwarding+DDNS tidak direkomendasikan.
5. **Print struk: lewati dialog print browser** untuk jalur kasir utama. Backend/device layer mengirim ESC/POS langsung ke printer atau memakai spooler OS; cash drawer dikick lewat printer ESC/POS. QZ Tray adalah opsi integrasi cepat tetapi bukan default karena biner gratisnya memunculkan trust dialog kecuali dukungan premium dibeli.
6. **Multi-lokasi: satu installation/system-of-record per lokasi fisik yang terpisah jaringan.** Tidak ada sinkronisasi transaksi antar-toko pada V1. Owner mengakses dashboard masing-masing toko lewat overlay network. Gudang yang satu gedung/LAN dengan utama dapat menjadi location di install yang sama; cabang luar gedung install sendiri.

## Inventaris lisensi dan biaya dependency

- Electron: open source berlisensi MIT dan disebut gratis untuk pemakaian komersial maupun personal. Referensi: [Electron license](https://github.com/electron/electron/blob/main/LICENSE), [why Electron](https://github.com/electron/electron/blob/main/docs/why-electron.md).
- Tauri: open source dengan lisensi MIT atau Apache-2.0 sesuai komponen. Referensi: [Tauri architecture/license](https://github.com/tauri-apps/tauri/blob/dev/ARCHITECTURE.md), [Tauri LICENSE.spdx](https://github.com/tauri-apps/tauri/blob/dev/LICENSE.spdx).
- SQLite: public domain; boleh dipakai/didistribusikan untuk tujuan komersial tanpa royalti. Referensi: [SQLite copyright](https://sqlite.org/copyright.html).
- rclone: free software berlisensi MIT. Referensi: [rclone licence](https://rclone.org/licence/).
- QZ Tray: open source LGPL 2.1, tetapi binary resmi qz.io memiliki restriction yang mendorong premium support; lihat bagian printing sebelum memilihnya.
- Google Account menyertakan sampai 15 GB storage tanpa biaya yang dibagi Drive/Gmail/Photos. Ini dapat menjadi offsite opsional, bukan dependency fitur inti. Referensi: [Google storage](https://support.google.com/drive/answer/9312312).
- Tailscale Personal, Cloudflare Zero Trust Free, dan NetBird Free adalah free tier layanan pihak ketiga, bukan lisensi self-hosted. Karena itu semuanya hanya boleh menjadi lapisan deployment remote access yang dapat diganti, dan aplikasi POS tidak boleh berhenti berfungsi jika akun/free tier berubah.
- Batas lisensi penting: Tailscale Personal resmi untuk **non-commercial use**, sehingga tidak cocok untuk deployment operasional toko. Referensi: [Tailscale pricing](https://tailscale.com/pricing), [Tailscale downgrade plan](https://tailscale.com/docs/account/manage-plans/downgrade-plan). Cloudflare Free justru diposisikan untuk tim/organisasi sampai 50 user. Referensi: [Cloudflare Zero Trust pricing](https://www.cloudflare.com/plans/zero-trust-services/).
- NetBird Cloud Free didokumentasikan untuk sampai 5 user/100 machine dan Terms cloud-nya memang berorientasi customer bisnis. Namun repository NetBird memiliki campuran BSD-3-Clause dan AGPLv3 untuk komponen server; EULA on-premise juga memiliki bahasa license komersial/PoC. Kesimpulan aman: **NetBird Cloud Free boleh dievaluasi sebagai SaaS overlay, tetapi self-host NetBird production jangan dianggap otomatis bebas tanpa review legal eksplisit**. Referensi: [NetBird plans](https://docs.netbird.io/manage/settings/plans-and-billing), [NetBird license](https://github.com/netbirdio/netbird/blob/main/LICENSE), [NetBird self-hosted EULA](https://netbird.io/self-hosted-EULA).

**Prinsip:** dependency open-source gratis boleh menjadi bagian inti; layanan cloud/free tier hanya boleh menjadi lapisan akses/backup opsional. Untuk layanan free tier, “gratis” saja tidak cukup—lisensi/ToS harus mengizinkan commercial use atau setidaknya tidak melarangnya secara eksplisit. Jika owner menolak dependency eksternal sama sekali, fallback self-host WireGuard/backup lokal harus tetap tersedia walau lebih sulit dioperasikan.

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

### Topology proses target di PC kasir

```text
┌────────────────────────────────────────────────────────────┐
│ Electron app                                               │
│                                                            │
│  main process: supervisor/lifecycle/updater/status         │
│       │                                                    │
│       ├─ utilityProcess/fork: backend POS lokal            │
│       │     ├─ HTTP API localhost                          │
│       │     ├─ SQLite + backup/migration                   │
│       │     └─ printer/cash-drawer adapter                 │
│       │                                                    │
│       └─ BrowserWindow renderer: UI web kasir              │
└────────────────────────────────────────────────────────────┘
             │ optional LAN browser            │ optional overlay owner access
             ▼                                 ▼
      device lain di toko               owner remote di overlay privat
```

Electron `utilityProcess.fork` resmi membuat child process dengan Node.js/message port. Ini memberi isolasi lebih baik daripada menaruh backend langsung di main process: backend dapat crash/restart tanpa mematikan window kasir, sedangkan renderer tetap tidak perlu akses Node/hardware. Referensi: [Electron utilityProcess](https://github.com/electron/electron/blob/main/docs/api/utility-process.md).

Keputusan topology ini juga menjaga testability: backend POS tetap service HTTP+SQLite biasa yang dapat dijalankan tanpa Electron di development/CI. Electron hanya packaging, supervision, updater, dan integrasi desktop. Jika nanti mode server-LAN harus berjalan sebelum user login Windows, backend dapat dipromosikan menjadi Windows service; itu peningkatan operasional, bukan arsitektur berbeda.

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
   - jalankan migrasi dalam transaksi SQLite per versi; transaksi SQLite bersifat atomic/durable bahkan terhadap crash/power failure menurut dokumentasi resmi, tetapi itu tidak menghapus kebutuhan backup karena migrasi yang sukses secara teknis bisa saja salah secara logika. Referensi: [SQLite transactional](https://sqlite.org/transactional.html), [SQLite transactions](https://sqlite.org/lang_transaction.html);
   - catat `schema_version`, app version, waktu, dan hasil migrasi;
   - jalankan smoke check database dan service.
5. Jika migrasi gagal: jangan lanjut menjalankan POS. Tampilkan layar recovery, restore snapshot pre-migration, dan jalankan kembali binary versi lama bila masih tersedia.
6. Rollback schema tidak diandalkan pada “down migration” untuk setiap kasus. Untuk POS, rollback terpercaya adalah **binary lama + snapshot pre-upgrade**. Down migration hanya dipakai bila perubahan benar-benar reversible.
7. Pola schema harus backward-compatible bila memungkinkan (expand/contract): tambah tabel/kolom nullable/default dulu, baru fitur memakainya; perubahan destruktif dilakukan pada release terpisah setelah data lama aman.

### Batas gratis dan risiko

- GitHub Releases dapat menjadi hosting artifact gratis. Dokumentasi GitHub menyebut sampai 1000 asset per release, masing-masing di bawah 2 GiB, tanpa limit total size/bandwidth release. Ini tetap bergantung pada repo publik/Terms GitHub dan bukan jaminan infrastruktur sendiri. Referensi: [GitHub about releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases).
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
| **Cloudflare Tunnel private hostname/network + WARP** | Zero Trust Free resmi $0 untuk sampai 50 user; pricing menyebut application connector tidak memerlukan IP publik dan tidak punya throughput limitation. | Sangat baik; `cloudflared` outbound-only, tidak perlu inbound port/firewall change. | Paling rumit di antara opsi cloud gratis: Zero Trust org, tunnel, private hostname route, enrollment WARP, split tunnel. Dokumentasi setup menyebut input payment details meski Free tidak dicharge. | Kuat bila enrollment/policy benar, tetapi Cloudflare berada di trust boundary traffic; tidak end-to-end WireGuard seperti NetBird/Tailscale. | Lebih banyak konsep; browser tetap melihat HTTP private hostname sebagai “not secure” kecuali sertifikat internal diurus. | **Alternatif compliance-safe paling kuat.** |
| **NetBird Cloud Free** | Free €0 untuk sampai 5 user dan 100 machine menurut docs/pricing; ToS cloud memang ditulis untuk customer bisnis, tidak ada larangan commercial-use eksplisit yang ditemukan pada riset ini. | Baik: WireGuard P2P dengan relay fallback, tanpa inbound port. | Relatif mudah dan paling mirip pengalaman Tailscale: install/login client di server toko dan device owner; server dapat memakai setup key. | WireGuard end-to-end, access group/private DNS/network route. | Vendor lebih kecil; limit 5 user; fitur reverse proxy masih beta/shared best-effort, jadi jangan dijadikan dependency utama. | **Default rekomendasi, dengan validasi ulang pricing/ToS saat implementasi.** |
| **Tailscale Personal** | Personal $0 hingga 6 user, tetapi pricing/docs resmi menyatakan Personal untuk **non-commercial use**. | Sangat baik: NAT traversal; relay DERP/peer relay tetap end-to-end encrypted WireGuard. | Paling mudah; Tailscale Serve bahkan dapat menyediakan HTTPS tailnet. | WireGuard end-to-end; ACL/tag kuat. | Tidak compliant untuk operasional toko komersial; berubah menjadi paid bila dipakai sebagai business plan. | **Ditolak sebagai default karena constraint gratis total.** |
| **Oracle Always Free + WireGuard relay** | Always Free ada dan tidak berakhir, tetapi signup umumnya meminta kartu untuk verifikasi; akun idle dapat dianggap abandoned dan kapasitas/region tidak selalu tersedia. | Baik jika VPS publik stabil dan semua lokasi connect keluar; tidak butuh domain karena endpoint dapat memakai IP publik VPS. | Sulit untuk non-teknis. | WireGuard kuat, tetapi hardening VPS/key rotation/firewall/update manual sepenuhnya tanggung jawab owner/produk. | Operasional berat, single point of failure, risiko reclaim/kapasitas, patching VPS, backup key/config, dan monitoring. | **Fallback bebas control-plane, bukan default produk.** |
| **Port forwarding + DDNS** | Bisa gratis jika ISP memberi IP publik dan owner punya domain/DDNS gratis. | Sering gagal pada CGNAT; IP dinamis; perilaku tiap ISP/router berbeda. | Sulit dan tidak konsisten. | Membuka POS ke Internet; misconfiguration berbahaya. | Serangan internet, TLS/sertifikat, router berbeda, ISP berubah, CGNAT. | **Ditolak kecuali darurat dengan IP allowlist/VPN tambahan.** |

Referensi utama:

- [Tailscale pricing](https://tailscale.com/pricing) dan [downgrade plan](https://tailscale.com/docs/account/manage-plans/downgrade-plan): Personal free sampai 6 user tetapi explicitly “non-commercial”/“not intended for commercial use”.
- [Tailscale connection types](https://tailscale.com/docs/reference/connection-types) dan [DERP servers](https://tailscale.com/docs/reference/derp-servers): direct/relay tetap encrypted WireGuard. Teknologi ini bagus; masalahnya lisensi free tier untuk POS komersial.
- [Cloudflare Zero Trust pricing](https://www.cloudflare.com/plans/zero-trust-services/): Free $0 untuk tim di bawah/sampai 50 user; halaman pricing juga menyebut application connector tidak memerlukan IP publik dan tidak punya throughput limitation. [Cloudflare device-to-network](https://developers.cloudflare.com/cloudflare-one/setup/replace-vpn/device-to-network/): tunnel outbound-only, tidak perlu inbound firewall change, client memakai Cloudflare One Client/WARP.
- [Cloudflare Connect an IP/CIDR](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/private-net/cloudflared/connect-cidr/): route private network memerlukan Cloudflare One Client dan split tunnel configuration.
- [Cloudflare private hostname routing](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/private-net/cloudflared/connect-private-hostname/): private hostname dapat diarahkan melalui tunnel dan client WARP; hostname route berguna bila IP aplikasi dinamis.
- [Cloudflare Tunnel public app prerequisites](https://developers.cloudflare.com/tunnel/get-started/): publish application memerlukan domain di Cloudflare.
- [NetBird plans](https://docs.netbird.io/manage/settings/plans-and-billing) dan [NetBird Terms](https://netbird.io/terms): Free sampai 5 user/100 machine; ToS cloud ditulis untuk customer bisnis. [NetBird reverse proxy](https://docs.netbird.io/manage/reverse-proxy) masih beta sehingga tidak menjadi dependency utama.
- [Oracle Always Free resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm), [OCI Free Tier](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier.htm), dan [OCI Free Tier FAQ](https://www.oracle.com/cloud/free/faq/): resource Always Free ada, tetapi signup/kartu/idle-account/capacity tetap risiko.
- [WireGuard quick start](https://www.wireguard.com/quickstart/): setup manual key/interface/endpoint.

### Nuansa Cloudflare: private network vs public hostname

Cloudflare punya dua pola yang sering tertukar:

1. **Private network route + WARP/Cloudflare One Client**: cocok untuk akses private IP/hostname dari device yang enrolled. Ini tidak mensyaratkan public hostname/domain aplikasi, tetapi owner harus memasang dan enrollment client di setiap device yang dipakai.
2. **Public hostname + Cloudflare Access**: cocok jika owner ingin membuka POS dari browser apa pun tanpa install client. Tunnel tetap outbound-only, tetapi aplikasi memang mendapat hostname Internet-facing yang harus dilindungi Access policy. Pola ini mensyaratkan domain aktif di Cloudflare; domain umumnya biaya tahunan, sehingga melanggar constraint gratis kecuali owner sudah memiliki domain.

Karena requirement owner adalah “dari mana saja”, bukan “dari browser orang lain tanpa install apa pun”, **client-based overlay pada device owner** adalah pendekatan yang paling seimbang antara gratis/commercial-compliant dan tidak membuka service ke Internet. Di antara opsi client-based, NetBird lebih sederhana; Cloudflare private hostname+WARP adalah alternatif bila skala user/vendor Cloudflare lebih penting daripada kesederhanaan. Jika owner ternyata menuntut akses dari browser arbitrer tanpa install client, keputusan berubah: Cloudflare Access public hostname perlu dievaluasi serius, tetapi syarat domain berpotensi melanggar constraint gratis kecuali domain sudah dimiliki untuk kebutuhan lain.

Quick Tunnel `trycloudflare.com` bukan solusi produksi: URL bersifat sementara/berubah, tidak ada uptime guarantee, dan dokumen resmi menempatkannya untuk testing/development. Referensi: [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/).

### Desain remote access yang direkomendasikan

1. Setiap lokasi memiliki **satu server POS lokal** yang menjalankan backend dan database.
2. Server POS menjalankan NetBird client sebagai Windows service. Server toko adalah *machine peer*, bukan identitas kasir; enrolment memakai one-off/reusable **setup key** yang dibuat saat provisioning dan disimpan di secret store installer/admin. NetBird resmi mendukung unattended registration dengan setup key dan silent installation Windows. Referensi: [NetBird setup keys](https://docs.netbird.io/manage/peers/register-machines-using-setup-keys), [NetBird Windows install](https://docs.netbird.io/get-started/install/windows).
3. HP/laptop owner memakai NetBird client dengan login user/SSO. Jangan memakai setup key untuk device user; dokumentasi NetBird sendiri mengingatkan bahwa setup-key peer tidak memiliki identitas user yang dapat diautentikasi ulang. Referensi: [NetBird bootstrap peers](https://docs.netbird.io/manage/peers/bootstrap-via-config-file).
4. Kelompokkan peer per lokasi, misalnya `store:utama`, `store:cabang`, dan grup akses `owner-readonly`. Access control default hanya memperbolehkan device owner/admin mencapai port UI/API server toko; tidak ada akses peer-to-peer antar toko kecuali nanti ada kebutuhan eksplisit.
5. Backend POS tidak dibuka ke internet publik. Backend listen pada interface LAN/NetBird yang memang dibutuhkan, dengan firewall host membatasi port POS. Jalur tunggal `127.0.0.1` tidak cukup untuk NetBird karena traffic owner masuk melalui interface overlay, bukan loopback.
6. Owner membuka dashboard melalui IP/private DNS overlay, misalnya `http://<netbird-ip-toko>:<port>`. Traffic dibungkus WireGuard end-to-end; bahkan bila direct path gagal dan relay dipakai, relay hanya meneruskan traffic yang sudah terenkripsi. Referensi: [NetBird NAT/connectivity](https://docs.netbird.io/about-netbird/understanding-nat-and-connectivity), [NetBird how it works](https://docs.netbird.io/about-netbird/how-netbird-works).
7. Namun browser tetap menampilkan HTTP sebagai “not secure” karena browser tidak tahu overlay WireGuard sudah terenkripsi. Ini trade-off UX/keamanan yang harus eksplisit. Untuk V1 read-only owner, HTTP-di-dalam-WireGuard dapat diterima **hanya bila** POS tetap memakai login aplikasi, session binding yang aman, dan port tidak terekspos publik. Jika owner menolak indikator HTTP atau butuh browser arbitrer, pindah ke jalur Cloudflare Access public hostname atau reverse proxy HTTPS yang dibiayai/dimiliki owner.
8. NetBird Reverse Proxy dapat menyediakan TLS/authentication, tetapi saat riset masih beta dan cloud-hosted reverse proxy bersifat shared best-effort; jangan menjadikannya dependency inti sampai status produksi/free tier jelas. Referensi: [NetBird reverse proxy](https://docs.netbird.io/manage/reverse-proxy).
9. Mode visibility awal read-only atau role owner yang sangat dibatasi; tidak ada mutasi transaksi dari remote sebelum audit/permission matang. Network access control bukan pengganti authentication/authorization POS.
10. Jika internet mati, POS lokal tetap berjalan penuh. Remote visibility memang tidak tersedia saat itu; ini konsekuensi local-first yang benar, bukan kegagalan sistem.

### Jalur alternatif Cloudflare bila NetBird tidak dipilih

Cloudflare tetap menjadi fallback arsitektur yang baik, terutama bila owner butuh >5 user atau sudah memakai Cloudflare. Implementasinya per store: `cloudflared` sebagai service outbound-only, satu named tunnel per lokasi, route private hostname/IP ke server POS, lalu owner memakai Cloudflare One Client/WARP. Private hostname routing modern memerlukan Gateway proxy serta konfigurasi split tunnel/local domain fallback yang benar; bukan sekadar membuat tunnel. Karena itu jalur ini harus dibungkus wizard/runbook visual, bukan diserahkan mentah ke pemilik non-teknis.

**Decision points owner**

1. Apakah owner menerima NetBird sebagai dependency control-plane gratis setelah membaca pricing/ToS terbaru? Pricing/ToS harus dicek ulang tepat sebelum implementasi karena free tier vendor dapat berubah.
2. Berapa orang yang perlu akses remote? Jika lebih dari 5 user NetBird Free, pilih Cloudflare Free sampai 50 user atau keputusan biaya/self-host.
3. Apakah “dari mana saja” berarti dari HP/laptop owner yang boleh diinstall client, atau harus dari browser arbitrer tanpa install client? Browser arbitrer mengarah ke Cloudflare Access public hostname dan syarat domain.
4. Apakah owner menerima indikator browser HTTP untuk dashboard yang sebenarnya berjalan di dalam WireGuard, atau valid HTTPS tanpa warning adalah requirement keras? Ini menentukan apakah domain/reverse proxy produksi diperlukan.
5. Apakah akses remote murni read-only dulu? Rekomendasi: ya.
6. Apakah owner keberatan Cloudflare/Oracle meminta detail kartu untuk verifikasi meskipun tidak dicharge? Ini memengaruhi pilihan fallback.
7. Apakah owner bersedia memelihara VPS WireGuard sendiri jika suatu saat menolak semua control-plane pihak ketiga? Jika tidak, dependency cloud gratis harus diterima sebagai trade-off.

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
- **Tidak ada sinkronisasi transaksi antar-toko pada V1.** Owner membuka masing-masing dashboard lewat overlay privat per toko. Ini menjawab pain monitoring tanpa membangun distributed consensus/conflict resolution.
- **Jangan membuat sync kasual berbasis copy database/file.** Ledger inventory/payment immutable tidak aman digabung dengan file copy atau merge sederhana.
- Masa depan dapat menambah **hub read-only/aggregator**: setiap toko mengirim snapshot/event append-only ke hub yang owner kontrol. Hub untuk reporting konsolidasi, bukan sumber kebenaran transaksi. Bahkan ini harus optional dan tidak boleh membuat fitur inti bergantung pada cloud.
- Master data perlu dipisahkan dari transaction sync. Pada V1, item/harga/akun dikelola per toko atau dengan export-import manual yang diaudit. Jika nanti owner butuh katalog pusat, bentuk yang aman adalah **template catalog/versioned publish satu arah** ke toko, bukan merge database multi-master. Harga/assortment lokal tetap override berdasarkan permission.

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
| Free tier NetBird/Cloudflare berubah atau ToS disalahpahami | Abstraksi remote-access di deployment docs/runbook; tidak hardcode asumsi ke logic POS. Validasi pricing/ToS tepat sebelum implementasi dan sediakan fallback WireGuard. |
| Internet toko mati | POS lokal tetap full; remote visibility memang offline. Jangan pernah membuat transaksi lokal menunggu cloud. |
| Backup ada tetapi tidak bisa direstore | Verifikasi integrity dan restore drill otomatis/terjadwal. |
| Update merusak database | Backup pre-migration terverifikasi, install setelah tutup laci, rollback binary+snapshot. |
| SmartScreen/unsigned installer mengganggu onboarding | Dokumentasi installer jelas; pertimbangkan certificate hanya sebagai keputusan biaya owner, bukan dependency fitur inti. |
| Port printer/hardware berbeda antar toko | Printer profile configurable per location/device; jangan hardcode model printer. |
| NetBird/Cloudflare salah konfigurasi membuka akses | Default deny, access group/ACL minimum, backend tetap auth, tidak publish public hostname tanpa review. |

## Rekomendasi keputusan akhir

**Adopsi arsitektur “local server per store + Electron kiosk + NetBird/overlay owner access + snapshot backup terenkripsi”.** Ini adalah kombinasi paling kecil yang memenuhi seluruh constraint: gratis untuk fitur inti, local-first/offline, kasir non-teknis, printer/cash drawer realistis, dan owner dapat mengakses dari luar kota tanpa membuka POS ke internet publik. Cloudflare Zero Trust Free adalah cadangan resmi yang lebih scalable tetapi lebih kompleks; WireGuard self-hosted adalah escape hatch bila semua control-plane pihak ketiga ditolak.

Tahapan implementasi arsitektur yang disarankan:

1. Rancang service boundary backend lokal dan health/status endpoint.
2. Prototype Electron shell yang menjalankan backend lokal, auto-start, dan menampilkan status service.
3. Prototype printing ESC/POS pada hardware target paling umum.
4. Prototype NetBird satu toko + device owner, termasuk access group read-only owner; bandingkan empiris dengan proof-of-concept Cloudflare private hostname sebelum mengunci installer.
5. Prototype backup snapshot/restore drill sebelum auto-update.
6. Baru kemudian rancang auto-update dengan migrasi database dan rollback.

Keputusan yang belum boleh diimplentasikan tanpa gerbang owner: target device kasir, jumlah user remote, apakah repo publik, apakah warning unsigned installer diterima, printer target pertama, serta apakah konsolidasi lintas toko cukup berupa akses per-store atau butuh aggregator read-only.
