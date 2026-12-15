# Browser QA round-6 audit — KasirSendiri — 2026-12-15

## Ringkasan eksekutif

**Verdict akhir: FAIL.** Tujuh dari delapan area regression sweep pass di browser nyata, tetapi satu requirement eksplisit gagal: **draft kasir user A bocor ke user B pada alur `Ganti pengguna` di mesin/browser yang sama**. Kegagalan ini reproducible, terlihat langsung di UI user B, dan tombol `Simpan Penjualan` tetap terlihat aktif pada workspace yang bocor. Tidak ada production code yang diubah dan tidak ada fix yang dilakukan.

| # | Area audit | Verdict | Evidence utama |
| ---: | --- | --- | --- |
| 1 | Kasir cart draft survive refresh + recovery banner; submit sukses membersihkan draft | **PASS** | Banner `Draft kasir dipulihkan` + `1 baris item dipulihkan`; setelah submit sukses `0` key `kasir-sendiri.cart-draft.v1` |
| 2 | Kasir submit gagal/ambiguous karena koneksi memandu cek riwayat | **PASS** | Pesan ambiguity exact muncul; cashier tanpa `audit.read` mendapat fallback owner/admin; owner harness melihat link `Buka riwayat penjualan` |
| 3 | Piutang follow-up draft survive refresh; WhatsApp deep-link `wa.me` benar | **PASS** | Invoice + catatan ter-restore setelah refresh; href exact `https://wa.me/6281234567890?text=...` |
| 4 | Opname qty belum disimpan survive refresh dan tidak menimpa server lebih baru | **PASS** | Qty `7` + note ter-restore; setelah server count `3`, draft lama dibuang sebagai basi dan input kosong |
| 5 | Fraud findings >100 terjangkau + workflow disposition | **PASS** | Fixture 103 findings; `Muat 100 temuan berikutnya` menampilkan `browserqa.oldest_page_finding`; disposition `reviewed` tersimpan |
| 6 | Mobile nav 18 route dalam budget tinggi | **PASS** | Initial/collapsed chrome `113px` pada probe dan maksimum `128px` pada harness, budget `<180px`; 18/18 link terjangkau |
| 7 | Console sweep semua route | **PASS** | 18/18 route owner-visible: `0` console error, `0` page error, `0` request failure, `0` HTTP `>=500` |
| 8 | Draft kasir user A tidak bocor ke user B di mesin sama | **FAIL** | Setelah `Ganti pengguna` dan unlock sebagai user B, cart SP-59 + nominal tunai + error ambiguity milik user A masih terlihat di screen user B |

## Metadata audit

- Lane: `audit-browser-qa-r6`; branch kerja `x/audit-browser-qa-r6`.
- HEAD audit: `c52a4c24ef94058f858cd261e76695e44cac8332`.
- Scope: read-only terhadap kode produksi; tidak ada fix, push, merge, atau PR.
- Browser: Chrome lokal `C:\Program Files/Google/Chrome/Application/chrome.exe` via `playwright-core`.
- Node/npm: Node `v26.12.1`, npm `11.12.0`.
- Viewport probe: desktop `1366×900`, mobile `390×844`.
- Harness existing: `npm run test:browser`.
- Probe supplemental: script committed di `artifacts/qa/r6-2026-12/targeted-probe.ts`; jalankan `node artifacts/qa/r6-2026-12/targeted-probe.ts` setelah `npm run test:browser` karena probe memakai client bundle hasil harness. Pada run audit asli script yang sama dieksekusi dari path kerja `artifacts/browser-qa-r6/targeted-probe.ts`.
- Budget nav mobile yang dipakai: compact/initial chrome `<180px`, sama dengan semantics yang didokumentasikan pada round-5. Expanded disclosure diukur untuk transparansi tetapi bukan budget initial chrome.

## Evidence artifacts

Artifact audit yang disertakan:

- `artifacts/qa/r6-2026-12/probe-evidence/harness-report.json` dan `harness-report.md` — hasil harness unmodified, `pass: true`.
- `artifacts/qa/r6-2026-12/targeted-probe.ts` — probe browser supplemental.
- `artifacts/qa/r6-2026-12/probe-run.log` — run probe terakhir, process exit `0`; di dalamnya 10 check PASS dan 1 check FAIL produk.
- `artifacts/qa/r6-2026-12/npm-verify.log` — `npm run verify`, exit `0`, 1805/1805 test pass.
- `artifacts/qa/r6-2026-12/probe-evidence/targeted-evidence.json` — evidence machine-readable probe.
- `artifacts/qa/r6-2026-12/probe-evidence/screenshots/` — tujuh screenshot targeted.
- `artifacts/qa/r6-2026-12/probe-evidence/harness-screenshots/` — screenshot fraud dan cart-draft dari harness unmodified.

Boundary fixture: probe memakai SQLite ephemeral baru di bawah `artifacts/`, bukan database produksi. Probe bootstrap owner lewat UI, membuat dua cashier lewat API, mengisi stok fixture langsung di SQLite disposable, membuat piutang lewat API penjualan asli, meng-abort POST `/api/sales` dengan Playwright route interception, dan menulis count opname “server lebih baru” lewat API opname asli. Itu adalah mutasi data fixture/disposable, bukan perubahan source atau production data.

## Hasil harness unmodified

Command:

```bash
npm run test:browser
```

Exit: `0`. Ringkasan `harness-report.json`:

| Metric | Nilai |
| --- | ---: |
| Surface/viewport captures | 76 |
| Harness failures | 0 |
| Documented known product issues | 0 |
| `pass` | `true` |
| Max desktop nav height | 96px |
| Max mobile nav height | 128px |
| Anti-slop errors | 0 |
| Anti-slop warnings | 1 |
| Network/runtime events | 16 |
| Fatal 5xx/page-error/request-failed events | 0 |

16 network/runtime events adalah negative-path fixture yang sudah dikenal: HTTP 403 approval/hold, HTTP 401 sebelum login atau wrong-password, HTTP 409 opname conflict, dan HTTP 400 approvals validation. Satu anti-slop warning lama tetap ada pada refund mobile (`possible-text-overlap` amount vs journal id); pola ini sama dengan carry-forward round-5 dan tidak menjadi finding baru dalam scope r6.

## Verification repo

Command:

```bash
npm run verify
```

Exit: `0`; `1805/1805` test pass. Karena lane ini read-only terhadap production code, verify ini adalah baseline repo gate, bukan bukti fix. Log lengkap: `artifacts/qa/r6-2026-12/npm-verify.log`.

## 1. Kasir — draft recovery dan submit sukses

**Verdict: PASS.**

### Repro exact targeted probe

1. Bootstrap owner baru lewat UI.
2. Buat cashier `qacashiera` lewat API admin, logout owner, login sebagai cashier A, dan selesaikan forced password rotation.
3. Di `#/kasir`, buka laci dengan `Modal awal = 100000`.
4. Isi `Scan / kode item = SP-59`, `Qty = 1`, klik `Tambah`.
5. Isi `Nominal Tunai = 12000`.
6. Refresh browser penuh (`page.reload`) tanpa submit.
7. Klik `Lanjutkan draft`, lalu klik `Simpan Penjualan`.

### Hasil

Setelah refresh, UI menampilkan:

```text
Draft kasir dipulihkan.
1 baris item dipulihkan.
```

Line `SP-59 / rautan kenko besar SP-59` dan nominal tunai `12000` masih ada. Screenshot: `probe-evidence/screenshots/01-kasir-draft-recovery-banner.png`.

Setelah `Lanjutkan draft` dan `Simpan Penjualan`, UI menampilkan `tersimpan. Total bayar`; inspection `localStorage` menunjukkan:

```json
[]
```

yaitu tidak ada key berprefix `kasir-sendiri.cart-draft.v1` yang tersisa.

