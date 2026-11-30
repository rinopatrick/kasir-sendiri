# Glossary

- **movement**: satu baris delta stok bertanda (`qty`) pada ledger; tidak boleh diedit/dihapus.
- **ledger**: buku besar fakta; koreksi dilakukan dengan baris pembalik.
- **online-first**: operasi normal memakai server pusat; offline hanya darurat.
- **stok**: hasil agregasi movement per item per lokasi, bukan kolom mutable.
- **transfer**: pasangan movement keluar/masuk dengan `ref_id` yang sama.
