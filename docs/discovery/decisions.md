# Decisions — KasirSendiri

Keputusan produk/arsitektur. Format: apa, kenapa, siapa yang mutusin.

## D1 — Online-first, offline cuma darurat (29 Nov, diputuskan Patrick)

**Keputusan:** KasirSendiri online-first. Mode offline hanya untuk situasi darurat
(internet mati), bukan mode operasi normal.

**Alasan Patrick:** koneksi antar cabang untuk transfer barang memang butuh online —
mustahil mutasi antar lokasi terkoordinasi tanpa server pusat. Jadi desain normalnya online.

**Konsekuensi arsitektur (dicatat AI, untuk diverifikasi Patrick):**
- Movement log + antrian sync TIDAK berubah. Online = antrian kosong seketika.
  Darurat = antrian menumpuk, flush saat internet balik. Satu code path, beda timing doang.
- Server pusat jadi otoritas tunggal yang me-serialize gerakan barang — ini justru
  menyederhanakan jawaban konflik transfer simultan.
- Mode darurat tetap butuh mirror lokal master data (item, harga, barcode, pelanggan) —
  tanpa itu kasir darurat bahkan tidak bisa cari barang. Jadi mesinnya ~sama;
  yang berubah ekspektasi/SLA, bukan arsitektur.
- Risiko yang harus dijaga: mode darurat yang tidak pernah dilatih akan gagal saat dibutuhkan.

## D2 — Pembatalan transaksi: admin only (dari praktik nyata toko, 30 Nov)
Kasir TIDAK bisa membatalkan/menghapus transaksi. Kalau perlu batal, kasir minta ke pemilik
(praktik sekarang: chat) -> admin yang eksekusi. Konsekuensi desain: pembatalan = aksi berperan,
tercatat siapa yang melakukan, dan karena buku besar fakta -> pembatalan = baris pembalik,
bukan penghapusan.

## D3 — Harga & diskon: izin granular + pagar bisnis (dari praktik nyata toko, 30 Nov)
Admin bisa memberi/mencabut hak kasir mengubah harga. Di toko Patrick: kasir BOLEH ubah harga,
dengan syarat sistem:
- tidak boleh di bawah harga modal
- diskon dibatasi persentase maksimum tertentu
Catatan: teardown menemukan DataHakAksesJual/DataHakAksesBeli di binary Ketoko — pola yang sama.

## D4 — Retur: default tidak bisa, admin-only untuk case khusus (praktik nyata, 30 Nov)
Di struk tertulis barang yang sudah dibeli tidak bisa dikembalikan. Pengecualian: pelanggan
bisnis yang perlu tukar barang dsb — dan itu hanya bisa diproses admin/pemilik, kasir tidak bisa.
Efek keamanan (disadari atau tidak): retur fiktif — penipuan kasir paling umum — tertutup
di level kasir, karena kasir tidak punya akses retur sama sekali.

## D5 — Build tetap jalan apapun hasil audit (diputuskan Patrick, 30 Nov)

Alasan struktural: walaupun audit membuktikan sebagian besar keluhan bisa diatasi fitur Ketoko
yang ada, Patrick tetap mau memiliki kapabilitas itu tanpa langganan. Justifikasi proyek =
kepemilikan (data, kelangsungan, biaya) — bukan hanya gap fitur.
Konsekuensi: audit parity TETAP jalan, tapi perannya berubah dari go/no-go menjadi INPUT
prioritas — menentukan apa yang harus parity, apa yang harus lebih baik, dan apa yang bisa
ditunda. Frame legal: reimplementasi independen dengan parity fitur berbasis bukti perilaku
dan pengetahuan operasional pemilik — bukan menyalin kode/aset Ketoko.

## D6 — Node.js + TypeScript end-to-end (diputuskan Patrick, 30 Nov)

Stack API/scaffold memakai Node.js + TypeScript, bukan Python stdlib atau JavaScript polos.
Alasan Patrick:
1. Satu bahasa end-to-end — browser memang wajib JavaScript.
2. Aturan validasi bisnis bisa ditulis sekali dan dipakai bersama oleh client offline maupun server — krusial untuk integritas stok.
3. Ecosystem dan tooling test TypeScript matang.
4. Sebahasa dengan proyek office.

## D7 — Scope target: 100% parity katalog Ketoko + lebih baik (diputuskan Patrick, 30 Nov)

Patrick memutuskan setelah mendengar argumen penghematan scope dan menolaknya:
target akhir = SEMUA fitur yang ada di Ketoko ter-clone, plus perbaikan yang sudah
dideskripsikan (search fleksibel, offline, drill-down, remote visibility, F1-F7).

Konteks keputusan:
- Tools internal satu toko keluarga; adopsi bersifat binary (dipakai atau ditolak papa)
- Papa (pemilik bisnis, Bengkulu) sudah menjelajahi semua fitur Ketoko
- AI menurunkan biaya build per fitur
- Patrick di Jogja — remote visibility jadi kebutuhan pribadinya, bukan hanya toko

Risiko yang DIKETAHUI dan DITERIMA pemilik:
- Timeline memanjang (katalog: 66 laporan, 76 menu, 71 config key, akuntansi penuh)
- Bottleneck gerbang kepemilikan: tiap modul harus dipahami Patrick
- Sebagian fitur mungkin tidak pernah terpakai — dianggap asuransi kelengkapan

