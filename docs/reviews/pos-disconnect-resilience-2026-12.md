# Audit resilience disconnect POS — 2026-12-15

Lane: `audit-pos-disconnect-resilience`. Sifat audit: empiris dan read-only terhadap kode produksi. Tidak ada fix production.

## Ringkasan verdict

| Skenario | Verdict | Inti temuan |
|---|---|---|
| 1. Mid-checkout disconnect sebelum submit | **UX-TRAP** | Selama browser tetap terbuka, cart tidak hilang dan retry setelah server hidup berhasil. Tetapi draft hanya ada di memori React; tidak ada draft recovery jika browser ikut refresh/crash/mati listrik. |
| 2. Submit-in-flight ambiguity | **UX-TRAP** | Klaim idempotency-key stabil **terverifikasi untuk retry dalam instance browser yang sama**: response sengaja di-drop setelah server commit; retry memakai draft yang sama tidak membuat sale kedua. Namun cashier hanya melihat error koneksi generik, dan jika ia refresh/menutup browser maka cart + key hilang; recovery operasional ambigu dan dapat memicu input ulang manual. |
| 3. Server restart mid-session | **PROTECTED** untuk sesi+drawer | Setelah restart dan reload, login masih valid, tidak kembali ke layar login, dan sesi laci masih tampak. Ini konsisten dengan session/drawer persisten di SQLite. Cart tetap hilang bila halaman di-reload. |
| 4. Browser refresh/crash per halaman | **DATA-LOSS-RISK** | Kasir: cart hilang. Piutang: catatan follow-up yang belum submit hilang. Opname: qty hitung yang belum disimpan hilang. Opname yang sudah per-line “Simpan” berbeda: data itu memang sudah dikirim ke server. |
| 5. Slow/degraded server | **PROTECTED** untuk aksi simpan penjualan | Dengan latency 1,2 detik, dua klik cepat pada “Simpan Penjualan” hanya menghasilkan 1 request `/api/sales` dan 1 sale. Kombinasi disable `posting` + guard `saleInFlight` bekerja. |

Verdict tidak berarti seluruh aplikasi aman; cakupan empiris utama adalah alur kasir nyata di browser, ditambah probe form piutang/opname dan restart server.

## Metode dan bukti empiris

Tanggal probe: 2026-12-15. Node: v26.12.1. Browser: Chrome/Edge lokal lewat `playwright-core`, headless. Server production-like: `node src/server/index.ts`, SQLite fixture WAL di `artifacts/disconnect-audit/run/fixture.db`. Client dibuild memakai Vite lalu disajikan lewat proxy loopback. Proxy dapat:

1. meneruskan `/api/*` normal;
2. mode `drop`: meneruskan request ke API, menunggu upstream merespons, lalu memutus response ke browser — mensimulasikan “request terkirim/diproses, response tidak pernah sampai”;
3. mode `slow`: menahan forwarding request sekitar 1,2 detik — mensimulasikan server degraded.

Probe automation berada lokal di `artifacts/disconnect-audit/probe.ts`; output run terakhir di `artifacts/disconnect-audit/run/results.json`. Direktori `artifacts/` adalah artefak lokal yang di-ignore git, jadi angka penting disalin di dokumen ini.

Setup fixture per run:

1. Buat owner pertama lewat UI: username `qaowner`, password fixture, device `QA browser`, lokasi `1`.
2. Seed stok fixture: 50 pcs item `SP-59` di lokasi 1.
3. Buka laci lewat UI dengan modal awal `100000`.
4. Scan `SP-59`, qty default `1`, isi pembayaran cash `12000` (Rp12.000), lalu jalankan skenario.

## Bukti utama run terakhir

### S1 — server mati sebelum submit

Setelah cart berisi dan server dibunuh, cashier menekan “Simpan Penjualan”:

```json
{
  "row": 2,
  "error": "Tidak dapat terhubung ke server lokal. Pastikan server KasirSendiri aktif.",
  "button": "Simpan Penjualan",
  "sales": { "c": 0, "refs": null }
}
```

`row: 2` berarti sel `SP-59` masih tampak di cart; belum ada sale di SQLite. Setelah server dinyalakan lagi, klik retry pada draft yang sama:

```json
{
  "sales": { "c": 1, "refs": "1/JL/UTM/1226" },
  "notice": "Penjualan 1/JL/UTM/1226 tersimpan. Total bayar Rp12.000. Kembalian Rp0.",
  "rows": 0
}
```

