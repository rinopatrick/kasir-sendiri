# Lembar Isian Keputusan Owner — Migrasi Exact-Money — 2026-12

> **R4 ROUTING NOTICE — BACA SEBELUM MENGISI.**
>
> Keputusan migration, cutoff, copy-forward, EM6, federated reporting/bridge, dan EM7+ **hanya sah** bila diratifikasi melalui `docs/reviews/owner-packet-r4-2026-12.md` canonical **XG-01..XG-28**. Worksheet legacy ini bukan lembar ratification untuk keputusan migration tersebut. Bagian D1, D2, D2a–D2d, D3, dan bagian D6 yang terkait migration/cutover/evidence adalah konteks legacy non-canonical.
>
> Worksheet ini hanya tersisa untuk non-migration surface yang memang masih relevan, misalnya D4 WhatsApp, D5 POS draft recovery, dan bagian D6 operasional non-migration sebagaimana applicable. Worksheet ini **tidak boleh** dipakai untuk membuka freeze, memulai atau mengizinkan implementation, memilih cutoff production, menjadwalkan cutover, atau memberi production GO. Tidak ada implementation pada `src/`, `scripts/`, `package.json`, atau `package-lock.json` sebelum written unfreeze exact per lane melalui XG-01/XG-02/XG-04 yang relevan. Production GO hanya dapat diputuskan pada XG-28 worksheet R4.

**Status:** formulir keputusan owner legacy dengan routing terbatas seperti notice di atas. Dokumen ini **bukan** izin untuk memakai sistem baru di produksi. Dokumen ini juga **bukan** izin umum untuk mengubah kode aplikasi.

**Sumber utama:**

- `docs/ops/owner-decision-packet-2026-12.md`
- `docs/ops/pre-migration-program-r2-2026-12.md`

## Peta dua layer sebelum mengisi

| Legacy surface | Migration routing canonical | Non-migration residue |
|---|---|---|
| D1 trust boundary | XG-25 untuk migration signing/trust evidence. | Kontrol host-risk harian saja. |
| D2/D2a–D2d | XG-01..XG-04, XG-18, XG-21/XG-24, XG-27, XG-28 sesuai packet R4. | Tidak ada residue migration. |
| D3 signing key | XG-25 untuk production signing/custody migration. | Backup-key custody rutin mengikuti runbook operasional; tidak membuka migration. |
| D4 WhatsApp | Bukan gate migration XG. | Masih dapat menjadi keputusan produk/operasional non-migration bila relevan. |
| D5 POS draft | Bukan gate migration XG. | Masih dapat menjadi keputusan produk/security non-migration bila relevan. |
| D6 USB/drill/cleanup | Bagian migration evidence/backup/rehearsal masuk XG-17/XG-23/XG-27. | Rotasi USB/drill rutin non-migration saja. |

Formulir ini tidak boleh dipakai sebagai shortcut saat dokumen lain masih merujuk “packet D1–D6”. Ikuti peta di atas: migration ke worksheet R4, residue non-migration hanya pada konteks operasionalnya.

## Cara memakai formulir ini

1. Cetak formulir ini, atau salin ke dokumen yang bisa diisi, hanya untuk residue non-migration yang memang masih dipakai.
2. Owner mengisi sendiri. Agent atau operator boleh menjelaskan, tetapi tidak boleh memilih untuk owner.
3. Jangan mengisi bagian migration D1/D2/D2a–D2d/D3 atau bagian D6 migration/cutover/evidence sebagai keputusan migration; bagian itu konteks legacy non-canonical dan harus dijawab di worksheet R4.
4. Pilih **satu** opsi pada keputusan non-migration yang memang masih relevan, kecuali bila ada instruksi lain.
5. Isi semua garis kosong yang diminta untuk residue non-migration yang dipakai. Bila kosong, keputusan itu dianggap **belum selesai**.
6. Bila ada coretan, owner dan saksi harus membubuhkan paraf di samping coretan.
7. Jangan menulis private key, password, seed phrase, device secret, foto key, atau isi file key di formulir ini.
8. Tanda tangan di akhir berarti owner sudah membaca seluruh isi. Tanda tangan **tidak** berarti migrasi produksi boleh mulai.

## Kata-kata penting

- **Host**: komputer tempat aplikasi dan database berjalan.
- **Evidence**: bukti digital bahwa suatu langkah benar-benar terjadi.
- **Tamper-evident**: bila bukti diubah, perubahan itu bisa terlihat.
- **Tamper-proof**: mustahil diubah. Sistem satu host tidak bisa menjanjikan ini.
- **Freeze**: perubahan kode sedang dikunci.
- **Unfreeze**: izin tertulis untuk membuka kunci itu pada bagian tertentu saja.
- **Cutoff**: tanggal batas antara data lama dan data baru.
- **Archive-cutoff**: hanya data baru dan data yang masih terbuka dipindah ke sistem baru. Data lama disegel sebagai arsip yang tetap bisa dibaca.
- **Copy-forward**: menyalin data yang masih dibutuhkan ke sistem baru, bukan memindahkan seluruh data lama.
- **Federated reporting**: laporan menggabungkan data baru dan arsip lama. Laporan harus memberi label dari mana tiap bagian berasal.
- **Bridge**: penghubung yang membuat laporan bisa membaca data baru dan arsip lama dengan benar.
- **Rehearsal**: latihan migrasi memakai salinan data toko asli.
- **Drill**: latihan nyata untuk membuktikan alat dan prosedur bekerja.
- **Rollback**: kembali ke keadaan lama bila migrasi gagal.
- **Restore**: memulihkan data dari backup.
- **Fail-closed**: bila ragu atau tidak cocok, sistem menolak demi keamanan.
- **Residual risk**: sisa risiko yang masih ada setelah pengamanan dilakukan.
- **Window**: waktu khusus saat toko berhenti menerima transaksi untuk migrasi.
- **Signing key**: kunci rahasia untuk menandatangani evidence digital.
- **Private key**: bagian rahasia dari signing key. Jangan ditulis di formulir ini.
- **Public key**: bagian yang boleh dilihat untuk memeriksa tanda tangan.
- **Fingerprint**: tanda singkat yang dipakai untuk memastikan key yang dipakai benar.
- **Custody**: siapa yang memegang dan menjaga benda penting, misalnya USB atau key.
- **Artifact**: berkas hasil kerja atau bukti, misalnya laporan atau berkas koreksi.
- **API**: pintu resmi supaya dua program bisa saling bicara.
- **Malware**: program jahat.
- **JavaScript**: program yang berjalan di browser.
- **Same-origin**: berasal dari alamat aplikasi yang sama.
- **`localStorage`**: tempat penyimpanan lokal di browser.
- **Hash**: sidik digital dari isi file atau data. Bila isi berubah, hash berubah.
- **Offline**: tidak terpasang di komputer atau jaringan saat tidak dipakai.
- **Dual-control**: dua orang harus sama-sama terlibat, bukan hanya satu orang.
- **PASS**: lulus pemeriksaan.
- **Blocker**: masalah yang menghentikan jalan dan harus diperbaiki dulu.
- **Plaintext**: file atau data yang bisa dibaca langsung karena tidak terlindungi.
- **Exact**: sama persis, tidak diganti atau dibulatkan.
- **GO / NO-GO**: boleh lanjut / belum boleh lanjut.

