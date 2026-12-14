# Browser QA round-3 audit — KasirSendiri — 2026-12-13

## Ringkasan eksekutif

**Verdict akhir: HOLD. Signoff browser-quality lama tetap tidak berlaku untuk HEAD `cbe3d655bdf4898d3695c8ce068722e5b89adec5`; re-signoff belum dapat diberikan.**

Alasan HOLD sama dan masih reproducible: pembuatan backup manual dari browser gagal deterministic pada dua run harness unmodified. Server memang fail-closed karena protected backup signing key custody belum tersedia, tetapi UI tetap menawarkan aksi `Buat backup manual` lalu hanya menampilkan copy generik `Input belum valid. Periksa isian, lalu coba lagi.` Operator tidak diberi tahu bahwa endpoint sengaja fail-closed karena signing-key dependency production belum dikonfigurasi. Kegagalan ini juga masih menghentikan harness sebelum `backup-inventory`, refund journey interaktif, dan auth login shell final tercapture.

Di luar blocker backup, hasil round-3 lebih kuat daripada audit sebelumnya:

- POS exact-money/nonzero-sen **PASS scoped**: qty scale-6, subtotal nonzero sen, kembalian nonzero sen, refund exact sen, dan exposure customer semuanya terlihat benar di browser.
- Pagination `/api/piutang/open-items` **PASS API scoped**: cursor keyset tidak menduplikasi row, malformed cursor/limit ditolak 400, dan limit di atas 500 di-cap. Namun tidak ada browser surface khusus yang mengekspos pagination open-items ini kepada operator.
- Fraud batch read surface **PASS functional scoped**: findings terisi, detail batch-loaded, scan manual memberi outcome eksplisit, dan focus dipindahkan ke detail. Tetapi ada dua concern UX/skala: kolom aksi tersembunyi di balik horizontal scroll pada layout awal, dan API/UI hard-cap 100 findings tanpa indikator/pagination.
- Inventory/transfer **PASS scoped**: drilldown kartu stok bekerja dan transfer exact scale-6 berhasil dirender; input over-precision ditolak lokal dengan pesan jelas.
- Accounting/admin/auth error states **PASS dengan catatan**: error password admin spesifik, login salah anti-enumeration, tetapi error filter tanggal journal accounting masih generik.
- Scanner anti-slop harness pada 67 capture/run tetap bersih: 0 error, 0 warning, 0 contrast finding, 0 horizontal document overflow, 0 focus-check failure. Ini tidak menutup finding discoverability horizontal-scroll internal yang terlihat pada review screenshot manual.

## Metadata audit

- Lane/branch: `audit/browser-qa-r3`
- HEAD audit: `cbe3d655bdf4898d3695c8ce068722e5b89adec5` (`merge: adversarial review round 12`)
- Scope: audit-only/read-only terhadap production code. Tidak ada perubahan implementation, push, merge, atau PR.
- Browser: Chrome lokal melalui `playwright-core` harness repo.
- Viewport: desktop 1366×900 dan mobile 390×844.
- Screen reader/manual AT tidak diklaim. Evidence a11y adalah scanner DOM, keyboard-focus probe otomatis, keyboard interaction probe, layout measurements, screenshot review, dan inspect copy/semantics.
- Dependency setup: `npm ci`, log `artifacts/qa/r3-2026-12/npm-ci.log`.
- Repo verification:
  - `npm run verify` pertama: 1587/1590 pass, 3 failure pada test multi-process/timing (`exact-money-em5-rehearsal`, `exact-money-operator-entrypoint`, `receivables-concurrency`); log `artifacts/qa/r3-2026-12/npm-verify.log`.
  - Targeted rerun untuk file yang gagal: pass; log `artifacts/qa/r3-2026-12/exact-money-operator-test-rerun.log` dan `artifacts/qa/r3-2026-12/concurrency-tests-rerun.log`.
  - `npm run verify` penuh kedua: **pass 1590/1590**; log `artifacts/qa/r3-2026-12/npm-verify-rerun.log`.
  - Interpretasi: baseline verification akhirnya hijau; failure awal tampak sensitif load/timing pada Windows/parallel run dan dicatat sebagai operational noise, bukan product regression browser.

## Evidence artifacts utama

Artifacts round-3 yang dipertahankan:

