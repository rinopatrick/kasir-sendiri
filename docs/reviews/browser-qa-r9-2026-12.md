# Browser QA round-9 audit — KasirSendiri — 2026-12-17

## Ringkasan eksekutif

**Verdict akhir: PASS untuk regression sweep round-9, dengan delta backup-drill yang kini berubah menjadi positive-pass dan baseline current-state exact untuk semua permukaan yang terdampak archive-cutoff WS-03.** Tidak ada regression produk baru yang terbukti pada HEAD audit `3b30058` (merge `x/plan-em6-streaming-redesign`) setelah semua merge docs/tests/ops sejak round-8.

Audit ini read-only terhadap implementation surface. Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`; tidak ada fix produk, push, merge, atau PR. Deliverable lane ini adalah probe supplemental committed di `ops/browser-qa-r9/`, evidence probe dan sweep di direktori yang sama, serta report review ini.

| # | Area audit | Verdict | Evidence utama |
| ---: | --- | --- | --- |
| 1 | Semua smoke surfaces desktop/mobile | **PASS** | `npm run test:browser` exit `0`; 80 capture rows; `pass: true`; `0` failures; `0` anti-slop errors; tidak ada document horizontal overflow |
| 2 | Regression pasca-r8 | **PASS** | Diff sejak r8 tidak menyentuh `src/`, `scripts/`, `package.json`, `package-lock.json`; perubahan browser-harness murni aditif (`+704` insertions, `0` deletions) |
| 3 | Probe baseline r8 | **PASS** | Semua probe warisan r8 (wa.me, clipboard, follow-up WA, piutang, 4 CSV, fraud scan, shift close, drawer decision, 18 mobile routes, console sweep) tetap pass; total probe round-9 **79/79 assertion pass** |
| 4 | Route benar-benar ada vs SPA fallback | **PASS (evidence baru)** | HTTP `200` pada path arbitrer hanya SPA fallback `index.html`; hash invalid `#/definitely-not-a-module` ditulis ulang ke `#/kasir`; 4 route valid dibuktikan lewat konten proof unik per modul |
| 5 | Backup verification + drill | **PASS — positive path baru** | Verify `200` lulus; drill protected-v2 `200` `lulus` dengan `negativeTamperResult: pass`, `productionDataTouched: false`; counts tabel bisnis identik sebelum/sesudah; `0` kontrol restore produksi. Delta dari r8 didokumentasikan eksplisit di bawah |
| 6 | Inventory valuation (archive-cutoff) | **PASS — current-state exact** | API date-blind: query `to`/`asOf`/rentang lebar diterima tapi payload canonical identik; UI `Per tanggal` mengirim `to=2026-12-16` namun baris tidak berubah; tidak ada server CSV export (`404`); Export CSV adalah fallback client-generated |
| 7 | Kartu stok (archive-cutoff) | **PASS — current-state exact** | UI hanya granular Bulan/Tahun; API menerima rentang tekstual tanpa validasi format/urutan (`200` untuk `not-a-date` dan rentang terbalik); semantik saldoAwal lipat-gerakan-sebelum-`from` terbukti; CSV lebar tanpa manifest provenance |
| 8 | Laporan accounting (archive-cutoff) | **PASS — current-state exact** | Rentang 10 tahun diterima dan dijawab murni dari tabel journal saat ini; rentang terbalik **divalidasi `400`** (kontras dengan kartu stok); GL opening balance roll-forward terbukti; CSV server lebar tanpa manifest provenance |
| 9 | Piutang aging (archive-cutoff) | **PASS — current-state exact** | `asOfDate` hanya re-aging `daysOverdue` atas proyeksi current; dokumen yang belum ada pada `asOf` tetap tampil dengan outstanding identik; malformed `400`; export menghormati `asOf` pada filename tapi baris tetap proyeksi current; UI tidak punya kontrol as-of sama sekali |
| 10 | Mobile nav budget | **PASS** | 18/18 route: closed `128px` vs budget `<180px`; expanded `260px`; overflow `0px` — identik dengan r8 |
| 11 | Console sweep zero-error | **PASS scoped** | 18 route post-login: `0` console error, `0` page error, `0` request failure, `0` HTTP error |
| 12 | Warning tunggal refund mobile | **PASS setelah analisis** | Satu warning heuristic `possible-text-overlap` yang sama seperti r7/r8; false positive inline-wrap, bukan defect visual |