### S2 — submit diproses tetapi response hilang

Sebelum drop: 1 sale. Setelah response sengaja diputus: server ternyata sudah commit sale kedua, tetapi UI menampilkan error koneksi dan cart masih ada:

```json
{
  "before": { "c": 1 },
  "mid": {
    "c": 2,
    "refs": "1/JL/UTM/1226,2/JL/UTM/1226",
    "keys": "…b875,…2693"
  },
  "afterDropUi": {
    "error": "Tidak dapat terhubung ke server lokal. Pastikan server KasirSendiri aktif.",
    "row": 2
  },
  "after": { "c": 2, "refs": "1/JL/UTM/1226,2/JL/UTM/1226" }
}
```

Artinya: request pertama benar-benar commit (`c` naik 1→2), cashier melihat kegagalan, lalu retry dari draft yang sama **tidak** menambah sale (`c` tetap 2). Ini verifikasi end-to-end bahwa key submit stabil selama komponen kasir tetap hidup.

### S3 — restart server mid-session

Setelah server restart dan browser di-reload:

```json
{ "sessionVisible": 1, "cartRows": 0, "loginVisible": 0 }
```

Sesi laci terlihat, halaman login tidak tampil, cart kosong.

### S4 — refresh per halaman

```json
{ "catatan": "" }
```

Catatan follow-up piutang yang sebelumnya berisi `draft-piutang-hilang` kosong setelah refresh.

```json
{ "qty": "", "terkirim": 0 }
```

Qty opname `7` yang hanya diketik tetapi belum ditekan “Simpan” hilang setelah refresh; tidak ada label `terkirim`.

### S5 — server lambat + double-click

```json
{
  "saleApiHits": 1,
  "sales": { "c": 3, "refs": "1/JL/UTM/1226,2/JL/UTM/1226,3/JL/UTM/1226" }
}
```

Dua klik cepat hanya membuat satu hit `/api/sales` dan satu sale baru.

## Repro exact per skenario

### 1. Mid-checkout disconnect

1. Jalankan API fixture dan client build seperti pada metode.
2. Login/setup owner, seed stok `SP-59`, buka laci.
3. Di `#/kasir`, scan `SP-59`, klik `Tambah`.
4. Isi `Nominal` cash dengan `12000`.
5. Kill proses API sebelum menekan `Simpan Penjualan`.
6. Tekan `Simpan Penjualan`.
7. Amati: error `Tidak dapat terhubung ke server lokal…`; baris `SP-59` masih ada; query `select count(*) from sale_documents` tetap 0.
8. Start API lagi dengan DB yang sama.
9. Tanpa refresh browser, tekan `Simpan Penjualan` lagi.
10. Amati: notice `Penjualan … tersimpan`; count sale menjadi 1; cart dibersihkan setelah sukses.

Kesimpulan operasional: aman hanya jika cashier tidak refresh/menutup browser. Tidak ada recovery draft setelah browser mati karena cart disimpan sebagai React state (`src/client/screens/KasirScreen.tsx:30`), bukan `localStorage`/`sessionStorage`.

### 2. Submit-in-flight ambiguity

1. Siapkan cart valid seperti S1.
2. Aktifkan proxy mode drop-response.
3. Tekan `Simpan Penjualan`.
4. Proxy meneruskan POST `/api/sales` ke server, menunggu server selesai, lalu memutus socket response ke browser.
5. Amati DB: sale bertambah satu.
6. Amati UI: cashier justru melihat `Tidak dapat terhubung ke server lokal…`; cart tetap terlihat.
7. Matikan mode drop.
8. Tanpa refresh, tekan `Simpan Penjualan` lagi.
9. Amati DB: count sale tidak bertambah; ref sale tetap sama.

Kode client memang memakai satu key per cart sampai sukses: `createCartIdempotencySession` (`src/client/screens/kasir-model.ts:87-96`), dipakai saat submit (`src/client/screens/KasirScreen.tsx:179-190`). Server mengklasifikasi replay idempoten (`src/payments.ts:802-826`). Jadi klaim “idempotency key stabil sudah difix” **benar untuk retry dalam page instance yang sama**.

Batas penting: key tidak dipulihkan setelah refresh/crash karena ia juga state memori. UI tidak memberi tahu “mungkin sudah tersimpan; cek struk/riwayat sebelum input ulang”. Ini UX-trap nyata saat kabel/server putus tepat setelah commit.