Harness unmodified menambahkan invariant penting: idempotency key yang dikirim pada POST `/api/sales` sama dengan idempotency key yang sudah ada di durable draft sebelum request, dan key itu tetap sama setelah refresh. Screenshot harness: `harness-screenshots/kasir-draft-recovery-banner-mobile.png`.

## 2. Kasir — submit gagal koneksi/ambiguous

**Verdict: PASS.**

### Repro exact

1. Sebagai cashier A, isi cart `SP-59` qty `1` dan `Nominal Tunai = 12000`.
2. Intercept POST `/api/sales` di browser dan abort request sebelum response diketahui (`route.abort('failed')`).
3. Klik `Simpan Penjualan`.

### Hasil

UI menampilkan pesan ambiguity exact:

```text
Koneksi/timeout terputus sebelum status transaksi diketahui. Transaksi mungkin sudah tersimpan di server. Periksa riwayat penjualan sebelum input ulang; bila tidak ada catatan penjualan untuk draft ini, lanjutkan draft yang sama.
```

Untuk cashier fixture yang tidak punya `audit.read`, UI tidak menampilkan link audit langsung; sebagai gantinya tampil fallback:

```text
Akun ini tidak punya akses audit; minta owner/admin memeriksa riwayat penjualan.
```

Screenshot: `probe-evidence/screenshots/02-kasir-submit-ambiguous-cashier.png`.

Harness unmodified juga memvalidasi permukaan owner/admin yang punya `audit.read`: teks `Buka riwayat penjualan` tampil sebagai link ke `#/audit?action=sale.document.posted&objectType=sale_document`. Screenshot: `harness-screenshots/kasir-draft-submit-ambiguous-desktop.png`.

**Kesimpulan area:** requirement “memandu cek riwayat” terpenuhi di kedua kelas akun; direct link bersifat role-aware, bukan hilang tanpa guidance.

## 3. Piutang — follow-up draft dan WhatsApp deep-link

**Verdict: PASS.**

### Fixture dan repro exact

1. Buat customer `QA WA Piutang` lewat inline customer API, lalu pada database fixture disposable set phone mentah `081234567890`.
2. Aktifkan kredit customer dengan default due-days H-7.
3. Post penjualan campuran cash + `customer_credit` sehingga outstanding exact `Rp5.000,06` dan invoice fixture terbaru `rcv_b2d69645-53c9-4e2d-8169-8bf094ed05d0`.
4. Login owner dan buka `#/piutang`.
5. Pada form `Catat follow-up`, pilih invoice tersebut dan ketik `catatan follow-up R6 belum submit` di `Catatan` tanpa submit.
6. Refresh browser penuh.
7. Baca anchor `WhatsApp` pada row digest.

### Hasil deep-link

Nomor `081234567890` dinormalisasi menjadi wa.me digits `6281234567890`. Href exact yang terbaca:

```text
https://wa.me/6281234567890?text=Assalamu'alaikum%20Bapak%2FIbu%20QA%20WA%20Piutang%2C%0A%0AKami%20ingin%20mengingatkan%20dengan%20hormat%20bahwa%20invoice%20rcv_b2d69645-53c9-4e2d-8169-8bf094ed05d0%20sebesar%20Rp5.000%2C06%20akan%20jatuh%20tempo%20pada%2022%2F12%2F2026.%0A%0AMohon%20konfirmasi%20atau%20pembayaran%20sebelum%20tanggal%20jatuh%20tempo.%20Terima%20kasih%20atas%20kerja%20samanya.
```

Decoded message:

```text
Assalamu'alaikum Bapak/Ibu QA WA Piutang,

Kami ingin mengingatkan dengan hormat bahwa invoice rcv_b2d69645-53c9-4e2d-8169-8bf094ed05d0 sebesar Rp5.000,06 akan jatuh tempo pada 22/12/2026.

Mohon konfirmasi atau pembayaran sebelum tanggal jatuh tempo. Terima kasih atas kerja samanya.
```

