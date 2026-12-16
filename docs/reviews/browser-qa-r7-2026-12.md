# Browser QA round-7 audit — KasirSendiri — 2026-12-16

## Ringkasan eksekutif

**Verdict akhir: PASS dalam scope regression sweep round-7.** Tidak ada defect produk baru yang terbukti pada HEAD final `91336ed263989056d485e85c03b55eb8452ab389`. Regression round-6 pada isolasi draft kasir lintas user **tidak lagi reproduce**: draft cashier tidak tampil di session owner lain setelah `Ganti pengguna`, tidak ter-restore setelah hard reload owner, tetapi tetap kembali ke cashier pemiliknya dan survive offline lock/unlock pada user yang sama.

Audit ini read-only terhadap implementation surface. Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`; tidak ada fix produk, push, merge, atau PR.

| # | Area audit | Verdict | Evidence utama |
| ---: | --- | --- | --- |
| 1 | Semua smoke surfaces desktop/mobile | **PASS** | `npm run test:browser` exit `0`; 79 capture rows; `pass: true`; `0` failures; `0` anti-slop errors; `0` focus failures; tidak ada document horizontal overflow |
| 2 | Multi-user draft isolation | **PASS** | Draft cashier tetap scoped `userId/deviceId/locationId/cashSessionId`; owner lain tidak melihat item/banner/ambiguity/nominal draft; owner reload tetap bersih; cashier pemilik memulihkan draftnya; offline lock/unlock user sama tidak menghilangkan draft |
| 3 | Cart recovery + submit ambiguous/success | **PASS** | POST sales sengaja di-abort; idempotency key request sudah ada di durable draft sebelum network request; reload menampilkan `Draft kasir dipulihkan` + `1 baris item dipulihkan`; submit sukses meninggalkan `0` key draft |
| 4 | Refund cashier/admin/claim/reversal | **PASS** | Refund tunai `Rp12.000,06`; klaim eksternal QRIS `Rp24.000,12`; klaim diverifikasi dengan referensi mutasi; reversal whole-document menampilkan `Journal reversal`; immutable/no-edit copy terlihat |
| 5 | Fraud findings >100 + pagination + disposition | **PASS** | 103 findings pada fixture; `Muat 100 temuan berikutnya` mencapai `browserqa.oldest_page_finding`; detail disposition tersimpan sebagai `reviewed` |
| 6 | Piutang WhatsApp `wa.me` deeplink | **PASS** | Nomor `0812 3456-7890` dinormalisasi ke `6281234567890`; href/message exact; popup target exact; clipboard exact setelah normalisasi CRLF; catat terkirim POST follow-up `201` |
| 7 | Export CSV UI | **PASS** | 4/4 tombol UI menghasilkan CSV valid UTF-8 BOM + CRLF + header/total expected: piutang aging, neraca saldo, laba rugi, kartu stok |
| 8 | Mobile nav budget | **PASS** | 18/18 route owner-visible: closed chrome `113px` dari budget `<180px`; expanded disclosure `245px` di luar budget initial; document overflow `0px` di semua route |
| 9 | Console sweep zero-error | **PASS scoped** | Sweep post-login 18 route: `0` console error, `0` page error, `0` request failure, `0` HTTP error. Harness juga mencatat 16 event negative-path expected tanpa 5xx/page-error/request-failed fatal |
| 10 | Warning tunggal refund mobile | **PASS setelah analisis** | Satu warning heuristic `possible-text-overlap`; screenshot aktual menunjukkan amount dan journal id terbaca, wrap normal, tidak ada overlap visual. Tidak diklasifikasikan defect |

## Metadata audit

- Lane: `audit-browser-qa-r7`; branch kerja `x/audit-browser-qa-r7`.
- HEAD audit: `91336ed263989056d485e85c03b55eb8452ab389` (`merge: x/runbook-final-amendment — runbook final: software gates ALL PASS di frozen HEAD`).
- Tanggal run: 2026-12-16.
- Scope: read-only audit produk; implementation bugs, jika ada, wajib didokumentasikan, bukan di-fix. Tidak ada implementation bug baru yang ditemukan.
- Browser: Chrome lokal `C:\Program Files/Google/Chrome/Application/chrome.exe` via `playwright-core`.
- Node/npm: Node `v26.12.1`, npm `11.12.0`.
- Viewport: desktop `1366×900`, mobile `390×844`.
- Harness utama: `npm run test:browser` (`tests/browser-qa/run.ts`, unmodified).
- Probe supplemental committed untuk audit ini: `tests/browser-qa/r7-supplemental-probe.mjs`.
- Report machine-generated run ini: `artifacts/browser-qa/latest/report.json` dan `report.md` (artifact runtime, diregenerasi oleh harness; `artifacts/` memang ignored oleh git).
- Evidence supplemental run ini: `artifacts/qa/r7-2026-12/probe-evidence/probe-results.json` plus screenshot/download runtime.

## Cara reproduce end-to-end

Dari root worktree pada HEAD audit:

```bash
npm ci --no-audit --no-fund
npm run test:browser
node tests/browser-qa/r7-supplemental-probe.mjs
npm run verify
```

Hasil run audit:

| Command | Exit | Hasil |
| --- | ---: | --- |
| `npm run test:browser` | `0` | PASS; 79 capture rows; `0` failures; `0` documented known issues |
| `node tests/browser-qa/r7-supplemental-probe.mjs` | `0` | PASS; 53/53 assertion pass |
| `npm run verify` | `0` | typecheck + exact-money static gate + `1847/1847` tests pass |

Boundary fixture supplemental: probe memakai `VACUUM INTO` copy dari fixture harness, lalu hanya pada copy itu (1) menimpa hash device-secret device `QA browser backoffice` agar login browser bisa direproduksi dan (2) menambah contact person `QA WA Contact` dengan telepon `0812 3456-7890` untuk customer fixture `QA Piutang Sen`. Ini mutasi SQLite disposable, bukan source/production data. Interaksi `wa.me` di-intercept loopback/browser route agar tidak membuka internet, tetapi URL popup yang diminta browser diverifikasi exact.

## Hasil harness unmodified

Ringkasan `artifacts/browser-qa/latest/report.json`:

| Metric | Nilai |
| --- | ---: |
| `pass` | `true` |
| Surface/viewport capture rows | 79 |
| Harness failures | 0 |
| Documented known product issues | 0 |
| Anti-slop errors | 0 |
| Anti-slop warnings | 1 |
| Focus-visible failures pada surface testable | 0 |
| Max desktop nav height | 96px |
| Max mobile nav height | 113px |
| Desktop document overflow | 0px pada semua row |
| Mobile document overflow | 0px pada semua row |
| Network/runtime events | 16 expected negative-path events |
| Fatal 5xx/page-error/request-failed | 0 |

Harness mencakup 42 deterministic smoke states yang di-expand desktop/mobile, kemudian interactive customer/cart/refund/multi-user/auth captures hingga total 79 rows. Matrix lengkap ada di `artifacts/browser-qa/latest/report.md`.

## Analisis semua warning dan event harness

### Warning anti-slop tunggal

Warning exact:

```text
refund-cashier-external-claim-success/mobile possible-text-overlap:
"Rp24.000,12" overlaps "jrn_dff87dc2-53b8-4a6c-9db8-b26dc152a4dd"
```

Repro warning:

1. Jalankan `npm run test:browser`.
2. Buka `artifacts/browser-qa/latest/report.md`, bagian `Anti-slop warnings`.
3. Buka screenshot `artifacts/browser-qa/latest/screenshots/refund-cashier-external-claim-success-mobile.png`.

Analisis: pada screenshot mobile aktual, success panel menampilkan `Rp24.000,12; journal jrn_...` sebagai satu paragraf yang wrap ke baris berikutnya. Tidak ada glyph yang saling menimpa; nominal, prefix journal, dan continuation id tetap terbaca. Ini adalah false positive heuristic overlap pada inline text yang membungkus, bukan regression visual yang dapat direproduksi sebagai defect user-facing. **Tidak ada tindakan implementation yang diambil.**

### 16 network/runtime events

Semua event adalah negative-path fixture yang disengaja atau noise browser-native atas response HTTP negative-path tersebut:

| Event | Count | Interpretasi |
| --- | ---: | --- |
| HTTP 403 customer hold + pasangan console `Failed to load resource` | 2 response + 2 console | approval/four-eyes hold memang menolak aksi actor tanpa authority |
| HTTP 401 `/api/auth/me` approver + pasangan console | 2 response + 2 console | probe approver dimulai sebelum login |
| HTTP 409 opname post + pasangan console | 1 response + 1 console | conflict approval/posting memang diskenariokan |
| HTTP 400 approvals validation + pasangan console | 1 response + 1 console | validation negative path memang diskenariokan |
| HTTP 401 `/api/auth/me` login shell + pasangan console | 1 response + 1 console | user belum authenticated |
| HTTP 401 `/api/auth/login` wrong password + pasangan console | 1 response + 1 console | negative login fixture |

Tidak ada HTTP `>=500`, page error, atau request failure. Console-error pada daftar ini adalah pasangan browser-native `Failed to load resource` untuk status HTTP negative-path dan tidak muncul pada navigasi post-login biasa.

## 1. Semua smoke surfaces

**Verdict: PASS.**

Repro exact:

1. `npm ci --no-audit --no-fund`
2. `npm run test:browser`
3. Inspect `artifacts/browser-qa/latest/report.json` dan `report.md`.

Hasil terukur:

- 79/79 capture rows dibuat tanpa harness failure.
- `0` anti-slop error; hanya satu warning heuristic yang dianalisis di atas.
- Semua surface yang testable untuk focus visibility pass; tidak ada `focusVisible=false`.
- `document.documentElement.scrollWidth` sama dengan viewport (`1366` desktop, `390` mobile) pada semua rows.
- Coverage termasuk kasir, stok, opname/count/approval handoff, transfer, piutang, fraud, retur cashier/admin, pengguna, peran, kebijakan, perangkat, persetujuan, audit, akuntansi, backup empty/inventory, pelanggan, bukti pembayaran, cart draft, refund, multi-user isolation, dan login shell.

## 2. Multi-user draft isolation

**Verdict: PASS.** Regression round-6 tidak reproduce.

Repro exact automated: jalankan `npm run test:browser`; bagian `capturing multi-user cart draft isolation regression evidence` mengeksekusi flow ini. Inti manualnya:

1. Login sebagai cashier fixture `qacashierdraftiso` dan buka laci.
2. Scan/tambah `SP-59`, qty `1`, isi `Nominal Tunai` `12000`.
3. Klik `Simpan Penjualan` sementara POST `/api/sales` di-abort oleh Playwright sehingga muncul ambiguous state.
4. Klik `Ganti pengguna`.
5. Unlock/login sebagai user berbeda `qaownerdraftiso` (role owner) di browser/mesin yang sama.
6. Hard reload session owner.
7. Ganti pengguna kembali ke cashier awal.
8. Kunci saat offline lalu unlock lagi sebagai cashier yang sama setelah network kembali.

Hasil terukur pada run:

- Setelah owner unlock: owner **tidak** melihat `rautan kenko besar SP-59`, tidak melihat banner `Draft kasir dipulihkan`, tidak melihat ambiguity cashier, dan `Nominal Tunai` bukan `12000`.
- Setelah hard reload owner: item/banner cashier tetap tidak ter-restore.
- Draft key memang masih ada physically di localStorage, tetapi scoped ke cashier dan tidak dibaca sebagai draft owner. Contoh key run:

```text
kasir-sendiri.cart-draft.v1:usr_dad9b71e-32c6-44ba-84e3-c8dde258333f:dev_edcc5f7d-1120-4e3e-ac36-e31487964518:1:5
```

Decoded payload fixture menunjukkan scope exact `userId` cashier, `deviceId`, `locationId:1`, `cashSessionId:5`, line `itemId:1`, `qtyExact:"1"`, payment cash `"12000"`, dan idempotency key submit.

- Setelah kembali ke cashier pemilik, UI menampilkan kembali `SP-59`, banner recovery, dan nominal `12000`.
- Setelah offline lock/unlock user yang sama, line dan nominal `12000` tetap ada (`offlineLockUnlockCycle: true`).

Ini adalah semantics yang benar: isolasi bukan berarti menghapus durable draft user lama dari mesin, melainkan tidak pernah menganggapnya milik user lain.

## 3. Cart recovery dan submit ambiguous/success

**Verdict: PASS.**

Repro exact automated: `npm run test:browser`, bagian `capturing cart draft recovery regression evidence`. Inti manualnya:

1. Login owner/cashier pada `#/kasir`, buka laci.
2. Tambah `BUKU-38` dan isi nominal bayar `6000`.
3. Intercept POST `/api/sales`, capture idempotency key request, lalu abort request.
4. Verifikasi UI ambiguous.
5. Refresh penuh.
6. Pilih `Lanjutkan draft`, submit ulang tanpa intercept.