- `artifacts/qa/r3-2026-12/run-matrix-pass1/` — matrix run unmodified pertama; `report.json`, `report.md`, `fatal-error.txt`, API/client logs, screenshots.
- `artifacts/qa/r3-2026-12/run-matrix-pass2/` — matrix run unmodified kedua dengan hasil deterministic sama.
- `artifacts/qa/r3-2026-12/browser-run1.log` dan `browser-run2.log` — runner log kedua pass.
- `artifacts/qa/r3-2026-12/exact-backup-probe.ts` — probe exact-money/refund/customer/backup yang disimpan untuk reproducibility.
- `artifacts/qa/r3-2026-12/exact-backup-probe.log` — log probe tersebut.
- `artifacts/qa/r3-2026-12/exact-backup-evidence/` — `probe-results.json` plus screenshots POS exact money, refund exact sen, customer exposure, backup error.
- `artifacts/qa/r3-2026-12/surface-probe.ts` — probe tambahan read-only untuk auth, keyboard POS, piutang pagination, fraud detail/scan, stock drilldown, transfer exact, admin validation, accounting validation.
- `artifacts/qa/r3-2026-12/surface-probe.log` — log probe surface.
- `artifacts/qa/r3-2026-12/surface-evidence/` — `surface-probe-results.json` plus 30 screenshots desktop/mobile.
- `artifacts/qa/r3-2026-12/npm-verify.log` dan `npm-verify-rerun.log` — verification baseline awal/akhir.

Probe tambahan tidak mengubah production source/test harness. Keduanya memakai client bundle hasil harness. Boundary fixturenya berbeda dan harus dibaca saat menafsirkan evidence:

- `exact-backup-probe.ts` membuat database/owner baru melalui UI pertama, lalu memakai API/UI untuk sale, refund, customer credit, dan backup.
- `surface-probe.ts` menyalin `fixture-pass1/fixture.db`, mengubah hash device-secret hanya pada copy runtime agar browser probe dapat login sebagai fixture owner, lalu menyeed dua row receivable sintetis dan satu purchase stock langsung di copy database. Seed direct-DB ini cukup untuk menguji kontrak keyset/query/render, tetapi bukan bukti bahwa row tersebut berasal dari sale API end-to-end; bukti sale-generated piutang tetap datang dari fixture harness/probe exact-money.

## Hasil harness unmodified

`npm run test:browser` dijalankan dua kali tanpa modifikasi. Keduanya gagal pada titik yang sama:

```text
waiting for getByText('Buat salinan lokal').visible().first()
network-error: [setup-and-smoke] HTTP 400 /api/backups
```

API stderr kedua run identik:

```text
Protected backup control plane tidak tersedia; endpoint backup tetap fail-closed: production backup key custody OS-protected signing key metadata is absent; provision the production signing key first
```

Ringkasan kuantitatif dari `report.json`:

| Metric | Pass1 | Pass2 |
| --- | ---: | ---: |
| Report pass | false | false |
| Surface/viewport tercapture sebelum fatal | 67 | 67 |
| Fatal failures | 1 | 1 |
| Anti-slop errors pada capture yang ada | 0 | 0 |
| Anti-slop warnings pada capture yang ada | 0 | 0 |
| Low-contrast findings | 0 | 0 |
| Horizontal document overflow findings | 0 | 0 |
| Focus-check failures | 0 | 0 |
| Focus checks pass / not-testable | 22 / 45 | 22 / 45 |
| Mobile nav height | 134px | 149px |
| Mobile document scrollWidth di atas 390px | none | none |
| Network/runtime events | 14 | 14 |

Network events yang tercatat adalah campuran expected-negative fixture flows dan fatal backup: 403 customer hold approval handshake, 401 `/api/auth/me` saat approver baru login, 409 opname post, 400 approvals, lalu 400 `/api/backups`. Events selain backup sesuai skenario negative-path harness dan tidak diklasifikasikan sebagai regression.

Coverage yang berhasil dibuktikan pada kedua run mencakup desktop+mobile untuk: customer master/type/tier/contact/policy/hold/evaluation journey, kasir, stok, opname empty/count/approval-handoff, transfer, piutang, fraud, retur kasir/admin empty, pengguna, peran, kebijakan, perangkat, persetujuan, audit, akuntansi, backup empty, pelanggan, dan bukti.

Coverage yang tetap **tidak** lengkap karena fatal backup:

- `backup-inventory` desktop+mobile.
- Interactive refund return journey (`refund-cashier-cash-success`, `refund-cashier-external-claim-success`, `refund-admin-claim-verified-chain`, `refund-admin-reversal-chain`).
- `auth-login-shell` final capture.

Gap refund dan auth shell sebagian diisi oleh supplemental probe, tetapi matrix resmi tetap tidak end-to-end.

## Temuan berprioritas

### BQ-R3-01 — Blocker: backup manual masih gagal deterministic dan UI menyembunyikan root cause fail-closed

**Severity:** blocker/release gate.

**Evidence:**

- `artifacts/qa/r3-2026-12/run-matrix-pass1/fatal-error.txt`
- `artifacts/qa/r3-2026-12/run-matrix-pass2/fatal-error.txt`
- `artifacts/qa/r3-2026-12/run-matrix-pass1/api.stderr.log`
- `artifacts/qa/r3-2026-12/run-matrix-pass2/api.stderr.log`
- `artifacts/qa/r3-2026-12/exact-backup-evidence/probe-results.json`
- `artifacts/qa/r3-2026-12/exact-backup-evidence/screenshots/backup-manual-create-result-desktop.png`
- `artifacts/qa/r3-2026-12/exact-backup-evidence/screenshots/backup-manual-create-result-mobile.png`

Probe langsung mencatat response:

```json
{
  "status": 400,
  "payload": {
    "error": "protected backup signing key dependency is not configured; plaintext backup fallback is retired",
    "code": "validation"
  }
}
```

UI yang terlihat operator:

```text
Input belum valid. Periksa isian, lalu coba lagi.
```

**Repro browser:**

1. Jalankan fixture/app pada HEAD.
2. Login sebagai owner.
3. Buka `#/admin/backup`.
4. Klik `Buat backup manual`.
5. Tidak ada backup baru; banner generik muncul. API mengembalikan 400 di atas.

**Repro harness:**

```bash
npm run test:browser
```

Harness berhenti menunggu `Buat salinan lokal` karena backup tidak pernah dibuat.

**Dampak:**

- Operasi backup manual tidak tersedia end-to-end.
- Inventory/copy/verify/drill lanjutan tidak dapat diaudit dari matrix.
- Copy screen masih berorientasi pada backup manual plaintext/lokal, sedangkan backend menyatakan plaintext fallback retired dan endpoint fail-closed. Bahkan jika fail-closed adalah product posture yang benar, surface harus menyatakan kondisi itu di muka/disable aksi dengan penjelasan, bukan menyamaratakan sebagai input invalid.

### BQ-R3-02 — Medium: aksi detail fraud berada di luar viewport awal karena tabel bergantung pada horizontal scroll tersembunyi

**Severity:** medium usability/accessibility discoverability.

**Evidence:**

- Initial captures: `artifacts/qa/r3-2026-12/run-matrix-pass1/screenshots/fraud-desktop.png`, `fraud-mobile.png`.
- Post-scroll/detail captures: `artifacts/qa/r3-2026-12/surface-evidence/screenshots/fraud-detail-selected-desktop.png`, `fraud-detail-selected-mobile.png`.

Pada desktop 1366, panel list fraud berdampingan dengan detail aside sehingga tabel hanya mendapat sekitar separuh lebar. Kolom awal yang terlihat adalah ID/severity/rule/observation; kolom `Aksi` dan tombol `Detail` berada di luar viewport awal. Setelah Playwright memilih row, screenshot menunjukkan tabel telah horizontal-scroll: tombol `Detail` terlihat, tetapi kolom ID/severity awal hilang. Pada mobile pola yang sama lebih berat.

Mitigasi yang sudah ada: container tabel adalah `role="region"` dengan `tabIndex=0`, jadi keyboard user dapat fokus ke scroll region dan browser auto-scroll saat tombol detail menerima focus. Probe juga membuktikan detail dapat dibuka dan focus management bekerja. Karena itu ini bukan total keyboard trap/failure. Masalahnya adalah discoverability untuk pointer/screen-reader user: tidak ada copy “geser untuk aksi”, sticky action column, atau indikator visual bahwa kolom penting berada di luar frame.

**Repro:**