Ini exact format `https://wa.me/${digits}?text=${encodeURIComponent(message)}`.

### Hasil draft follow-up

Setelah refresh:

- banner `Draft piutang dipulihkan.` muncul;
- select invoice kembali ke `rcv_b2d69645-53c9-4e2d-8169-8bf094ed05d0`;
- textarea `Catatan` kembali berisi `catatan follow-up R6 belum submit`;
- key localStorage scoped `kasir-sendiri.piutang-followup-draft.v1:<owner-user-id>:<device-id>:1` berisi invoice/outcome/note yang sama.

Screenshot: `probe-evidence/screenshots/04-piutang-draft-recovery.png`.

## 4. Opname — draft qty dan staleness server

**Verdict: PASS.**

### Repro exact draft recovery

1. Login owner dan buka `#/opname`.
2. Klik `Sesi baru`.
3. Klik `Buat draft`, lalu `Aktifkan` sehingga session berstatus `counting`.
4. Pada row `SP-59`, isi `Qty hitung SP-59 = 7` dan `Catatan hitung SP-59 = draft opname R6`.
5. Jangan klik `Simpan`.
6. Refresh browser penuh.
7. Karena detail session tidak encoded di route, buka kembali session dari daftar dengan tombol document number/`qty-link` pertama.

### Hasil draft recovery

Banner `Draft opname dipulihkan.` muncul; input `Qty hitung SP-59` kembali `7` dan note kembali `draft opname R6`. Key `kasir-sendiri.opname-count-draft.v1:<owner-user-id>:<device-id>:1:ops_c792e05b-414d-4b94-8f27-7d1feaecefaf` berisi `sessionVersion: 2`, `lineVersion: 1`, dan `serverCountedQty: null` untuk line fixture. Screenshot: `probe-evidence/screenshots/05-opname-draft-recovery.png`.

### Repro exact staleness

1. Dengan draft lokal `7` masih ada, tulis count server yang lebih baru lewat API asli:
   - endpoint `POST /api/opname/sessions/ops_c792e05b-414d-4b94-8f27-7d1feaecefaf/counts`;
   - `lineId = opl_83ce2995-eb6c-4cd6-a3f1-ea6b0c9f65c7`;
   - `countedQty = 3`;
   - `note = server lebih baru R6`;
   - `expectedSessionVersion = 2`.
2. Refresh browser penuh.
3. Buka kembali session dari daftar.

### Hasil staleness

UI menampilkan banner:

```text
0 baris qty belum tersimpan dipulihkan; 1 draft basi dihapus karena server sudah lebih baru. Server tetap otoritas; periksa ulang sebelum Simpan.
```

Input `Qty hitung SP-59` kosong, status row `counted`, dan teks `terkirim 3` terlihat. Semua key `kasir-sendiri.opname-count-draft.v1` untuk scope itu hilang dari `localStorage`. Screenshot: `probe-evidence/screenshots/06-opname-stale-draft-dropped.png`.

**Kesimpulan area:** draft lokal tidak menimpa/menampilkan angka lama di atas data server yang lebih baru.

## 5. Fraud — >100 findings dan disposition workflow

**Verdict: PASS.**

### Repro exact harness

1. Jalankan `npm run test:browser`.
2. Harness membuat user sensitif fixture, membuat + mengaktifkan fraud policy baseline, menjalankan scan manual lewat API, lalu menambahkan finding reviewable dan 100 finding filler deterministik pada database fixture.
3. Buka `#/fraud` sebagai owner.
4. Klik `Muat 100 temuan berikutnya`.
5. Verifikasi `browserqa.oldest_page_finding` terlihat.
6. Klik `Buka detail temuan fraud` pada finding reviewable.
7. Isi `Alasan review = Browser QA menandai finding sebagai reviewed`.
8. Klik `Simpan disposition`.

### Hasil

