# Implementation Plan — KasirSendiri (Full Parity Track)

**Status:** Disetujui Patrick 2026-11-29 dengan keputusan: **A — target offer 30 hari tetap, TAPI build tidak berhenti di Phase 1.** Phase 1 = bukti CV, Phase 2 masuk ke dalam 30 hari yang sama, Phase 3–4 jalan terus setelahnya sampai parity penuh.

**Spec:** `docs/superpowers/specs/2026-11-29-kasir-sendiri-full-parity-design.md`
**Plan cari kerja:** `docs/superpowers/plans/2026-11-29-fde-job-search.md` (plan ini tidak menggantikan — dua-duanya jalan paralel)

---

## Prinsip yang tidak bisa ditawar (anti-Borelia)

1. **Bukan AI yang menentukan kecepatan — pemahaman Patrick yang menentukan.** AI boleh nulis kode secepat apa pun, tapi modul tidak dianggap selesai sampai gerbang kepemilikan lewat. Kalau gerbang macet, build berhenti di situ dan dipelajari dulu — bukan lanjut ke modul berikutnya.
2. **Hari 1 tidak ada kode.** Hari 1 = jawab pertanyaan measure + teardown Ketoko + tulis "apa yang saya paham" 1 halaman. Tanpa AI.
3. **Decision log wajib** di `docs/demos/kasir-sendiri/decisions.md` — tiap pilihan skema/field/arsitektur dicatat alasannya, ditulis oleh Patrick (bukan copy-paste AI).
4. **Tes 10 menit:** tiap akhir modul, jelaskan modul itu 10 menit tanpa buka AI. Macet = belum paham = ulangi bagian itu.
5. Kalau ada baris kode yang tidak bisa dijelaskan Patrick — baris itu dihapus atau dipelajari sampai bisa. Tidak ada opsi ketiga.

---

## Timeline 30 hari

### Hari 0–1 — Fondasi tanpa kode
- Jawab 5 pertanyaan measure dari `docs/demos/fde-demo-brief.md` tanpa AI:
  1. Stok itu apa — angka di kolom, atau hasil hitung? Kenapa?
  2. Kalau 2 lokasi kirim barang yang sama di waktu bersamaan, apa yang harus terjadi?
  3. Apa bedanya `sale`, `transfer`, `adjust`?
  4. Kenapa offline perlu antrian? Apa yang dikirim saat internet balik?
  5. Laporan harian: dari baris mana angkanya berasal?
- Teardown Ketoko: buka aplikasi di laptop, isi `parity-matrix.md` kolom ✅/⚠️/❌ dari pengalaman jaga toko.
- Tulis 1 halaman "apa yang saya paham tentang masalah ini" → `docs/demos/kasir-sendiri/what-i-understand.md`.
- **Paralel:** kirim lamaran bitbybit + TechMaju (pakai cerita well-log Pertamina). Tidak menunggu apa pun.

### Hari 2–4 — M2/M3 inti: movements + stok
- Setup repo, SQLite, API kecil (Python stdlib atau Node — keputusan dicatat di decision log).
- Tabel `locations`, `items` (versi minimal), `movements`.
- Endpoint catat sale + hitung stok per lokasi dari `SUM(movements)`.
- Client HTML+JS vanilla: form kasir sederhana, tabel stok.
- **Gerbang:** jawab pertanyaan M3 — "kenapa stok dihitung dari movements? apa yang terjadi kalau dua lokasi kirim barengan?" — tanpa AI.

### Hari 5–7 — Mutasi 3 lokasi
- `movements(type='transfer')` dengan status (dikirim → diterima). Stok "in transit" kelihatan terpisah.
- Form mutasi + daftar transfer masuk yang harus dikonfirmasi penerima.
- **Gerbang M3 lanjutan + tes 10 menit pertama.**

### Hari 8–10 — Offline sync
- IndexedDB antrian di client. Transaksi tetap jalan saat internet mati.
- `sync_log`, push antrian saat online, strategi konflik (keputusan dicatat: last-write-wins dengan audit, atau antrian berurutan — pilih dan tulis kenapa).
- **Gerbang M5** ("kenapa IndexedDB bukan localStorage? apa yang dikirim saat internet balik?").
- Deploy server di PC toko utama / hosting murah. **Ini titik demo pertama yang bisa ditunjukkan.**

### Hari 11–13 — Kustomisasi (M6) + case study
- `config` di server: ganti label tombol, tambah 3 field custom, urut menu — tanpa ngoding.
- **Gerbang M6.**
- Tulis case study: Rp1.320.000/tahun → Rp0, masalah (locked UI, request fitur lama), keputusan arsitektur, screenshot before/after. Publikasi.
- **Kirim IonFirst** dengan link case study + repo.

### Hari 14 — Checkpoint Phase 1
- Tes 10 menit untuk seluruh Phase 1 (M2, M3, M5, M6).
- Follow-up bitbybit + TechMaju kalau sepi.
- **Keputusan go/no-go Phase 2 berdasarkan gerbang, bukan berdasarkan kalender.**

### Hari 15–21 — Phase 2 bagian 1: master data + laporan (M1, M4)
- `suppliers`, `customers`, `sales`, kategori item, barcode di `items` + cetak barcode.
- Laporan omzet harian/mingguan per lokasi — semua angka traceable ke `movements`.
- **Gerbang M1** ("kenapa supplier dan pelanggan tabel terpisah?").

### Hari 22–28 — Phase 2 bagian 2: kas + laba (M4)
- `cash_entries` kas masuk/keluar.
- Laporan stok + laba kotor dari harga pokok `purchase_items` (sementara input manual — pembelian penuh di Phase 3).
- **Gerbang M4** ("dari mana angka laba dihitung?").
- **Paralel:** prep interview — cerita KasirSendiri adalah materi utama: discovery dari jaga toko, event sourcing stok, offline-first, constraint PC 4GB.

### Hari 29–30 — Review + keputusan
- Tes 10 menit Phase 2.
- Evaluasi: berapa gerbang yang lolos? Itu ukuran sebenarnya, bukan berapa fitur jadi.
- Update CV + LinkedIn dengan status terkini.

### Hari 30+ — Phase 3 & 4 (berlanjut apa pun hasil lamaran)
- Phase 3: pembelian penuh, bundle/rakitan, multi-user + roles, katalog online.
- Phase 4: akuntansi penuh, mobile native, addon/API.
- Target parity jujur: 6 bulan dari Hari 1. Tidak dijanjikan lebih cepat.

---

## Risiko yang sudah diketahui

| Risiko | Mitigasi |
|---|---|
| Gerbang macet → build berhenti | Itu memang tujuannya. Belajar dulu, bukan lanjut buta. |
| Tergoda skip decision log saat AI cepat | Log adalah deliverable, bukan dokumentasi tambahan. Tidak ada log = modul belum mulai. |
| Lamaran tertunda karena asyik build | Lamaran Hari 1–2 tidak negotiable. Build tidak mulai sebelum dua lamaran terkirim. |
| Scope creep Phase 1 | Yang tidak ada di spec phase 1 → backlog Phase 3/4, tidak didiskusikan ulang. |

## Definisi selesai 30 hari

- Phase 1 lolos semua gerbang kepemilikan, deployed, dipakai minimal 1 transaksi nyata di toko.
- Phase 2 minimal master data + laporan omzet lolos gerbang.
- 3 lamaran terkirim (bitbybit, TechMaju, IonFirst), case study live.
- `decisions.md` berisi semua keputusan M1–M6 yang sudah dikerjakan.
