# Runbook Operasional Piutang

**Audiens:** owner, admin, dan operator penagihan toko.  
**Basis verifikasi:** working tree lane `docs-piutang-ops-runbook`, HEAD `91336ed`, diperiksa pada 2026-12-16.  
**Sifat dokumen:** runbook operasional berdasarkan UI/CLI yang benar-benar ada di HEAD. Ini bukan rencana fitur dan bukan runbook migrasi.

Dokumen ini melengkapi `docs/panduan-operator/panduan-owner.md` bagian piutang. Audit `docs/reviews/reminder-delivery-gap-2026-12.md` tetap dipakai sebagai latar risiko, tetapi sebagian temuannya sudah kedaluwarsa di HEAD: audit itu ditulis sebelum aksi manual `wa.me` masuk. Temuan yang masih berlaku dicantumkan ulang di sini sebagai batas operasional.

---

## 1. Hal yang wajib dipahami sebelum menagih

1. **Layar Piutang adalah worklist penagihan, bukan jurnal pembayaran.** Layar ini membaca open items, reminder digest, follow-up, dan snooze. Tidak ada tombol “catat pembayaran”, “mark as paid”, atau perubahan saldo di layar ini. Pada HEAD bahkan belum ada form UI pembayaran piutang; lihat bagian 3.6 sebelum menjanjikan bahwa pembayaran sudah dapat dicatat operator.
2. **Digest in-app adalah sumber kerja harian.** Digest dihitung ulang saat operator membuka/memuat ulang layar untuk lokasi yang dipilih.
3. **Bucket dihitung dari selisih tanggal jatuh tempo terhadap tanggal bisnis:**
   - `H-7`: jatuh tempo tepat 7 hari lagi.
   - `H-1`: jatuh tempo tepat 1 hari lagi.
   - `Jatuh tempo hari ini`: tanggal jatuh tempo sama dengan tanggal bisnis.
   - `Overdue`: tanggal jatuh tempo sudah lewat.
   Dokumen dengan tanggal jatuh tempo 2–6 hari lagi tidak masuk bucket reminder.
4. **Hanya piutang yang masih bernilai yang masuk digest.** Dokumen `open`/`partial` dengan outstanding lebih dari nol diproses; dokumen lunas, void, cancelled, bucket yang dimatikan, atau target yang sedang snooze disaring keluar.
5. **Aksi WhatsApp adalah manual.** Tombol **WhatsApp** membuka deep-link `https://wa.me/...?text=...` dengan pesan sudah terisi. Aplikasi **tidak** mengirim pesan, tidak mengetahui apakah pesan benar-benar terkirim, dan tidak menerima status delivered/read dari WhatsApp.
6. **Telegram adalah digest internal opsional.** Telegram mengirim ringkasan piutang ke owner/staff; itu bukan pesan ke pelanggan dan bukan WhatsApp automation.
7. **Konfigurasi `Jam kirim` tidak menjadwalkan apa pun.** Nilai itu disimpan, tetapi tidak dipakai engine untuk menahan/menjalankan pengiriman. Waktu nyata ditentukan oleh kapan operator menjalankan manual run atau kapan Windows Task Scheduler menjalankan CLI.
8. **Aplikasi tidak membuat Windows Task Scheduler.** Operator teknis harus membuat task sendiri bila owner ingin digest Telegram terjadwal.
9. **CLI scheduler tidak dapat berjalan bersamaan dengan server POS yang memegang database.** CLI memakai process-lock database yang sama; bila server sedang berjalan, run gagal `database_process_locked`. Jadwalkan CLI di luar jam server aktif, atau gunakan manual run dari UI selama server aktif.
10. **Follow-up dan snooze bukan pembayaran.** Keduanya menambah catatan operasional/audit; tidak mengubah outstanding, status invoice, hold pelanggan, atau jurnal.
11. **Jangan menganggap kosong berarti tidak ada piutang.** Bila layar menampilkan **Sumber piutang belum tersedia**, hentikan penagihan berbasis digest dan eskalasi ke owner/teknis. Itu berarti sumber data reminder belum tersedia, bukan berarti semua piutang sudah lunas.

---

## 2. Akses dan data yang harus siap

### 2.1 Permission

Menu **Piutang** (`#/piutang`) terlihat bila akun memiliki salah satu dari `piutang.reminder.view` atau `piutang.read`. Aksi di dalamnya dipisah oleh permission:

| Pekerjaan | Permission server |
|---|---|
| Membaca open items, detail invoice, export CSV | `piutang.read` |
| Membaca digest reminder | `piutang.reminder.view` |
| Membuat snooze | `piutang.reminder.view` |
| Mencatat follow-up / janji bayar / catat WA terkirim | `piutang.followup.create` |
| Mengubah konfigurasi reminder dan menjalankan manual run | `piutang.reminder.configure` |
| Menambah/mencabut recipient Telegram | `piutang.reminder.manage_recipients` |
| Posting pembayaran piutang lewat API | `piutang.payment.create` |
| Reversal pembayaran piutang lewat API | `piutang.payment.reverse` |

Pada seed bawaan HEAD, role **owner** menerima semua permission. Role **admin** menerima capability reminder/read/follow-up/config/recipient di atas, tetapi **tidak** menerima `piutang.payment.create` atau `piutang.payment.reverse`; role **cashier** tidak menerima permission piutang. Role/assignment dapat diubah owner, jadi jangan menganggap semua admin aktual selalu punya akses yang sama; cek effective access bila tombol tidak tampil.