Nama teknis seperti `WS-01`, `WS-02`, `EM6`, `wa.me`, `provision-signing-key`, dan `register-signing-key` ditulis exact agar sama dengan dokumen teknis.

## Fakta dasar yang harus dibaca owner

1. Data toko asli berisi sekitar **2,9 juta penjualan** dari sekitar **10 tahun** operasi digital.
2. Toko memproses sekitar **800 sampai 4.000 transaksi per hari**.
3. Rencana lama memindahkan semua data dalam satu window besar. Rencana itu sekarang **dilarang**.
4. Pada latihan **100 ribu** dan **250 ribu penjualan**, langkah `EM6` selalu gagal dengan `RangeError: Invalid string length`.
5. Pada latihan **500 ribu penjualan**, proses `EM6` mati karena komputer kehabisan memori. Data toko asli jauh lebih besar dari itu.
6. Bahkan pekerjaan pembuktian saja diperkirakan butuh **81 sampai 84 menit** untuk 2,9 juta penjualan. Waktu aman pada rencana lama hanya **58 menit**. Itu belum termasuk migrasi utama, backup akhir, latihan, dan pemeriksaan manusia.
7. Ada juga bug biaya barang. Setelah beberapa penjualan, sistem bisa mengunci dirinya sendiri dan menolak penjualan berikutnya. Ini adalah blocker `WS-01`.
8. Karena itu migrasi produksi tetap **NO-GO** sampai semua syarat di program R2 selesai.

## Identitas keputusan

**Nama owner:** `____________________________________________`

**Nama toko/lokasi:** `____________________________________________`

**Tanggal keputusan lokal:** `____________________________________________`

**Decision reference utama:** `____________________________________________`

**Nama saksi:** `____________________________________________`

**Nama operator/teknisi yang menjelaskan, bila ada:** `____________________________________________`

---

# D1 — Batas kepercayaan satu komputer

## Masalahnya dalam bahasa sederhana

Database dan evidence berada pada satu komputer yang sama. Sistem sudah dibuat **tamper-evident**. Artinya, perubahan bukti bisa terlihat.

Tetapi sistem tidak bisa menjadi **tamper-proof**. Bila penyerang menguasai komputer **dan** memegang signing key owner sekaligus, penyerang bisa membuat evidence palsu yang tampak benar.

## Pilihan owner

| Opsi | Arti sederhana | Akibat bila dipilih |
|---|---|---|
| **A — Terima residual risk** | Owner menerima sisa risiko ini. Owner wajib menjaga signing key secara offline, membatasi akses fisik ke komputer, dan memakai saksi saat window migrasi. | Tidak ada biaya pembangunan baru. Tetapi bila komputer dan key sama-sama dikuasai penyerang, evidence tidak bisa dipercaya. |
| **B — Investasi penyimpanan bukti di luar komputer (`external custody anchoring`)** | Hash evidence juga dikirim atau disimpan di luar komputer utama. Misalnya pada komputer kedua, layanan penanda waktu resmi (`timestamping`), atau catatan fisik berkala. | Lebih kuat terhadap serangan pada satu komputer. Tetapi ada biaya, waktu pembangunan, dan prosedur baru. Migrasi produksi tidak boleh GO hanya karena opsi ini dipilih; sistem tambahan itu harus benar-benar dibuat dan terbukti. |

**Rekomendasi agent, tidak mengikat:** pilih **A** untuk toko tunggal, asalkan signing key benar-benar offline dan akses fisik komputer dijaga. Pertimbangkan ulang **B** bila toko menjadi multi-cabang atau nilai barang/data naik besar.

## Isian owner D1

> **VOID — non-executable historical reference.** Seluruh opsi dan field pada section ini adalah migration surface (migration/cutoff/unfreeze/copy-forward/evidence/cutover/GO). Jangan mengisi, mencoret, memaraf, atau menandatangani apa pun di section ini; jawaban yang ditulis di sini tidak sah dan dapat bertentangan dengan worksheet R4. Ratification hanya pada `docs/reviews/owner-packet-r4-2026-12.md` XG-01..XG-28 sesuai peta dua layer. Section ini disisakan hanya sebagai rekam historis pertanyaan yang pernah diajukan.