## Metadata audit

- Lane: `audit-browser-qa-r9-correct`; branch kerja `x/audit-browser-qa-r9-correct`.
- HEAD audit: `3b30058` (`merge: x/plan-em6-streaming-redesign — desain WS-02 streaming EM6 production-scale`); base integrasi yang sama dengan lane program aktif.
- Tanggal run: 2026-12-17.
- Scope: read-only audit produk + probe current-state exact untuk permukaan terdampak archive-cutoff (WS-03); implementation bugs/gaps didokumentasikan, bukan di-fix.
- Browser: Chrome lokal Windows (`C:\Program Files\Google\Chrome\Application\chrome.exe`) via `playwright-core` dan `tests/browser-qa/browser-discovery.ts`.
- Node/npm: Node `v26.12.1`, npm `11.12.0`.
- Viewport: desktop `1366×900`, mobile `390×844`.
- Harness utama: `npm run test:browser` (`tests/browser-qa/run.ts`, unmodified oleh lane ini).
- Probe supplemental committed untuk audit ini: `ops/browser-qa-r9/r9-supplemental-probe.mjs` (turunan ter-update dari probe r8; ditempatkan di `ops/` agar satu direktori deliverable memuat probe + evidence).
- Evidence sweep committed: `ops/browser-qa-r9/sweep-evidence/` (`report.json`, `report.md`, `accessibility-regression.json`, `screenshots/` 82 file).
- Evidence probe committed: `ops/browser-qa-r9/probe-evidence/` (`probe-results.json`, `screenshots/`, `downloads/`).
- Artifact runtime mentah tetap di `artifacts/browser-qa/latest/` dan `artifacts/qa/r9-2026-12/`; `artifacts/` memang gitignored sehingga evidence kanonik disalin ke `ops/browser-qa-r9/`.

## Cara reproduce end-to-end

Dari root worktree pada HEAD audit:

```bash
npm ci --no-audit --no-fund
npm run test:browser
node ops/browser-qa-r9/r9-supplemental-probe.mjs
npm run verify
```

Hasil run audit:

| Command | Exit | Hasil |
| --- | ---: | --- |
| `npm install` (worktree fresh, cache hangat) | `0` | `added 27 packages in 3s` |
| `npm run test:browser` | `0` | PASS; 80 capture rows; `0` failures; `0` documented known issues; 1 anti-slop warning teranalisis |
| `node ops/browser-qa-r9/r9-supplemental-probe.mjs` | `0` | PASS; **79/79 assertion pass** |
| `npm run verify` | `0` | typecheck + exact-money static gate + `1932/1932` tests pass |

Boundary fixture supplemental (tidak berubah dari r8 kecuali disebut): probe memakai `VACUUM INTO` copy dari fixture harness, lalu hanya pada copy itu (1) menimpa hash device-secret device `QA browser backoffice` agar login browser bisa direproduksi, (2) menambah contact person `QA WA Contact` untuk customer fixture `QA Piutang Sen`, dan (3) menyalin/mengarahkan ulang artifact backup disposable ke runtime probe. Ini mutasi SQLite/file disposable, bukan source/production data. Interaksi `wa.me` di-intercept loopback/browser route agar tidak membuka internet.

**Dua koreksi harness-probe round-9 yang penting untuk transparansi** (keduanya pada copy probe, bukan produk):

1. **Catalog backup kini disalin verbatim.** Probe r8 mem-filter `catalog.jsonl` hanya ke anchor `manifest`. Sejak r9 continuity validation merekonsiliasi head file catalog terhadap head mirror DB (`catalogContinuityFailure`); filtering tersebut kini tidak dapat dibedakan dari serangan truncate/rollback dan verifikasi fail-closed dengan benar. Anchor catalog adalah metadata bertanda tangan murni tanpa path filesystem, jadi penyalinan verbatim adalah representasi faithful.
2. **Probe mem-provision owner recovery private key persis seperti harness utama** (`KASIR_BACKUP_RECOVERY_KEY_FILE` menunjuk ke `backup-key-custody/owner-recovery-private-key.pem` pada runtime disposable). Konsekuensi delta drill didokumentasikan pada bagian backup di bawah.

