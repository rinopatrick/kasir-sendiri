# Browser QA round-4 audit — KasirSendiri — 2026-12-14

## Ringkasan eksekutif

**Verdict akhir: PASS teknis dengan satu carry-forward medium.** Tidak ada blocker/critical/high regression baru yang terbukti di browser pada HEAD `5970ab1d63639e539fb6db0d8d21a14873a19dcf`.

- **Fraud findings workflow: PASS functional scoped.** Pada fixture 103 findings, halaman pertama berisi tepat 100 rows, kontrol `Muat 100 temuan berikutnya` menjangkau sisa 3 rows tanpa duplikasi, filter `Hanya belum direview` tetap terpaginasi, disposition `false-positive` tersimpan immutable dan bertahan setelah browser reload, serta audit event review dapat difilter dan dibuka di surface Audit.
- **Accessibility wave terakhir: PASS scoped di browser nyata.** Live announcement terukur tidak noisy, focus restoration bekerja pada route/drawer/relock, tabel piutang dapat di-scroll horizontal dengan keyboard, dan bypass/skip-link bekerja. Ini adalah evidence DOM/keyboard/browser otomatis, bukan klaim screen-reader manual.
- **Regression scan umum: PASS.** Harness unmodified hijau pada 74 surface/viewport captures, 0 failure, 0 horizontal document overflow, 0 focus-check failure, dan 0 documented known issue. `npm run verify` juga hijau: **1647/1647 tests pass**.
- **Finding baru: tidak ada.** Satu finding lama round-3 tetap reproducible dan karena itu tetap menjadi carry-forward medium: kolom aksi/detail fraud tidak terlihat dalam viewport awal desktop 1366px karena berada di belakang horizontal scroll tabel.

## Metadata audit

- Lane/branch: `audit/browser-qa-r4`
- HEAD audit: `5970ab1d63639e539fb6db0d8d21a14873a19dcf` (`merge: chore/static-debt-r2 — resolve probe shutdown ke stdin-end mechanism`)
- Scope: audit-only/read-only terhadap production code. Tidak ada perubahan implementation, push, merge, atau PR.
- Browser: Chrome lokal (`C:\Program Files/Google/Chrome/Application/chrome.exe`) melalui `playwright-core` harness repo.
- Viewport: desktop 1366×900 dan mobile 390×844.
- Screen reader/manual AT tidak diklaim. Evidence a11y adalah DOM live-region mutation measurement, keyboard probe, focus target measurement, contrast measurement, layout measurement, dan screenshot review.
- Dependency setup: `npm ci --no-audit --no-fund` berhasil (27 packages).
- Repo verification: `npm run verify` pass, **1647/1647 tests**, duration 43.700s; log `artifacts/qa/r4-2026-12/npm-verify.log`.

## Evidence artifacts utama

Artifacts round-4 yang dipertahankan:

- `artifacts/qa/r4-2026-12/harness-pass/` — copy hasil `npm run test:browser` yang PASS; berisi `report.json`, `report.md`, `accessibility-regression.json`, API/client logs, fixture DB, dan 74 screenshots.
- `artifacts/qa/r4-2026-12/fraud-a11y-probe.ts` — probe supplemental yang disimpan untuk reproducibility.
- `artifacts/qa/r4-2026-12/fraud-a11y-probe.log` — runner log probe; exit 0.
- `artifacts/qa/r4-2026-12/fraud-a11y-evidence/probe-results.json` — 15/15 assertion browser supplemental pass.
- `artifacts/qa/r4-2026-12/fraud-a11y-evidence/screenshots/` — screenshots fraud pagination/filter/disposition/audit dan kasir live-region probe, termasuk crop turunan untuk review visual.
- `artifacts/qa/r4-2026-12/npm-verify.log` — verification baseline repo.

Boundary probe supplemental sama seperti round-3: probe menyalin fixture database harness, lalu menimpa hash device-secret hanya pada copy runtime agar browser probe dapat login sebagai `qaowner`. Production database/source tidak dimodifikasi. Review fraud baru pada probe memang ditulis melalui browser UI ke copy fixture, sehingga workflow yang diaudit tetap end-to-end browser/API/database.

## Hasil harness unmodified

Command:

```bash
npm run test:browser
```

Hasil: **PASS**. Ringkasan terukur dari `artifacts/qa/r4-2026-12/harness-pass/report.json`:

| Metric | Nilai |
| --- | ---: |
| Surface/viewport captures | 74 |
| Desktop captures | 40 |
| Mobile captures | 34 |
| Harness failures | 0 |
| Documented known product issues | 0 |
| Focus checks pass / fail | 22 / 0 |
| Horizontal document overflow | 0 |
| Max desktop nav height | 96px |
| Max mobile nav height | 134px |
| Anti-slop errors | 0 |
| Anti-slop warnings | 1 |
| Network/runtime events | 16 |
| 5xx/page-error/request-failed fatal events | 0 |

Coverage capture mencakup customer journey, kasir, stok, opname, transfer, piutang, fraud, retur kasir/admin, pengguna, peran, kebijakan, perangkat, persetujuan, audit, akuntansi, backup empty/inventory, pelanggan, bukti, interactive refund chain, dan auth login shell.

Perbedaan penting dari round-3: blocker backup manual tidak lagi reproduce dalam harness ini. `backup-inventory` desktop+mobile tercapture, interactive refund return journey tercapture, dan auth login shell final tercapture. Ini menutup gap coverage yang memaksa HOLD pada round-3.

### Network/runtime events

16 events adalah expected negative-path fixture flows, bukan regression fatal:

- HTTP 403 customer hold approval handshake,
- HTTP 401 `/api/auth/me` saat user/approver belum login,
- HTTP 409 opname post conflict,
- HTTP 400 approvals validation,
- HTTP 401 login shell dan wrong-password probe.

Tidak ada HTTP 5xx, page error, atau request failed. Console errors yang tercatat adalah pasangan browser-native dari response HTTP negative-path di atas.

### Anti-slop warning tunggal

Satu warning tercatat pada `refund-cashier-external-claim-success/mobile`:

```text
possible-text-overlap: "Rp24.000,12" overlaps "jrn_75011c3e-30ab-459c-8ff2-b82e3a1d807a"
```

Screenshot `artifacts/qa/r4-2026-12/harness-pass/screenshots/refund-cashier-external-claim-success-mobile.png` menunjukkan teks tetap terbaca dan journal id wrap ke baris berikutnya; tidak tampak overlap visual yang mengganggu. Karena itu warning ini saya klasifikasikan sebagai heuristic noise/needs-scanner-refinement, bukan finding produk baru. Harness tetap benar menyimpannya sebagai warning karena scanner tidak bisa membuktikan false positive sendiri.

## Verdict per area

### 1. Fraud findings workflow

**Verdict: PASS functional scoped, dengan carry-forward usability caveat pada discoverability kolom aksi.**

#### 1a. Pagination semua findings terjangkau — PASS

Evidence utama:

- `artifacts/qa/r4-2026-12/fraud-a11y-evidence/probe-results.json`
- `artifacts/qa/r4-2026-12/fraud-a11y-evidence/screenshots/fraud-initial-first-page-desktop.png`
- `artifacts/qa/r4-2026-12/fraud-a11y-evidence/screenshots/fraud-pagination-all-rows-desktop.png`
- `artifacts/qa/r4-2026-12/fraud-a11y-evidence/screenshots/fraud-pagination-bottom-crop.png`
- Harness smoke surface: `artifacts/qa/r4-2026-12/harness-pass/screenshots/fraud-desktop.png` dan `fraud-mobile.png`

Fixture browser berisi **103 fraud findings**: 99 `browserqa.page_filler`, 2 `af04.sensitive_change`, 1 `browserqa.reviewable_finding`, dan 1 `browserqa.oldest_page_finding`.

Measured browser assertions:

```text
initial rowCount = 100
initialLoadMoreVisible = true
after click rowCount = 103
uniqueCount = 103
oldestPresent = true
terminal message = "Seluruh temuan fraud dalam filter ini sudah terjangkau."
```

Screenshot bottom crop memperlihatkan rows ID 96–103, termasuk ID 103 `browserqa.oldest_page_finding`, diikuti copy terminal `Seluruh temuan fraud dalam filter ini sudah terjangkau.`

Ini membuktikan regression round-3 `BQ-R3-03` teratasi pada browser surface: row ke-101+ sekarang dapat dijangkau melalui keyset pagination UI.

#### 1b. Filter `Hanya belum direview` — PASS

Baseline copy fixture: 103 total findings, 1 finding sudah punya review, 102 belum direview.

Measured browser assertions:

```text
unreviewed first page rowCount = 100
browserqa.reviewable_finding present = false
after load-more rowCount = 102
uniqueCount = 102
browserqa.oldest_page_finding present = true
```

Evidence:

- `artifacts/qa/r4-2026-12/fraud-a11y-evidence/screenshots/fraud-unreviewed-filter-all-rows-desktop.png`
- `artifacts/qa/r4-2026-12/fraud-a11y-evidence/screenshots/fraud-unreviewed-bottom-crop.png`
- assertions `unreviewed filter hides the already-reviewed fixture finding` dan `unreviewed filter remains paginated and reaches all unreviewed fixture rows` di `probe-results.json`.