- [ ] **A — Saya menerima residual risk single-host dengan syarat penjagaan ketat.**
- [ ] **B — Saya meminta external custody anchoring sebelum produksi GO.**

**Keputusan D1 (`A` atau `B`):** `________________`

**Alasan owner:** `____________________________________________________________`

**Cara owner menjaga komputer host:**
`____________________________________________________________________________`

Contoh isi: ruang terkunci, siapa memegang akun admin, lock screen, disk encryption.

**Paraf owner dan tanggal:** `________________`

**Checklist wajib bila memilih A:**

- [ ] Saya paham evidence hanya tamper-evident, bukan tamper-proof.
- [ ] Saya paham key owner harus offline sesuai isian D3.
- [ ] Saya paham akses fisik ke host harus dibatasi.
- [ ] Saya paham window migrasi memerlukan saksi.

---

# D2 — Jalur migrasi

## Masalahnya dalam bahasa sederhana

Rencana lama tidak bisa dipakai. Alat migrasi rusak jauh sebelum ukuran data toko asli. Tanda tangan owner tidak bisa membuat program yang berhenti mendadak tetap berjalan sampai selesai.

Satu-satunya jalur yang masih masuk akal adalah:

1. memperbaiki blocker biaya barang `WS-01`;
2. memperbaiki `EM6` lewat `WS-02` supaya membaca data sedikit demi sedikit;
3. memakai arsip dan batas tanggal lewat archive-cutoff;
4. latihan memakai salinan data toko asli;
5. setelah latihan PASS, owner baru memutuskan GO atau NO-GO.

Migrasi penuh atau chunked hanya menjadi cadangan bila suatu hari terbukti selesai dalam waktu yang owner terima. Saat ini bukti belum ada. Karena itu migrasi penuh bukan pilihan yang sah hari ini.

## Pilihan besar owner

| Opsi | Arti sederhana | Akibat bila dipilih |
|---|---|---|
| **A — Lanjutkan archive-cutoff + rehearsal** | Owner setuju program R2 dilanjutkan. Ini bukan GO produksi dan bukan izin implementasi umum. Detail izin tetap diatur pada D2a sampai D2d. | Pekerjaan persiapan dapat lanjut sesuai batas owner. Produksi tetap NO-GO sampai seluruh gate hijau. |
| **B — Tetap NO-GO / tunda migrasi** | Owner tidak ingin melanjutkan migrasi sekarang. | Tidak ada migrasi. Toko tetap memakai sistem lama. Keputusan bisa dibuka lagi nanti, tetapi seluruh evidence harus diperiksa ulang bila program dilanjutkan. |

**Rekomendasi agent, tidak mengikat:** pilih **A**, karena rencana monolitik sudah terbukti mustahil. Pilihan **B** aman, tetapi tidak menyelesaikan kebutuhan migrasi.

## Isian owner D2

> **VOID — non-executable historical reference.** Seluruh opsi dan field pada section ini adalah migration surface (migration/cutoff/unfreeze/copy-forward/evidence/cutover/GO). Jangan mengisi, mencoret, memaraf, atau menandatangani apa pun di section ini; jawaban yang ditulis di sini tidak sah dan dapat bertentangan dengan worksheet R4. Ratification hanya pada `docs/reviews/owner-packet-r4-2026-12.md` XG-01..XG-28 sesuai peta dua layer. Section ini disisakan hanya sebagai rekam historis pertanyaan yang pernah diajukan.


- [ ] **A — Saya melanjutkan program archive-cutoff + rehearsal.**
- [ ] **B — Saya memilih tetap NO-GO / tunda migrasi.**

**Keputusan D2 (`A` atau `B`):** `________________`

**Alasan owner:** `____________________________________________________________`

**Paraf owner dan tanggal:** `________________`

Bila owner memilih **B**, tulis `TUNDA` pada D2a sampai D2d. Bila program dibuka lagi nanti, owner harus mengisi ulang D2a sampai D2d berdasarkan evidence terbaru.

---

## D2a — Panjang cutoff

### Masalahnya dalam bahasa sederhana

Kita tidak memindahkan seluruh 10 tahun data ke sistem baru dalam satu malam. Data lama disegel sebagai arsip. Data yang masih dipakai untuk kerja harian dipindah.

Pilihan lama **6 bulan, 13 bulan, atau 24 bulan** sudah tidak boleh dipakai. Bahkan 13 bulan bisa berisi sekitar **313 sampai 316 ribu sale documents** pada rata-rata yang diketahui. Itu sudah lebih besar dari titik kegagalan `EM6` yang terukur.

### Pilihan owner

| Opsi | Arti sederhana | Akibat bila dipilih |
|---|---|---|
| **A — Setujui 14 hari kalender sebagai titik awal, plus measurement gate** | Desain awal memakai data 14 hari terakhir, ditambah semua data lama yang masih terbuka atau masih dibutuhkan. Contohnya piutang yang belum lunas atau baru terbayar sebagian, data master seperti barang dan pelanggan, saldo awal barang, saldo akuntansi, dan dokumen lama yang masih dipakai. | Volume awal menjadi jauh lebih kecil. Tetapi ini **bukan** GO. Angka final harus diukur dari salinan data toko asli. Cutoff hanya boleh berubah lewat keputusan tertulis owner setelah measurement produksi dan rehearsal pasca-`EM6` membuktikan aman. |
| **B — Tolak 14 hari sebagai titik awal** | Owner tidak setuju memakai 14 hari sebagai dasar desain awal. | Program tidak bisa mengunci titik awal cutoff. Owner harus menulis apa yang harus diukur atau diubah. Produksi tetap NO-GO. |

### Aturan measurement gate yang tidak boleh dilewati

Measurement gate berarti angka harus diukur dulu, bukan ditebak. Pengukuran dilakukan pada salinan data toko asli. Yang diukur antara lain:

- jumlah penjualan per hari dan per bulan;
- jumlah catatan barang masuk/keluar (`movement`);
- jumlah rincian pembayaran piutang (`payment allocation`);
- jumlah baris catatan akuntansi (`journal line`);
- jumlah lampiran (`attachment`);
- jumlah catatan kejadian sistem (`audit event`);
- umur dan jumlah piutang yang belum lunas atau baru terbayar sebagian;
- kelompok pembayaran yang belum selesai (`clearing lot`);
- retur atau refund yang masih terbuka;
- sesi kas dan sesi opname yang masih terbuka;
- volume untuk 14 hari dan untuk ceiling alternatif maksimum 30 hari.

**30 hari hanyalah batas atas alternatif yang boleh diuji.** 30 hari tidak otomatis dipilih. 30 hari hanya boleh dipilih nanti bila measurement produksi dan rehearsal setelah perbaikan `EM6` membuktikan aman.

**Rekomendasi agent, tidak mengikat:** pilih **A**. Alasannya, 14 hari membuat data yang masih dipakai untuk kerja harian jauh lebih kecil. Kebutuhan laporan bulanan dan tahunan tetap harus dilayani lewat federated reporting pada D2b. Tiga belas bulan tetap penting untuk perbandingan laporan, bukan sebagai data yang harus berada di database operasional baru.

### Isian owner D2a

> **VOID — non-executable historical reference.** Seluruh opsi dan field pada section ini adalah migration surface (migration/cutoff/unfreeze/copy-forward/evidence/cutover/GO). Jangan mengisi, mencoret, memaraf, atau menandatangani apa pun di section ini; jawaban yang ditulis di sini tidak sah dan dapat bertentangan dengan worksheet R4. Ratification hanya pada `docs/reviews/owner-packet-r4-2026-12.md` XG-01..XG-28 sesuai peta dua layer. Section ini disisakan hanya sebagai rekam historis pertanyaan yang pernah diajukan.


- [ ] **A — Saya setuju 14 hari kalender sebagai titik awal, dengan measurement gate.**
- [ ] **B — Saya menolak 14 hari sebagai titik awal.**

**Keputusan D2a (`A` atau `B`):** `________________`

**Interpretasi tanggal bisnis yang dipakai (`Asia/Jakarta` atau lainnya):** `________________`

**Bila memilih B, apa yang harus diukur atau diubah:**
`____________________________________________________________________________`

**Saya paham bahwa cutoff bukan hanya tanggal. Data lama yang masih terbuka tetap harus ikut.**

- [ ] Ya, saya paham.

**Paraf owner dan tanggal:** `________________`

---

## D2b — Laporan lintas arsip

### Masalahnya dalam bahasa sederhana

Setelah cutoff, sebagian data ada di sistem baru dan sebagian ada di arsip lama. Laporan yang melewati tanggal cutoff harus membaca dua sumber itu dengan benar.

Contoh: laporan satu tahun tidak boleh hanya membaca 14 hari data baru. Ia harus menggabungkan data baru dan arsip lama. Laporan juga harus memberi label dari mana tiap bagian berasal.

### Pilihan owner

| Opsi | Arti sederhana | Akibat bila dipilih |
|---|---|---|
| **A — Terima federated reporting sebagai syarat wajib** | Laporan lintas cutoff wajib menggabungkan data baru dan arsip lama dengan benar, memakai label sumber data. | Ada pekerjaan tambahan pada `WS-03e`. Migrasi produksi tidak boleh GO sebelum laporan lintas arsip terbukti benar pada rehearsal. Bila bridge belum siap, laporan lintas cutoff harus menolak dengan aman, bukan memberi angka yang kurang. |
| **B — Tolak federated reporting** | Owner tidak menerima model laporan gabungan ini. | Archive-cutoff tidak boleh dipakai. Migrasi produksi tetap NO-GO kecuali ada jalur lain yang benar-benar terbukti. Saat ini jalur monolitik sudah terbukti mustahil. |

Tidak ada opsi aman yang berbunyi “lanjutkan archive-cutoff tetapi abaikan laporan lintas arsip.” Program R2 secara default **tidak menerima** risiko laporan yang kurang atau salah.

**Rekomendasi agent, tidak mengikat:** pilih **A**. Laporan bulanan, tahunan, dan perbandingan lintas tahun adalah kebutuhan nyata toko.

### Isian owner D2b

> **VOID — non-executable historical reference.** Seluruh opsi dan field pada section ini adalah migration surface (migration/cutoff/unfreeze/copy-forward/evidence/cutover/GO). Jangan mengisi, mencoret, memaraf, atau menandatangani apa pun di section ini; jawaban yang ditulis di sini tidak sah dan dapat bertentangan dengan worksheet R4. Ratification hanya pada `docs/reviews/owner-packet-r4-2026-12.md` XG-01..XG-28 sesuai peta dua layer. Section ini disisakan hanya sebagai rekam historis pertanyaan yang pernah diajukan.


- [ ] **A — Saya menerima federated reporting sebagai syarat wajib.**
- [ ] **B — Saya menolak federated reporting.**

**Keputusan D2b (`A` atau `B`):** `________________`

**Siapa yang boleh membaca arsip lama:**
`____________________________________________________________________________`

**Lama menunggu laporan arsip yang masih dapat diterima:**
`____________________________________________________________________________`

**Catatan owner tentang kebutuhan laporan:**
`____________________________________________________________________________`

**Checklist wajib bila memilih A:**

- [ ] Saya paham laporan lintas cutoff harus menunjukkan sumber data.
- [ ] Saya paham laporan tidak boleh diam-diam kurang.
- [ ] Saya paham bila bridge belum siap, laporan harus fail-closed.
- [ ] Saya paham produksi GO menunggu bukti laporan lintas arsip PASS.

**Paraf owner dan tanggal:** `________________`