Fixture database berisi `103` row `fraud_findings` total: 99 filler `browserqa.page_filler`, 1 marker `browserqa.oldest_page_finding`, 1 reviewable critical `browserqa.reviewable_finding`, plus findings hasil scan baseline. Ini membuat halaman kedua/berikutnya benar-benar diperlukan.

Di browser desktop dan mobile, surface fraud menampilkan semua evidence berikut:

```text
Kesehatan scan
healthy
complete
browserqa.reviewable_finding
browserqa.oldest_page_finding
af04.sensitive_change
critical
Jalankan scan manual
Hanya belum direview
Seluruh temuan fraud dalam filter ini sudah terjangkau.
Disposition review
Disposition reviewed tersimpan
reviewed
```

Screenshot: `harness-screenshots/fraud-desktop.png` dan `harness-screenshots/fraud-mobile.png`. Anti-slop error untuk surface fraud: `0` pada kedua viewport.

## 6. Mobile nav — 18 route dalam budget tinggi

**Verdict: PASS.**

18 link owner-visible yang diukur:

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

Hasil probe mobile `390×844` pada `#/kasir`:

- initial/collapsed `.module-nav` height: `113px` (`<180px`);
- link count dalam disclosure: `18`;
- semua link visible setelah klik `Menu modul`;
- expanded disclosure height: `245px`;
- screenshot: `probe-evidence/screenshots/07-mobile-nav-open-18-routes.png`.

Harness unmodified mengukur mobile nav maksimum `128px` pada seluruh capture mobile dan tidak ada horizontal document overflow (`scrollWidth = 390`).

Seperti round-5, expanded height `245px` tidak saya nilai pelanggaran budget karena budget existing adalah compact/initial chrome. Commit nav memang sengaja menempatkan 18 module links di balik disclosure; state expanded adalah temporary intentional state. Jika requirement produk berubah menjadi expanded state juga harus `<180px`, itu requirement baru yang perlu lane terpisah.

## 7. Console sweep semua route

**Verdict: PASS.**

Probe melakukan post-login sweep ke 18 route yang sama dengan daftar di atas setelah seluruh workflow draft/piutang/opname selesai, sehingga sweep berjalan pada state aplikasi yang tidak steril. Untuk setiap route probe menunggu render asynchronous lalu merekam:

- console `error`;
- `pageerror`;
- `requestfailed`;
- response HTTP `>=500`.

Hasil aggregate pada sweep:

```json
{
  "eventCount": 0,
  "events": []
}
```

Semua route memiliki title client yang benar (`Kasir — KasirSendiri`, `Stok — KasirSendiri`, ..., `Bukti — KasirSendiri`). Intentional `/api/sales` abort pada area 2 tidak dihitung sebagai regression sweep karena itu fault injection yang disengaja; sweep console dimulai setelah fault injection selesai.

## 8. Multi-user — draft kasir user A vs user B

**Verdict: FAIL.**

Ini satu-satunya regression/finding produk baru dalam audit r6.

### Repro exact

1. Di browser yang sama, login sebagai cashier A (`qacashiera`).
2. Buka drawer dan isi cart: `SP-59` qty `1`, `Nominal Tunai = 12000`.
3. Biarkan cart tidak tersimpan. Pada run evidence, durable draft A berada di key:

```text
kasir-sendiri.cart-draft.v1:usr_56163e63-1866-49e3-a86e-1e11333ce890:dev_9ce267d3-6f97-479f-b584-ea01152d1089:1:2
```

dengan payload `lines[0].itemId = 1`, `qtyExact = "1"`, `paymentAmounts.cash = "12000"`, dan idempotency key `ebef7095-6505-45ad-8654-cf910f9f88f9`.

4. Klik `Ganti pengguna` di user menu.
5. Pada overlay `Layar terkunci`, login sebagai cashier B (`qacashierb`) memakai password sementara.
6. Selesaikan forced password rotation cashier B di overlay.
7. Setelah overlay terbuka/unlock, amati screen tanpa refresh.

