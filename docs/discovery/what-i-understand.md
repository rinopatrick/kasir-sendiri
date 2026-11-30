# Apa yang saya pahami tentang masalah ini

*Ditulis Patrick lewat wawancara, 29–30 Nov. Bahasa saya sendiri — jawaban saya pas ditanya satu per satu.*

## Masalah yang saya alami sendiri di toko

1. **WiFi ngelag pas lagi rame.** Bukan cuma mati total — ngelag aja udah bikin kasir harus nunggu proses. Buang waktu banget, apalagi kalau pelanggannya mau cepet.
2. **Nyari barang harus hafal persis.** Ada item ketulis "rautan kenko besar SP-59". Kalau saya cari "kenko SP-59" ga akan ketemu — harus cari "kenko besar SP-59". Saya mau dua mode cari: yang biasa kayak di Ketoko, sama yang fleksibel biar "kenko SP-59" pun muncul.
3. **Data ga jawab pertanyaan bisnis.** Saya mau liat rata-rata penjualan item X dalam sebulan ngasilin laba berapa — saya belum nemu caranya, atau mungkin ada saya juga ga nyadar. Restock selama ini based on penglihatan aja, atau cek manual stok item satu-satu. Saya juga pengen ngetrack barang ngendap — misalnya barang yang dibeli dari 2022 tapi stoknya masih sisa, berarti itu uang ngendap di rak.
4. **Transaksi yang udah kebayar gabisa diubah tanggalnya, bahkan pakai admin.** Saya paham tujuannya biar karyawan gabisa manipulasi — tapi ini kebablasan kaku.
5. **Ketoko gabisa jalan offline.** Dan subscription mati = aplikasi mati total, padahal laptop, printer, dan tokonya physically punya saya.
6. **Visualisasi data/laporan dashboard dikit banget.** Saya mau banyak — bahkan kepikiran sampai user bisa drag and drop susun sendiri. (AI-nya negur: drag-drop builder itu scope raksasa; versi masuk akalnya = dashboard widget yang ngejawab pertanyaan bisnis + bisa rearrange. Saya masih mikir.)

## Ritual sore yang harusnya kerjaan aplikasi

Tiap sore saya itungan pakai template Excel: uang tukar pagi berapa, penjualan kasir berapa, penjualan di luar Ketoko (bayar listrik, token, PDAM) berapa, uang keluar kayak ongkos ekspedisi berapa — baru dihitung uang yang ada di kasir. Artinya aplikasi yang saya bayar tiap bulan cuma pegang sebagian aliran uang toko. Sisanya saya sendiri yang jadi server manual.

## Siapa yang pakai

- Pagi: karyawan, login pakai akun kasir.
- Sore: saya sebagai pemilik, rekap dan cocokin uang.
- Jadi peran beda itu nyata di toko saya — bukan fitur buat-buatan.

## Hardware di toko

- **Printer thermal** buat struk — sekarang langsung nyambung ke aplikasi desktop Ketoko.
- **Printer besar** kalau butuh cetak faktur.
- **Barcode scanner** ada.
- Catatan dari diskusi: printer thermal itu satu-satunya yang tricky buat aplikasi browser — browser gabisa nembak ESC/POS langsung kayak aplikasi desktop, jadi KasirSendiri butuh print service kecil di laptop kasir. Printer besar buat faktur aman (print dialog biasa). Scanner aman — dia ngetik kayak keyboard.

## Berhasil itu kalau apa (kata saya)

1. WiFi ngelag → kasir tetep lancar.
2. Laptop ngehang → tetep bisa dibuka dari HP.
3. Harus lebih ringan dan ga boros RAM, tapi kapabilitas tetep sama.
4. Yang paling penting: kemampuan gaboleh kalah dari Ketoko — justru harus lebih baik.

## Yang saya pahami soal desain

- **Online-first, offline cuma buat darurat.** Ini keputusan saya (tercatat sebagai D1 di decisions.md). Alasannya: transfer antar cabang memang butuh online — mustahil mutasi antar lokasi jalan tanpa server pusat. Tapi pas internet mati, kasir darurat tetep harus bisa jalan.
- **Stok dihitung dari gerakan (movements), bukan kolom angka.** Tiap penjualan, pembelian, transfer, koreksi itu baris gerakan. Stok = jumlah semuanya. Jadi tiap angka bisa dilacak balik ke baris asalnya. *(Bagian ini dari diskusi spec — kalau belum nempel di kepala, ini yang harus saya kuasai di gerbang.)*
- **Transfer barang menurut saya langsung pindah ke tujuan, walau fisik masih di jalan.** Alasannya: kadang barang mau diambil jam 3 tapi udah dibayar jam 1 — di jam 1 itu stok secara sistem harus udah ada biar transaksi bisa diinput. Kalau nunggu barang sampe, transaksinya gabisa dilakukan. Resiko kalau barang hilang di jalan: nanti dikoreksi pakai adjust.

## Yang masih saya belum tahu / mau saya cari

- Fitur Ketoko mana yang sebenernya ada tapi saya ga nyadar — laba per item? stok minimum? (jawabannya mungkin ada di teardown-round2.md)
- Kenapa stok harus movements dan bukan kolom — saya udah ngerti garis besarnya, tapi gerbangnya ngetes saya bisa jelasin tanpa bantuan atau belum.
- Gimana nasib data lama di Ketoko kalau saya mau pindah — bisa diekspor atau engga.