---

## D2c — Izin unfreeze terbatas untuk `WS-01` dan `WS-02`

### Masalahnya dalam bahasa sederhana

Kode aplikasi sedang dikunci. Dua blocker harus diperbaiki sebelum migrasi bisa dibuktikan:

1. **`WS-01` lane-11 cost fix.** Ini memperbaiki bug biaya barang yang bisa membuat sistem menolak penjualan berikutnya.
2. **`WS-02` `EM6` streaming/chunked redesign.** Ini mengubah alat migrasi supaya membaca data sedikit demi sedikit, tidak membuat satu string raksasa di memori.

Tanpa dua perbaikan ini, migrasi tetap **NO-GO**.

### Pilihan owner

| Opsi | Arti sederhana | Akibat bila dipilih |
|---|---|---|
| **A — Beri izin unfreeze terbatas hanya untuk `WS-01` dan `WS-02`** | Owner mengizinkan perubahan kode hanya untuk dua blocker itu. Freeze tetap berlaku untuk semua pekerjaan lain. | Pekerjaan perbaikan dapat dimulai sesuai batas tertulis. Estimasi program adalah 8–13 hari kerja teknisi untuk `WS-01` dan 12–19 hari kerja teknisi untuk `WS-02`. Ini bukan janji tanggal kalender. Implementasi tetap serial. Tidak ada pekerjaan setelah migrasi (`lane post-migration`), fitur baru, atau perubahan besar umum (`refactor`) yang ikut terbuka. |
| **B — Tolak unfreeze** | Owner tidak memberi izin mengubah kode. | `WS-01` dan `WS-02` tidak bisa diperbaiki. Migrasi tetap NO-GO. |

**Rekomendasi agent, tidak mengikat:** pilih **A**, tetapi tulis batas izin dengan sangat sempit. Izin hanya untuk `WS-01` dan `WS-02`. Jangan membuka freeze umum.

### Isian owner D2c

> **VOID — non-executable historical reference.** Seluruh opsi dan field pada section ini adalah migration surface (migration/cutoff/unfreeze/copy-forward/evidence/cutover/GO). Jangan mengisi, mencoret, memaraf, atau menandatangani apa pun di section ini; jawaban yang ditulis di sini tidak sah dan dapat bertentangan dengan worksheet R4. Ratification hanya pada `docs/reviews/owner-packet-r4-2026-12.md` XG-01..XG-28 sesuai peta dua layer. Section ini disisakan hanya sebagai rekam historis pertanyaan yang pernah diajukan.


- [ ] **A — Saya memberi izin unfreeze terbatas hanya untuk `WS-01` dan `WS-02`.**
- [ ] **B — Saya menolak unfreeze.**

**Keputusan D2c (`A` atau `B`):** `________________`

Bila memilih **A**, isi batas berikut:

**Tanggal izin mulai:** `________________`

**Tanggal izin berakhir, bila ada:** `________________`

**Branch/worktree/lane yang boleh dipakai, bila sudah ditentukan:**
`____________________________________________________________________________`

**Syarat tambahan owner:**
`____________________________________________________________________________`

**Checklist wajib bila memilih A:**

- [ ] Izin ini hanya untuk `WS-01` dan `WS-02`.
- [ ] Izin ini bukan untuk lane post-migration 01–17.
- [ ] Izin ini bukan untuk fitur baru.
- [ ] Izin ini bukan untuk refactor umum.
- [ ] Implementasi tetap serial sesuai `AGENTS.md`.
- [ ] Berkas koreksi biaya dari owner (`owner-correction artifact`) tetap memerlukan persetujuan owner dan sidik digital asal-usul (`hash provenance`).
- [ ] `npm run verify` harus hijau pada kandidat akhir.

**Paraf owner dan tanggal:** `________________`

---

## D2d — Target kalender

### Masalahnya dalam bahasa sederhana

Tanggal migrasi tidak boleh dipilih sekarang. Tanggal hanya boleh dipilih setelah rehearsal memakai salinan data toko asli **PASS**.

Rehearsal harus menunjukkan:

- berapa lama toko harus berhenti menerima transaksi selama penutupan akhir;
- berapa memori dan disk yang dipakai;
- apakah archive dan backup benar-benar bisa direstore;
- apakah laporan lintas arsip benar;
- apakah rollback berjalan.

### Pilihan owner

| Opsi | Arti sederhana | Akibat bila dipilih |
|---|---|---|
| **A — Setuju tidak memilih tanggal exact sebelum rehearsal PASS** | Owner hanya memilih musim target atau menunggu evidence. Tanggal exact diisi setelah rehearsal PASS. | Keputusan mengikuti bukti nyata. Risiko salah jadwal lebih kecil. |
| **B — Memaksa memilih tanggal sekarang** | Owner menulis tanggal exact sebelum rehearsal PASS. | Tanggal itu tidak sah sebagai izin migrasi. Program tetap NO-GO sampai rehearsal PASS. Ini dapat menimbulkan tekanan palsu pada operator dan toko. |

**Rekomendasi agent, tidak mengikat:** pilih **A**. Untuk musim target, hindari musim anak sekolah karena toko sibuk. Pertimbangkan sesudah Lebaran atau periode lain yang benar-benar sepi. Bila ragu, pilih “belum ada target”.

### Isian owner D2d

> **VOID — non-executable historical reference.** Seluruh opsi dan field pada section ini adalah migration surface (migration/cutoff/unfreeze/copy-forward/evidence/cutover/GO). Jangan mengisi, mencoret, memaraf, atau menandatangani apa pun di section ini; jawaban yang ditulis di sini tidak sah dan dapat bertentangan dengan worksheet R4. Ratification hanya pada `docs/reviews/owner-packet-r4-2026-12.md` XG-01..XG-28 sesuai peta dua layer. Section ini disisakan hanya sebagai rekam historis pertanyaan yang pernah diajukan.


