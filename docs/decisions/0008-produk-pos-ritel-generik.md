# 0008 — KasirSendiri adalah produk POS ritel generik

Status: accepted owner vision, 2026-12-02

## Konteks

Owner secara eksplisit membuka kemungkinan KasirSendiri dipakai toko lain yang tidak ada hubungannya dengan tokonya. Ini decision record level produk, bukan fitur, dan mengikat semua modeling ke depan.

## Keputusan visi

KasirSendiri adalah **produk POS ritel generik**, bukan sistem internal yang kebetulan dipakai satu toko.

## Prinsip turunan yang mengikat

1. **Tidak ada satu pun hal spesifik-toko yang boleh hardcode.** Lokasi, dimensi limit kredit, kanal pembayaran, perilaku enforcement, dan struktur operasional lain harus menjadi data/config, bukan konstanta di kode.
2. **Tidak ada cap arbitrer.** Bukan 3 lokasi, bukan 3 dimensi limit, bukan 6 kanal pembayaran. Batas ditentukan data, bukan angka mati di kode.
3. **Assortment per lokasi adalah capability opsional masa depan.** User boleh membatasi item A hanya dijual di lokasi B bila dia mau. Toko owner sendiri tetap berjalan dengan visibilitas/audit, tetapi data model tidak boleh menutup kemampuan ini.
4. **Postur default: configurable.** Namun disiplin arsitektur tetap berlaku: capability hidup dulu di data model/config; admin UI dibangun saat ada evidence kebutuhan. Ini menjaga dari config-explosion 71-key ala Ketoko tanpa mengkhianati visi generik.

## Konsekuensi modeling

- Seed/demo data boleh berisi contoh toko owner, tetapi bukan source of truth produk.
- Konstanta seperti jumlah lokasi, daftar kanal pembayaran, atau policy enforcement tidak boleh menjadi batasan struktural.
- Migration/schema harus memilih bentuk extensible saat biaya extensibility kecil.
- Fitur konfigurasi tidak otomatis berarti admin UI penuh; UI menunggu evidence kebutuhan.

## Scope saat ini

Tidak ada perubahan scope untuk slice payment yang sedang berjalan. Decision ini constraint untuk semua modeling ke depan.

## Misi verbatim pemilik toko

Misi dari pemilik toko — ayah owner, pemilik sesungguhnya, dituturkan owner 2026-12-02:

> aplikasi baru yang GRATIS, semua fitur Ketoko ada, dan lebih bagus.

Implikasi permanen: constraint gratis berarti tidak ada dependency berlisensi/berlangganan dalam stack. Ini sudah selaras dengan arsitektur local-first SQLite saat ini, tetapi harus menjadi checklist permanen untuk setiap keputusan dependency ke depan:

- dependency runtime tidak boleh memerlukan lisensi berbayar/subscription;
- service eksternal wajib bersifat opsional, bukan syarat menjalankan POS;
- fitur inti harus tetap berjalan tanpa biaya recurring;
- jika suatu dependency gratis hanya untuk tier tertentu atau punya copyleft/commercial restriction, keputusan harus dievaluasi eksplisit sebelum masuk.
