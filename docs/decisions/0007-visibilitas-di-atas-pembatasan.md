# 0007 — Visibilitas di atas pembatasan

Status: accepted owner direction, 2026-12-02

## Konteks

Prinsip ini muncul berulang dari praktik toko dan owner:

- permissioning: fitur koreksi tidak dipreteli karena takut fraud; akses diatur, audit membuat penyalahgunaan terlihat;
- enforcement limit kredit/piutang: perilaku saat limit terlampaui adalah kebebasan admin;
- assortment per lokasi: pembatasan item per lokasi tidak diperlukan.

## Keputusan owner

1. **Enforcement limit kredit harus configurable, tidak hardcoded.** Arahan owner 2026-12-02: perilaku saat limit piutang terlampaui — blokir, warning, atau boleh — adalah kebebasan admin, bukan keputusan developer yang dipatenkan. Ini input untuk iterasi piutang/kredit nanti.
2. **Assortment per lokasi tidak diperlukan; item bersifat global.** Alasan owner dari praktik: kalau karyawan salah/nakal menginput item yang tidak seharusnya di lokasi itu, selisih uangnya akan terlihat dan orangnya kena. Jejak audit adalah enforcement-nya.

## Prinsip yang dinamai

**Visibilitas di atas pembatasan**: sistem tidak dipreteli dan tidak di-hardcode-protective; semua boleh, semua tercatat, semua bisa diperiksa.

Konsekuensi desain:

- permission mengatur siapa boleh memakai permukaan berbahaya, bukan menghapus kemampuan sistem;
- aturan bisnis yang merupakan preferensi operasional harus configurable bila masuk scope;
- audit trail immutable adalah mekanisme enforcement utama;
- item master global; tidak ada pembatasan assortment per lokasi kecuali owner mengubah keputusan ini nanti.