1. Buat/scan minimal satu fraud finding.
2. Buka `#/fraud` di desktop 1366.
3. Perhatikan tabel awal: tidak terlihat tombol aksi detail.
4. Scroll horizontal manual ke kanan; tombol `Detail` baru terlihat.

**Rekomendasi arah perbaikan:** jadikan kolom aksi sticky/right, beri affordance horizontal-scroll yang jelas, atau ubah layout list/detail agar aksi utama tetap visible pada 1366 dan mobile.

### BQ-R3-03 — Medium: fraud findings dibatasi 100 tanpa cursor, pagination, atau indikator truncation

**Severity:** medium data-visibility/scalability.

**Evidence:**

- `src/server/fraud-routes.ts` memanggil `listFraudFindingsWithLatestReview(..., limit: 100)` secara hard-coded.
- Probe `fraud findings API hard limit shape inspectable` di `artifacts/qa/r3-2026-12/surface-evidence/surface-probe-results.json` menunjukkan response berupa array polos, tanpa `nextCursor`, total count, atau metadata truncation.
- UI `FraudScreen` tidak menampilkan copy “100 terbaru” atau kontrol halaman berikutnya.

Batching backend yang baru memang membuat detail rows termuat efisien; probe membuktikan dua finding beserta sources/latest review tampil. Namun setelah lebih dari 100 findings, immutable findings lama tidak dapat dijangkau dari browser surface. Ini berisiko menyembunyikan critical finding lama yang belum direview, terutama karena UI juga belum menyediakan workflow disposition/review.

**Repro konseptual:**

1. Seed/scan sampai lebih dari 100 fraud findings.
2. Buka `#/fraud` atau panggil `/api/fraud/findings`.
3. Hanya maksimum 100 terbaru yang kembali; tidak ada cara browser-native untuk membuka item ke-101+ atau mengetahui bahwa data terpotong.

**Catatan scope:** probe browser tidak membuat 101 fixture rows karena itu sudah merupakan konsekuensi langsung kontrak route/read-model; unit-level fixture dapat ditambahkan lane implementasi bila product decision menginginkan pagination.

### BQ-R3-04 — Medium/product-gap: pagination piutang open-items benar di API, tetapi tidak ada browser surface open-items yang memakainya

**Severity:** medium bila “piutang open-items browser surface” memang requirement; low/informational bila Piutang screen saat ini sengaja hanya reminder operations.

**Evidence positif API:**

`artifacts/qa/r3-2026-12/surface-evidence/surface-probe-results.json` mencatat:

- first page `/api/piutang/open-items?originLocationId=1&limit=1` berisi kontrak `{ items, nextCursor, asOfDate }`;
- page kedua memakai cursor berisi `surface-inv-002` dan tidak menduplikasi `surface-inv-001`;
- `limit=0`, `limit=abc`, dan cursor malformed semuanya 400 dengan pesan validation spesifik;
- `limit=999` tidak error dan di-cap pada kontrak maksimum 500.

Unit test repo juga mengcover fixture 505 rows: default dan `limit=999` mengembalikan 500 items plus cursor, serta malformed input 400.

**Evidence browser/product gap:**

- `artifacts/qa/r3-2026-12/surface-evidence/screenshots/piutang-reminder-populated-desktop.png`
- `artifacts/qa/r3-2026-12/surface-evidence/screenshots/piutang-reminder-populated-mobile.png`

Surface `#/piutang` adalah reminder/digest operations: bucket cards, dokumen dalam bucket, follow-up, snooze, konfigurasi recipient. Copy-nya eksplisit bahwa layer ini tidak mengisi/mengubah saldo piutang. Tidak ada kontrol page/cursor, filter open-items umum, atau indikator total open-items. `src/client/piutang-api.ts` juga hanya mengekspos reminder endpoints, bukan open-items browser API.

**Interpretasi:** pagination open-items tidak regress pada level API. Namun audit tidak dapat menyatakan “piutang open-items UI pagination PASS” karena UI tersebut tidak ada. Bila requirement product adalah operator dapat browse seluruh open items dengan pagination, ini masih missing. Bila requirement hanya reminder digest, dokumentasi/signoff harus menyebut boundary itu secara eksplisit.

### BQ-R3-05 — Low: error filter tanggal journal accounting generik karena path journal melewatkan validasi client yang spesifik

**Severity:** low error-copy/diagnosis.

**Evidence:**