### 2.2 Data kontak WhatsApp

Aksi WhatsApp pada baris digest hanya muncul bila ada nomor yang valid menurut normalisasi aplikasi:

1. Aplikasi memakai **telepon contact person aktif** bila ada; contact person dipilih dari contact aktif bertelepon, dengan prioritas primary lalu nama.
2. Bila tidak ada contact person valid, aplikasi memakai telepon utama customer.
3. Format lokal `08...`, format `+62...`, `62...`, dan varian berpunctuation dinormalisasi menjadi digit `628...` untuk `wa.me`.
4. Nomor fixed-line/non-seluler seperti `021...` dan nomor yang tidak memenuhi bentuk mobile Indonesia ditolak.
5. Bila nomor tidak valid, baris menampilkan **Nomor WhatsApp belum valid**. Jangan mengarang nomor atau mengedit deep-link manual; perbaiki master customer/contact person terlebih dahulu, lalu muat ulang digest.

Belum ada model consent/opt-in/opt-out WhatsApp pelanggan di aplikasi. Karena pesan dikirim manual oleh staf, owner harus memastikan secara bisnis bahwa pelanggan memang boleh dihubungi lewat nomor tersebut.

---

## 3. SOP penagihan harian dengan WhatsApp manual

### 3.1 Buka worklist

1. Login memakai akun yang punya akses piutang.
2. Buka menu **Piutang**.
3. Pilih **Lokasi** yang akan dikerjakan. Digest dan open items mengikuti lokasi ini.
4. Tunggu digest selesai dimuat. Perhatikan banner:
   - **Sumber piutang belum tersedia**: stop; jangan anggap piutang kosong.
   - **Tidak ada dokumen piutang yang masuk bucket pengingat pada lokasi ini**: tidak ada dokumen yang memenuhi bucket aktif untuk lokasi itu.
   - Error permission/scope: minta owner memeriksa akses lokasi dan permission.
5. Baca ringkasan empat kartu: **H-7**, **H-1**, **Jatuh tempo hari ini**, **Overdue**.
6. Baca **Prioritas follow-up**. Bagian ini berisi maksimal 3 pelanggan overdue, diurutkan berdasarkan nominal overdue terbesar, lalu overdue tertua, lalu nama. Ini bukan daftar semua pelanggan; tetap periksa tabel dokumen.

### 3.2 Tentukan urutan kerja

Urutan operasional yang disarankan:

1. **Overdue**, terutama pelanggan di **Prioritas follow-up**.
2. **Jatuh tempo hari ini**, karena membutuhkan konfirmasi/pembayaran hari yang sama.
3. **H-1**, untuk mencegah keterlambatan besok.
4. **H-7**, untuk konfirmasi awal pelanggan institusi yang perlu proses pembayaran panjang.

Untuk memeriksa detail invoice, gunakan tabel **Open items piutang** dan klik nomor dokumen pada kolom **Invoice**. Detail memperlihatkan sumber dokumen, tanggal, sumber due date, nominal asli/outstanding, dan alokasi pembayaran. Tabel digest sendiri tidak membuka detail; ia adalah worklist aksi.

### 3.3 Kirim pengingat lewat deep-link `wa.me`

Untuk setiap invoice yang perlu dihubungi:

1. Pada tabel **Dokumen dalam bucket**, periksa kolom **Kontak WhatsApp**. Pastikan nama kontak dan nomor `+62...` memang pihak yang boleh dihubungi.
2. Klik **WhatsApp**.
3. Browser membuka tab/aplikasi WhatsApp dengan penerima dan pesan yang sudah terisi. Pesan berisi sapaan sopan, nama pelanggan, identifier invoice internal yang sama dengan kolom **Invoice** digest (bukan field `Nomor Dokumen` CSV bila keduanya berbeda), sisa piutang dalam format rupiah exact, tanggal jatuh tempo, dan kalimat yang disesuaikan dengan bucket.
4. **Periksa ulang di WhatsApp sebelum menekan kirim:**
   - nomor/chat yang terbuka benar;
   - nama pelanggan dan invoice benar;
   - nominal dan tanggal benar;
   - bahasa layak dikirim ke pelanggan.
5. Edit pesan di WhatsApp hanya bila owner mengizinkan penyesuaian manual. Aplikasi tidak menyimpan edit tersebut.
6. Tekan kirim **di aplikasi WhatsApp**. Sampai langkah ini, KasirSendiri belum tahu apa pun tentang pengiriman.
7. Kembali ke KasirSendiri.
8. Bila pesan benar-benar terkirim dan akun punya `piutang.followup.create`, klik **Catat WA terkirim** pada baris yang sama. Aplikasi mencatat follow-up `contacted` dengan catatan bahwa pengingat WhatsApp manual terkirim ke kontak tersebut, lalu memuat ulang digest.
9. Bila pesan tidak jadi dikirim, **jangan** klik **Catat WA terkirim**. Catat hasil sebenarnya lewat form **Catat tindak lanjut**.

Alternatif bila deep-link tidak cocok:

- Klik **Salin pesan** untuk menyalin text ke clipboard, lalu tempel manual di WhatsApp.
- **Salin pesan** tidak mencatat follow-up. Catat outcome secara manual setelah tindakan nyata selesai.