#### 1c. Disposition workflow — PASS

Probe browser memilih finding ID 103 (`browserqa.oldest_page_finding`), mengisi disposition `false-positive` dan reason `R4 probe: evidence menunjukkan false positive terkendali`, lalu submit dari UI.

Evidence browser langsung:

```text
Disposition false-positive tersimpan sebagai review immutable #2; audit event #94 tercatat.
```

Setelah submit:

- detail panel menampilkan `Review terakhir` dengan `Disposition = false-positive` dan reason probe;
- API browser read model `/api/fraud/findings?limit=500` mengembalikan `latestReview.disposition = "false-positive"` untuk finding 103;
- setelah `page.reload()`, row list kembali menampilkan review `false-positive`;
- detail setelah reload tetap menampilkan disposition dan reason.

Evidence:

- `artifacts/qa/r4-2026-12/fraud-a11y-evidence/screenshots/fraud-disposition-saved-desktop.png`
- `artifacts/qa/r4-2026-12/fraud-a11y-evidence/screenshots/fraud-disposition-detail-wide-crop.png`
- `artifacts/qa/r4-2026-12/fraud-a11y-evidence/screenshots/fraud-disposition-after-reload-desktop.png`
- assertions `fraud disposition submit shows immutable review and audit event confirmation`, `fraud disposition persists in canonical browser API read model`, `fraud disposition survives browser reload in list row`, dan `fraud disposition survives browser reload in detail panel` di `probe-results.json`.

#### 1d. Audit trail tampil — PASS scoped

Dua lapisan audit/review evidence terbukti di browser:

1. FraudScreen menampilkan **latest review** pada detail finding, sesuai boundary spec anti-fraud (`display latest review; do not overwrite evidence`). Ini bukan timeline lengkap semua review.
2. Surface Audit menampilkan event immutable `fraud.review` yang dapat difilter dan dibuka.

Measured browser evidence:

- filter Audit `Action exact = fraud.review` menampilkan event `#94` untuk object `fraud_finding / 103` dan event lama `#58` untuk object `fraud_finding / 3`;
- detail `Event audit #94` menampilkan actor `QA Owner`, device `QA browser backoffice`, location `utama`, action `fraud.review`, object `fraud_finding / 103`, outcome `sukses success`;
- payload `After redacted` menampilkan:

```json
{
  "disposition": "false-positive",
  "findingId": 103,
  "previousReviewId": null,
  "reasonLength": 56
}
```

Reason lengkap tidak bocor ke audit payload; yang tampil adalah `reasonLength`, sementara reason review tetap tersedia pada latest review di FraudScreen. Ini konsisten dengan redaction boundary.

Evidence utama: `artifacts/qa/r4-2026-12/fraud-a11y-evidence/screenshots/audit-fraud-review-event-detail-desktop.png`.

**Boundary verdict:** bila maksud “audit trail tampil” adalah timeline lengkap multi-review inline di FraudScreen, itu tidak ada; namun spec implementation saat ini memang hanya mensyaratkan latest review di FraudScreen, dan audit event immutable tersedia di Audit surface. Saya tidak menilai itu sebagai defect baru tanpa perubahan requirement eksplisit.

#### 1e. Scan health/manual scan — PASS terbatas

Harness fixture menjalankan scan fraud melalui API authenticated sebelum capture dan memverifikasi `coverage = complete` serta minimal satu finding. Surface browser kemudian menampilkan `Kesehatan scan`, state `healthy`, coverage `complete`, scan terakhir `#1`, dan kontrol `Jalankan scan manual` pada desktop+mobile.

Round-4 tidak mengulang klik manual scan sebagai probe terpisah; verdict manual-scan UI hanya terbatas pada presence/enabled state dan health hasil scan yang sudah dieksekusi harness.

#### 1f. Carry-forward usability caveat — kolom aksi fraud masih tersembunyi

Finding lama `BQ-R3-02` masih reproducible di HEAD. Pada capture awal desktop 1366px, tabel fraud terpotong di sekitar kolom `Window`/awal `Sumber`; kolom `Review` dan `Aksi` beserta tombol `Detail` tidak terlihat tanpa horizontal scroll.

Evidence round-4:

- `artifacts/qa/r4-2026-12/fraud-a11y-evidence/screenshots/fraud-initial-first-page-desktop.png`
- crop review: `artifacts/qa/r4-2026-12/fraud-a11y-evidence/screenshots/fraud-initial-table-crop.png`

