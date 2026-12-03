# 0010 — Outcomes gerbang payment dan arahan refund

Status: accepted owner gate, 2026-12-02

## Konteks

PR #4 slice pembayaran multi-kanal dan sesi laci telah merge ke `main` atas approval owner. Merge commit: `b7fd9f3a74522d10989890d2afde52c2114b9397`.

## Keputusan owner di gerbang

1. **Asumsi kembalian dari laci tunai dikonfirmasi.** Expected cash sesi tetap dihitung sebagai modal awal + allocation kanal yang memengaruhi laci - total kembalian.
2. **Penundaan attachment dikonfirmasi.** Attachment bukti bayar tetap di luar slice payment dan menjadi kandidat slice berikutnya.
3. **Refund harus dibangun nyata, bukan dihilangkan.** Refund masuk iterasi retur/refund berikutnya dengan dua syarat keras:
   - permission-gated sesuai doktrin visibilitas/audit: admin menentukan siapa yang boleh melakukan refund;
   - kasir memilih kanal pengembalian uang secara eksplisit, bukan reversal buta terhadap payment allocation asal.

## Konsekuensi modeling

- Iterasi retur/refund tidak boleh menganggap reversal inventory sebagai refund uang otomatis.
- Kanal refund dapat berbeda dari kanal penerimaan, sehingga dokumen refund perlu allocation uang keluar sendiri yang immutable dan berjejak aktor/permission.
- Desain piutang/kredit harus mempertimbangkan kemungkinan retur memotong piutang atau memicu refund, tanpa mengimplementasikan retur/refund di iterasi piutang.
- Attachment tetap backlog prioritas tinggi setelah payment, tetapi tidak boleh mengganggu scope piutang yang sedang dispec kecuali owner memerintahkan sebaliknya.