Batas penting:

- Aksi dibuat **per invoice**. Tidak ada mode satu pesan gabungan untuk semua invoice milik satu pelanggan.
- Aplikasi tidak menyimpan bukti screenshot WhatsApp dan tidak memvalidasi apakah nomor itu benar-benar terdaftar di WhatsApp.
- Deep-link hanya membuka WhatsApp; ia bukan API delivery.

### 3.4 Catat follow-up dan promise-to-pay

Gunakan form **Catat tindak lanjut** setelah menelepon, mengirim WhatsApp, menerima balasan, atau menemukan masalah invoice.

1. Pilih invoice dari dropdown. Dropdown berisi invoice yang sedang ada di digest lokasi aktif.
2. Pilih outcome yang paling tepat:
   - **Sudah dihubungi** (`contacted`)
   - **Janji bayar** (`promise_to_pay`)
   - **Minta invoice** (`invoice_requested`)
   - **Sengketa** (`dispute`)
   - **Tidak ada respons** (`no_response`)
   - **Lainnya** (`other`)
3. Bila memilih **Janji bayar**, isi **Tanggal janji bayar**. Field ini wajib; aplikasi menolak promise-to-pay tanpa tanggal atau dengan tanggal tidak valid.
4. Isi **Catatan** dengan fakta singkat: siapa yang dihubungi, channel, isi janji/kendala, dan tindak lanjut berikutnya. Jangan memasukkan data rahasia yang tidak perlu.
5. Tekan **Catat follow-up**.
6. Setelah sukses, form dibersihkan dan digest dimuat ulang.

Perilaku recovery draft:

- Isi follow-up disimpan sementara di `localStorage` browser untuk scope user/device/location. Bila browser tertutup atau layar dimuat ulang sebelum submit, banner **Draft piutang dipulihkan** dapat muncul.
- Validator draft browser membatasi catatan maksimal 1000 karakter; catatan lebih panjang tidak akan dipulihkan. Server sendiri tidak menegakkan cap 1000 saat submit, jadi ini inkonsistensi implementasi yang didokumentasikan.
- Pilih **Lanjutkan draft** setelah memeriksa isinya, atau **Hapus draft** bila draft sudah tidak relevan.
- Draft lokal bukan bukti follow-up. Follow-up hanya sah setelah submit berhasil.

Batas implementasi yang harus diakui:

- HEAD belum menampilkan riwayat follow-up di layar Piutang.
- HEAD belum membuat reminder otomatis saat tanggal janji bayar lewat.
- Tidak ada edit/hapus follow-up dari UI. Kesalahan pencatatan harus ditangani lewat prosedur koreksi/audit owner, bukan dengan mengarang follow-up baru yang menyembunyikan kesalahan.

### 3.5 Menunda pengingat dengan snooze

Gunakan snooze hanya untuk menghentikan sementara pengingat yang memang tidak perlu muncul lagi sampai tanggal tertentu, misalnya pelanggan sudah memberi janji resmi atau invoice sedang dalam proses disputa. **Jangan gunakan snooze untuk menyembunyikan piutang yang belum dibayar.**

1. Pada form **Tunda pengingat**, pilih target:
   - **Invoice** untuk satu dokumen.
   - **Pelanggan** untuk semua dokumen pelanggan itu.
2. Isi **ID target**. Browser menyediakan datalist dari invoice/customer yang sedang ada di digest; ID harus persis identifier internal yang tampil.
3. Isi **Snooze sampai** dengan tanggal `YYYY-MM-DD` melalui input date.
4. Isi **Alasan** secara spesifik. Alasan wajib.
5. Tekan **Simpan snooze**.

Efek snooze di HEAD:

- Snooze aktif selama `snoozed_until` lebih besar atau sama dengan tanggal bisnis. Artinya tanggal snooze **inklusif**: dokumen tetap hilang pada tanggal tersebut dan dapat muncul lagi pada hari berikutnya.
- Snooze invoice hanya menyaring invoice itu; snooze customer menyaring semua dokumen customer itu.
- Item yang tersnooze hilang dari digest in-app dan dari kandidat digest Telegram.
- Snooze tidak menghapus open item, tidak mengubah umur piutang, tidak memblokir penagihan manual di luar digest, dan tidak mengubah status pembayaran.

Batas implementasi:

- Belum ada daftar snooze aktif di UI.
- Server tidak memvalidasi bahwa `targetId` benar-benar merujuk invoice/customer yang ada; typo tetap membuat row snooze yang tidak menyaring apa pun. Karena itu salin ID dari datalist/detail dengan hati-hati.
- Belum ada tombol edit/cabut snooze di UI meskipun schema punya kolom revoke.
- Permission snooze saat ini sama dengan permission membaca digest (`piutang.reminder.view`), bukan permission terpisah.
- Karena tidak ada daftar aktif, operator harus menulis alasan yang cukup jelas dan owner perlu memeriksa audit bila ada pertanyaan.

### 3.6 Saat pelanggan membayar