Ini tidak menggagalkan verdict functional karena pagination/detail/review dapat dioperasikan dan harness berhasil menyelesaikan workflow. Tetap ada risiko discoverability untuk operator pointer/screen-reader karena aksi utama tidak terlihat dalam layout awal. Rincian ada di bagian temuan carry-forward.

### 2. Accessibility fixes wave terakhir

**Verdict: PASS scoped di browser nyata.** Evidence utama ada di `artifacts/qa/r4-2026-12/harness-pass/accessibility-regression.json` plus live-noise probe supplemental.

#### 2a. Live announcements useful but not noisy — PASS

Harness memverifikasi announcement exact:

```text
Ditambahkan SP-59. Total Rp12.000,06.
Total bayar Rp10.000. Kurang Rp2.000,06.
Total bayar Rp12.000,06. Kembali Rp0.
```

Probe supplemental memasang `MutationObserver` pada `.sr-only[role="status"]` dan mengukur noise saat mengetik:

| Interaksi | Measured result |
| --- | --- |
| Scan item valid | exactly 1 mutation: `Ditambahkan SP-59. Total Rp12.000,06.` |
| Mengetik nominal `10000` digit-per-digit | 0 live-region mutation |
| Blur setelah nominal `10000` | exactly 1 mutation: `Total bayar Rp10.000. Kurang Rp2.000,06.` |
| Mengetik koreksi `12000,06` digit-per-digit | 0 live-region mutation |
| Blur setelah koreksi | exactly 1 mutation: `Total bayar Rp12.000,06. Kembali Rp0.` |

Evidence:

- `artifacts/qa/r4-2026-12/fraud-a11y-evidence/probe-results.json` key `liveRegionMeasurement`
- `artifacts/qa/r4-2026-12/fraud-a11y-evidence/screenshots/kasir-live-announcement-probe-desktop.png`

Kesimpulan: announcement informatif dan dipicu pada commit/blur, bukan pada setiap keystroke. Tidak noisy dalam batas probe ini.

#### 2b. Focus restoration — PASS

Measured harness evidence:

- Route ke `#/piutang` memindahkan focus ke `main#main-content`; document title `Piutang — KasirSendiri`.
- Setelah drawer open berhasil, active element berada dalam `.scan-form`.
- Setelah drawer close berhasil, active element kembali berada dalam `.scan-form`.
- Setelah relock/unlock, active element adalah button `Ganti pengguna`, bukan `body`/root.
- Fraud detail probe juga memindahkan focus ke heading detail: measured active element `h2:Temuan fraud #103`.

Evidence:

- `artifacts/qa/r4-2026-12/harness-pass/accessibility-regression.json` keys `routeFocus`, `drawerOpenFocus`, `drawerCloseFocus`, `relockFocus`
- `artifacts/qa/r4-2026-12/fraud-a11y-evidence/probe-results.json` assertion `fraud detail open moves focus into detail panel`.

#### 2c. Keyboard operation tabel piutang — PASS

Measured mobile browser evidence:

```json
{
  "label": "Dokumen dalam bucket piutang",
  "role": "region",
  "tabIndex": 0,
  "overflowX": true,
  "scrollWidth": 487,
  "clientWidth": 348
}
```

Setelah region difokuskan dan `ArrowRight` ditekan, measured `scrollLeft > 0`; harness field `piutangArrowScrollMoved = true`.

Evidence:

- `artifacts/qa/r4-2026-12/harness-pass/accessibility-regression.json` keys `piutangScrollRegions` dan `piutangArrowScrollMoved`
- visual surface: `artifacts/qa/r4-2026-12/harness-pass/screenshots/piutang-mobile.png`.

#### 2d. Bypass mechanism / skip link — PASS

Measured harness evidence:

```json
{
  "skipIsFirstTabbable": true,
  "firstText": "Lewati ke konten utama",
  "firstClass": "skip-link",
  "beforeNav": true
}
```

Setelah focus ke skip-link dan `Enter`, active element menjadi:

```text
main#main-content.app-main
```

bukan input scan/nav. Evidence: `artifacts/qa/r4-2026-12/harness-pass/accessibility-regression.json` keys `skipLinkFirstStop` dan `skipLinkActivation`.

#### 2e. Control boundary contrast — PASS

Measured contrast boundary di browser:

| Selector | Ratio |
| --- | ---: |
| `.scan-form input` | 3.812:1 |
| `.payment-table input` | 4.841:1 |
| `.payment-table select` | 4.841:1 |

Semua di atas threshold non-text control 3:1. Evidence: `controlContrast` di `accessibility-regression.json`.

### 3. Regression scan umum

**Verdict: PASS.**