## Inventory perubahan sejak round-8

Baseline r8 adalah `748586d6c42868c5ba478ea02358ccbc11a1ce26`. Inventory diff `748586d...3b30058`:

| Area | Jumlah file berubah | Catatan |
| --- | ---: | --- |
| `ops/` | 126 | evidence operasional rehearsal archive-cutoff, dry-run, program docs |
| `docs/` | 46 | review, runbook, program pre-migration r2, desain EM6 streaming |
| `tests/` | 14 | coverage edge/adversarial/operational |
| `tests/browser-qa/` | 2 | **murni aditif** `+704/-0`: file probe r8 itu sendiri (`+649`) dan `run.ts` (`+55`) |
| `lane-prompts/` | 9 | prompt lane lanjutan |
| `src/`, `scripts/`, `package.json`, `package-lock.json` | **0** | implementation surface frozen dan tidak berubah |

Tidak ada hash route baru; inventory tetap 18 route owner-visible. Satu-satunya delta harness browser adalah aditif: provisioning owner recovery key file untuk fixture backup dan capture `backup-restore-edge-drill-pass` yang baru (lihat bagian backup).

## Hasil harness unmodified

Ringkasan `report.json` run ini (committed di `ops/browser-qa-r9/sweep-evidence/`):

| Metric | Nilai |
| --- | ---: |
| `pass` | `true` |
| Surface/viewport capture rows | 80 |
| Harness failures | 0 |
| Documented known product issues | 0 |
| Anti-slop errors | 0 |
| Anti-slop warnings | 1 |
| Focus-visible failures | 0 |
| Max desktop nav height | 96px |
| Max mobile nav height | 128px |
| Desktop/mobile document overflow | 0px pada semua row |
| Network/runtime events | 16 expected negative-path events |
| Fatal 5xx/page-error/request-failed | 0 |

Delta rows r8→r9 (`79` → `80`) dijelaskan oleh capture baru `backup-restore-edge-drill-pass` dari harness yang kini mem-provision recovery key dan membuktikan drill positif.

Accessibility evidence harness meliputi skip-link first stop/activation (`Lewati ke konten utama`), scan/payment announcements exact (`Ditambahkan SP-59. Total Rp12.000,06.`, `Total bayar Rp10.000. Kurang Rp2.000,06.`), contrast controls (`3.812`+), route focus ke `main`, piutang scroll regions + arrow-key movement, drawer open/close focus, relock focus, dan multi-user cart draft isolation.

## Analisis semua warning dan event harness

### Warning anti-slop tunggal

```text
refund-cashier-external-claim-success/mobile possible-text-overlap:
"Rp24.000,12" overlaps "jrn_afb2a36a-da85-4135-859f-6036517cb2c8"
```

Ini instance ketiga dari heuristic yang sama (r7, r8, r9): success panel menampilkan nominal dan journal id sebagai satu paragraf inline yang wrap normal; tidak ada glyph yang saling menimpa pada screenshot aktual. False positive heuristic overlap pada inline text, bukan defect user-facing. **Tidak ada tindakan implementation.**

### 16 network/runtime events

Semua event adalah negative-path fixture yang disengaja atau noise browser-native atas response HTTP negative-path tersebut:

| Event | Count | Interpretasi |
| --- | ---: | --- |
| HTTP 403 customer-hold + pasangan console | 2 response + 2 console | hold memang menolak actor tanpa authority; skenario four-eyes |
| HTTP 401 `/api/auth/me` + pasangan console | 4 response + 4 console | probe dimulai sebelum session authenticated |
| HTTP 409 opname posting conflict + pasangan console | 1 response + 1 console | conflict memang diskenariokan |
| HTTP 400 approvals validation + pasangan console | 1 response + 1 console | validation negative path memang diskenariokan |

