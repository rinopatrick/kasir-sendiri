# Browser QA round-8 audit — KasirSendiri — 2026-12-17

## Ringkasan eksekutif

**Verdict akhir: PASS untuk regression sweep round-8, dengan satu gap operator-copy backup lama yang reconfirmed dan tetap terdokumentasi.** Tidak ada regression produk baru yang terbukti pada HEAD audit `748586d6c42868c5ba478ea02358ccbc11a1ce26` setelah semua merge docs/tests/ops sejak round-7.

Audit ini read-only terhadap implementation surface. Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`; tidak ada fix produk, push, merge, atau PR. Satu-satunya file test yang ditambahkan lane ini adalah probe supplemental round-8; deliverable ini adalah report review.

| # | Area audit | Verdict | Evidence utama |
| ---: | --- | --- | --- |
| 1 | Semua smoke surfaces desktop/mobile | **PASS** | `npm run test:browser` exit `0`; 79 capture rows; `pass: true`; `0` failures; `0` anti-slop errors; `0` focus failures; tidak ada document horizontal overflow |
| 2 | Regression pasca-r7 | **PASS** | Diff sejak r7 tidak menyentuh `src/`, `scripts/`, `package.json`, `package-lock.json`, atau harness browser; tidak ada hash route baru; sweep utama tetap hijau |
| 3 | Probe baseline r7 | **PASS** | Semua probe `wa.me`, clipboard, follow-up WA, mobile piutang, 4 CSV, 18 mobile routes, dan console sweep tetap pass pada HEAD r8 |
| 4 | Surface piutang baru didokumentasikan | **PASS** | Detail open-item invoice, read-only/no-payment-posting copy, draft follow-up recovery, promise-to-pay submit, dan snooze inklusif semua terbukti di browser |
| 5 | Surface fraud manual scan | **PASS** | Klik UI `Jalankan scan manual` menghasilkan POST `201` dan pesan `coverage complete, 5 finding baru, 2 duplicate terdedup.` |
| 6 | Shift close + drawer variance decision | **PASS** | Owner menutup sesi cashier lain dari fixture, close evidence exact muncul, decision `accept_over` POST `201`, journal terbentuk, row exception hilang |
| 7 | Backup inventory/copy/verification UI | **PASS scoped** | Copy plaintext protected-v2 disabled dengan alasan jujur; `Verifikasi snapshot` POST `200` dan pesan lulus/evidence append-only muncul |
| 8 | Backup drill tanpa owner recovery key | **FAIL-CLOSED sesuai boundary; known UI copy gap** | API menolak exact `owner recovery private key dependency is required for protected restore drill`; UI hanya menampilkan `Input belum valid...`. Ini reconfirm gap lama, bukan regression baru |
| 9 | Mobile nav budget | **PASS** | 18/18 route owner-visible: closed chrome `128px` dari budget `<180px`; expanded disclosure `260px`; document overflow `0px` di semua route. Delta +15px dari r7 dijelaskan oleh wrap device-id random, bukan implementation diff |
| 10 | Console sweep zero-error | **PASS scoped** | Sweep post-login 18 route: `0` console error, `0` page error, `0` request failure, `0` HTTP error |
| 11 | Warning tunggal refund mobile | **PASS setelah analisis** | Satu warning heuristic `possible-text-overlap`; screenshot aktual menunjukkan amount dan journal id terbaca, wrap normal, tidak ada overlap visual |

## Metadata audit

- Lane: `audit-browser-qa-r8`; branch kerja `x/audit-browser-qa-r8`.
- HEAD audit: `748586d6c42868c5ba478ea02358ccbc11a1ce26` (`merge: x/migration-dryrun-r3 — EM-9 blocker CLOSED, runbook CONDITIONAL GO`).
- Tanggal run: 2026-12-17.
- Scope: read-only audit produk; implementation bugs/gaps didokumentasikan, bukan di-fix.
- Browser: Chrome/Edge lokal Windows via `playwright-core` dan `tests/browser-qa/browser-discovery.ts`.
- Node/npm: Node `v26.12.1`, npm `11.12.0`.
- Viewport: desktop `1366×900`, mobile `390×844`.
- Harness utama: `npm run test:browser` (`tests/browser-qa/run.ts`, unmodified).
- Probe supplemental committed untuk audit ini: `tests/browser-qa/r8-supplemental-probe.mjs`.
- Report machine-generated run ini: `artifacts/browser-qa/latest/report.json` dan `report.md` (artifact runtime, diregenerasi oleh harness; `artifacts/` memang ignored oleh git).
- Evidence supplemental run ini: `artifacts/qa/r8-2026-12/probe-evidence/probe-results.json` plus screenshot/download runtime.

## Cara reproduce end-to-end

Dari root worktree pada HEAD audit:

```bash
npm ci --no-audit --no-fund
npm run test:browser
node tests/browser-qa/r8-supplemental-probe.mjs
npm run verify
```

Hasil run audit:

| Command | Exit | Hasil |
| --- | ---: | --- |
| `npm ci --no-audit --no-fund` | `0` | `added 27 packages in 5s` |
| `npm run test:browser` | `0` | PASS; 79 capture rows; `0` failures; `0` documented known issues |
| `node tests/browser-qa/r8-supplemental-probe.mjs` | `0` | PASS; 63/63 assertion pass |
| `npm run verify` | `0` | typecheck + exact-money static gate + `1885/1885` tests pass; duration test sekitar `58.5s` |

Boundary fixture supplemental: probe memakai `VACUUM INTO` copy dari fixture harness, lalu hanya pada copy itu (1) menimpa hash device-secret device `QA browser backoffice` agar login browser bisa direproduksi, (2) menambah contact person `QA WA Contact` untuk customer fixture `QA Piutang Sen`, dan (3) menyalin/mengarahkan ulang artifact backup disposable ke runtime probe agar verifikasi backup tidak menyentuh atau mengubah catalog harness. Ini mutasi SQLite/file disposable, bukan source/production data. Interaksi `wa.me` di-intercept loopback/browser route agar tidak membuka internet, tetapi URL popup yang diminta browser diverifikasi exact.

## Inventory perubahan sejak round-7

Baseline r7 adalah `91336ed263989056d485e85c03b55eb8452ab389`. Inventory diff `91336ed...748586d` menunjukkan:

| Area | Jumlah file berubah | Catatan |
| --- | ---: | --- |
| `ops/` | 327 | runbook/dry-run/migration operational evidence |
| `docs/` | 37 | review, operator docs, consistency, accessibility, capacity/perf |
| `tests/` | 13 | edge/adversarial/operational coverage; tidak ada perubahan harness browser selain penambahan probe r7 yang memang bagian baseline |
| `lane-prompts/` | 10 | prompt lane lanjutan |
| `src/`, `scripts/`, `package.json`, `package-lock.json` | 0 | implementation surface frozen dan tidak berubah |
| `tests/browser-qa/run.ts` / smoke plan / browser discovery | 0 | harness browser tidak berubah sejak r7 |

Tidak ada hash route baru di dokumentasi pasca-r7. Route inventory tetap 18 route owner-visible yang sama. Karena itu probe tambahan round-8 diarahkan ke **interaction surface baru yang didokumentasikan pada route existing**, bukan route baru:

- `docs/ops/fraud-operations-runbook.md`: `Jalankan scan manual` pada `#/fraud`.
- `docs/ops/piutang-operations-runbook.md`: detail open-item invoice, follow-up/promise-to-pay, draft recovery, snooze, dan gap payment-posting UI pada `#/piutang`.
- `docs/ops/shift-operations-runbook.md`: close drawer dan owner decision pada `Pengecualian selisih kas`.
- `docs/ops/backup-operations-runbook.md`, `docs/panduan-operator/panduan-owner.md`, dan `docs/ops/shift-operations-runbook.md`: backup verification/copy/drill honesty pada `#/admin/backup`.