- `artifacts/qa/r3-2026-12/surface-evidence/screenshots/accounting-filter-error-desktop.png`
- `artifacts/qa/r3-2026-12/surface-evidence/screenshots/accounting-filter-error-mobile.png`
- `surface-probe-results.json` assertion `accounting reversed date filter error visible`.

**Repro:**

1. Buka `#/akuntansi?report=journal`.
2. Isi `Dari` = `2026-12-31`, `Sampai` = `2026-12-01`.
3. Klik `Terapkan filter`.
4. UI menampilkan `Input belum valid. Periksa isian, lalu coba lagi.`

Model report lain mempunyai validasi spesifik seperti `Tanggal awal tidak boleh setelah tanggal akhir.` Tetapi `loadReport()` untuk report `journal` langsung memanggil `loadJournals()` tanpa menjalankan `serializeAccountingPeriod`, sehingga operator tidak mendapat diagnosis field-level. Ini tidak membuat data salah, tetapi menyulitkan koreksi input dan tidak konsisten dengan copy validation di surface yang sama.

### BQ-R3-06 — Low operational: verification awal flaky di bawah load, tetapi final baseline hijau

**Severity:** low test-operational, bukan browser product finding.

Run `npm run verify` pertama gagal 3/1590 test multi-process/timing. Targeted rerun untuk file-file tersebut pass, dan `npm run verify` penuh kedua pass 1590/1590. Tidak ada bukti regression product dari failure awal. Namun failure ini membuat verification lokal tidak deterministic sekali jalan pada Windows/loaded machine; lane test reliability dapat menilai apakah barrier/timeout perlu diperkuat. Ini tidak menahan browser signoff karena blocker backup sudah menahan signoff secara independen.

## Penilaian per area

### POS kasir dan exact-only runtime

**Status: PASS scoped, dengan catatan provenance transitional drawer.**

Evidence:

- `artifacts/qa/r3-2026-12/exact-backup-evidence/screenshots/cashier-exact-money-presubmit-desktop.png`
- `cashier-exact-money-presubmit-mobile.png`
- `cashier-exact-money-sale-success-desktop.png`
- `artifacts/qa/r3-2026-12/surface-evidence/screenshots/pos-exact-line-keyboard-desktop.png`
- `pos-qty-scale-error-mobile.png`

Bukti positif:

- Sale line `SP-59` qty `1.000005` menampilkan harga `Rp12.000` tanpa trailing `,00`, tetapi subtotal tetap `Rp12.000,06`.
- Payment summary menampilkan total `Rp12.000,06`, tunai `Rp12.100`, kembalian `Rp99,94`.
- Success notice mempertahankan `Kembalian Rp99,94`.
- Probe keyboard menambahkan qty `0.000001` dengan Enter; row menampilkan qty exact dan subtotal `Rp0,01`.
- Input `0,0000001` ditolak lokal dengan `Qty harus exact desimal scale-6 dan lebih dari nol.`
- Scan unknown menampilkan `Item tidak ditemukan. Scan/isi kode exact.`
- `POST /api/drawer/open` memakai `openingFloatMinor` exact dan diterima 201.

Catatan provenance: drawer menampilkan `legacy-only Rp100.000`. Ini sesuai boundary transitional yang juga dicatat audit sebelumnya: wire input/display exact minor dipakai, tetapi storage drawer pada schema fixture belum final exact-cutover. Audit tidak mengklaim cash-session storage sudah exact-final; klaim hanya untuk POS exact input/rendering yang berhasil dibuktikan.

### Refund/retur exact money

**Status: PASS scoped melalui supplemental probe; matrix resmi tetap incomplete.**

Evidence:

- `artifacts/qa/r3-2026-12/exact-backup-evidence/screenshots/refund-cashier-exact-sen-success-desktop.png`
- `refund-cashier-exact-sen-success-mobile.png`
- `refund-admin-chain-exact-sen-desktop.png`

Probe menunjukkan refund atas sale `Rp12.000,06` tersimpan dan chain admin menampilkan nominal exact nonzero sen. Namun karena harness unmodified masih berhenti di backup sebelum refund journey matrix, status matrix end-to-end untuk external claim/reversal chain tetap **unverified**, bukan closed.

### Piutang open-items dan customer exposure

**Status: API pagination PASS scoped; browser open-items pagination tidak ada/missing sesuai BQ-R3-04.**

