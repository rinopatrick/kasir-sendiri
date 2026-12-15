# 0023 — POS cart draft recovery scoping

Tanggal: 2026-12-15

## Konteks

Audit `docs/reviews/pos-disconnect-resilience-2026-12.md` membuktikan cart kasir dan idempotency key sale hanya hidup di memori React. Refresh/crash/listrik kedip menghilangkan draft; pada submit-in-flight ambiguity kasir dapat input ulang manual dan berisiko membuat sale duplikat. Mesin kasir toko dapat dipakai bergantian oleh beberapa user, sementara cash session adalah shift operasional yang otoritatif di server.

## Keputusan

1. **Scope durable draft adalah `(userId, deviceId, locationId, cashSessionId)`**. `cashSessionId` adalah shift kasir yang sedang terbuka; draft sebelum sesi dibuka memakai sentinel `no-session` pada key lokal dan dimigrasikan ke scope sesi begitu drawer berhasil dibuka. Saat scope berubah dalam workspace live yang sama, client menulis copy scope baru lebih dulu lalu menghapus key scope lama sehingga tidak ada copy basi ganda. User lain, device lain, lokasi lain, atau shift lain tidak pernah me-restore draft tersebut.
2. **Handover live di shared counter tidak diubah.** Relock/user-switch yang mempertahankan layar tetap adalah perilaku produk yang sudah ada. Selama workspace live masih berisi draft, pemilik durable draft tetap user yang memulai workspace tersebut; ownership baru berpindah ke user aktif setelah workspace benar-benar kosong. Ini mencegah migrasi silent di tengah transaksi, tetapi berarti reload sebelum workspace dikosongkan hanya dapat memulihkan draft untuk user pemilik asli pada scope shift yang sama. Durable recovery sengaja lebih konservatif daripada handover memory-only yang sudah ada.
3. **Idempotency key adalah bagian draft.** Key ditulis sebelum request `/api/sales` dimulai dan di-restore ke session idempotency setelah reload. Key hanya dipensiunkan saat sale berhasil atau kasir eksplisit menghapus/mengosongkan draft. Server tetap menjadi otoritas idempotency; localStorage hanya recovery mechanism.
4. **Isi draft diminimalkan.** Yang disimpan adalah item id, qty exact, harga exact saat draft ditulis, diskon exact, nominal payment mentah per channel, pilihan bank, metadata scope/waktu, dan idempotency key. Nama item tidak disimpan. Saat restore, baris direhidrasi terhadap katalog bootstrap terbaru; item yang hilang atau tidak lagi punya harga exact tidak dipulihkan dan banner memberi tahu jumlah baris yang terdrop.
5. **Payload localStorage fail-closed.** Data corrupt, schema/version mismatch, exact numeric invalid, atau scope embedded yang tidak cocok dihapus dan tidak pernah di-restore sebagian sebagai “recovery” palsu.
6. **Recovery tidak silent tetapi tidak menghapus sendiri.** Draft yang cocok dimuat ke state awal dan banner “Draft kasir dipulihkan” meminta kasir memilih lanjut atau hapus. Kasir tetap harus memeriksa item/total karena harga katalog terbaru adalah otoritas client preview.
7. **Submit ambiguity tidak mengklaim fakta yang tidak diketahui.** Kegagalan network/timeout berarti client tidak tahu apakah server commit. Copy hanya menyatakan transaksi *mungkin* sudah tersimpan, meminta kasir memeriksa riwayat penjualan/audit sebelum input ulang, dan menyediakan deep-link audit `sale.document.posted` bila akun punya `audit.read`.

## Konsekuensi

- Draft lama dari shift yang sudah tidak aktif tidak dapat tampil sebagai draft shift baru. Jika scope salah, recovery gagal tertutup.
- Draft adalah data operasional lokal di device; ia diminimalkan tetapi tidak dienkripsi. Akses fisik/browser profile tetap berada dalam model ancaman device kasir, sama seperti akses ke aplikasi kasir itu sendiri.
- Bila localStorage tidak tersedia atau penuh, penulisan best-effort gagal tanpa memblokir transaksi; tidak ada klaim recovery yang tidak dapat dipenuhi.
- Role cashier bawaan tidak memiliki `audit.read`. Karena lane ini dibatasi pada client kasir dan tidak menambah endpoint riwayat server, link audit hanya dirender untuk akun yang benar-benar punya akses; cashier biasa mendapat instruksi eksplisit meminta owner/admin memeriksa. Ini adalah batas UX yang disengaja, bukan klaim bahwa cashier dapat membaca audit sendiri.
