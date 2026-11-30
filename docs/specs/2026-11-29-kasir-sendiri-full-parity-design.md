# Design — KasirSendiri Full Parity

**Status:** Dipilih Patrick pada 2026-11-29; diamendemen 2026-11-30 oleh D1–D7. D7 menetapkan target akhir 100% parity katalog Ketoko plus perbaikan pemilik dan remote visibility. Mensupersede spec `2026-11-29-kasir-sendiri-design.md` untuk cakupan fitur.

**Keputusan:** Semua fitur Ketoko.co.id harus ada. Tidak ada yang dikurangi.

**Target:** 100% parity katalog Ketoko (66 laporan, 76 menu, 71 config key, modul hardware), 3 lokasi, online-first dengan offline darurat, remote visibility lintas lokasi, perbaikan F1–F7, tanpa biaya langganan.

---

## Kejujuran yang harus dibaca dulu

1. **"Dikerjain pakai AI" adalah masalahnya, bukan solusinya.** Di Borelia, AI yang bikin, Patrick yang nanya *"what's next?"*, dan akhirnya nggak bisa menjelaskan apa pun. Di project ini, AI tetap dipakai — tapi **yang pegang keputusan harus Patrick**. Tiap modul punya gerbang kepemilikan (lihat bagian terakhir). Kalau nggak bisa dijelaskan, modul itu belum selesai.
2. **Waktu.** Ketoko dibangun sejak 2008 (18 tahun, tim, 3 platform). Full parity dengan bantuan AI penuh waktu realistis ~6 bulan, bukan 2 minggu. Target "offer dalam 30 hari" dari intent **tidak bisa** dipenuhi oleh full parity. Konflik ini harus diputuskan (lihat pertanyaan di akhir).
3. **Fitur yang tidak dipakai tetap boleh ada** — tapi tidak boleh mengorbankan fitur yang dipakai tiap hari. Urutan Phase 1 ditentukan oleh `docs/demos/kasir-sendiri/parity-matrix.md`.

---

## Capability map — 21 fitur Ketoko → modul KasirSendiri

### M1 — Master Data
| Fitur Ketoko | Implementasi |
|---|---|
| Master Data barang | `items(id, sku, name, price, barcode, unit, category_id)` |
| Master Data supplier | `suppliers(id, name, contact, address)` |
| Master Data pelanggan | `customers(id, name, phone, address)` |
| Master Data sales | `sales(id, name, active)` |

### M2 — Transaksi
| Fitur Ketoko | Implementasi |
|---|---|
| Penjualan / Kasir | `movements(type='sale')` + `sale_items` |
| Pembelian | `purchases` + `purchase_items` → `movements(type='purchase')` |
| Fitur rakitan / bundle | `bundles` + `bundle_items`; saat jual bundle, stok tiap komponen berkurang |

### M3 — Persediaan & Logistik
| Fitur Ketoko | Implementasi |
|---|---|
| Manajemen stok | Stok = `SUM(movements)` per item per lokasi (bukan kolom mutable) |
| Multi-gudang / lokasi | `locations(id, name)` — utama, cabang, gudang |
| Mutasi antar lokasi | `movements(type='transfer', from_loc, to_loc, status)` |
| Cetak barcode | Render barcode CSV/HTML dari `items.barcode`; printer thermal opsional |

### M4 — Akuntansi & Laporan
| Fitur Ketoko | Implementasi |
|---|---|
| Kas masuk/keluar | `cash_entries(id, type, amount, note, created_at)` |
| Akuntansi | Buku besar sederhana dari `movements` + `cash_entries` |
| Laporan penjualan | Agregat `movements` per periode/lokasi |
| Laporan stok & laba | Agregat `movements` + harga pokok dari `purchase_items` |

### M5 — Platform
| Fitur Ketoko | Implementasi |
|---|---|
| Berbasis Desktop | Client HTML dibuka di browser (tanpa install berat) |
| Berbasis Website | Client yang sama di-host, bisa diakses lintas lokasi |
| Berbasis Mobile | Responsive web; native app masuk phase terakhir |
| Multi-user / hak akses | `users` + `roles` (owner, kasir, gudang) |
| Offline + auto sync | IndexedDB antrian → REST saat online; `sync_log` |
| Share produk online | Halaman katalog publik read-only dari `items` |