- [ ] **A — Saya setuju tanggal exact hanya dipilih setelah rehearsal PASS.**
- [ ] **B — Saya memaksa memilih tanggal sekarang, dengan akibat tanggal itu tidak sah sebagai izin migrasi.**

**Keputusan D2d (`A` atau `B`):** `________________`

**Musim target setelah rehearsal — pilih satu bila sudah tahu:**

- [ ] Sesudah Lebaran.
- [ ] Musim sepi lain: `____________________________________________`
- [ ] Belum ada target musim.

**Perkiraan bulan target, bukan tanggal exact:** `____________________________`

**Tanggal exact migrasi:** tulis `BELUM ADA` sampai rehearsal PASS.

**Tanggal exact migrasi:** `____________________________`

**Batas waktu toko tutup/freeze yang masih dapat diterima owner, bila sudah tahu:**
`____________________________ menit`

**Waktu cadangan minimum yang owner inginkan, bila sudah tahu:**
`____________________________ menit`

**Paraf owner dan tanggal:** `________________`

---

# D3 — Cara menjaga signing key

## Masalahnya dalam bahasa sederhana

Signing key adalah tanda tangan digital owner. Key ini menjaga evidence migrasi. Bila key hilang atau dicuri, evidence lama masih bisa diperiksa. Tetapi evidence baru tidak boleh dibuat dengan key itu sampai rotasi selesai.

## Dua pola teknis yang ada

| Pola | Arti sederhana | Akibat bila dipilih |
|---|---|---|
| **A — `provision-signing-key`** | Aplikasi membuat signing key produksi. Private key tidak ditampilkan. Data kecil tentang key di host dilindungi fitur Windows untuk akun pengguna yang sedang dipakai (`DPAPI Windows current-user`). Owner tetap menyimpan salinan pada media offline dan hanya memasangnya sementara saat evidence dibuat. | Ini pola yang sudah tersambung dari awal sampai akhir pada sistem sekarang untuk backup terlindungi dan evidence. Tetapi host tetap bagian dari risiko D1. Kontrol fisik host dan USB tetap wajib. |
| **B — `register-signing-key` eksternal** | Owner membuat key di luar host dan hanya mendaftarkan public key. Private key tetap offline. | Lebih kuat untuk custody offline. Tetapi backup terlindungi dapat fail-closed bila host tidak punya data signer yang dibutuhkan. Pola ini belum menjadi rencana produksi lengkap tanpa keputusan teknis tambahan dan bukti bahwa backup final tetap bisa dibuat. |

**Rekomendasi agent, tidak mengikat:** untuk sistem sekarang, pilih **A** bila tujuannya menyelesaikan jalur backup dan evidence yang sudah ada. Terapkan custody sangat ketat: salinan owner pada USB offline, pemegang utama owner, dan fingerprint dicek dari sumber terpisah. Pilih **B** hanya bila owner juga meminta lane teknis tambahan untuk membuktikan backup terlindungi tetap berfungsi.

## Isian owner D3

> **VOID untuk migration — non-executable historical reference.** Migration signing-key custody hanya diratifikasi pada XG-25 worksheet R4; jangan mengisi field section ini sebagai keputusan migration. Yang masih boleh berjalan di luar worksheet ini hanyalah custody backup-key rutin non-migration sesuai `docs/runbooks/backup-key-custody.md` — itu kontrol operasional, bukan keputusan migration, dan tidak dicatat sebagai ratification di sini.


**Pola signing key yang dipilih (`A` atau `B`):** `________________`

**Media penyimpanan key owner (`USB offline`, cadangan kertas/`paper backup`, atau cara sah lain):**
`____________________________________________________________________________`

**Label media:** `____________________________________________`

**Fingerprint public key active (64 huruf/angka hex, bukan rahasia):**
`____________________________________________________________________________`

**Pemegang utama key:** `____________________________________________`

**Apakah dual-control dipakai (`YA` atau `TIDAK`):** `________________`

**Nama pemegang kedua, bila dual-control:** `____________________________________________`

**Lokasi penyimpanan normal:** `____________________________________________`

**Orang yang boleh memasang media saat window:** `____________________________________________`

**Saksi custody:** `____________________________________________`

**Tanggal atau pemicu rotasi berikutnya:**
`____________________________________________________________________________`

**Cara fingerprint baru dibagikan setelah rotasi:**
`____________________________________________________________________________`

**Langkah bila key hilang atau dicuri:**
`____________________________________________________________________________`

**Checklist wajib:**

- [ ] Saya tidak menulis private key di formulir ini.
- [ ] Salinan key owner disimpan offline.
- [ ] Media key hanya dipasang sementara saat evidence dibuat.
- [ ] Private key tidak ditinggalkan di host sebagai file yang bisa dibaca langsung (`plaintext`).
- [ ] Fingerprint dicek dari sumber terpisah, bukan dari chat atau artifact yang bisa diubah.
- [ ] Bila key hilang atau dicurigai dicuri, evidence baru dengan key itu dihentikan dan prosedur rotasi diikuti.

**Paraf owner dan tanggal:** `________________`

---

# D4 — Pengingat WhatsApp piutang

## Masalahnya dalam bahasa sederhana

Sistem sekarang memakai tautan `wa.me`. Staf klik tombol, WhatsApp terbuka, pesan sudah disiapkan, lalu staf tetap menekan kirim sendiri. Cara ini gratis, tetapi manual.

## Pilihan owner