Hasil terukur:

- Request POST membawa idempotency key.
- Durable draft sudah menyimpan idempotency key yang sama **sebelum** network request berangkat.
- Raw localStorage envelope tidak mengekspos plaintext `lines`, `paymentAmounts`, atau idempotency key ke inspeksi kasual; payload tersimpan encoded dengan integrity field.
- UI menampilkan exact guidance: `Transaksi mungkin sudah tersimpan di server.`, `Periksa riwayat penjualan sebelum input ulang`, dan `Buka riwayat penjualan`.
- Setelah reload: banner `Draft kasir dipulihkan` dan `1 baris item dipulihkan` muncul; idempotency key yang terestore sama dengan key sebelum reload.
- Setelah submit sukses: `0` key `kasir-sendiri.cart-draft.v1:` tersisa.

## 4. Refund flows

**Verdict: PASS.**

Repro exact automated: `npm run test:browser`, bagian `capturing interactive refund return journey`. Inti manualnya:

1. Buat sale tunai exact `Rp12.000,06` dan sale QRIS exact `Rp24.000,12` pada fixture.
2. Di `#/retur`, cari struk tunai, pilih line `SP-59`, isi alasan, `Simpan Retur`.
3. Ulangi untuk struk QRIS dengan settlement `qris` sehingga menghasilkan klaim pembayaran eksternal.
4. Di `#/admin/retur`, buka chain QRIS, isi `Referensi verifikasi` `mutasi-bank-qa-001` plus alasan, lalu `Verifikasi klaim`.
5. Buka chain retur tunai dan jalankan `Balikkan retur` dengan alasan reversal.

