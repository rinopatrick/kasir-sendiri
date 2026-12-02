# 0009 — QRIS tanpa integrasi, PPOB masa depan, dan remote visibility dari mana saja

Status: accepted owner direction, 2026-12-02

## 1. QRIS tetap tanpa integrasi

Owner memutuskan QRIS adalah kanal pencatatan murni. QR tetap statis eksternal; tidak ada payment gateway, Midtrans, atau QR dinamis/per-user generated QR, sekarang maupun nanti.

Alasan eksplisit owner: QR dinamis/payment gateway memiliki potongan MDR per transaksi; QR statis Sinarmas di bawah Rp500rb bebas potongan. Fitur `paymentgateway`/`infopayment` Ketoko secara eksplisit **tidak ditiru**.

## 2. Pulsa/PPOB adalah teritori masa depan

Toko memang menjual pulsa, tetapi saat ini lewat kanal terpisah dan tidak lewat Ketoko. PPOB di dalam POS dicatat sebagai fitur diferensiasi masa depan — margin pulsa akhirnya masuk pembukuan — bukan parity Ketoko.

## 3. Remote visibility harus bisa dari mana saja

Remote visibility adalah requirement keras untuk modul visibilitas nanti: pemilik toko sering bepergian ke luar kota, sehingga visibilitas harus dapat diakses dari luar jaringan/luar kota. Dilarang ada pembatasan alamat/jaringan login seperti opsi Ketoko.

Pertanyaan arsitektur terbuka: bagaimana menyediakan remote access dari mana saja tanpa cloud berbayar, mengingat constraint produk gratis.

## 4. Config Ketoko sebagai referensi doctrine configurable

Konfirmasi tambahan: enforcement config-driven Ketoko seperti `STOK_CEK_HABIS`, `MIN_PROFIT_JUAL`, dan `METHOD_HPP` sejalan dengan doktrin configurable owner. Jadikan referensi saat iterasi terkait; tidak otomatis menyalin nama/config 1:1.