| Opsi | Arti sederhana | Akibat bila dipilih |
|---|---|---|
| **A — Lanjut `wa.me` manual** | Staf mengirim satu per satu. | Gratis dan tidak butuh API. Cocok bila jumlah pengingat masih sedikit. Tetapi butuh waktu staf. Pengiriman tidak otomatis. |
| **B — Evaluasi Meta WhatsApp Business API** | Pesan bisa otomatis terjadwal setelah sistem dibangun dan disetujui. | Ada biaya per percakapan, pemasangan berhari-hari, contoh pesan harus disetujui Meta, pelanggan perlu izin untuk dihubungi, dan aturan Meta harus terus dijaga. |

**Rekomendasi agent, tidak mengikat:** pilih **A** dulu. Evaluasi **B** hanya bila jumlah pengingat harian melebihi kemampuan klik manual yang wajar.

## Isian owner D4

> Routing R4: migration surface pada isian ini hanya sah bila dijawab pada worksheet R4 XG sesuai peta dua layer; isian di sini hanya untuk residue non-migration yang masih relevan.


- [ ] **A — Saya memilih lanjut `wa.me` manual.**
- [ ] **B — Saya meminta evaluasi Meta WhatsApp Business API.**

**Keputusan D4 (`A` atau `B`):** `________________`

**Batas jumlah pengingat manual per hari yang masih dapat diterima:** `________________`

**Tanggal evaluasi ulang, bila ada:** `________________`

**Bila memilih B, siapa yang mengevaluasi biaya dan izin pelanggan:**
`____________________________________________________________________________`

**Checklist wajib:**

- [ ] Saya paham sistem sekarang tidak mengirim WhatsApp otomatis.
- [ ] Saya paham staf harus memeriksa penerima dan isi pesan sebelum menekan kirim.
- [ ] Saya paham pelanggan harus memang boleh dihubungi pada nomor itu.

**Paraf owner dan tanggal:** `________________`

---

# D5 — Risiko draft POS

## Masalahnya dalam bahasa sederhana

Draft POS adalah rancangan transaksi yang belum selesai. Perlindungan sudah ditambahkan. Draft diberi tanda keutuhan, dibatasi ruang lingkupnya, dan dibersihkan saat logout atau ditinggalkan.

Tetapi ada sisa risiko. Bila ada program JavaScript berbahaya dari asal aplikasi yang sama di browser, draft di `localStorage` tetap bisa dibaca. Enkripsi di sisi browser saja tidak menghapus risiko itu.

## Pilihan owner

| Opsi | Arti sederhana | Akibat bila dipilih |
|---|---|---|
| **A — Terima residual risk** | Fitur draft-recovery tetap dipakai dengan sisa risiko yang diketahui. | Lebih nyaman untuk kasir. Tetapi risiko browser berbahaya tetap ada. |
| **B — Tolak fitur draft-recovery** | Owner tidak menerima risiko itu. | Fitur harus dinonaktifkan lewat lane implementasi terpisah sebelum produksi GO. Ini mengurangi risiko, tetapi mengurangi kenyamanan kasir dan menambah pekerjaan implementasi. |

**Rekomendasi agent, tidak mengikat:** pilih **A** untuk POS lokal, karena perlindungan yang ada sudah mengurangi pengintipan biasa, perubahan draft oleh pihak lain, dan data yang tertinggal setelah logout.

## Isian owner D5

> Routing R4: migration surface pada isian ini hanya sah bila dijawab pada worksheet R4 XG sesuai peta dua layer; isian di sini hanya untuk residue non-migration yang masih relevan.


- [ ] **A — Saya menerima residual risk draft POS.**
- [ ] **B — Saya menolak fitur draft-recovery.**

**Keputusan D5 (`A` atau `B`):** `________________`

**Catatan owner:** `____________________________________________________________`

**Checklist wajib bila memilih A:**

- [ ] Saya paham risiko tidak hilang seluruhnya.
- [ ] Saya paham draft tidak boleh dianggap aman dari program jahat browser yang sudah berada di asal aplikasi yang sama.
- [ ] Saya paham fitur ini bukan tempat menyimpan data rahasia jangka panjang.

**Paraf owner dan tanggal:** `________________`

---

# D6 — Rotasi USB, drill fisik, dan pembersihan backup yang terputus

## Masalahnya dalam bahasa sederhana

Backup belum berjalan otomatis. Belum ada program otomatis (`scheduler/daemon`) yang membuat backup sendiri pada sistem sekarang. Karena itu jadwal manusia tetap penting.

Sebagian bukti juga tidak bisa dibuat hanya dengan software. Owner tetap harus membuktikan:

- USB backup benar-benar dibawa ke lokasi lain;
- restore benar-benar bisa dijalankan pada mesin cadangan;
- UPS atau genset benar-benar menahan mesin saat listrik padam;
- backup yang terputus tidak meninggalkan file aneh yang tidak diperiksa.

Validasi software menemukan dua sisa masalah:

1. **File backup plaintext yang tertinggal (`orphan plaintext backup`).** Bila proses backup berhenti saat salinan database yang bisa dibaca langsung sedang membesar, file `.sqlite` besar bisa tertinggal tanpa catatan resmi tentang isi, daftar backup, dan siapa pemegangnya. File itu harus diperiksa, dikarantina, dicocokkan, atau dihapus lewat prosedur yang owner setujui.
2. **Titik henti akhir yang belum terbukti (`late-stage kill window`).** Belum ada bukti apa yang terjadi bila proses berhenti tepat setelah file `.sig` muncul. Karena itu drill fisik dan prosedur keadaan darurat tetap wajib.

## Pilihan owner

| Opsi | Arti sederhana | Akibat bila dipilih |
|---|---|---|
| **A — Tetapkan jadwal dan penanggung jawab sekarang** | Owner mengisi rotasi USB, jadwal drill, saksi, dan penanggung jawab pembersihan backup yang terputus. | Ada pekerjaan fisik dan waktu rutin. Tetapi ini wajib sebelum migrasi produksi. |
| **B — Belum siap menetapkan jadwal/penanggung jawab** | Owner belum mengisi rencana fisik ini. | Migrasi produksi tetap NO-GO. |