**Gap implementasi penting di HEAD:** endpoint dan service pembayaran piutang sudah ada (`POST /api/piutang/payments` dengan permission `piutang.payment.create`), tetapi tidak ada form kasir/backoffice di `src/client` untuk memakainya. Panel **Open items piutang** sendiri menyatakan daftar itu read-only dan tidak menawarkan aksi pembayaran baru; test client juga memastikan tidak ada teks **Catat pembayaran**/**Mark as paid**. Karena itu operator tidak mempunyai langkah UI yang sah untuk memposting settlement piutang pada HEAD.

Prosedur operasional yang aman:

1. Jangan menganggap pembayaran sudah tercatat hanya karena pelanggan mengirim bukti transfer atau karena follow-up/snooze ditulis.
2. Eskalasikan bukti pembayaran ke owner/teknisi/implementer yang menjalankan prosedur payment posting yang sah. Jangan mengarang jurnal manual dan jangan meminta operator biasa memanggil API mentah: payload payment memuat tender exact-minor, allocation per invoice, collection context, device/location/session, settlement metadata, dan idempotency key; backdate dapat memerlukan approval payload, sedangkan reversal memakai endpoint/input terpisah yang juga berdampak finansial.
3. Setelah pembayaran benar-benar terposting dan teralokasi, muat ulang layar/digest. Invoice dengan outstanding nol atau status paid harus hilang dari digest; partial payment tetap muncul dengan sisa yang baru.
4. Bila pelanggan mengaku sudah membayar tetapi invoice masih muncul:
   - periksa detail invoice dan alokasi pembayaran di **Open items piutang**;
   - cek apakah pembayaran sudah dicatat, pada tanggal/location/device yang benar, dan teralokasi ke invoice itu;
   - jangan memakai snooze sebagai pengganti pembayaran yang belum terposting;
   - eskalasikan ke owner/akuntan bila ada selisih bukti bank/QRIS.

Koreksi payment juga bukan operasi layar ini. `POST /api/piutang/payments/:id/reverse` ada di server untuk reversal whole-payment dengan permission `piutang.payment.reverse`, tetapi UI reversal belum ada pada HEAD.

---

## 4. Timing digest H-7/H-1/due/overdue

### 4.1 In-app digest

- Digest memakai tanggal bisnis dari **timezone konfigurasi reminder**, default `Asia/Jakarta`.
- Digest dibuat saat endpoint dibaca, sehingga data in-app mengikuti kondisi terbaru saat operator membuka/memuat ulang layar.
- Bucket dapat dimatikan satu per satu di konfigurasi, tetapi minimal satu bucket harus tetap aktif.
- Due date 2–6 hari di depan sengaja tidak masuk digest; bukan bug tampilan.

### 4.2 Digest Telegram internal

Bila Telegram aktif, message berisi ringkasan internal:

- tanggal bisnis dan jam data aplikasi;
- count dan nominal exact per bucket;
- satu pelanggan prioritas overdue teratas bila ada;
- dalam mode **detail**, setiap invoice/customer/timing/sisa;
- literal `[Buka Piutang] [Tindaklanjuti]`.

Catatan batas: literal itu **bukan tombol/link Telegram**; payload Telegram saat ini hanya text.

### 4.3 Dedupe dan retry Telegram

- Dedupe dilakukan per recipient/channel/tanggal bisnis. Satu recipient Telegram maksimum memiliki satu delivery per hari.
- Bila delivery pertama gagal, run berikutnya dapat menyiapkan retry dengan digest terbaru, tetapi retry dibatasi maksimum satu kali.
- Bila delivery sudah `sent`, run berikutnya pada hari yang sama tidak mengirim digest revisi meskipun data piutang berubah. Gunakan in-app digest sebagai sumber paling baru.
- Sebelum retry, outbox divalidasi ulang terhadap sumber piutang. Item yang sudah paid/cancelled tidak boleh dikirim sebagai item aktif.
- Bila tidak ada recipient aktif atau tidak ada dokumen kandidat, run berstatus `skipped`.
- Bila ada dokumen kandidat tetapi token sender tidak tersedia, run berstatus `failed` dan tidak membuat delivery/outbox.

---

## 5. Export CSV untuk akuntan

### 5.1 Cara operator

1. Buka **Piutang** dan pilih lokasi.
2. Tekan **Export CSV** di bagian atas layar.
3. Browser mengunduh file `piutang-aging-YYYY-MM-DD.csv`.
4. Kirim file ke akuntan melalui channel kerja yang disetujui. File berisi data piutang, jadi perlakukan sebagai dokumen keuangan/internal.

Export memakai endpoint server `/api/piutang/open-items/export`, bukan menyusun CSV di browser. Permission endpoint-nya `piutang.read`. Export server tidak terpotong pagination 25 baris UI; endpoint mengambil seluruh hasil scope yang diminta.

Batas UI HEAD: tombol **Export CSV** dirender tanpa mengecek `piutang.read`; akun yang masuk layar hanya lewat `piutang.reminder.view` dapat melihat tombol itu tetapi server akan menolak export. Karena browser memakai `window.location.assign`, halaman dapat berpindah ke response error JSON alih-alih mengunduh file. Ini gap UX implementasi yang didokumentasikan, bukan dibenarkan sebagai akses sah; minta owner memberi `piutang.read` bila operator memang harus export, lalu gunakan tombol kembali bila sudah terlanjur pindah halaman.

### 5.2 Isi file

CSV UTF-8 dengan BOM, baris CRLF, satu baris header, baris per invoice, dan satu baris `TOTAL`. Kolom persisnya:

1. `ID Invoice`
2. `Nomor Dokumen`
3. `ID Pelanggan`
4. `Nama Pelanggan`
5. `Tanggal Dokumen`
6. `Jatuh Tempo`
7. `Hari Keterlambatan`
8. `Nilai Dokumen (minor)`
9. `Nilai Dokumen Tidak Diketahui`
10. `Piutang Awal (minor)`
11. `Sisa Piutang (minor)`
12. `Status`
13. `Lokasi Asal`
14. `Sumber`
15. `Pembayaran Terakhir`

Nilai `(minor)` adalah unit minor exact/sen, bukan string rupiah yang sudah diformat. Akuntan yang membutuhkan rupiah desimal harus mengonversi dengan skala 100 tanpa pembulatan. `TOTAL` menjumlahkan `Sisa Piutang (minor)` memakai integer bigint, bukan floating-point.

### 5.3 Batas tanggal as-of di UI

Pada HEAD, tombol UI hanya mengirim `originLocationId`; ia tidak menyediakan input `asOfDate`, `customerId`, `dueBefore`, atau `includePaid`. Endpoint server memang mendukung parameter tersebut, tetapi pemakaian manual harus dilakukan operator teknis yang memahami URL/API dan permission.

Catatan implementasi penting: bila `asOfDate` tidak diberikan, server memakai tanggal UTC (`new Date().toISOString().slice(0,10)`), bukan timezone konfigurasi reminder `Asia/Jakarta`. Pada rentang sekitar 00:00–07:00 WIB, tanggal as-of dapat berbeda dari tanggal bisnis operator. Ini adalah batas/bug kandidat implementation yang **didokumentasikan, tidak diperbaiki** dalam lane docs ini. Untuk kebutuhan akuntansi yang sensitif tanggal, operator teknis dapat memakai endpoint dengan `asOfDate=YYYY-MM-DD` eksplisit sesuai tanggal bisnis yang disetujui owner.

---

## 6. Setup Telegram internal opsional

Telegram tidak wajib. POS dan digest in-app tetap berfungsi tanpa internet/Telegram. Aktifkan hanya bila owner benar-benar ingin menerima digest internal di Telegram.

### 6.1 Batas setup yang harus disetujui owner dulu

- Token bot dibaca dari environment `KASIR_PIUTANG_TELEGRAM_BOT_TOKEN` pada server atau proses CLI.
- Belum ada wizard token, pairing chat sekali pakai, test dummy aman, atau secret-store khusus di aplikasi.
- Chat ID harus dimasukkan manual.
- Field username recipient hanya informasi; pengiriman memakai chat ID.
- Tidak ada UI riwayat run/delivery persistent. Hasil manual run hanya state layar sesaat; setelah keluar/muat ulang, operator tidak dapat membuktikan dari UI kapan run terakhir sukses/gagal.
- Token adalah secret. Jangan menaruh token di dokumentasi, chat grup, screenshot, atau command yang dibagikan.

### 6.2 Membuat bot dan mendapatkan chat ID

1. Owner membuat bot melalui BotFather di Telegram dan menyimpan token sebagai secret.
2. Setiap penerima membuka bot itu di Telegram dan menekan **Start** atau mengirim pesan awal. Untuk digest grup, tambahkan bot ke grup dan kirim pesan uji di grup.
3. Operator teknis membaca chat ID dari update Bot API (`getUpdates`) atau mekanisme internal yang disetujui owner. Gunakan `message.chat.id` yang benar:
   - chat privat umumnya berupa ID positif;
   - grup umumnya berupa ID negatif.
4. Jangan memakai bot pihak ketiga “chat id finder” kecuali owner sadar dan menerima risiko privasinya.
5. Setelah chat ID dipakai, jangan membagikan transcript update yang berisi pesan personal.

### 6.3 Menambah recipient di UI

Akun yang dipakai harus punya `piutang.reminder.manage_recipients`.

1. Buka **Piutang** → bagian **Recipient notifikasi**.
2. Isi **Nama** recipient.
3. Pilih **Privacy**:
   - **Ikut konfigurasi**: mengikuti privacy global.
   - **Ringkas**: ringkasan bucket dan prioritas utama.
   - **Detail**: ringkasan plus baris per invoice/customer/nominal.
4. Pilih **Scope**:
   - **Semua lokasi** untuk seluruh lokasi.
   - **Lokasi terpilih** lalu centang lokasi yang diizinkan.
5. Isi **Chat ID** manual. Wajib untuk Telegram.
6. Isi **Username** bila perlu sebagai label referensi.
7. Tekan **Tambah recipient**.

Validasi penting:

- Channel `in_app` tidak dapat dibuat; digest in-app sudah permission-based dan recipient delivery eksternal saat ini Telegram-only.
- Server hanya mewajibkan Chat ID non-kosong; HEAD **tidak** memvalidasi bahwa nilainya numerik atau benar-benar chat Telegram valid. Kesalahan format baru terlihat saat Telegram API menolak pengiriman, jadi copy-paste chat ID harus diperiksa manual.
- Chat ID yang sama tidak dapat dipakai oleh dua recipient aktif.
- Actor dengan scope lokasi terbatas tidak dapat memberi recipient scope yang lebih luas daripada scope actor.
- **Cabut** meminta konfirmasi dan mengubah recipient menjadi revoked; histori tetap ada.

### 6.4 Mengatur konfigurasi reminder

Akun harus punya `piutang.reminder.configure`.

1. Buka **Konfigurasi pengingat**.
2. Atur **Zona waktu** sebagai timezone IANA valid. Default schema: `Asia/Jakarta`.
3. Atur **Jam kirim**. Default schema: `07:00`.
4. Pilih privacy global **Ringkas** atau **Detail**.
5. Centang bucket aktif: **H-7**, **H-1**, **Jatuh tempo**, **Overdue**. Minimal satu harus aktif.
6. Tekan **Simpan konfigurasi**.
7. Samakan jadwal Windows Task Scheduler secara manual dengan jam ini. Ingat: aplikasi tidak mengeksekusi `Jam kirim` sendiri.

### 6.5 Menyediakan token untuk server/CLI

Sender aktif hanya bila environment proses memiliki `KASIR_PIUTANG_TELEGRAM_BOT_TOKEN`. Token untuk CLI dan token untuk server adalah dua permukaan berbeda: memasang token hanya pada Task Scheduler tidak membuat tombol manual run di server berhasil; sebaliknya memasang token hanya pada proses server tidak membuat CLI unattended berhasil.

- Untuk uji manual satu kali, operator teknis dapat mengisi environment hanya pada shell sesi itu, lalu menutup shell. Hindari mengetik token langsung dalam command yang tersimpan di history; gunakan prompt input rahasia bila memungkinkan.
- Untuk unattended scheduler, token harus tersedia bagi user account yang menjalankan task. HEAD tidak menyediakan secret custody; `setx` atau penyimpanan plaintext di task/environment adalah keputusan risiko owner, bukan fitur aman aplikasi.
- Bila owner tidak menerima risiko token plaintext pada mesin Windows, **jangan aktifkan Telegram unattended**. Gunakan digest in-app/manual WhatsApp sampai custody token diimplementasikan.

### 6.6 Uji manual run Telegram

> **Peringatan:** tidak ada mode dummy/test. Manual run mengirim Telegram nyata bila token tersedia dan ada kandidat.

1. Pastikan minimal satu recipient aktif dan token tersedia pada proses server.
2. Buka **Konfigurasi pengingat**.
3. Tekan **Jalankan pengingat sekarang**.
4. Baca warning, lalu tekan **Konfirmasi kirim sekarang** hanya bila memang ingin mengirim.
5. Periksa pesan hasil:
   - sukses: jumlah `terkirim`, `delivery baru`, dan `kandidat dokumen`;
   - `no_source`: sumber open-items belum tersedia;
   - gagal: baca error. Error umum adalah token/sender belum dikonfigurasi, chat ID salah, atau Telegram API menolak.
6. Verifikasi di Telegram bahwa recipient menerima pesan. Bila tidak ada pesan meskipun status lokal sukses, catat sebagai investigasi delivery; HEAD tidak menyimpan provider message ID untuk rekonsiliasi.

### 6.7 Membuat Windows Task Scheduler harian

Aplikasi menyediakan CLI:

```powershell
npm run piutang:reminder:daily
```

Script npm itu menjalankan:

```powershell
node src/receivable-reminders/cli.ts --daily
```

CLI juga menerima database eksplisit. Contoh pola berikut memakai path placeholder; ganti dengan file database aktual instalasi:

```powershell
node src/receivable-reminders/cli.ts --daily --db D:\KasirSendiriData\kasir-sendiri.sqlite
```

`--daily` wajib; argument tidak dikenal, `--db` tanpa path, kesalahan runtime, atau kegagalan preflight membuat CLI keluar dengan exit 2. `--db` harus berupa path file absolut. Bila `--db` tidak diberikan, CLI memakai data root default platform untuk user yang menjalankan proses; pada Windows default-nya berada di bawah `%LOCALAPPDATA%\KasirSendiri` dengan database `kasir-sendiri.sqlite`. Karena Task Scheduler dapat berjalan sebagai user berbeda, **lebih aman memakai `--db` eksplisit**.

Batas process-lock yang menentukan jadwal:

- CLI memakai `prepareApplicationRuntime` dan lock database yang sama dengan aplikasi/server. Ia bukan reader ringan.
- Bila POS/API server sedang memegang database, CLI berhenti dengan error `database_process_locked` dan exit 2. Ini sudah dibuktikan test runtime.
- Karena itu jadwal CLI harus dipilih saat server POS **belum dibuka** atau **sudah ditutup** — misalnya sebelum jam operasional — bukan pada jam sibuk ketika server aktif.
- Bila toko menjalankan server POS terus-menerus/24 jam, tidak ada window aman untuk CLI scheduler pada HEAD. Gunakan manual run dari UI selama server aktif, atau jangan aktifkan Telegram unattended sampai ada perubahan implementasi.

Contoh pembuatan task manual melalui Task Scheduler UI:

1. Jalankan `where.exe node` dan `node --version`; catat path `node.exe` yang benar dan pastikan versinya Node.js **26.x**. Runtime lain ditolak karena aplikasi memakai `node:sqlite` dan TypeScript type stripping Node 26.
2. Buka **Task Scheduler** → **Create Task**.
3. Pilih user account operasional yang memang boleh membaca database dan memiliki token environment.
4. Buat trigger **Daily** pada jam yang sama dengan **Jam kirim** konfigurasi.
5. Pada action **Start a program**:
   - **Program/script:** path `node.exe` hasil langkah 1.
   - **Add arguments:** `"C:\path\ke\repo\src\receivable-reminders\cli.ts" --daily --db "D:\KasirSendiriData\kasir-sendiri.sqlite"`
   - **Start in:** `C:\path\ke\repo`
   Sesuaikan path repo/database dengan instalasi nyata; jangan menyalin contoh apa adanya. Tanda kutip penting bila path mengandung spasi.
6. Aktifkan opsi Windows untuk menjalankan task yang terlewat bila owner menginginkan catch-up setelah PC mati. CLI selalu menghitung tanggal bisnis saat run terjadi; tidak ada label khusus “run terlewat”.
7. Simpan task, lalu gunakan **Run** sekali untuk uji.
8. Periksa exit/output. Output CLI berupa JSON, misalnya bentuknya:

```json
{"status":"skipped","businessDate":"YYYY-MM-DD","documentsCount":0,"candidatesCount":0,"deliveriesCreated":0,"sentCount":0,"runId":"..."}
```

Interpretasi status CLI/manual run:

| Status | Arti operasional |
|---|---|
| `success` | Run menemukan minimal satu recipient dengan kandidat dan selesai tanpa error delivery. `sentCount` dapat tetap nol pada run berikutnya karena delivery hari itu sudah `sent`/closed. |
| `skipped` | Tidak ada recipient aktif yang memiliki kandidat digest; exit CLI tetap 0. |
| `no_source` | Sumber open-items piutang belum tersedia; exit CLI tetap 0, tetapi operasional harus eskalasi. |
| `failed` | Ada kegagalan sender/delivery atau retry limit; exit CLI 1. Periksa token, internet, chat ID, dan recipient. |

Nuansa count: `candidatesCount` dijumlahkan per recipient, bukan count invoice unik. Bila dua recipient menerima scope yang sama, invoice yang sama dapat dihitung dua kali dalam field ini. `documentsCount` adalah jumlah semua open document yang terbaca sebelum filter bucket/scope.

Batas scheduler:

- Tidak ada service/daemon outbox yang berjalan terus. Outbox dibuat dan langsung dikirim dalam proses run yang sama.
- Tidak ada catch-up external otomatis saat aplikasi dibuka; trigger `app_open` dimodelkan di schema/type tetapi tidak dipakai caller HEAD.
- Bila PC mati atau task tidak berjalan, tidak ada indikator persistent di UI bahwa jadwal terlewat.

---

## 7. Masalah umum dan tindakan operator

| Gejala | Arti yang benar | Tindakan |
|---|---|---|
| Menu Piutang tidak tampil | Akun tidak punya `piutang.read` atau `piutang.reminder.view` | Minta owner cek role/effective access. |
| Digest kosong tetapi yakin ada piutang | Bisa bucket tidak cocok, bucket dimatikan, item snoozed, paid/cancelled, atau scope lokasi salah | Cek lokasi, open items, dan bucket aktif; konfirmasi kemungkinan snooze lewat audit owner/teknis karena UI belum menampilkan daftarnya. Jangan anggap data hilang. |
| Banner **Sumber piutang belum tersedia** | Kontrak sumber reminder belum ada | Stop penagihan berbasis digest; eskalasi teknis. |
| Kolom WhatsApp bertuliskan nomor belum valid | Nomor tidak memenuhi bentuk mobile Indonesia atau belum ada | Perbaiki master customer/contact person. Jangan edit deep-link manual. |
| Tombol **Catat WA terkirim** tidak tampil | Akun tidak punya `piutang.followup.create` | Catat fakta penagihan di log operasional owner hanya sebagai interim dan minta owner memperbaiki akses; jangan memakai akun orang lain. |
| Tidak ada form follow-up/snooze | Permission tidak cukup atau tidak ada lokasi operasional | Owner cek permission/scope. |
| Snooze tidak kelihatan aktif di daftar | HEAD memang belum menampilkan daftar snooze | Cek audit melalui owner/teknis; jangan membuat snooze duplikat tanpa alasan. |
| Telegram tidak terkirim | Token tidak ada/salah, chat ID salah, internet/API gagal, atau tidak ada kandidat | Jalankan manual run, baca error, verifikasi recipient/token. |
| Manual run mengatakan failed dan `deliveriesCreated=0` | Sender belum dikonfigurasi sebelum outbox dibuat | Pasang token environment dengan benar lalu ulangi. |
| Pesan Telegram tidak berisi invoice detail | Privacy mode `ringkas` aktif | Bila owner setuju, ubah privacy recipient/config ke `detail`; sadari data pelanggan/nominal akan lebih banyak tampil. |
| Invoice sudah dibayar tapi masih muncul | Pembayaran belum posted/allocated, outstanding belum nol, atau sedang melihat data lokasi berbeda | Periksa detail alokasi dan pembayaran; jangan snooze sebagai pengganti posting. |
| Export berpindah ke error/ditolak | Akun tidak punya `piutang.read` meskipun tombol terlihat | Kembali ke layar Piutang; minta owner memberi permission export bila memang dibutuhkan. |
| Export kosong/tidak lengkap | Scope lokasi/permission salah atau tanggal as-of tidak sesuai | Cek lokasi. Untuk sensitif tanggal, gunakan `asOfDate` eksplisit lewat endpoint oleh operator teknis. |

---

## 8. Checklist harian operator

- [ ] Login dan buka **Piutang** pada lokasi yang benar.
- [ ] Pastikan tidak ada banner **Sumber piutang belum tersedia**.
- [ ] Review **Prioritas follow-up** dan ringkasan H-7/H-1/due/overdue.
- [ ] Kerjakan overdue terlebih dahulu, lalu due today, H-1, H-7.
- [ ] Untuk tiap invoice yang dihubungi, buka **WhatsApp**, periksa penerima/pesan, kirim manual, lalu klik **Catat WA terkirim** hanya setelah benar-benar terkirim.
- [ ] Catat outcome nyata di **Catat tindak lanjut**; isi tanggal janji bila outcome **Janji bayar**.
- [ ] Gunakan snooze hanya dengan alasan nyata dan tanggal yang disetujui.
- [ ] Eskalasikan bukti pembayaran untuk diposting lewat prosedur sah di luar UI Piutang, lalu verifikasi invoice hilang/berkurang dari digest setelah posting.
- [ ] Export CSV bila diminta akuntan/owner dan kirim lewat channel internal yang disetujui.
- [ ] Laporkan token/scheduler/delivery Telegram yang gagal ke owner; jangan menganggap digest internal sudah terkirim hanya karena task ada.

---

## 9. Evidence verifikasi HEAD

Verifikasi yang dijalankan untuk runbook ini:

1. Test reminder, WhatsApp, service, HTTP, engine, dan client model:

```powershell
node --test tests/receivable-reminders-whatsapp.test.ts tests/receivable-reminders-cli.test.ts tests/receivable-reminders-engine.test.ts tests/receivable-reminders-service.test.ts tests/receivable-reminders-http.test.ts tests/client-piutang-reminder-model.test.ts
```

Hasil: **54 pass, 0 fail**.

2. Test export CSV, UI export, dan permission registry:

```powershell
node --test tests/report-export-api.test.ts tests/client-report-export-ui.test.ts tests/identity-permissions.test.ts
```

Hasil: **38 pass, 0 fail**.

3. Smoke CLI nyata terhadap database temporary kosong di luar repo:

```powershell
node src/receivable-reminders/cli.ts --daily --db <temporary-absolute-path>.sqlite
```

Hasil: exit `0` dan JSON berstatus `skipped` dengan semua count nol, sesuai ekspektasi database kosong tanpa recipient/kandidat.

4. Test draft follow-up piutang/opname yang memuat round-trip, scope isolation, malformed payload fail-closed, dan aksi recovery:

```powershell
node --test tests/piutang-opname-draft.test.ts
```

Hasil fresh pada lane ini: **11 pass, 0 fail**.

5. Verifikasi repository penuh setelah dependency worktree dipasang dengan `npm ci`:

```powershell
npm run verify
```

Hasil fresh pada lane ini: typecheck exit 0, exact-money static check exit 0 (dengan output baselined debt yang memang sudah di-baseline), dan test suite **1847 pass, 0 fail pada lane tersebut**. Angka itu adalah versioned evidence count, bukan exact invariant current; descendant documentation/test-only dapat menambah test, jadi gate reproducible adalah exit 0 dan `fail 0`.

6. Trace implementation utama:

| Area | Sumber HEAD |
|---|---|
| Route/menu Piutang | `src/client/auth.ts`, `src/client/App.tsx` |
| Export/open-items UI | `src/client/screens/PiutangScreen.tsx`, `src/client/screens/PiutangOpenItems.tsx` |
| Aksi WhatsApp UI/model | `src/client/screens/PiutangScreen.tsx`, `src/client/screens/piutang-model.ts`, `src/receivable-reminders/whatsapp.ts` |
| Bucket, filter, priority, message digest | `src/receivable-reminders/engine.ts` |
| Follow-up/snooze/config/recipient/run validation | `src/receivable-reminders/service.ts` |
| Outbox/dedupe/retry/revalidate | `src/receivable-reminders/store.ts` |
| Telegram API/env token | `src/receivable-reminders/telegram.ts` |
| CLI `--daily`/`--db` | `src/receivable-reminders/cli.ts` |
| Runtime Node/process-lock scheduler | `src/runtime/environment.ts`, `tests/exact-money-em5-rehearsal.test.ts` |
| HTTP permission/route wiring | `src/server/http.ts`, `src/server/receivables-routes.ts`, `src/identity/permission-registry.ts` |
| Payment API ada tetapi payment/reversal UI belum ada | `src/server/receivables-routes.ts`, `src/client/screens/PiutangOpenItems.tsx`, `tests/client-piutang-reminder-model.test.ts` |
| CSV format | `src/server/report-csv.ts` |
| Defaults timezone/jam/bucket/privacy | `src/db/schema.ts` |

7. Perintah test di atas bukan bukti browser end-to-end visual penuh. Client model dan wiring statis diuji oleh `tests/client-piutang-reminder-model.test.ts` serta `tests/client-report-export-ui.test.ts`, sedangkan API/CSV/permission diuji oleh test HTTP yang disebutkan. Browser QA fixture piutang juga membuktikan satu dokumen bernilai sen dapat tampil di bucket H-7 bersama panel konfigurasi/recipient pada UI; aksi WhatsApp sendiri diverifikasi lewat model/static wiring tests, bukan pengiriman WhatsApp nyata.