Surface lain pada runbook baru—misalnya fraud pagination/disposition, export CSV, mobile navigation, accessibility behavior, approvals, incident navigation—sudah dicakup harness utama atau baseline probe r7, sehingga tidak diduplikasi kecuali bila interaksinya belum pernah benar-benar diklik browser.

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
| Max mobile nav height | 128px |
| Desktop document overflow | 0px pada semua row |
| Mobile document overflow | 0px pada semua row |
| Network/runtime events | 16 expected negative-path events |
| Fatal 5xx/page-error/request-failed | 0 |

Harness mencakup 42 deterministic smoke states yang di-expand desktop/mobile, kemudian interactive customer/cart/refund/multi-user/auth captures hingga total 79 rows. Matrix lengkap ada di `artifacts/browser-qa/latest/report.md`.

Accessibility evidence yang tercatat harness meliputi skip-link first stop/activation, scan/payment announcements, contrast controls (`3.812`, `4.841`, `4.841`), route focus ke `main`, piutang scroll regions dan arrow-key movement, drawer open/close focus, relock focus, serta detail multi-user draft isolation.

## Analisis semua warning dan event harness

### Warning anti-slop tunggal

Warning exact pada run ini:

```text
refund-cashier-external-claim-success/mobile possible-text-overlap:
"Rp24.000,12" overlaps "jrn_22230f76-d309-44e0-849e-6a8ea0aef584"
```