### M6 — Kustomisasi & Operasional
| Fitur Ketoko | Implementasi |
|---|---|
| Custom UI / tombol | `config`: ganti label, tambah field, urut menu |
| Request fitur | Tidak ada vendor — fitur baru langsung masuk backlog sendiri |
| Tanpa langganan | Server jalan di PC toko / hosting murah; biaya = listrik + internet |

### Addon / integrasi
`Addon Service` Ketoko tidak punya padanan unik — diterjemahkan sebagai webhook/export API sederhana di phase terakhir.

---

## Arsitektur (tetap ringan untuk PC 4 GB)

```
browser (HTML + vanilla JS, IndexedDB)
        │  REST saat online
        ▼
API kecil (Python stdlib / Node) + SQLite
        │
   ┌────┼────┐
utama cabang gudang
```

Aturan yang tidak bisa ditawar:
- Stok = hasil hitung `movements`, bukan angka yang diedit langsung.
- Semua angka di laporan bisa ditelusuri ke baris `movements`/`cash_entries`.
- Client tanpa install, tanpa .NET/DevExpress, tanpa framework berat.

---

## Model data lengkap

```
locations(id, name)
users(id, name, role, location_id)
items(id, sku, name, price, barcode, unit, category_id)
suppliers(id, name, contact, address)
customers(id, name, phone, address)
sales(id, name, active)
purchases(id, supplier_id, date, total)
purchase_items(id, purchase_id, item_id, qty, cost)
bundles(id, name, price)
bundle_items(id, bundle_id, item_id, qty)
movements(id, type, item_id, qty, from_loc, to_loc, ref_id, created_at, device_id)
cash_entries(id, type, amount, note, created_at)
config(key, value)
sync_log(device_id, last_pulled_at, conflicts)
audit_log(id, actor, action, created_at)
```

`type` pada `movements`: `sale | purchase | transfer | adjust | bundle_out`.

---

## Phase (urutan, bukan penghapusan)

| Phase | Modul | Fitur | Estimasi |
|---|---|---|---|
| 1 | M2, M3, M6 | Kasir, stok, mutasi 3 lokasi, offline sync, custom UI | 4–6 minggu |
| 2 | M1, M4 | Master data lengkap, laporan, kas masuk/keluar, barcode | 6–8 minggu |
| 3 | M2, M5 | Pembelian, bundle, multi-user, katalog online | 8–10 minggu |
| 4 | M4, M5 | Akuntansi penuh, mobile native, addon/API | 10–16 minggu |

Total realistis: **6–12 bulan** dengan bantuan AI penuh waktu.

---

## Gerbang kepemilikan (ini yang membedakan dari Borelia)

Tiap modul tidak dianggap selesai sampai Patrick bisa menjawab tanpa AI:

- **M1:** Kenapa supplier dan pelanggan dua tabel berbeda? Kenapa barcode ikut di `items`?
- **M2:** Kenapa bundle tidak menyimpan stok sendiri? Kenapa pembelian bikin `movements`?
- **M3:** Kenapa stok dihitung dari `movements`? Apa yang terjadi kalau dua lokasi kirim barang barengan?
- **M4:** Dari mana angka laba dihitung? Kenapa kas masuk/keluar terpisah dari penjualan?
- **M5:** Kenapa IndexedDB, bukan localStorage? Apa yang dikirim saat internet balik?
- **M6:** Kenapa config di server, bukan di kode?

Jawaban ditulis di `docs/demos/kasir-sendiri/decisions.md`. Kalau ada yang nggak bisa dijawab → modul itu diulang.

---

## Konflik target yang harus diputuskan

Intent: **offer dalam 30 hari**. Full parity: **6–12 bulan**. Dua-duanya nggak bisa benar bersamaan.

Pilihan:
- **A** — Target 30 hari tetap. CV menampilkan Phase 1 sebagai bukti, Phase 2–4 sebagai roadmap. Full parity dikerjakan setelah dapat kerja / paralel.
- **B** — Target diubah: "produk penuh 6 bulan", offer bukan metrik 30 hari.

---

## Revisi 2026-11-30 — D1–D5, F1–F7, timeline full-time

**Status revisi:** keputusan D1–D5 final; audit parity berubah peran menjadi input prioritas, bukan gerbang go/no-go.

