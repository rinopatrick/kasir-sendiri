# Movements sebagai ledger stok

Status: mengikat dari spec full-parity dan keputusan D2.

## Keputusan

Stok bukan kolom mutable. Stok adalah hasil agregasi baris `movements` per item per lokasi.
`qty` bertanda: negatif mengurangi `from_loc`, positif menambah `to_loc`. Transfer dicatat sebagai pasangan keluar/masuk dengan `ref_id` sama.

## Alasan

Semua angka dapat ditelusuri ke fakta asal. Pembatalan/koreksi adalah baris pembalik, bukan edit/delete, sehingga jejak audit tidak hilang.