Hasil terukur:

- Cashier cash success menampilkan `Retur tersimpan immutable`, `refund server exact`, `Rp12.000,06`, dan copy immutable/no-edit.
- Cashier external claim success menampilkan `Retur tersimpan immutable` dan `klaim pembayaran eksternal` untuk `Rp24.000,12`.
- Admin chain menampilkan sale asal, retur, journal posting, alokasi refund, klaim pembayaran eksternal `verified`, line qty exact `2.000010`, refund server `Rp24.000,12`, HPP reversal `Rp16.000,08`, referensi `mutasi-bank-qa-001`, dan kanal `qris`/bank `Sinarmas`.
- Klaim yang sudah verified menolak verifikasi baru dengan copy exact `Klaim berstatus verified; verifikasi baru tidak dapat dibuat.`
- Reversal cash whole-document menampilkan `Journal reversal`, `Rp12.000,06`, dan `Tidak ada edit atau hapus riwayat` pada mobile.

## 5. Fraud findings >100 dan disposition workflow

**Verdict: PASS.**

Repro exact automated: `npm run test:browser`, surface `fraud` dengan preparation:

1. Fixture scan fraud dieksekusi sampai coverage `complete`.
2. Seed tambahan menghasilkan total 103 findings.
3. Buka `#/fraud`.
4. Klik `Muat 100 temuan berikutnya`.
5. Buka detail finding, isi `Alasan review` `Browser QA menandai finding sebagai reviewed`, lalu `Simpan disposition`.