Repro warning:

1. Jalankan `npm run test:browser`.
2. Buka `artifacts/browser-qa/latest/report.md`, bagian anti-slop warnings.
3. Buka screenshot `artifacts/browser-qa/latest/screenshots/refund-cashier-external-claim-success-mobile.png`.

Analisis visual round-8: success panel menampilkan `Rp24.000,12; journal jrn_...` sebagai satu paragraf inline yang wrap ke baris berikutnya. Tidak ada glyph yang saling menimpa; nominal, prefix journal, dan continuation id tetap terbaca. Sama seperti r7, ini false positive heuristic overlap pada inline text yang membungkus, bukan defect user-facing. **Tidak ada tindakan implementation yang diambil.**

### 16 network/runtime events

Semua event adalah negative-path fixture yang disengaja atau noise browser-native atas response HTTP negative-path tersebut:

| Event | Count | Interpretasi |
| --- | ---: | --- |
| HTTP 403 + pasangan console `Failed to load resource` | 2 response + 2 console | approval/four-eyes/hold memang menolak aksi actor tanpa authority |
| HTTP 401 `/api/auth/me` + pasangan console | 4 response + 4 console | probe dimulai sebelum login/session authenticated |
| HTTP 409 opname/posting conflict + pasangan console | 1 response + 1 console | conflict memang diskenariokan |
| HTTP 400 approvals validation + pasangan console | 1 response + 1 console | validation negative path memang diskenariokan |

Tidak ada HTTP `>=500`, page error, atau request failure. Console-error pada daftar ini adalah pasangan browser-native `Failed to load resource` untuk status HTTP negative-path dan tidak muncul pada navigasi post-login biasa.

## Probe supplemental round-8

**Verdict keseluruhan probe: PASS, 63/63 assertion.**

Evidence exact ada di `artifacts/qa/r8-2026-12/probe-evidence/probe-results.json`. Screenshot ada di `artifacts/qa/r8-2026-12/probe-evidence/screenshots/`; CSV download ada di `artifacts/qa/r8-2026-12/probe-evidence/downloads/`.

### 1. Baseline r7 yang tetap hijau

Probe round-8 mempertahankan seluruh assertion penting probe r7:

- login owner pada copied fixture memakai device-secret copy-only;
- kolom kontak WhatsApp piutang terlihat;
- href `wa.me` exact dinormalisasi ke `6281234567890`;
- message exact berisi invoice `rcv_59e22428-7e4e-4bb4-8f9d-76f8f5624d9a`, nominal `Rp5.000,06`, dan due date `24/12/2026`;
- click target popup exact;
- feedback manual-send jujur;
- clipboard exact setelah normalisasi CRLF Windows;
- `Catat WA terkirim` POST `/api/piutang/followups` status `201` dengan outcome `contacted`;
- desktop/mobile piutang document overflow `0`;
- tabel mobile tetap di internal scroll region (`scrollWidth 718`, `clientWidth 348`, `scrollLeft 370`, `tabIndex 0`);
- 4/4 CSV valid UTF-8 BOM + CRLF;
- 18/18 mobile route dalam budget dan console sweep post-login kosong.

### 2. Piutang — open-item detail dan read-only payment gap

