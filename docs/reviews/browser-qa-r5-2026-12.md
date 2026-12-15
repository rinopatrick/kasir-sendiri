# Browser QA round-5 audit — KasirSendiri — 2026-12-15

## Ringkasan eksekutif

**Verdict akhir: PASS.** Tidak ada regression browser baru yang terbukti pada HEAD audit `ce3aeda278b9e86a4aaa395a5555b73978fd784f` untuk empat area yang diminta: Piutang/WhatsApp, export CSV, mobile nav chrome, dan console error halaman utama.

| Area audit | Verdict | Evidence utama |
| --- | --- | --- |
| Piutang — kolom WhatsApp, deep-link `wa.me`, salin pesan, catat terkirim, layout desktop/mobile | **PASS** | 12/12 assertion probe Piutang pass; deep-link recipient/message exact; clipboard berisi pesan yang sama; POST follow-up `201`; tidak ada document overflow desktop/mobile |
| Export CSV laporan | **PASS** | 4/4 export server lewat tombol UI menghasilkan CSV valid: piutang aging, neraca saldo, laba rugi, kartu stok |
| Mobile nav chrome height di semua halaman utama | **PASS** | 18/18 route owner-visible: nav collapsed `128px`, budget `<180px`; document overflow `0px` |
| Console error baru halaman utama | **PASS** | Sweep post-login 18 route: `0` console error, `0` page error, `0` request failure, `0` HTTP error |
| Regression harness umum | **PASS** | `npm run test:browser` pass; 74 captures; `0` failures; `0` fatal runtime/network events |

Tidak ada production code yang diubah. Probe supplemental hanya memakai **copy** fixture database hasil harness; perubahan data probe (device-secret hash copy dan kontak WhatsApp fixture) tidak menyentuh source/production database.

## Metadata audit

- Lane: `audit-browser-qa-r5` / branch kerja `x/audit-browser-qa-r5b`
- HEAD audit: `ce3aeda278b9e86a4aaa395a5555b73978fd784f` (`merge: x/fix-mutation-rate-limits`)
- Scope: read-only audit terhadap kode produksi; tidak ada fix, push, merge, atau PR.
- Browser: Chrome lokal `C:\Program Files/Google/Chrome/Application/chrome.exe` via `playwright-core`.
- Viewport: desktop `1366×900`, mobile `390×844`.
- Dependency setup: `npm ci --no-audit --no-fund` berhasil (27 packages).
- Harness existing: `npm run test:browser`.
- Probe supplemental: `node artifacts/qa/r5-2026-12/browser-qa-r5-probe.mjs`.
- Budget nav mobile yang dipakai: `<180px`, mengikuti audit browser sebelumnya. Semantics budget ini adalah **compact/initial chrome**. Commit `ba68ba5 fix(nav): collapse mobile module menu` memang menempatkan module links di balik disclosure agar chrome awal compact; menu yang sedang dibuka user adalah state disclosure terpisah.

## Evidence artifacts

Artifacts audit yang disertakan untuk reproducibility:

- `artifacts/qa/r5-2026-12/probe-evidence/harness-report.json` — machine report harness unmodified.
- `artifacts/qa/r5-2026-12/probe-evidence/harness-report.md` — markdown report harness unmodified.
- `artifacts/qa/r5-2026-12/probe-evidence/harness-run.log` — runner log `npm run test:browser`.
- `artifacts/qa/r5-2026-12/browser-qa-r5-probe.mjs` — probe supplemental browser nyata.
- `artifacts/qa/r5-2026-12/probe-run.log` — runner log probe; exit `0`.
- `artifacts/qa/r5-2026-12/probe-evidence/probe-results.json` — 53/53 assertion pass.
- `artifacts/qa/r5-2026-12/probe-evidence/screenshots/piutang-whatsapp-desktop.png` — layout Piutang desktop setelah aksi WhatsApp.
- `artifacts/qa/r5-2026-12/probe-evidence/screenshots/piutang-whatsapp-mobile-scrolled.png` — layout Piutang mobile dengan tabel discroll internal sampai aksi WhatsApp terlihat.
- `artifacts/qa/r5-2026-12/probe-evidence/downloads/*.csv` — empat file CSV hasil download browser.

