# Spec — Iterasi Kasir: Pembayaran Multi-Kanal, Kembalian, dan Sesi Laci

Status: implemented di `main` lewat PR #4 (merge commit `b7fd9f3`, 2026-12-02); outcomes gerbang owner tercatat di `docs/decisions/0010-payment-gate-refund-direction.md`.

## Keputusan owner final

1. Split payment nyata: dialog pembayaran multi-baris; Tunai, QRIS, Transfer/Debit dapat diisi independen. Total Bayar adalah jumlah semua kanal; selisih dinamis menampilkan kurang/kembali.
2. QRIS adalah kanal first-class tersendiri dengan settlement bank, bukan debit. Fakta lapangan owner 2026-12-02: toko tidak punya EDC sama sekali; selama ini catatan debit Sinarmas memang uang QRIS, tidak ada kartu debit tercampur. Settlement bank awal toko: Sinarmas. Bank/e-money tetap master data extensible sesuai visi produk generik.
3. Kredit ditunda satu iterasi karena menyeret piutang/pelanggan; modul sendiri.
4. Bank adalah master data kecil yang dapat ditambah. Evidence dropdown/master Ketoko: BCA, MANDIRI, BRI, BSI, NANO, BTN.
5. Sesi laci dibuka dengan modal awal dan ditutup dengan input hitung fisik. Sistem menghitung serta mencatat selisih. Ini diferensiasi dari Ketoko. Aktor/kasir bernama.
6. Struk/print fisik out of scope slice ini; backlog eksplisit.

## Evidence

- docs/discovery/behavior/penjualan-kasir.md
- docs/discovery/behavior/kas-masuk-keluar-pembayaran.md
- docs/discovery/ui-reference/pembayaran-ketoko-dialog-2026-12-02.png
- docs/discovery/ui-reference/pembayaran-ketoko-dropdown-bank-2026-12-02.png
- docs/discovery/ui-reference/pembayaran-ketoko-master-bank-emoney-2026-12-02.png

## Tujuan slice

Kasir dapat menyimpan penjualan dengan pembayaran multi-kanal, menghitung kurang/kembali secara benar, dan jejak kasir/laci cukup kuat untuk rekonsiliasi pemilik.

## Scope V1

- Payment dialog/section multi-baris untuk Tunai, QRIS, Transfer/Debit.
- Setiap non-tunai wajib memilih bank settlement/tujuan.
- Total bayar, kurang, kembali live.
- Sale tidak final jika total bayar < total belanja; kembalian dihitung dari kelebihan total bayar.
- Payment allocation tersimpan immutable bersama sale/posting reference.
- Master bank kecil: daftar dan tambah bank.
- Sesi laci per kasir/location/device: buka dengan modal awal, tutup dengan hitung fisik, sistem mencatat expected cash, counted cash, dan selisih.
- Kasir bernama pada sesi dan sale.
- UI dense, keyboard-first, familiarity-first, anti-slop.
- Evidence screenshot akhir.

## Out of scope eksplisit

- Kredit/piutang/pelanggan.
- Struk/print fisik/customer display.
- Settlement reconciliation bank lanjutan.
- Attachment bukti bayar/transaction-row evidence.
- Sinkronisasi offline.
- Edit/hapus pembayaran setelah posting; koreksi tetap reversal/admin sesuai prinsip permissioning.

## Rekomendasi scope — attachment bukti bayar

Evidence owner 2026-12-02: kasir memfoto bukti QRIS lalu mengirimnya ke grup WhatsApp toko. Praktik ini berfungsi ganda sebagai monitoring remote pemilik, sehingga memperkuat pain visibilitas.

Rekomendasi jujur: **jangan masukkan attachment ke scope slice payment ini; jadikan slice berikutnya persis sesudahnya**. Alasan: slice payment sudah memuat tiga perubahan berisiko tinggi sekaligus — split payment multi-kanal, master bank, dan sesi laci/hitung fisik. Attachment menambah permukaan file storage, kompresi/retensi, linking immutable ke transaksi, akses/privasi, dan UX upload/capture. Memaksakannya sekarang meningkatkan risiko payment correctness dan drawer reconciliation setengah matang.