Probe mengklik nomor dokumen `AR-1/JL/UTM/1226` di **Open items piutang**. Panel detail menampilkan:

- invoice id `rcv_59e22428-7e4e-4bb4-8f9d-76f8f5624d9a`;
- customer `QA Piutang Sen`;
- source `Penjualan` + sale ref;
- tanggal dokumen `17/12/2026`, due date `24/12/2026`, sumber due date `customer`;
- nominal asli/outstanding/sisa `Rp5.000,06`;
- journal id dan actor/device;
- `Belum ada pembayaran yang terealokasi`.

Panel juga mempertahankan copy `read-only` dan tidak menawarkan `Catat pembayaran`/`Mark as paid`, sesuai gap payment-posting UI yang didokumentasikan runbook. Ini bukan defect baru; memang boundary HEAD yang didokumentasikan.

### 3. Piutang — draft recovery, promise-to-pay, snooze

Interaksi browser nyata:

1. Pilih invoice pada form follow-up.
2. Pilih outcome `promise_to_pay` / label `Janji bayar`.
3. Isi tanggal `2026-12-24` dan catatan probe.
4. Hard reload sebelum submit.
5. Banner `Draft piutang dipulihkan` muncul.
6. Nilai draft kembali exact pada satu storage key scoped `user/device/location`:
   `kasir-sendiri.piutang-followup-draft.v1:usr_e16d8cc1-ec55-4c1f-8786-315bcb953be8:dev_53eb1423-429a-4978-8518-0199774c8e0d:1`.
7. `Lanjutkan draft`, lalu submit.

Submit menghasilkan POST `/api/piutang/followups` status `201` dengan request exact:

```json
{"invoiceId":"rcv_59e22428-7e4e-4bb4-8f9d-76f8f5624d9a","locationId":1,"outcome":"promise_to_pay","promiseDate":"2026-12-24","note":"Browser QA r8: janji bayar setelah kontak WhatsApp manual."}
```

Snooze invoice dengan `snoozedUntil=2026-12-17` menghasilkan POST `/api/piutang/reminders/snoozes` status `201`. Setelah reload digest, region digest hilang/invoice tidak lagi tampil, membuktikan semantic inklusif tanggal bisnis yang didokumentasikan runbook.

### 4. Export CSV UI

| Export | Filename run | Status | Rows | Bytes | Validasi |
| --- | --- | ---: | ---: | ---: | --- |
| Piutang aging | `piutang-aging-2026-12-17.csv` | 200 | 3 | 454 | BOM UTF-8, CRLF, header exact, `QA Piutang Sen`, `500006`, `TOTAL` |
| Neraca saldo | `neraca-saldo-2026-12-17.csv` | 200 | 21 | 1198 | BOM UTF-8, CRLF, header exact, `TOTAL` |
| Laba rugi | `laba-rugi-2026-12-17.csv` | 200 | 9 | 296 | BOM UTF-8, CRLF, header exact, `LABA BERSIH` |
| Kartu stok | `kartu-stok-item-1-lokasi-1-2026-12-31.csv` | 200 | 17 | 1322 | BOM UTF-8, CRLF, header exact, `RINGKASAN`, `Saldo akhir` |

Semua response memakai `text/csv; charset=utf-8` dan `content-disposition: attachment; filename="..."` sesuai pola expected.

### 5. Fraud — manual scan dari UI

Probe mengklik tombol **`Jalankan scan manual`** pada `#/fraud`, bukan hanya memakai fixture API. Hasil exact:

- POST `/api/fraud/scans` status `201`;
- visible outcome: `Scan manual selesai: coverage complete, 5 finding baru, 2 duplicate terdedup.`

Ini memvalidasi surface runbook fraud yang sebelumnya hanya disiapkan lewat direct API fixture. Pagination `Muat 100 temuan berikutnya` dan disposition tetap dicakup harness utama seperti pada r7.

### 6. Shift close dan owner drawer variance decision

Fixture harness memang sengaja berakhir dengan satu open drawer milik cashier draft-isolation. Karena itu probe round-8 memakai alur owner `close_other` yang jujur untuk state fixture tersebut; harness utama sendiri sudah mencakup open-form drawer secara interaktif.