**Rekomendasi agent, tidak mengikat:** pilih **A**. Tanpa orang dan jadwal yang jelas, backup tidak bisa dianggap siap untuk migrasi.

## Isian owner D6

> Routing R4 dua-layer: bagian migration/evidence/cutover pada section ini **VOID — jangan diisi**; bagian itu hanya sah pada worksheet R4 (XG-17/XG-23/XG-27). Hanya field residue operasional rutin non-migration — jadwal rotasi USB harian dan drill rutin di luar window migration — yang boleh diisi di sini, dan isian itu bukan keputusan migration, tidak membuka freeze, dan bukan GO.


- [ ] **A — Saya menetapkan jadwal dan penanggung jawab sekarang.**
- [ ] **B — Saya belum siap; produksi tetap NO-GO.**

**Keputusan D6 (`A` atau `B`):** `________________`

### Rotasi USB

**USB-A dibawa oleh:** `____________________________________________`

**USB-A disimpan di:** `____________________________________________`

**USB-B dibawa oleh:** `____________________________________________`

**USB-B disimpan di:** `____________________________________________`

**Penanggung jawab cadangan backup:** `____________________________________________`

**Jam rotasi harian setelah toko tutup:** `____________________________________________`

**Tanggal rotasi terakhir yang selesai:** `____________________________________________`

### Restore drill dan power drill

**Jadwal restore drill mingguan (hari/jam):** `____________________________________________`

**Tanggal restore drill terakhir yang PASS:** `____________________________________________`

**Tanggal latihan listrik padam pada mesin nyata (`power-loss hardware drill`) yang PASS:** `____________________________________________`

**Mesin/label POS yang dipakai drill:** `____________________________________________`

**Model UPS atau genset:** `____________________________________________`

**Umur baterai UPS, bila ada (bulan):** `____________________________________________`

**Saksi drill:** `____________________________________________`

### Pembersihan backup yang terputus

**Penanggung jawab pemeriksaan file backup plaintext yang tertinggal (`orphan plaintext backup`):**
`____________________________________________________________________________`

**Penanggung jawab karantina/pencocokan/penghapusan file backup plaintext yang tertinggal:**
`____________________________________________________________________________`

**Nomor atau nama keputusan owner untuk pembersihan/pencocokan ini:**
`____________________________________________________________________________`

**Tanggal pemeriksaan/pencocokan file tertinggal terakhir:** `____________________________`

**Checklist wajib:**

- [ ] USB-A dan USB-B tidak bermalam di lokasi yang sama.
- [ ] Rotasi tambahan dilakukan sebelum window migrasi.
- [ ] Latihan restore fisik harus PASS sebelum migrasi produksi.
- [ ] Latihan listrik padam fisik harus PASS sebelum migrasi produksi.
- [ ] Saya paham validasi software bukan pengganti latihan UPS/genset pada mesin POS nyata.
- [ ] Setelah backup terputus atau berhenti mendadak, folder backup tidak dianggap bersih sebelum file plaintext yang tertinggal diperiksa, dikarantina, dicocokkan, atau dihapus lewat prosedur yang owner setujui dengan evidence tertulis.
- [ ] Saya paham titik henti akhir (`late-stage kill window`) belum terbukti, sehingga latihan keadaan darurat dan prosedur berhenti tetap wajib.

**Paraf owner dan tanggal:** `________________`

---

# Ringkasan keputusan owner

Isi ringkasan ini setelah semua bagian selesai.

| Keputusan | Isi singkat keputusan owner | Tanggal | Paraf |
|---|---|---|---|
| D1 — batas kepercayaan satu komputer | `____________________________` | `__________` | `______` |
| D2 — jalur migrasi | `____________________________` | `__________` | `______` |
| D2a — panjang cutoff | `____________________________` | `__________` | `______` |
| D2b — federated reporting | `____________________________` | `__________` | `______` |
| D2c — unfreeze `WS-01`/`WS-02` | `____________________________` | `__________` | `______` |
| D2d — target kalender | `____________________________` | `__________` | `______` |
| D3 — penjagaan signing key | `____________________________` | `__________` | `______` |
| D4 — WhatsApp piutang | `____________________________` | `__________` | `______` |
| D5 — draft POS | `____________________________` | `__________` | `______` |
| D6 — USB/drill/pembersihan | `____________________________` | `__________` | `______` |

# Pernyataan akhir owner

Saya menyatakan:

1. Saya membaca fakta dasar dan seluruh keputusan di formulir ini.
2. Saya memilih sendiri keputusan di atas.
3. Saya paham migrasi produksi tetap **NO-GO** sampai semua syarat berikut selesai:
   - semua keputusan owner lengkap tertulis;
   - `WS-01` lane-11 cost fix PASS;
   - `WS-02` `EM6` streaming PASS pada skala besar;
   - archive-cutoff benar pada data latihan buatan dan pada measurement produksi;
   - federated reporting benar atau program tetap NO-GO;
   - rehearsal memakai salinan data toko asli PASS dari awal sampai akhir;
   - rollback dan restore drill PASS;
   - runbook final archive-cutoff selesai;
   - `npm run verify` PASS pada kandidat akhir;
   - owner memberi keputusan GO/NO-GO final yang terpisah setelah membaca evidence rehearsal.
4. Saya paham formulir ini **bukan** keputusan GO final.
5. Saya paham tanggal exact migrasi hanya boleh dipilih setelah rehearsal PASS.

**Nama lengkap owner:** `____________________________________________`

**Tanda tangan owner:** `____________________________________________`

**Tanggal dan jam:** `____________________________________________`

**Nama lengkap saksi:** `____________________________________________`

**Tanda tangan saksi:** `____________________________________________`

**Tanggal dan jam saksi:** `____________________________________________`