Namun desain slice ini tidak boleh menutup jalan: payment allocation dan/atau sale harus cukup stabil untuk nanti diberi attachment generik tanpa rewrite. Attachment iterasi berikutnya harus generik, bukan khusus QRIS: bukti QRIS, nota supplier, bukti kirim, dan dokumen transaksi lain.

## Postur delivery

Owner 2026-12-02: bangun dengan ketelitian penuh, jangan seadanya. Pipeline spec-spec berikutnya boleh disusun paralel selama tidak menyentuh file yang sama dengan implementasi aktif; conveyor tidak boleh nganggur. Disiplin serial merge di shared codebase tetap tidak berubah.

## Acceptance criteria

- Split payment tunai+QRIS+transfer dapat disimpan atomically dalam satu sale.
- Total bayar = jumlah allocation; selisih benar untuk kurang, pas, dan kembali.
- QRIS punya kanal terpisah dan settlement bank Sinarmas dalam evidence demo.
- Retry/idempotency tidak menduplikasi sale atau payment allocation.
- Movement ledger sale tetap immutable dan payment allocation tidak mengubah moving-average inventory logic.
- Sesi laci mencatat actor, opened_at, opening_float, closed_at, counted_cash, expected_cash, difference.
- Tutup laci tanpa input hitung fisik ditolak.
- Kartu Stok dan transfer instan slice sebelumnya tetap hijau.
- Screenshot Kasir payment, master bank, dan sesi laci tersedia untuk gerbang owner.

## Asumsi implementasi untuk review owner

1. Kembalian dianggap keluar dari laci tunai. Karena itu expected cash sesi = modal awal + allocation kanal yang memengaruhi laci - total kembalian. **Dikonfirmasi owner di gerbang PR #4.**
2. Satu sesi laci terbuka per location+device; kasir bernama dicatat pada sesi dan sale.
3. Kanal awal dikonfigurasi sebagai data master: cash, qris, transfer_debit; QRIS tetap pencatatan murni tanpa integrasi. Kanal yang memengaruhi laci tunai juga bersifat data (`affects_cash_drawer`), bukan hardcoded `cash`.
4. Allocation non-tunai wajib memilih bank/e-money settlement; tunai tidak.
5. Nominal allocation adalah uang yang diterima gross; kelebihan gabungan menjadi kembalian.
6. Attachment tidak masuk scope slice ini sesuai rekomendasi. **Dikonfirmasi owner di gerbang PR #4; attachment tetap kandidat slice berikutnya.**
7. Aktor penutup laci dicatat terpisah (`closed_by`); V1 shell mengirim kasir sesi sebagai penutup default sampai ada evidence kebutuhan aktor penutup berbeda.
8. V1 shell menyediakan pemilihan lokasi kerja; satu device shell masih memakai device id `client-shell` sampai identitas device/auth dibuat.
9. Reversal pembayaran/refund belum dimodelkan di slice ini karena kanal refund bisa berbeda dari kanal penerimaan; otomatis membalik payment allocation berpotensi mencatat fiksi. Movement inventory reversal yang sudah ada tidak boleh dianggap refund uang otomatis. **Dipertajam owner di ADR 0010: refund akan dibangun nyata pada iterasi retur/refund, permission-gated, dengan kanal pengembalian yang dipilih eksplisit.**

## Backlog / iterasi berikutnya — evidence owner 2026-12-02

1. Jasa print/fotocopy/cetak foto di cabang adalah workflow jasa-dulu-bayar-kemudian tanpa order/titipan/DP (dunia-A, dikonfirmasi owner). Kesimpulan: dijual sebagai item jasa biasa per lembar/ukuran; tidak butuh service-order mode.
2. Konsekuensi model data untuk iterasi item master: item jasa tidak memotong stok. Posting engine harus membedakan barang tracked vs jasa non-tracked. Ini decision point iterasi item master, bukan scope slice payment ini.
3. Pending transaksi naik prioritas menjadi kebutuhan inti workflow cabang: struk print diparkir selama pekerjaan berjalan, kasir melayani antrian lain, struk dipanggil kembali saat print selesai. Masuk kompas layar kasir iterasi berikutnya.
4. Assortment berbeda per lokasi: jasa print ada di cabang, tidak di utama. Pertanyaan desain terbuka: apakah item dibatasi per lokasi atau hanya praktik operasionalnya yang berbeda.