### 3. Server restart mid-session

1. Login dan buka laci.
2. Isi cart tetapi jangan submit.
3. Kill API lalu start ulang memakai `KASIR_DB` yang sama.
4. Reload browser.
5. Amati: tidak kembali ke login; bootstrap berhasil; panel `Sesi laci` masih tampak.
6. Amati juga: cart kosong.

Kesimpulan: server restart tidak merevoke session dan tidak merusak drawer open state. Drawer/session persisted; draft kasir tidak persisted.

### 4. Browser refresh/crash

#### Kasir

1. Di `#/kasir`, scan item dan isi pembayaran.
2. Refresh browser sebelum submit.
3. Login/session masih ada, tetapi cart dan nominal pembayaran kosong.

#### Piutang

1. Buka `#/piutang`.
2. Isi field `Catatan` pada form `Catat tindak lanjut` tanpa submit.
3. Refresh browser.
4. Field `Catatan` kosong.

#### Opname

1. Buat draft sesi, aktifkan sampai status `counting`.
2. Isi `Qty hitung SP-59` dengan `7`, tetapi jangan tekan `Simpan`.
3. Refresh browser, buka lagi dokumen sesi.
4. Field qty kosong dan tidak ada indikator `terkirim`.

Catatan penting: opname punya model per-line save. Jika user sudah menekan `Simpan` dan request sukses, hitungan memang server-side; yang hilang dalam probe ini hanyalah ketukan belum-submit.

### 5. Slow/degraded server

1. Aktifkan delay proxy ±1,2 detik untuk `/api/sales`.
2. Siapkan cart valid.
3. Klik `Simpan Penjualan` dua kali secepat mungkin.
4. Hitung request proxy ke `/api/sales` dan rows `sale_documents`.
5. Hasil: 1 request, 1 sale.

Penyebab proteksi: tombol disabled saat `posting` (`src/client/screens/KasirScreen.tsx:286`) dan guard synchronous `saleInFlight.current` (`src/client/screens/KasirScreen.tsx:179-197`).

## Penilaian risiko operasional toko

1. **Risiko paling berbahaya bukan double-charge dalam browser yang tetap hidup.** Jalur itu sekarang terbukti terlindungi idempotency.
2. **Risiko utama adalah ambiguitas manusia setelah response hilang.** Cashier melihat error koneksi padahal sale mungkin sudah commit. Jika ia refresh karena toko ramai/browser hang, bukti cart dan key hilang; ia tidak punya recovery “lanjutkan/cek transaksi terakhir” dari draft tersebut.
3. **Listrik kedip Bengkulu adalah skenario gabungan.** Server restart saja terlindungi untuk session+drawer, tetapi listrik kedip biasanya juga mematikan/mereload browser. Di titik itu unsubmitted cart hilang.
4. **Tidak ada indikasi data corruption pada restart.** SQLite fixture mempertahankan session dan drawer. Audit ini tidak membuktikan crash di tengah write SQLite/power-loss kernel; itu skenario berbeda.

## Rekomendasi lanjutan (bukan fix dalam lane ini)

1. Tambahkan recovery pasca-ambiguity: tombol/panel “Cek penjualan terakhir” atau pending-sale reconciliation sebelum cashier input ulang.
2. Pertimbangkan durable draft lokal yang privacy-safe dan scoped per device/user/location, terutama untuk kasir dan opname.
3. Ubah copy error submit-in-flight agar membedakan “server tidak terjangkau sebelum request” vs “hasil tidak diketahui; jangan input ulang sebelum cek riwayat”. Saat ini keduanya sama-sama generik.
4. Tambahkan browser-test permanen untuk drop-response dan latency double-click agar proteksi idempotency tidak regresi.

## Batas audit

- Probe memakai fixture single location, owner account, item tunai sederhana; tidak mencakup split payment non-cash, approval override, customer credit, refund, atau multi-user/shared counter.
- Browser crash disimulasikan dengan reload, bukan kill process OS; karena state tidak persisted, arah hasilnya sama untuk state memori.
- Latency injeksi dilakukan pada proxy, bukan di dalam server; cukup untuk perilaku UI/network, bukan untuk mengukur lock SQLite atau antrian internal server.
- Tidak ada kode produksi yang diubah.