Boundary probe: fixture harness dikonsolidasi dengan `VACUUM INTO` ke copy runtime. Pada copy itu, hash device-secret device `QA browser backoffice` ditimpa agar probe bisa login sebagai `qaowner`, dan satu contact person `QA WA Contact` dengan telepon `0812 3456-7890` ditambahkan ke customer fixture `QA Piutang Sen`. Ini dilakukan karena fixture piutang bawaan harness tidak punya nomor WhatsApp, sehingga harness unmodified tidak mengeksekusi permukaan baru WhatsApp. Production source/database tidak dimodifikasi.

## Hasil harness unmodified

Command:

```bash
npm run test:browser
```

Exit: `0`. Ringkasan terukur dari `harness-report.json`:

| Metric | Nilai |
| --- | ---: |
| Surface/viewport captures | 74 |
| Desktop captures | 40 |
| Mobile captures | 34 |
| Harness failures | 0 |
| Documented known product issues | 0 |
| Max desktop nav height | 96px |
| Max mobile nav height | 128px |
| Anti-slop errors | 0 |
| Anti-slop warnings | 1 |
| Network/runtime events | 16 |
| Fatal 5xx/page-error/request-failed events | 0 |

16 events masih merupakan negative-path fixture yang expected: HTTP 403 customer hold approval handshake, HTTP 401 `/api/auth/me` sebelum login approver/login shell, HTTP 409 opname post conflict, HTTP 400 approvals validation, dan HTTP 401 wrong-password probe. Console errors yang tercatat harness hanya pasangan browser-native `Failed to load resource` untuk response HTTP negative-path tersebut; tidak ada 5xx, page error, atau request failure.

Satu anti-slop warning tetap ada pada `refund-cashier-external-claim-success/mobile`:

```text
possible-text-overlap: "Rp24.000,12" overlaps "jrn_098cbff7-31c8-49cf-bf0d-7f2f777ac082"
```

Ini adalah pola warning yang sama seperti carry-forward round-4 (heuristic overlap amount vs journal id), dengan id journal baru karena fixture baru. Screenshot harness round-4 menunjukkan teks tetap terbaca dan id wrap ke baris berikutnya; saya tidak mengklasifikasikan ini sebagai regression baru round-5. Tidak ada finding produk baru dari warning ini dalam scope fitur yang diaudit.

## 1. Piutang — WhatsApp reminder deep links

**Verdict: PASS.**

### Repro exact

1. Jalankan `npm ci --no-audit --no-fund`.
2. Jalankan `npm run test:browser` untuk membangun fixture browser.
3. Jalankan `node artifacts/qa/r5-2026-12/browser-qa-r5-probe.mjs`.
4. Probe login sebagai `qaowner` pada copy fixture, membuka `#/piutang`, lalu menggunakan row `QA Piutang Sen` di region `Dokumen dalam bucket piutang`.
5. Nilai fixture row: invoice `rcv_e2ef2dd4-e0c2-469a-b3ea-d1af52e5c3ef`, customer `QA Piutang Sen`, contact `QA WA Contact`, bucket `H-7`, due `22/12/2026`, outstanding `Rp5.000,06`, status `open`.

### Hasil terukur

Row browser menampilkan kolom kontak WhatsApp exact:

```text
QA WA Contact
+6281234567890
```

Anchor `WhatsApp` memiliki href:

```text
https://wa.me/6281234567890?text=Assalamu'alaikum%20Bapak%2FIbu%20QA%20Piutang%20Sen%2C%0A%0AKami%20ingin%20mengingatkan%20dengan%20hormat%20bahwa%20invoice%20rcv_e2ef2dd4-e0c2-469a-b3ea-d1af52e5c3ef%20sebesar%20Rp5.000%2C06%20akan%20jatuh%20tempo%20pada%2022%2F12%2F2026.%0A%0AMohon%20konfirmasi%20atau%20pembayaran%20sebelum%20tanggal%20jatuh%20tempo.%20Terima%20kasih%20atas%20kerja%20samanya.
```

Message yang ter-decode exact:

```text
Assalamu'alaikum Bapak/Ibu QA Piutang Sen,

Kami ingin mengingatkan dengan hormat bahwa invoice rcv_e2ef2dd4-e0c2-469a-b3ea-d1af52e5c3ef sebesar Rp5.000,06 akan jatuh tempo pada 22/12/2026.

Mohon konfirmasi atau pembayaran sebelum tanggal jatuh tempo. Terima kasih atas kerja samanya.
```

Hasil interaksi browser:

- Klik anchor membuka popup pada target `https://wa.me/6281234567890?text=...`; popup di-intercept probe agar tidak keluar ke internet, tetapi URL browser yang dibuka diverifikasi exact.
- Feedback aplikasi setelah klik: `WhatsApp manual disiapkan; pengiriman tetap dilakukan staf di aplikasi WhatsApp.` — copy jujur, tidak mengklaim auto-send.
- Klik `Salin pesan` menampilkan `Pesan WhatsApp disalin; pengiriman tetap manual di aplikasi WhatsApp.` Clipboard berisi pesan yang sama dengan payload deep-link. Windows clipboard menormalisasi LF menjadi CRLF; setelah normalisasi line-ending, string exact sama.
- Klik `Catat WA terkirim` menghasilkan POST `/api/piutang/followups` status `201` dengan body:

```json
{"invoiceId":"rcv_e2ef2dd4-e0c2-469a-b3ea-d1af52e5c3ef","locationId":1,"outcome":"contacted","note":"Pengingat WhatsApp manual terkirim ke QA WA Contact."}
```

Response sukses UI:

```text
Pengiriman manual WhatsApp tercatat sebagai follow-up.
```

### Layout desktop/mobile

Desktop `1366×900`:

- `document.documentElement.scrollWidth = 1366`, `innerWidth = 1366`, overflow `0px`.
- Semua kolom termasuk `Kontak WhatsApp` dan tiga aksi (`WhatsApp`, `Salin pesan`, `Catat WA terkirim`) terlihat rapi pada screenshot desktop.
- Nav height desktop Piutang `96px` dalam metric harness.

Mobile `390×844`:

- `document.documentElement.scrollWidth = 390`, `innerWidth = 390`, overflow `0px`.
- Table region `Dokumen dalam bucket piutang` memiliki `scrollWidth=716`, `clientWidth=348`, `tabIndex=0`, role `region`, aria-label benar.
- Setelah internal horizontal scroll (`scrollLeft=368`), tombol `Salin pesan` terlihat pada bounding box `x=268.734375`, `width=90.859375`, sehingga kanan tombol `359.59375px < 390px`.
- Screenshot mobile menunjukkan layout tetap readable; tidak ada document-level sideways scroll. Kolom tabel berada dalam region scroll internal seperti desain accessibility yang sudah ada.

**Kesimpulan area:** tidak ada regression fungsional maupun layout yang terbukti.

## 2. Export CSV laporan

**Verdict: PASS.**

Semua export berikut diuji dengan klik tombol `Export CSV` di browser nyata, bukan hanya memanggil endpoint manual. File download disimpan dan divalidasi byte-level.

| Surface | Endpoint/server file | HTTP | Filename | Bytes | Rows | Validasi |
| --- | --- | ---: | --- | ---: | ---: | --- |
| Piutang aging | `/api/piutang/open-items/export` | 200 | `piutang-aging-2026-12-15.csv` | 454 | 3 | BOM UTF-8, CRLF, header exact, berisi `QA Piutang Sen`, `500006`, `TOTAL` |
| Neraca saldo | `/api/accounting/trial-balance/export` | 200 | `neraca-saldo-2026-12-15.csv` | 1198 | 21 | BOM UTF-8, CRLF, header exact, berisi `TOTAL` |
| Laba rugi | `/api/accounting/income-statement/export` | 200 | `laba-rugi-2026-12-15.csv` | 296 | 9 | BOM UTF-8, CRLF, header exact, berisi `LABA BERSIH` |
| Kartu stok SP-59 | `/api/items/1/movements/export` | 200 | `kartu-stok-item-1-lokasi-1-2026-12-31.csv` | 1322 | 17 | BOM UTF-8, CRLF, header exact, berisi `RINGKASAN` dan `Saldo akhir` |