### Hasil yang terbukti

Screen menunjukkan identity **QA Cashier B / @qacashierb**, tetapi workspace masih berisi milik cashier A:

- row `SP-59 — rautan kenko besar SP-59`, qty `1`, subtotal `Rp12.000`;
- `Nominal Tunai = 12000`;
- total belanja/total bayar `Rp12.000`;
- error ambiguity submit milik alur user A masih terlihat;
- tombol `Simpan Penjualan` terlihat enabled pada workspace tersebut.

Screenshot evidence: `probe-evidence/screenshots/03-multiuser-after-switch-b.png`.

Inspection storage pada saat yang sama menunjukkan durable draft tetap hanya di key scoped user A; tidak ada key user B. Setelah hard refresh sebagai user B, cart kosong dan banner recovery tidak muncul. Jadi masalahnya **bukan** key localStorage yang salah-scope; masalahnya adalah state in-memory user A tetap terpasang saat identity berganti menjadi user B melalui relock/user-switch.

### Bukti kode yang menjelaskan mekanisme (read-only)

- `src/client/screens/KasirScreen.tsx` membaca durable draft hanya saat mount melalui `useState(() => initialCartDraftRestore(...))`; `lines`, `amounts`, `bankSelections`, dan idempotency session juga diinitialize dari state mount tersebut.
- `src/client/App.tsx` merender `<KasirScreen ...>` tanpa `key` yang berubah saat user/scope berubah, sehingga screen tidak remount/reset pada user switch.
- Desain relock shell memang intentionally menjaga operational tree tetap mounted di belakang overlay untuk menyelamatkan isian saat session expiry/user switch.
- `draftOwnerUserId` hanya reset ke `me.userId` ketika workspace kosong; ketika cart berisi, ownership lama tetap dipakai.

Dengan kata lain, durable scoping berfungsi, tetapi handover in-place membawa memory draft lintas user. Ini bertentangan langsung dengan acceptance criterion audit bahwa draft user A tidak boleh bocor ke user B pada mesin sama.

### Dampak dan batas evidence

- Confidentiality/integrity impact nyata: user B dapat melihat isi cart, nominal pembayaran, dan pesan transaksi user A; UI juga menawarkan aksi submit dari workspace tersebut.
- Audit ini tidak mengklaim server pasti menerima submit user B atas cart A, karena click submit dalam kondisi bocor tidak dieksekusi. Yang sudah terbukti adalah exposure UI dan kontrol aksi yang tersedia.
- Setelah hard refresh sebagai user B, durable draft A tidak ter-restore ke B. Ini mempersempit root cause ke in-memory preserved tree, bukan localStorage.
- Komentar desain relock menyebut handover shared counter sebagai intentional. Jika memang produk ingin shared handover lintas user, requirement keamanan/audit perlu diputuskan ulang secara eksplisit; terhadap requirement r6 yang diberikan, behavior saat ini tetap **FAIL**.

## Regression ditemukan

| ID | Severity usulan | Area | Ringkasan | Status dalam laporan |
| --- | --- | --- | --- | --- |
| R6-F1 | High | Multi-user/Kasir | Cart, nominal pembayaran, dan error ambiguity user A bocor ke user B pada `Ganti pengguna` tanpa refresh | **Open — tidak difix dalam lane audit** |

Tidak ada regression lain yang terbukti dalam tujuh area lainnya.

## Kesimpulan

Round-6 regression sweep **tidak dapat dinyatakan PASS keseluruhan** karena R6-F1. Fitur draft recovery kasir, guidance submit ambiguous, draft follow-up piutang, WhatsApp deep-link, opname draft staleness protection, fraud pagination/disposition, mobile nav compact, dan console cleanliness semuanya lulus validasi browser nyata. Namun isolasi draft multi-user gagal pada alur in-place user switch dan harus ditangani atau diputuskan secara eksplisit sebelum fitur draft recovery kasir dianggap aman untuk mesin kasir bersama.