### Keputusan final yang mengikat spec

- **D1 — Online-first, offline darurat.** Server pusat adalah otoritas transfer lintas lokasi; mode offline hanya kelangsungan kasir saat internet mati, dengan mirror master data + antrian sync.
- **D2 — Pembatalan transaksi admin-only.** Kasir tidak bisa membatalkan/menghapus transaksi; pembatalan adalah baris pembalik yang berperan dan teraudit, bukan delete.
- **D3 — Harga/diskon granular + pagar bisnis.** Hak ubah harga dapat diberikan/dicabut admin; sistem menolak harga di bawah modal dan diskon di atas batas.
- **D4 — Retur default tidak bisa.** Pengecualian pelanggan bisnis hanya admin/pemilik; kasir tidak punya akses retur.
- **D5 — Build tetap jalan apapun hasil audit.** Justifikasi proyek adalah kepemilikan data, kelangsungan, dan biaya. Audit parity tetap dilakukan untuk memprioritaskan apa yang harus parity, apa yang harus lebih baik, dan apa yang boleh ditunda. Reimplementasi independen berbasis bukti perilaku dan pengetahuan operasional pemilik; tidak menyalin kode/aset Ketoko.

### Fitur pemilik F1–F7 — backlog berprioritas, bukan Phase 1 kecuali disebut

1. **F1 Pencarian item fleksibel:** token tidak harus berurutan; dua mode pencarian (persis dan fleksibel).
2. **F2 Tutup kasir pengganti Excel sore:** uang tukar, penjualan per kasir, penjualan luar POS, uang keluar, ekspektasi laci, cocokkan hitungan fisik.
3. **F3 Inventory aging/barang ngendap:** umur stok dari movement pembelian dan sisa stok.
4. **F4 Dashboard widget bisnis:** 6–8 widget penjawab pertanyaan, rearrange-able per user; bukan drag-drop builder umum.
5. **F5 Reorder planning per supplier:** stok kritis dikelompokkan ke supplier terakhir/tersering.
6. **F6 Cek stok lintas lokasi dari kasir:** online memberi jawaban live; mode darurat menjawab “tidak tahu” secara eksplisit.
7. **F7 Search penemu fitur/laporan:** keyword/sinonim tulis tangan, token matching, offline, instan; memakai filosofi mesin token fleksibel yang sama dengan F1.

### Timeline full-time yang direvisi

Timeline 30 hari tetap menjadi jalur CV/bukti, tetapi pembangunan produk berjalan full-time sampai parity:

| Rentang | Fokus | Keluaran |
|---|---|---|
| Hari 0–14 | Phase 1 inti | movements, stok 3 lokasi, offline darurat, custom config, demo deploy |
| Hari 15–30 | Phase 2 awal | master data, barcode, laporan omzet, kas, laba awal, case study |
| Bulan 2–3 | Phase 2 penuh + F1/F2/F7 | laporan operasional harian, tutup kasir, search fleksibel, search fitur |
| Bulan 3–4 | Phase 3 | pembelian penuh, bundle, multi-user granular, katalog online |
| Bulan 4–6 | Phase 4 + F3–F6 | akuntansi penuh, dashboard bisnis, aging, reorder, mobile/native/API sesuai prioritas |

Estimasi jujur full parity tetap **±6 bulan full-time**, dengan audit parity sebagai alat prioritisasi. Gerbang kepemilikan tetap menentukan modul selesai; kalender tidak boleh menimpa pemahaman Patrick.

---

## Revisi D7 — 100% parity katalog + remote visibility (2026-11-30)

**Keputusan final:** target akhir adalah **semua fitur yang ada di katalog Ketoko ter-clone sebagai reimplementasi independen**, ditambah perbaikan yang lahir dari kebutuhan pemilik: search fleksibel, offline darurat, drill-down angka, F1–F7, dan remote visibility. Tidak ada pemangkasan scope berdasarkan “fitur tidak dipakai”; fitur jarang dipakai tetap dibangun sebagai asuransi kelengkapan, tetapi urutannya mengikuti prioritas operasional.

### Konteks yang mengubah scope