Yang TIDAK berubah (fisika, bukan opini):
- Pengiriman tetap terurut per modul — tidak ada big bang; verifikasi per irisan
- TDD + review adversarial + CI gate tetap wajib
- Gerbang kepemilikan tetap berlaku per modul
- Audit parity tetap jalan, tapi perannya berubah lagi: BUKAN pemangkas scope,
  melainkan (1) penentu URUTAN prioritas, (2) sumber behavioral spec — papa adalah
  oracle bagaimana fitur dipakai dalam praktik
- Parity matrix menjadi master checklist kelengkapan: tiap fitur katalog punya status
  evidence -> spec -> built -> verified-in-store

## D8 - Posting policy final pertama (diputuskan Patrick, 30 Nov)

1. Cost basis resmi pembukuan = moving average (AVG), parity dengan Ketoko dan penting untuk shadow pilot.
   Ledger tetap menyimpan fakta mentah; FIFO nanti boleh menjadi view analitis alternatif (F8), bukan metode resmi awal.
2. Negative stock = block sebagai default. Admin override boleh, tetapi harus tercatat actor-nya.
   Jalur koreksi kasir yang proper dirancang nanti di modul kasir; sekarang cukup block + admin override tercatat.
3. Discount TANPA cap persentase. Satu-satunya floor = harga modal moving average.
   Alasan pemilik: margin per item beda-beda, cap persen tunggal pasti salah untuk sebagian item.
   Price override tetap permission dan semua tercatat.
4. Rounding = nilai asli, tanpa aturan pembulatan. Known edge case: diskon persen dapat menghasilkan pecahan rupiah;
   aturan boleh ditinjau ulang nanti.
5. Gerbang drill-down berubah dari ujian chat menjadi sesi hands-on: Patrick harus membaca rows nyata,
   memprediksi efek reversal sebelum dijalankan, lalu menemukan buktinya sendiri di rows.

## D9 - Arah UI KasirSendiri (diputuskan Patrick, 30 Nov)

1. FAMILIARITY-FIRST: layout, susunan layar, dan alur kerja mengikuti kebiasaan operasional Ketoko yang sudah dihafal kasir dan pemilik toko — zero retraining cost.
2. Yang ditiru = arsitektur informasi dan alur (posisi tombol, tabel, urutan kerja), BUKAN skin enterprise desktop tahun 2010. Eksekusi visual harus modern dan bersih.
3. ANTI-SLOP: dilarang generic AI UI — gradient ungu, card generik tanpa tujuan, hero besar tidak relevan. Setiap layar wajib lolos review anti-slop sebelum merge.
4. Grounding: layout digali dari evidence nyata layar Ketoko di docs/discovery, bukan imajinasi.

## D10 - Transfer berstatus dan in-transit global (diputuskan Patrick, 1 Des; SUPERSEDED oleh D10A, 2 Des)

1. Workflow transfer resmi = `dikirim -> diterima`; in-transit terlihat terpisah. Ini menggantikan preferensi discovery lama yang menganggap transfer langsung muncul di tujuan.
2. Draft transfer adalah niat dan tidak menggerakkan stok. Movement ledger hanya mencatat kenyataan: stok bergerak saat dikirim/diterima.
3. In-transit memakai satu pseudo-location global; lane asal/tujuan disimpan sekali di transfer header, lalu tampilan dihitung dari fakta itu.
4. Client shell memakai React + Vite. Ini deviasi sah dari rencana vanilla demo tipis karena layar kasir padat-interaktif dan aplikasi akan tumbuh ke ratusan layar.
5. Kasir V1 tunai tunggal tanpa payment detail. Iterasi berikutnya setelah slice ini wajib kembalian (`terima uang -> hitung kembalian`); itu napas operasional kasir, bukan backlog terbuka.

## D10A - Amandemen D10: transfer instan tanpa in-transit (diputuskan Patrick, 2 Des)

Evidence owner dari gerbang Kartu Stok: praktik toko tidak pernah menanyakan status barang-di-jalan ke komputer; pertanyaan itu selalu diselesaikan lewat telepon ke pemilik. Komputer di toko ini adalah kaca spion/pencatatan belakangan, bukan instrumen live.

Rationale owner: kalau tidak ada yang pernah menutup status terima, angka in-transit menumpuk menjadi fiksi permanen. Fitur yang bohong lebih buruk daripada fitur yang tidak ada.

Keputusan baru:
1. Transfer satu langkah instan: posting langsung memindahkan stok dari lokasi asal ke tujuan secara atomik.
2. Tidak ada status draft/dikirim/diterima dan tidak ada pseudo-location in-transit.
3. Movement ledger tetap immutable: baris transfer menyimpan tanggal, qty, ref, lane, actor; koreksi tetap lewat reversal.
4. React+Vite dan catatan kasir V1 dari D10 tetap berlaku; hanya bagian workflow transfer/in-transit yang superseded.


## Owner direction — permissioning through visibility, not removal (2026-12-02)

Owner direction 2026-12-02: fitur koreksi tidak dihapus karena takut fraud; yang diatur adalah aksesnya. Permukaan kasir harus minimal: barang masuk, barang keluar/penjualan. Koreksi stok/opname adalah wilayah pemilik. Fraud ditangani lewat visibilitas audit — semua tercatat dan bisa dicek belakangan — bukan dengan mempreteli sistem.

Prinsip ini menjaga sistem tetap operasional lengkap tanpa membuka kuasa berlebih di meja kasir. Permissioning menentukan siapa boleh memakai fitur; immutable audit trail memastikan penyalahgunaan terlihat.