Interaksi:

1. Pada `#/kasir`, owner melihat sesi `#5` yang masih terbuka.
2. Isi **Hitung fisik** `100001`.
3. Tekan **Tutup Laci**.
4. POST `/api/drawer/close` status `201`.
5. Close report visible exact:

```text
Laci #5 tutup: seharusnya legacy-only Rp100.000, hitung fisik legacy-only Rp100.001, selisih legacy-only Rp1.
```

Label `legacy-only` adalah honest evidence untuk drawer lama pada fixture pre-migration/legacy, bukan regression visual atau pembulatan baru. Row accounting kemudian menampilkan nilai terformat exact:

```text
5  1  Rp100.000,00  Rp100.001,00  Rp1,00  ...  Putuskan
```

Owner menekan **Putuskan**, memilih `accept_over`, mengisi alasan, dan submit. POST `/api/accounting/drawer-exceptions/decision` status `201`; visible notice:

```text
Keputusan tersimpan (dvd_a2cdde7e-f7ff-46b1-b869-15d791b336b3); jurnal jrn_6e4843f9-7968-456c-9ceb-203d22beed82.
```

Setelah reload queue, row sesi `#5` tidak lagi ada (`remainingTargetRows=0`).

### 7. Backup — copy honesty, snapshot verification, drill boundary

Pada `#/admin/backup`:

- Satu backup protected-v2 inventory terlihat.
- Tombol **Buat salinan lokal** disabled.
- Penjelasan visible: `Salinan plaintext lokal tidak tersedia untuk backup protected v2. Paket backup sudah terenkripsi dan bertanda tangan; penyalinan protected ke media lain belum diaktifkan.`

Ini sesuai posture plaintext-copy retirement dan tidak menawarkan aksi yang mustahil.

Klik **Verifikasi snapshot** menghasilkan:

- POST verify status `200`;
- visible outcome `Verifikasi snapshot lulus. Evidence append-only sudah dicatat.`

Klik **Uji restore file non-produksi** pada fixture browser menghasilkan:

- HTTP `400`;
- response API exact:

```json
{"error":"owner recovery private key dependency is required for protected restore drill","code":"validation"}
```

- visible UI:

```text
Input belum valid. Periksa isian, lalu coba lagi.
```

Interpretasi:

1. **Fail-closed backend benar.** Harness browser membuat recovery key pair acak untuk fixture tetapi tidak menulis private key owner ke disk; memang tidak ada private key yang sah untuk decrypting drill. Menolak drill adalah boundary custody yang benar.
2. **Ini bukan regression baru sejak r7.** Tidak ada implementation diff sejak r7.
3. **Gap operator-copy lama reconfirmed.** `docs/reviews/legacy-restore-ui-validation-2026-12.md` sudah mendokumentasikan bahwa UI backup tidak menampilkan reason exact kegagalan drill. Round-8 membuktikan gap itu masih ada: API exact menyebut owner recovery private key, tetapi error tetap berkode generic `validation` dan operator hanya melihat validation copy generic. Ini dicatat sebagai known implementation/operator-copy gap, bukan defect baru round-8.
4. Round-8 **tidak mengklaim positive restore drill pass** dari fixture browser utama. Positive decrypting drill memerlukan owner recovery key mounted pada attended drill console sebagaimana runbook/CLI. Menjadikan fixture browser mampu positive drill adalah improvement test fixture tersendiri: simpan throwaway private key hanya di disposable runtime atau stage fixture khusus seperti validation lane legacy.

## Mobile nav budget dan analisis delta r7→r8

**Verdict: PASS.**

18 route owner-visible:

```text
#/kasir, #/stok, #/opname, #/transfer, #/piutang, #/fraud,
#/pelanggan, #/retur, #/admin/retur, #/admin/users, #/admin/roles,
#/admin/policies, #/admin/devices, #/approvals, #/audit, #/akuntansi,
#/admin/backup, #/admin/attachments
```

Hasil terukur probe round-8:

- Closed/initial chrome: `128px` pada 18/18 route; budget `<180px` pass dengan margin `52px`.
- Expanded disclosure: `260px` pada 18/18 route. Ini bukan budget initial chrome; dicatat untuk transparansi.
- Document horizontal overflow: `0px` pada 18/18 route.
- Harness independent mengukur max mobile nav `128px` pada capture rows.