Selain metric harness di atas, round-4 secara khusus melihat kembali area yang sebelumnya bermasalah atau berisiko:

- **Backup:** tidak ada recurrence blocker round-3. `backup-inventory` desktop/mobile tercapture setelah `Buat backup manual` menghasilkan state `Buat salinan lokal`.
- **Refund journey:** interactive cashier cash refund, external claim, admin verified chain, dan reversal chain tercapture. Satu heuristic warning overlap dibahas di atas; tidak ada failure.
- **Auth shell/error:** loading shell, login shell, dan wrong-password anti-enumeration error tercapture.
- **Exact money/nonzero sen:** fixture POS/refund/piutang memakai nilai nonzero-sen; visible text harness mencakup `Rp12.000,06`, `Rp24.000,12`, dan `Rp5.000,06` di surfaces relevan.
- **Customer master/policy/hold/evaluation:** seluruh journey deterministic tercapture di desktop/mobile.
- **Inventory/opname/transfer:** count, approval handoff, drilldown, dan exact scale-6 evidence tercapture.
- **Admin/audit/accounting/attachments:** surfaces tercapture tanpa anti-slop error atau focus failure.

`npm run verify` juga pass penuh: **1647 pass / 0 fail**.

## Temuan berprioritas

### Finding baru round-4

**Tidak ada finding baru yang evidence-backed pada HEAD ini.**

### Carry-forward yang masih reproducible

#### BQ-R4-01 / carry-forward BQ-R3-02 — Medium: aksi detail fraud masih berada di luar viewport awal karena horizontal scroll tersembunyi

**Severity:** medium usability/accessibility discoverability. Bukan regression baru; sudah dilaporkan sebagai `BQ-R3-02`, tetapi masih material karena workflow disposition baru bergantung pada tombol detail ini.

**Evidence round-4:**

- `artifacts/qa/r4-2026-12/fraud-a11y-evidence/screenshots/fraud-initial-first-page-desktop.png`
- `artifacts/qa/r4-2026-12/fraud-a11y-evidence/screenshots/fraud-initial-table-crop.png`

Pada desktop 1366×900, capture awal menunjukkan tabel fraud terpotong sebelum kolom `Review`/`Aksi`; tombol `Detail` tidak tampak dalam viewport awal. Screenshot setelah browser auto-scroll pada probe memang memperlihatkan tombol `Detail`, jadi aksi masih reachable, tetapi operator tidak diberi affordance yang jelas bahwa aksi berada di kanan.

**Repro:**

1. Siapkan minimal satu fraud finding.
2. Login sebagai user dengan `fraud.read`.
3. Buka `#/fraud` pada desktop 1366px.
4. Perhatikan tabel awal: tombol `Detail` tidak terlihat.
5. Scroll horizontal ke kanan; tombol baru muncul.

**Rekomendasi arah perbaikan:** buat kolom aksi sticky/right, pindahkan aksi ke kolom awal, tambahkan indikator/affordance horizontal-scroll yang jelas, atau ubah layout list/detail agar aksi utama visible pada desktop 1366 dan mobile. Perbaikan harus tetap mempertahankan keyboard-focusable `TableScrollRegion`.

## Catatan boundary dan hal yang tidak diklaim

- Audit ini tidak memakai NVDA/Narrator/VoiceOver manual; verdict a11y adalah browser/DOM/keyboard measurement.
- Probe supplemental memakai copy fixture database. Device-secret override hanya untuk login fixture dan tidak menyentuh production source/data.
- FraudScreen menampilkan latest review, bukan timeline lengkap semua review. Event immutable tersedia di Audit surface; requirement inline history perlu keputusan product terpisah bila diinginkan.
- Round-4 tidak mengulang klik `Jalankan scan manual` sebagai probe terpisah; harness sudah membuktikan scan authenticated menghasilkan coverage complete dan surface menampilkan health/control dengan benar.
- Warning `possible-text-overlap` refund mobile tidak dijadikan finding produk karena screenshot menunjukkan wrap teks yang masih terbaca; ini adalah noise heuristic yang perlu ditangani di scanner bila ingin zero-warning.

## Kesimpulan

HEAD `5970ab1d63639e539fb6db0d8d21a14873a19dcf` layak dianggap **browser-QA PASS teknis untuk scope round-4**: fraud workflow baru berfungsi end-to-end pada fixture >100 findings, accessibility fixes wave terakhir bekerja di browser nyata dalam batas otomatisasi, dan regression scan umum hijau. Satu carry-forward medium pada discoverability kolom aksi fraud tetap harus diagendakan; tidak ada blocker atau finding baru lain yang terbukti.