Tidak ada HTTP `>=500`, page error, atau request failure.

## Probe supplemental round-9

**Verdict keseluruhan probe: PASS, 79/79 assertion.**

Evidence exact committed di `ops/browser-qa-r9/probe-evidence/probe-results.json`; screenshot di `probe-evidence/screenshots/`; CSV download di `probe-evidence/downloads/`.

### 1. Baseline r8 yang tetap hijau

Seluruh assertion warisan r8 pass pada HEAD r9: login owner copied fixture; kolom WhatsApp piutang; href `wa.me` exact ternormalisasi; message exact berisi invoice/nominal `Rp5.000,06`/due `24/12/2026`; popup target exact; feedback manual-send jujur; clipboard exact; `Catat WA terkirim` POST `201`; detail open-item read-only tanpa payment-posting; draft recovery satu storage key scoped `user/device/location`; promise-to-pay POST `201`; snooze inklusif POST `/api/piutang/reminders/snoozes` `201`; fraud manual scan POST `201` (`coverage complete, 5 finding baru, 2 duplicate terdedup.`); owner close-other drawer POST `201` dengan close evidence exact; drawer variance decision POST `/api/accounting/drawer-exceptions/decision` `201` dan row exception hilang; desktop/mobile piutang overflow `0`; mobile table internal scroll region; 18/18 mobile route dalam budget; console sweep kosong.

### 2. Export CSV UI (baseline)

| Export | Filename run | Status | Rows | Bytes | Validasi |
| --- | --- | ---: | ---: | ---: | --- |
| Piutang aging | `piutang-aging-2026-12-17.csv` | 200 | 3 | 454 | BOM UTF-8, CRLF, header exact, `QA Piutang Sen`, `500006`, `TOTAL` |
| Neraca saldo | `neraca-saldo-2026-12-17.csv` | 200 | 21 | 1198 | BOM UTF-8, CRLF, header exact, `TOTAL` |
| Laba rugi | `laba-rugi-2026-12-17.csv` | 200 | 9 | 296 | BOM UTF-8, CRLF, header exact, `LABA BERSIH` |
| Kartu stok | `kartu-stok-item-1-lokasi-1-2026-12-31.csv` | 200 | 17 | 1322 | BOM UTF-8, CRLF, header exact, `RINGKASAN`, `Saldo akhir` |

### 3. Route existence vs SPA fallback — evidence baru round-9

Task round-9 secara eksplisit meminta pembedaan route yang benar-benar ada dari SPA fallback, karena HTTP `200` saja tidak cukup. Hasil exact:

- GET `/definitely-not-a-module` pada static server maupun pola dev-server produk mengembalikan HTTP `200` `text/html` berisi `id="root"` — yaitu shell SPA, **bukan** bukti route ada.
- Navigasi hash ke `#/definitely-not-a-module` menyebabkan App menulis ulang hash ke `#/kasir` (`App.tsx`: `activeRoute = modules.find(...) ?? modules[0]?.href`, lalu `window.location.hash = activeRoute` bila mismatch) dan merender konten Kasir (`Scan item pertama`). Fallback ini silent bagi operator.
- Empat route valid dibuktikan lewat konten proof unik yang hanya ada pada modulnya: `#/stok` → `Kartu Stok` (title `Stok — KasirSendiri`); `#/akuntansi?report=inventory-valuation` → copy `Valuasi memakai moving-average cost company-wide`; `#/akuntansi?report=trial-balance` → `Neraca saldo`; `#/piutang` → `Open items piutang`. Hash akhir tetap persis seperti yang diminta, termasuk query `?report=...`.

Implikasi audit: validasi route-existence pada lane berikutnya **wajib** membandingkan identitas modul yang ter-render (konten/title) terhadap hash yang diminta; status HTTP atau tersedianya halaman tidak membuktikan apa pun pada SPA ini.

### 4. Backup — delta r8→r9: drill kini positive-pass

Pada `#/admin/backup`:

- Satu backup protected-v2 terlihat; **Buat salinan lokal** disabled dengan penjelasan jujur `Salinan plaintext lokal tidak tersedia untuk backup protected v2…`; input folder tujuan juga disabled; `0` kontrol `restore produksi`/`aktivasi restore` ter-render.
- Klik **Verifikasi snapshot**: POST `200`, visible `Verifikasi snapshot lulus. Evidence append-only sudah dicatat.`
- Klik **Uji restore file non-produksi**: POST `200`, visible `Uji restore file non-produksi lulus. Tidak ada data produksi yang diganti.`
- Body drill exact membuktikan: `authenticityResult: pass`, `scratchRestoreResult: pass`, `integrityCheckResult: pass`, `semanticSmokeResult: pass`, `artifactScanResult: pass`, `continuityEnforcementResult: pass`, **`negativeTamperResult: pass`**, `productionActivationAttempted: false`, `productionDataTouched: false`, `manifestVersionProved: 2`, `encryptionProved: true`, `destinationIsolationProved: true`, `plaintextSha256Match: true`.
- Counts tabel bisnis fixture identik sebelum/sesudah drill: `sale_documents 4`, `movements 12`, `payment_allocations 5`, `cash_sessions 5` — drill benar-benar terisolasi ke scratch.
- `operationalStatus.posture: fail_closed_local_only`, `productionRestoreActive: false`.

**Analisis delta terhadap r8 — penting:**

1. Pada r8 drill berakhir HTTP `400` `owner recovery private key dependency is required for protected restore drill` karena harness tidak menulis private key ke disk. Sejak r8 harness utama berubah (aditif) untuk menulis `backup-key-custody/owner-recovery-private-key.pem` mode `0o600` dan memasang `KASIR_BACKUP_RECOVERY_KEY_FILE`; drill positive kini menjadi evidence utama yang memang diinginkan program backup.
2. Probe round-9 meniru posture harness utama pada runtime disposable-nya sendiri; negative path r8 (drill tanpa key) **tidak lagi dieksersisi** oleh harness maupun probe round-9.
3. **Known operator-copy gap r8 tetap ada di kode tetapi bukan lagi jalur yang dieksersisi**: `safeValidationMessage` di `src/server/http.ts` masih memetakan reason exact backend ke copy generic `Input belum valid. Periksa isian, lalu coba lagi.` untuk kelas error validation tertentu. Karena drill kini pass, operator tidak lagi menyentuh gap itu pada surface ini; gap tetap tercatat untuk lane produk bila negative path kembali relevan (misalnya key custody hilang di instalasi nyata — pada kondisi itu tombol drill tetap ada dan error tetap generic). Tidak ada fix yang dilakukan di lane ini karena freeze implementation.

### 5. Archive-cutoff current-state: inventory valuation

Relevan WS-03 karena opening inventory baseline harus reconcile di T0 dan valuasi historis akan melintasi boundary arsip.

Evidence exact probe:

- `GET /api/accounting/reconciliation/inventory` tanpa parameter, dengan `?to=2026-12-16`, dengan `?asOf=2026-12-16`, dan dengan `?from=2016-01-01&to=2026-12-17` semuanya HTTP `200` dengan **payload canonical identik**: 2 rows, `totals.movementValuationMinor: "29167172"`, `totals.journalBalanceMinor: "-2083378"`, `unexplainedRowCount: 2`.
- Echo `filter` response selalu `{locationId: null, itemId: null}` — **tidak ada echo tanggal sama sekali** karena read model (`inventoryValuationReconciliation`) memang hanya menerima `locationId`/`itemId`; tanggal di-drop silently oleh structural typing.
- UI `Valuasi persediaan` menampilkan kontrol **Per tanggal** (periodMode `as-of` dari registry report). Mengisi `2026-12-16` dan menekan `Terapkan filter` benar-benar mengirim request `/api/accounting/reconciliation/inventory?to=2026-12-16` (terbukti dari URL response) — tetapi tabel sebelum/sesudah **identik byte-for-byte**. Kontrol tanggal ini tidak berfungsi; operator bisa mengira sedang melihat valuasi historis padahal melihat proyeksi current.
- `GET /api/accounting/reconciliation/inventory/export` → HTTP `404` `{"error":"not found","code":"not_found"}`: tidak ada export server authoritative untuk valuasi.
- Tombol **Export CSV** menghasilkan file client-generated `kasirsendiri-inventory-valuation-2026-12-17.csv` (BOM+CRLF valid, header exact `SKU,Item,Lokasi,Qty,HPP minor,Valuasi minor,Jurnal minor,Selisih minor,Status`, 3 rows, 280 bytes) — fallback client-side sesuai komentar `accounting-model.ts` bahwa hanya trial-balance/income-statement yang server-authoritative.