Header exact yang diverifikasi:

- Piutang aging: `ID Invoice,Nomor Dokumen,ID Pelanggan,Nama Pelanggan,Tanggal Dokumen,Jatuh Tempo,Hari Keterlambatan,Nilai Dokumen (minor),Nilai Dokumen Tidak Diketahui,Piutang Awal (minor),Sisa Piutang (minor),Status,Lokasi Asal,Sumber,Pembayaran Terakhir`
- Neraca saldo: `Kode Akun,Nama Akun,Tipe Akun,Saldo Normal,Debit (minor),Kredit (minor),Saldo (minor)`
- Laba rugi: `Bagian,Kode Akun,Nama Akun,Nilai (minor)`
- Kartu stok: `Tanggal,Kantor,Jenis,No/Ref,Keterangan,Masuk,Keluar,Saldo,Status Kuantitas,Biaya Satuan (minor),Harga Jual (minor),Diskon (%)`

Semua response memakai `content-type: text/csv; charset=utf-8` dan `content-disposition: attachment; filename="...csv"` yang sesuai. Tidak ada truncation pagination pada aging export fixture; row `TOTAL` ada.

## 3. Mobile nav chrome height

**Verdict: PASS.**

Budget existing: compact/initial mobile nav chrome `<180px`.

Evidence dua lapis:

1. Harness unmodified: 34/34 mobile captures memakai nav height maksimum `128px`.
2. Probe supplemental: 18/18 owner-visible main routes memakai nav closed height tepat `128px` dan document overflow `0px`.

Route yang di-sweep:

```text
#/kasir
#/stok
#/opname
#/transfer
#/piutang
#/fraud
#/pelanggan
#/retur
#/admin/retur
#/admin/users
#/admin/roles
#/admin/policies
#/admin/devices
#/approvals
#/audit
#/akuntansi
#/admin/backup
#/admin/attachments
```

Measured per route: closed nav `128px`, scrollWidth `390`, innerWidth `390`, overflow `0`.

State disclosure tambahan juga diukur untuk transparansi: ketika user menekan `Menu modul`, expanded nav height `260px` di semua route. Ini **bukan** pelanggaran budget yang diaudit karena budget compact chrome mengacu initial/collapsed chrome; commit nav memang mendesain links berada di balik disclosure agar initial chrome tetap compact. Setelah disclosure ditutup, chrome kembali `128px`. Tidak ada horizontal scrolling nav/internal strip yang muncul.

## 4. Console error baru halaman utama

**Verdict: PASS.**

Probe melakukan post-login sweep ke 18 route owner-visible yang sama dengan daftar di atas. Untuk setiap route probe merekam:

- console `error`,
- `pageerror`,
- `requestfailed`,
- response HTTP `>=400`.

Hasil aggregate:

```json
{
  "errors": [],
  "pageErrors": [],
  "requestFailures": [],
  "httpErrors": []
}
```

Dengan demikian tidak ada console error baru di halaman utama setelah login. Harness unmodified juga memiliki `0` fatal console/page/request failure; console resource-error yang ada hanyalah expected negative-path fixture dan sudah dijelaskan di bagian harness.

## Regression ditemukan

Tidak ada regression baru yang terbukti dalam scope audit ini.

Satu observation non-regression yang perlu dipahami reviewer: menu mobile yang sedang dibuka memang `260px`, lebih tinggi dari budget compact `180px`. Ini tidak saya nilai defect karena budget dan implementasi commit nav menargetkan initial collapsed chrome; expanded disclosure adalah state intentional sementara dan wrap-enabled. Jika owner menginginkan budget `<180px` juga untuk state expanded, itu requirement baru/berbeda dan perlu lane perbaikan terpisah — bukan regression yang saya tetapkan dari evidence saat ini.

## Kesimpulan

Round-5 browser regression sweep **PASS**. Fitur WhatsApp reminder di Piutang berfungsi end-to-end di browser nyata tanpa klaim auto-send yang berlebihan, export CSV server menghasilkan file valid dari tombol UI, mobile nav compact tetap dalam budget di semua halaman utama, dan tidak ada console error baru post-login.