Hasil terukur:

- Database fixture berisi 103 findings: 99 `browserqa.page_filler`, 2 `af04.sensitive_change`, 1 `browserqa.oldest_page_finding`, 1 `browserqa.reviewable_finding`.
- UI menampilkan kesehatan scan `healthy`/`complete`.
- Pagination mencapai `browserqa.oldest_page_finding`; copy `Seluruh temuan fraud dalam filter ini sudah terjangkau.` terlihat.
- Detail `Disposition review` terbuka dan feedback `Disposition reviewed tersimpan` serta status `reviewed` terlihat.

## 6. Piutang WhatsApp `wa.me` deeplink

**Verdict: PASS.**

Repro exact automated:

1. Jalankan harness terlebih dahulu: `npm run test:browser`.
2. Jalankan `node tests/browser-qa/r7-supplemental-probe.mjs`.
3. Probe login pada copy fixture, membuka `#/piutang`, memakai row `QA Piutang Sen`, lalu mengintercept target `https://wa.me/**` agar tidak keluar internet.

Hasil exact run ini — row menampilkan kontak:

```text
QA WA Contact
+6281234567890
```

Href exact:

```text
https://wa.me/6281234567890?text=Assalamu'alaikum%20Bapak%2FIbu%20QA%20Piutang%20Sen%2C%0A%0AKami%20ingin%20mengingatkan%20dengan%20hormat%20bahwa%20invoice%20rcv_8a5548a1-8a39-4344-b253-dd132ad039a7%20sebesar%20Rp5.000%2C06%20akan%20jatuh%20tempo%20pada%2023%2F12%2F2026.%0A%0AMohon%20konfirmasi%20atau%20pembayaran%20sebelum%20tanggal%20jatuh%20tempo.%20Terima%20kasih%20atas%20kerja%20samanya.
```