Bukti positif tambahan:

- Piutang matrix menampilkan H-7 `1 dok`, `Rp5.000,06`, row invoice, bucket, due date, sisa, status.
- Customer exposure probe menampilkan `Exposure Rp5.000,06`, `Dokumen terbuka 1`, `Maks. overdue 0`, dan tanggal exposure.
- Tab evaluasi customer juga menampilkan exposure yang sama.
- API keyset pagination tidak duplikat dan malformed input 400.

Tidak ditemukan regression exact-money/pagination pada data yang berhasil dicapture. Gap adalah browser surface pagination, bukan correctness API scoped.

### Fraud investigation/batch read

**Status: functional PASS scoped; UX/scalability concerns pada BQ-R3-02 dan BQ-R3-03.**

Bukti positif:

- Fraud health `healthy`, coverage `complete`, scan terakhir complete.
- Findings rows terisi; detail menampilkan rule, severity, coverage, observed/threshold, window, lokasi, actor scope, evidence source, review terakhir.
- Scan manual menghasilkan outcome eksplisit: `coverage complete, 0 finding baru, 2 duplicate terdedup.`
- Klik detail memindahkan focus ke heading detail; tombol `Kembali ke baris tabel` mengembalikan focus ke button row. Ini adalah focus-management yang baik.
- Batch read-model terlihat bekerja karena sources dan latest review ikut tersedia tanpa N+1 user-visible failure.

Concern: hard-cap 100 tanpa metadata/pagination dan aksi detail yang tidak visible tanpa horizontal scroll.

### Inventory/stock dan transfer

**Status: PASS scoped.**

Bukti:

- `stock-card-drilldown-desktop.png` menunjukkan kartu stok terbuka setelah klik qty.
- Saldo awal/masuk/keluar/saldo akhir dan movement rows terlihat; provenance `legacy-only` masih konsisten transitional.
- `transfer-exact-success-desktop.png` menunjukkan transfer `0.000001` tercatat dan ter-render pada history.
- Input `0,0000001` ditolak lokal dengan pesan scale-6 yang jelas.
- Matrix transfer empty state desktop/mobile tercapture bersih.

Tidak ada regression transfer exact-only pada browser evidence.

### Admin, customer, approval, audit

**Status: PASS scoped.**

Matrix mengcover interactive customer master/type/tier/contact/policy/hold journey dan admin surfaces desktop/mobile. Probe tambahan membuktikan error validation server tampil spesifik untuk password pendek: `Password minimal 12 karakter.` Screenshot `admin-users-validation-error-desktop.png` menunjukkan error inline di form create-user sementara detail user tetap visible.

Tidak ada console/page error tak terduga pada capture selain expected negative fixture traffic. Admin layout sangat dense di desktop karena list/create panel berdampingan dengan detail panel, tetapi scanner tidak menemukan overlap/overflow dan copy tetap terbaca pada screenshot.

### Accounting reports

**Status: PASS scoped dengan catatan BQ-R3-05.**

Matrix capture journal desktop/mobile menunjukkan daftar jurnal, pengecualian selisih kas, filter, export CSV, print, dan tab laporan. Probe membuktikan reset filter memuat kembali journal. Error reversed-date tampil tetapi generik (BQ-R3-05). Audit tidak menguji reversal posting destructive/mutasi karena lane read-only terhadap production behavior; tidak ada regression visual pada report shell yang dicapture.

### Auth dan error states

**Status: PASS scoped.**

- Wrong password menampilkan `username atau password tidak cocok.` — generic anti-enumeration yang sesuai.
- Login valid masuk POS.
- Error scan POS, qty POS/transfer, create-user password, dan journal filter semua terlihat sebagai `role=alert`/error banner.
- Empty states transfer, retur, backup empty, opname empty, dan fraud empty copy tercapture pada matrix.
- Auth login shell final matrix tetap tidak tercapture karena blocker backup, tetapi supplemental probe mengcapture shell dan wrong-password state.

## Regression a11y, keyboard, mobile, contrast, anti-slop

Hasil positif pada 67 surface/viewport per run:

- low-contrast findings: **0**;
- horizontal document overflow findings: **0**;
- possible text overlap warnings: **0**;
- anti-slop errors/warnings: **0**;
- focus-check failures: **0**;
- mobile nav 134–149px, masih di bawah budget scanner 180px;
- mobile document scrollWidth tetap 390px;
- tidak ada page-error tak terduga.