- Tools ini internal untuk satu toko keluarga; adopsi bersifat binary: dipakai atau ditolak papa.
- Papa, pemilik bisnis di Bengkulu, sudah menjelajahi semua fitur Ketoko dan menjadi oracle perilaku nyata.
- Patrick di Jogja; visibilitas remote adalah kebutuhan pribadi pemilik/pengawas, bukan sekadar fitur toko.
- AI menurunkan biaya build per fitur, tetapi tidak menurunkan syarat pemahaman Patrick.

### Risiko yang diterima pemilik

- Timeline memanjang: katalog berisi 66 laporan, 76 menu, 71 config key, akuntansi penuh, dan integrasi hardware.
- Bottleneck utama adalah gerbang kepemilikan: tiap modul harus bisa dijelaskan Patrick.
- Sebagian fitur mungkin jarang atau tidak pernah dipakai; tetap dianggap asuransi kelengkapan.

### Yang tidak berubah

- Tidak ada big bang. Pengiriman tetap per modul/irisan, terverifikasi, TDD, CI gate, dan review adversarial.
- Evidence teardown/REA hanya referensi perilaku dan kelengkapan. Dilarang menyalin kode hasil decompile.
- Audit parity bukan pemangkas scope. Fungsinya: menentukan urutan prioritas, menyusun behavioral spec, dan menjadi master checklist kelengkapan.
- Setiap fitur katalog punya status hidup: `evidence -> spec -> built -> verified-in-store`.

## Remote visibility — requirement kelas satu

KasirSendiri harus menyediakan cara aman bagi Patrick/pemilik untuk memantau data toko live dari luar jaringan toko. Contoh: toko beroperasi di Bengkulu, Patrick berada di Jogja dan tetap dapat melihat penjualan, stok, mutasi, kas, dan status sync terkini.

Requirement minimum:

1. **Read-only monitoring lebih dulu.** Remote viewer awal tidak perlu bisa mengubah data; kemampuan aksi remote dibahas terpisah.
2. **Authenticated, tidak anonim.** Data toko tidak boleh terekspos publik hanya karena repo atau deployment bersifat public.
3. **Live/near-live.** Data remote berasal dari server otoritatif atau feed replication dengan jeda yang jelas dan terlihat di UI.
4. **Drill-down.** Angka ringkas harus bisa ditelusuri ke movement/transaksi sumber, konsisten dengan ledger.
5. **Multi-lokasi.** Viewer harus membedakan lokasi utama, cabang, dan gudang.
6. **Status operasional.** Viewer menunjukkan kapan data terakhir tersinkron dan apakah ada antrian offline/konflik.

Konsekuensi arsitektur: server pusat tidak boleh hanya hidup sebagai proses desktop lokal yang tidak bisa dijangkau dari luar. Topologi final — VPS/cloud kecil, reverse tunnel, VPN/Tailscale, atau kombinasi — adalah **keputusan arsitektur besar yang harus diputuskan Patrick** sebelum implementasi remote access. Posting engine lokal tidak menunggu keputusan ini, tetapi API dan event log tidak boleh dirancang bertentangan dengannya.

### Peran parity matrix master

`docs/parity-matrix.md` menjadi checklist hidup seluruh katalog: setiap laporan, menu, config key, dan modul hardware satu baris. Status minimum:

| Status | Arti |
|---|---|
| `evidence` | ada bukti perilaku/identifier/dokumentasi |
| `spec` | perilaku ditulis sebagai requirement yang dapat dites |
| `built` | implementasi terverifikasi test/CI |
| `verified-in-store` | papa/Patrick memverifikasi di operasi nyata |

---

## Amendemen D8 - posting policy final pertama (2026-11-30)

D3 direvisi sebagian: hak ubah harga tetap granular/permission dan tercatat, tetapi **diskon tidak lagi memakai cap persentase tunggal**. Satu-satunya floor adalah harga modal moving average. Alasan pemilik: margin per item berbeda, cap tunggal pasti salah untuk sebagian item.

Posting policy awal yang final:

- Cost basis resmi = moving average/AVG; FIFO hanya backlog view analitis F8.
- Negative stock default block; admin override boleh dan tercatat.
- Rounding memakai nilai asli; pecahan rupiah dari diskon adalah known edge case.
- Gerbang drill-down modul posting berbentuk sesi hands-on pada rows nyata, bukan ujian hapalan.

---

## Review gate

Belum lanjut ke implementation plan sampai Patrick baca dan setuju, dan memilih A atau B di atas.