Decoded message:

```text
Assalamu'alaikum Bapak/Ibu QA Piutang Sen,

Kami ingin mengingatkan dengan hormat bahwa invoice rcv_8a5548a1-8a39-4344-b253-dd132ad039a7 sebesar Rp5.000,06 akan jatuh tempo pada 23/12/2026.

Mohon konfirmasi atau pembayaran sebelum tanggal jatuh tempo. Terima kasih atas kerja samanya.
```

Interaksi:

- Klik `WhatsApp` membuka popup pada target `https://wa.me/6281234567890?text=...` yang exact.
- Feedback aplikasi jujur/manual: `WhatsApp manual disiapkan; pengiriman tetap dilakukan staf di aplikasi WhatsApp.`
- `Salin pesan` menulis message yang sama ke clipboard; Windows mengubah LF menjadi CRLF, dan setelah normalisasi line-ending exact sama.
- `Catat WA terkirim` POST `/api/piutang/followups` dengan outcome `contacted` dan note `Pengingat WhatsApp manual terkirim ke QA WA Contact.`; response `201`.
- Desktop document overflow `0px`; mobile document overflow `0px`; tabel mobile berada di region scroll internal (`scrollWidth 720`, `clientWidth 348`, `scrollLeft 372`, `tabIndex 0`) dan tombol aksi masih reachable dalam viewport setelah scroll internal.

## 7. Export CSV UI

**Verdict: PASS.**

Repro exact automated: jalankan probe supplemental seperti di atas. Probe mengklik tombol browser UI `Export CSV`, menunggu event download nyata, menyimpan file, dan memvalidasi bytes.

Hasil 4/4:

| Export | Endpoint | Filename run | Status | Rows | Bytes | Validasi |
| --- | --- | --- | ---: | ---: | ---: | --- |
| Piutang aging | `/api/piutang/open-items/export` | `piutang-aging-2026-12-16.csv` | 200 | 3 | 454 | BOM UTF-8, CRLF, header exact, `QA Piutang Sen`, `500006`, `TOTAL` |
| Neraca saldo | `/api/accounting/trial-balance/export` | `neraca-saldo-2026-12-16.csv` | 200 | 21 | 1198 | BOM UTF-8, CRLF, header exact, `TOTAL` |
| Laba rugi | `/api/accounting/income-statement/export` | `laba-rugi-2026-12-16.csv` | 200 | 9 | 296 | BOM UTF-8, CRLF, header exact, `LABA BERSIH` |
| Kartu stok | `/api/items/1/movements/export` | `kartu-stok-item-1-lokasi-1-2026-12-31.csv` | 200 | 17 | 1322 | BOM UTF-8, CRLF, header exact, `RINGKASAN`, `Saldo akhir` |

Semua response memakai `text/csv; charset=utf-8` dan `content-disposition: attachment; filename="..."` sesuai pola expected.

## 8. Mobile nav budget

**Verdict: PASS.**

Repro exact automated: probe supplemental mengambil semua `href` dari `.module-nav-links a`, mengunjungi satu per satu pada viewport `390×844`, mengukur nav closed, membuka/tutup disclosure untuk transparansi, dan mengukur document overflow.

18 route owner-visible:

```text
#/kasir, #/stok, #/opname, #/transfer, #/piutang, #/fraud,
#/pelanggan, #/retur, #/admin/retur, #/admin/users, #/admin/roles,
#/admin/policies, #/admin/devices, #/approvals, #/audit, #/akuntansi,
#/admin/backup, #/admin/attachments
```

Hasil terukur:

- Closed/initial chrome: `113px` pada 18/18 route; budget `<180px` pass dengan margin `67px`.
- Expanded disclosure: `245px` pada 18/18 route. Ini bukan budget initial chrome; dicatat untuk transparansi.
- Document horizontal overflow: `0px` pada 18/18 route.
- Harness independent juga mengukur max mobile nav `113px` pada seluruh capture rows.

## 9. Console sweep zero-error

**Verdict: PASS scoped pada post-login main-route sweep.**

Repro exact automated: probe supplemental mengunjungi 18 route di atas setelah login dan mengumpulkan console error, page error, request failure, dan HTTP error per route.

Hasil exact:

```text
errors=[]
pageErrors=[]
requestFailures=[]
httpErrors=[]
```

Catatan scope: harness utama memang mencatat console-error browser-native `Failed to load resource` untuk negative-path HTTP 400/401/403/409 yang disengaja. Event tersebut terkait interaksi negative-path yang disengaja, bukan navigasi post-login biasa, dan tidak mencakup 5xx/page-error/request-failed. Jika target zero-error dimaksud literal untuk negative-path fixture juga, target tersebut tidak realistis karena browser selalu menulis resource-load console error untuk response non-2xx; dalam audit ini zero-error dinilai pada sweep user-facing post-login.

## Defect ditemukan

**Tidak ada defect produk baru yang terbukti.** Karena tidak ada defect, tidak ada repro defect yang dapat dituliskan. Satu warning heuristic refund mobile sudah memiliki repro exact di bagian analisis warning dan tidak memenuhi bar defect setelah screenshot aktual diperiksa.

## Kesimpulan

Round-7 PASS pada HEAD final untuk scope yang diminta: smoke surfaces penuh, isolasi draft multi-user, cart recovery, refund end-to-end, fraud pagination/disposition, piutang `wa.me`, export CSV UI, mobile nav budget, dan console sweep post-login zero-error. Tidak ada implementation surface yang diubah dan tidak ada bug implementation baru yang perlu diteruskan ke lane produk.
