# Glossary

- **movement**: satu baris delta stok bertanda (`qty`) pada ledger; tidak boleh diedit/dihapus.
- **ledger**: buku besar fakta; koreksi dilakukan dengan baris pembalik.
- **online-first**: operasi normal memakai server pusat; offline hanya darurat.
- **stok**: hasil agregasi movement per item per lokasi, bukan kolom mutable.
- **transfer**: pasangan movement keluar/masuk dengan `ref_id` yang sama.

- **remote visibility**: kemampuan authenticated memantau data toko live/near-live dari luar jaringan toko, awalnya read-only dengan drill-down ke sumber movement.
- **parity matrix master**: checklist hidup semua fitur katalog dengan status evidence → spec → built → verified-in-store.
- **moving average (AVG)**: cost basis resmi; nilai modal per unit dihitung dari total nilai persediaan tercatat dibagi qty persediaan tercatat.
- **FIFO view**: lensa analitis backlog F8 untuk menghitung laba seolah stok keluar dari lapisan pembelian terlama; bukan metode pembukuan awal.