Probe keyboard POS mencatat urutan focus nyata pada scan input, tombol Tambah, table-scroll regions, payment inputs/selects. Semua entry memiliki outline 3px atau shadow focus yang terlihat. Enter pada input qty berhasil menambahkan line, jadi form tidak mouse-only.

Review manual screenshot menunjukkan visual system konsisten, utilitarian, dan tidak memakai pola AI-slop generik: tidak ada gradient/dekorasi tidak relevan, hierarki table/form jelas, empty/error copy operasional. Dua catatan visual tetap ada:

1. Mobile nav height bervariasi 134 vs 149 karena identity/device id panjang membungkus. Masih dalam budget, tetapi tidak stabil.
2. Scanner document-level tidak menangkap masalah internal horizontal-scroll fraud karena clipping pada `.table-scroll` memang disengaja; finding BQ-R3-02 berasal dari review manual, bukan kegagalan scanner otomatis.

## Penilaian terhadap signoff lama

| Dimensi | Hasil round-3 |
| --- | --- |
| Harness unmodified end-to-end | **FAIL** — 2/2 run berhenti deterministic di backup HTTP 400. |
| Full capture matrix | **INCOMPLETE** — 67 surface/run, tetapi backup-inventory, refund journey, auth shell final hilang. |
| POS exact money/nonzero sen | **PASS scoped** — evidence desktop/mobile kuat, termasuk keyboard entry. |
| Refund exact sen | **PASS supplemental scoped** — matrix resmi masih unverified/incomplete. |
| Piutang open-items pagination | **PASS API scoped** — cursor/error/cap benar; **browser pagination surface missing/product gap**. |
| Fraud batch findings | **PASS functional scoped** — detail/evidence/review/read batch bekerja; **medium UX hard-scroll + hard-cap 100**. |
| Inventory/transfer exact qty | **PASS scoped** — drilldown dan transfer scale-6 bekerja. |
| Admin/customer/audit surfaces | **PASS scoped** — error/empty/interactive journeys baik pada coverage yang ada. |
| Accounting reports | **PASS scoped dengan low copy finding** — report loads; journal validation error generik. |
| A11y/mobile/contrast/anti-slop scanner | **PASS scoped** — nol scanner findings pada capture yang ada; manual fraud-scroll caveat. |
| Backup/drill UI | **FAIL/BLOCKER** — manual backup tidak operasional dan root cause disembunyikan. |
| Signoff lama | **TETAP TIDAK BERLAKU** — invariant harness pass end-to-end masih patah. |

## Verdict dan rekomendasi

**Verdict: HOLD — jangan re-signoff.**

Re-signoff hanya boleh dipertimbangkan setelah lane implementasi terpisah:

1. Menyelesaikan konfigurasi/key custody protected backup signing pada environment fixture/production path, atau membuat product decision eksplisit bahwa backup manual memang disabled/fail-closed.
2. Membuat UI Backup jujur terhadap status control-plane: disable/hilangkan aksi create saat dependency absent, tampilkan root cause operasional yang aman, dan bersihkan copy plaintext/fallback yang bertentangan.
3. Menjalankan `npm run test:browser` unmodified sampai pass end-to-end, idealnya dua run bersih karena failure saat ini deterministic 2/2.
4. Mengembalikan evidence matrix refund journey lengkap dan auth login shell final.
5. Memutuskan product boundary piutang: apakah open-items browser/pagination memang requirement; bila ya, expose UI pagination yang memakai keyset API.
6. Memperbaiki discoverability aksi fraud pada table dan memutuskan pagination/indikator untuk cap 100 findings.
7. Membuat error filter journal accounting spesifik dan konsisten dengan validasi report lain.
8. Mempertahankan evidence positif exact-money, piutang pagination API, transfer scale-6, fraud batch detail, dan scanner a11y/mobile yang sudah tidak regress.

Audit ini tidak menemukan regression browser baru pada POS exact money, piutang API pagination, fraud batch detail, inventory transfer, atau contrast/mobile scanner pada coverage yang berhasil dibuktikan. Penahan signoff tetap backup blocker, dengan beberapa medium/low findings tambahan yang harus diprioritaskan setelah gate backup dibuka.