Catatan fixture: kedua row berstatus `unexplained_difference` dengan saldo journal negatif kecil — ini karakteristik fixture, bukan defect probe.

### 6. Archive-cutoff current-state: kartu stok

Evidence exact probe terhadap item `1` lokasi `1` (semua gerakan fixture tertanggal `2026-12-17`):

| Probe | Status | Rows | saldoAwal | saldoAkhir | Catatan exact |
| --- | ---: | ---: | ---: | ---: | --- |
| tanpa range | 200 | 9 | 0 | 18.999995… | baseline |
| `from=2026-12-01&to=2026-12-31` | 200 | 9 | 0 | 18.999995… | identik baseline |
| `from=2026-11-01&to=2026-11-30` | 200 | 0 | 0 | 0 | bulan sebelum data: kosong total |
| `from=2027-01-01&to=2027-01-31` | 200 | 0 | 18.999995 | 18.999995 | opening balance roll-forward: semua gerakan sebelum `from` terlipat ke saldoAwal |
| `from=not-a-date&to=2026-12-31` | **200** | 0 | 18.999995 | 18.999995 | string leksikografis: semua tanggal `< 'not-a-date'` sehingga terlipat; tidak ada validasi format |
| `from=2026-12-01&to=not-a-date` | **200** | 9 | 0 | … | semua baris masuk; tidak ada validasi format |
| `from=2026-12-31&to=2026-12-01` (terbalik) | **200** | 0 | 18.999995 | 18.999995 | tidak ada validasi urutan — kontras dengan accounting yang `400` |

Fakta struktural tambahan:

- UI kartu stok hanya menawarkan **Bulan** (select 1–12) + **Tahun** (input) + **Gudang** readonly; `0` input `type=date`; tidak ada label `Dari`/`Sampai`/`Per tanggal`. Granularitas arbitrer hanya bisa dicapai lewat API langsung.
- Server `getStockCard` sendiri mendukung `from`/`to` arbitrer dan rekonsiliasi `saldoAwal + totalMasuk - totalKeluar = saldoAkhir` terbukti konsisten di semua probe.
- Nuansa exact-money: ringkasan `saldoAwal`/`totalMasuk`/`saldoAkhir` pada response adalah **proyeksi float legacy** (baseline `saldoAkhir` terbaca `18.999995000000006` pada wire, sementara fold-opening path menghasilkan `18.999995` tepat); nilai exact scale-6 ada di field `qty_scaled`/evidence rows. Untuk kebutuhan opening-baseline archive-cutoff, sumber kebenaran harus kolom exact, bukan ringkasan float — konsisten dengan keputusan exact-money program.
- Export server CSV dengan rentang lebar `from=2016-01-01&to=2026-12-17` → `200`, 17 rows, ~1315 bytes, filename `kartu-stok-item-1-lokasi-1-2026-12-17.csv`; **tidak ada marker provenance/boundary/manifest** di dalam CSV.

### 7. Archive-cutoff current-state: laporan accounting

Evidence exact probe:

| Probe | Status | Fakta exact |
| --- | ---: | --- |
| trial-balance `from=2026-12-01&to=2026-12-17` | 200 | debit=credit=`19433462` minor, `balanced: true`, 19 rows akun |
| trial-balance `from=2016-01-01&to=2026-12-17` (10 tahun) | 200 | **total identik** dengan bulan berjalan karena semua data fixture memang dalam rentang; filter echo persis seperti query |
| trial-balance `from=2016-01-01&to=2016-12-31` (masa lalu saja) | 200 | semua total `"0"`; rows akun tetap 19 (akun aktif selalu tampil) |
| trial-balance rentang terbalik | **400** | `{"error":"invalid request","code":"validation"}` — `assertFilterDates` menolak `from > to` |
| income-statement 10 tahun | 200 | netRevenue `2950012`, expense `2083378`, netIncome `866634` |
| income-statement masa lalu saja | 200 | semua total `"0"`, sections kosong |
| balance-sheet `asOf=2016-12-31` | 200 | semua total `"0"`, `balanced: true` |
| balance-sheet `asOf=2026-12-17` | 200 | asset `866634` = currentEarnings, `balanced: true` |
| GL akun `1000` rentang 10 tahun | 200 | opening `0`, closing `2450006`, 5 rows |
| GL akun `1000` `from=2027-01-01` | 200 | **opening = closing = `2450006`, rows `0`** — opening balance GL memang roll-forward menjumlah semua baris sebelum `from` |

Fakta struktural penting untuk archive-cutoff:

- Semua laporan dijawab **murni dari tabel journal operasional saat ini**; tidak ada konsep arsip/boundary. Rentang 10 tahun diterima tanpa pagination/cap pada read-model aggregation (fixture kecil sehingga performa tidak terukur di sini — gate scaling-curve program tetap wajib).
- GL adalah satu-satunya laporan yang sudah mengimplementasikan semantik opening-balance roll-forward (`before: filter.from`) — pola yang sama yang dibutuhkan bridge archive-cutoff, tetapi saat ini opening-nya dihitung dari tabel yang sama, bukan dari baseline manifest T0.
- Export server `trial-balance/export` dan `income-statement/export` dengan rentang 10 tahun → `200`, CSV valid (21 dan 9 rows), filename harian (`neraca-saldo-2026-12-17.csv`); **tidak ada provenance boundary/manifest** dalam CSV. Report kind lain (GL, neraca, arus kas, posisi kas, valuasi, clearing) memakai fallback client-generated seperti valuasi.
- Inkonsistensi validasi terdokumentasi exact: accounting menolak rentang terbalik (`400`), kartu stok menerimanya silently (`200`).

### 8. Archive-cutoff current-state: piutang aging

Evidence exact probe terhadap invoice fixture `rcv_…` (documentDate `2026-12-17`, dueDate `2026-12-24`, outstanding `500006`):

| Probe `asOfDate` | Status | Item tampil? | daysOverdue | outstanding |
| --- | ---: | --- | ---: | ---: |
| `2026-12-17` (hari dokumen) | 200 | ya | 0 | `500006` |
| `2026-12-16` (**sebelum dokumen ada**) | 200 | **ya — tetap tampil** | 0 | `500006` identik |
| `2027-01-15` (masa depan) | 200 | ya | 22 | `500006` identik |
| `not-a-date` | **400** | — | — | `{"error":"asOfDate","code":"validation"}` |

Interpretasi exact:

- `asOfDate` **hanya** mengubah perhitungan `daysOverdue` atas proyeksi outstanding current (`receivable_outstanding_projection`); tidak ada rekonstruksi eksistensi dokumen maupun outstanding historis. Dokumen yang belum ada pada tanggal `asOf` tetap tampil dengan nilai current.
- Export `/api/piutang/open-items/export?asOfDate=2026-12-16` → `200` dengan filename `piutang-aging-2026-12-16.csv` — filename menghormati asOf, tetapi isi tetap baris proyeksi current; tidak ada manifest/provenance.
- UI open-items sama sekali tidak punya kontrol as-of/range: `0` input date, `0` select pada panel; copy hanya menyebut `Daftar dokumen open/partial per 17/12/2026`. Aging historis hanya bisa diminta lewat API langsung — dan seperti dibuktikan di atas, hasilnya bukan rekonstruksi historis.
- Fakta positif untuk WS-03: `source_type` `opening_balance` dengan lineage journal sudah ada pada read model piutang (`VALID_RECEIVABLE_LINKAGE_SQL`), sehingga mekanisme opening-baseline piutang memang sudah diantisipasi skema — yang belum ada adalah semantik as-of historis di atasnya.