Delta transparan dari r7: r7 mengukur `113px` closed dan `245px` expanded, sedangkan r8 mengukur `128px`/`260px`. Tidak ada diff `src/` atau browser harness sejak r7, jadi ini bukan regression implementation. Analisis menunjukkan penyebabnya content-dependent wrapping pada device id fixture random:

- pada mobile, `.user-menu-context` memakai `flex-basis: 100%`; text `backoffice · perangkat dev_<uuid> · utama` wrap atau tidak wrap berdasarkan lebar glyph UUID;
- lebar available viewport kurang lebih `374px` (`390 - 16` padding);
- device id pada r7 (`dev_edcc5f7d-1120-4e3e-ac36-e31487964518`) terukur `373.46875px` pada font/context yang sama, sehingga pas satu baris;
- device id pada r8 (`dev_53eb1423-429a-4978-8518-0199774c8e0d`) terukur `378px`, sehingga wrap menjadi dua baris;
- satu baris tambahan menjelaskan delta exact `+15px` pada closed maupun expanded height.

Ini juga konsisten dengan round-6 yang sudah pernah mencatat harness max mobile nav `128px` walaupun probe pada device id lain berada di `113px`. Kesimpulan: variasi fixture/text metric, bukan regression layout. Budget compact initial tetap pass. Jika produk ingin invariant yang lebih kuat, lane UI terpisah dapat mempertimbangkan truncation/stabilisasi device id; itu di luar scope audit read-only ini.

## Console sweep zero-error

**Verdict: PASS scoped pada post-login main-route sweep.**

Probe supplemental mengunjungi 18 route setelah login dan mengumpulkan console error, page error, request failure, dan HTTP error per route.

Hasil exact:

```text
errors=[]
pageErrors=[]
requestFailures=[]
httpErrors=[]
```

Catatan scope sama seperti r7: harness utama memang mencatat console-error browser-native `Failed to load resource` untuk negative-path HTTP 400/401/403/409 yang disengaja. Event tersebut bukan navigasi post-login biasa dan tidak mencakup 5xx/page-error/request-failed.

## Defect/gap implementation

### Defect baru round-8

**Tidak ada defect produk baru yang terbukti.**

### Known gap reconfirmed — backup drill UI tidak menampilkan reason exact

Ini bukan regression baru, tetapi tetap implementation/operator-copy gap yang harus terlihat oleh lane produk/docs berikutnya.

Repro round-8 pada fixture browser:

1. Jalankan harness utama lalu probe round-8 hingga `#/admin/backup`.
2. Pastikan backup protected-v2 ada tetapi owner recovery private key tidak tersedia pada server process.
3. Klik `Uji restore file non-produksi`.

Actual:

- HTTP `400` dengan exact backend reason `owner recovery private key dependency is required for protected restore drill`;
- UI hanya menampilkan `Input belum valid. Periksa isian, lalu coba lagi.`

Expected operator-facing minimal:

- backend mengembalikan error code spesifik dan UI menyebut bahwa owner recovery private key belum tersedia/terpasang sehingga drill sengaja fail-closed, atau tombol dinonaktifkan di depan dengan penjelasan yang sama bila dependency memang tidak terkonfigurasi.

Referensi gap lama: `docs/reviews/legacy-restore-ui-validation-2026-12.md` bagian negative browser probe/operator communication. Tidak ada fix yang dilakukan di lane ini karena freeze implementation.

## Kesimpulan

Round-8 **PASS dalam scope regression sweep** pada HEAD `748586d6c42868c5ba478ea02358ccbc11a1ce26`: tidak ada regression dari merge docs/tests/ops sejak r7, harness utama tetap hijau, baseline probe r7 tetap hijau, dan probe baru membuktikan surface operator yang baru didokumentasikan untuk piutang, fraud, shift close/variance decision, serta backup verification/copy honesty. Satu gap backup lama—UI drill tidak menampilkan reason exact—terkonfirmasi masih ada dan didokumentasikan tanpa mengubah implementation surface frozen.