### 9. Mobile nav budget dan console sweep

**Mobile nav: PASS.** 18/18 route owner-visible: closed `128px` vs budget `<180px` (margin `52px`); expanded `260px`; document overflow `0px` pada semua route — identik exact dengan r8, sehingga tidak ada delta baru untuk dianalisis. Catatan fixture-dependent wrapping device-id dari r8 tetap berlaku sebagai konteks variasi `113↔128px`.

**Console sweep: PASS scoped.** 18 route post-login: `errors=[]`, `pageErrors=[]`, `requestFailures=[]`, `httpErrors=[]`. Scope-note sama seperti r7/r8: console-error browser-native `Failed to load resource` pada harness utama adalah pasangan negative-path HTTP yang disengaja, bukan navigasi normal.

## Defect/gap implementation

### Defect baru round-9

**Tidak ada defect produk baru yang terbukti.** Semua temuan archive-cutoff di atas adalah **current-state yang didokumentasikan sesuai tugas** — bukan regression, karena memang belum ada implementasi bridge/boundary WS-03; owner belum membuka freeze implementation.

### Gap terdokumentasi untuk lane program berikutnya (bukan defect baru)

1. **Kontrol `Per tanggal` inventory-valuation tidak berfungsi** — UI mengirim `to` tetapi read model mengabaikannya; operator dapat salah mengira sedang melihat valuasi historis. Untuk archive-cutoff ini sekaligus berarti tidak ada jalur valuasi historis sama sekali.
2. **Validasi rentang kartu stok tidak ada** — input malformed/terbalik diterima silently dengan semantik leksikografis; kontras dengan accounting yang `400`.
3. **`asOfDate` piutang bukan rekonstruksi historis** — dokumen masa depan-relatif tetap tampil; outstanding selalu proyeksi current.
4. **Tidak ada export manifest/provenance pada CSV mana pun** — seluruh CSV (server maupun client-fallback) tidak membawa boundary/provenance metadata yang dibutuhkan evidence-proof archive-cutoff.
5. **Operator-copy gap backup r8 tetap di kode** — `safeValidationMessage` masih menyembunyikan reason exact di balik copy generic bila negative path drill/verify tersentuh; tidak lagi dieksersisi karena drill kini positive-pass.

## Relevansi terhadap gate program WS-03

Baseline current-state ini menjawab langsung beberapa pertanyaan gate `docs/ops/pre-migration-program-r2-2026-12.md`:

- **Opening-baseline correctness**: GL sudah punya semantik roll-forward opening; kartu stok punya saldoAwal lipat-gerakan (tetapi ringkasan berbasis float legacy — exactness harus dari kolom scale-6); inventory valuation sama sekali tidak punya konsep historis; piutang tidak punya rekonstruksi as-of. Bridge T0 tidak bisa mengandalkan endpoint apa pun apa adanya.
- **Bridge proof untuk reports**: laporan accounting rentang-panjang saat ini menjawab murni dari tabel operasional; setelah cutoff, jawaban yang sama membutuhkan bridge union archive+operasional yang belum ada, dan tidak ada pagination/cap protection pada aggregation path.
- **Evidence proof**: CSV ekspor tidak membawa provenance/boundary metadata; manifest-signed boundary perlu ditambahkan ke format ekspor jika ekspor menjadi bagian evidence.

## Kesimpulan

Round-9 **PASS dalam scope regression sweep** pada HEAD `3b30058`: tidak ada regression dari merge docs/tests/ops sejak r8, harness utama hijau (80 rows, 0 failure), baseline probe r8 hijau, dan drill backup kini positive-pass dengan bukti kriptografis lengkap. Probe arsip-cutoff mendokumentasikan current-state exact kelima permukaan target — inventory valuation, kartu stok, laporan accounting, piutang aging, dan export/range controls — termasuk pembedaan route-ada vs SPA-fallback, sebagai baseline untuk desain bridge WS-03 tanpa mengubah implementation surface yang frozen.
