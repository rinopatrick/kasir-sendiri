# Browser QA re-audit R2 pasca-fix — KasirSendiri — 2026-12

## Ringkasan eksekutif

**Verdict akhir: SIGNOFF untuk scope browser-quality re-audit ini.**

Empat blocker HOLD dari re-audit sebelumnya sekarang tertutup dengan evidence browser yang dapat dicek ulang:

1. **F5 closed**: Fraud sekarang punya surface browser desktop+mobile, scan health `healthy`, coverage `complete`, dan finding fraud nyata ter-render.
2. **F7 closed**: sen non-zero terbukti exact end-to-end untuk opname, refund, dan populated outstanding piutang (`Rp5.000,06`).
3. **R1 closed**: harness browser utama **tanpa modifikasi** sekarang pass end-to-end lima kali berturut-turut; tidak ada lagi kegagalan fatal Manual Hold sebelum matrix.
4. **R2 closed**: scanner WCAG AA melaporkan nol low-contrast finding di semua pass; warna pengganti berada di atas threshold bahkan pada background worst-case yang sebelumnya gagal.

Regression check juga pass: **F1–F4 dan F8 tetap closed**. `npm run verify` pass penuh **1274/1274 test**.

Satu residual lama tetap ada dan tidak disembunyikan: **R3 low**, possible text overlap pada `refund-cashier-external-claim-success/mobile`. Ini warning scanner, bukan error, tidak memutus evidence chain, dan bukan salah satu blocker HOLD sebelumnya. Saya tidak memperlakukannya sebagai blocker signoff, tetapi tetap perlu triage visual lane UI.

Audit ini **audit-only**: tidak ada perbaikan produk, tidak ada perubahan source/test harness yang di-commit. Script probe temporer dipakai hanya untuk menjalankan/mengekstrak evidence dan sudah dihapus; yang di-commit hanya laporan ini plus capture artifacts di `artifacts/qa/`.

## Metode dan batasan evidence

- Branch audit: `docs/browser-qa-reaudit-r2`.
- HEAD audit: `14b22406191b0b78f99406e00d33818f1d024777` (`14b2240`).
- Verifikasi repo: `npm run verify`; hasil **pass 1274/1274**, log di `artifacts/qa/npm-verify-r2-2026-12-09.log`.
- Harness utama `npm run test:browser` dijalankan **tanpa modifikasi** dan pass end-to-end. Run pertama disalin lengkap ke `artifacts/qa/run-matrix-pass1-unpatched-r2-2026-12-09/`.
- Harness yang sama diulang empat kali lagi tanpa patch/skip; semua pass. Evidence di:
  - `artifacts/qa/run-matrix-pass2-r2-2026-12-09/`
  - `artifacts/qa/run-matrix-pass3-r2-2026-12-09/`
  - `artifacts/qa/run-matrix-pass4-r2-2026-12-09/`
  - `artifacts/qa/run-matrix-pass5-r2-2026-12-09/`
- Pass1 menyimpan screenshot lengkap. Pass2–5 menyimpan `report.json`, `report.md`, `runner.log`, dan screenshot kunci fraud/piutang/opname; hasil repeatability dinilai dari report runner, bukan dari screenshot parsial.
- Rapid race probe opname khusus dijalankan 10 trial dengan interval terukur **11–16 ms**, lebih agresif daripada probe audit sebelumnya. Evidence di `artifacts/qa/race-probe-r2-2026-12-09/race-probe.json` plus screenshots.
- Attachment/Bukti populated smoke dijalankan dengan flow/assertion harness yang sama; satu ekstraksi read-only DOM ditambahkan untuk menyimpan metadata region a11y. Evidence di `artifacts/qa/attachment-smoke-r2-2026-12-09/`.
- Evidence contrast tambahan ada di `artifacts/qa/contrast-r2-2026-12-09.json`. Evidence utama R2 tetap scanner browser di lima matrix report; kalkulasi static hanya memeriksa boundary warna yang sebelumnya gagal.
- Screen reader manual AT **tidak diklaim**: evidence a11y di lane ini adalah DOM/keyboard/browser otomatis, bukan NVDA/VoiceOver.
- Untuk Fraud, scan dieksekusi oleh fixture harness melalui API sebelum capture, lalu hasilnya dibuktikan di browser. Tombol `Jalankan scan manual` terlihat di desktop+mobile, tetapi lane ini tidak mengklaim bahwa tombol itu sendiri sudah diklik sebagai journey interaktif terpisah.

## Status per item

| Item | Status R2 | Ringkasan verdict |
| --- | --- | --- |
| F1 race opname decision | **CLOSED — tetap closed** | 5 matrix pass bersih; 10/10 rapid aggressive trials hanya menghasilkan satu decision HTTP 200, nol 409, nol error. |
| F2 scrollable table regions Audit/Bukti | **CLOSED — tetap closed** | Audit dan tiga region Bukti populated tetap named `role="region"`, `tabIndex=0`, focusable, overflow internal. |
| F3 Transfer mobile horizontal overflow | **CLOSED — tetap closed** | Dokumen mobile tetap `scrollWidth=390` pada viewport 390; lebar tabel terkendali dalam region internal. |
| F4 mobile nav chrome terlalu tinggi | **CLOSED — tetap closed** | Nav mobile 134–149px, tetap jauh di bawah budget 180px. |
| F5 fraud coverage browser | **CLOSED** | Fraud desktop+mobile kini rendered dengan scan health `healthy`, coverage `complete`, finding critical nyata, dan capture di semua pass. |
| F6 smoke matrix coverage gaps | **CLOSED** | Matrix kini berjalan operasional tanpa skip dan mencakup Fraud; 42 deterministic surface/viewport states tercapture setiap run. |
| F7 sen non-zero e2e | **CLOSED** | Opname, refund cash/qris, dan populated piutang semua menampilkan sen non-zero exact di browser. |
| F8 WCAG AA contrast scanner | **CLOSED — tetap closed** | Scanner tetap memakai threshold AA dan berjalan di semua capture; sekarang hasil produknya juga bersih. |
| R1 evidence chain harness unmodified | **CLOSED** | Harness unmodified pass 5/5; tidak ada `fatal-error.txt`, tidak ada kegagalan Manual Hold sebelum matrix. |
| R2 customer policy contrast | **CLOSED** | Nol low-contrast finding di 5/5 pass; worst-case ratio baru 5.008412:1 versus threshold 4.5:1. |
| R3 refund mobile overlap | **OPEN — low residual, non-blocking** | Warning overlap yang sama masih muncul di setiap pass; perlu triage visual, tetapi tidak membatalkan signoff scope ini. |

## Detail evidence per item

### F5 — fraud coverage dieksekusi dan evidenced — **CLOSED**

Evidence utama:

- `artifacts/qa/run-matrix-pass1-unpatched-r2-2026-12-09/report.json`
- `artifacts/qa/run-matrix-pass1-unpatched-r2-2026-12-09/screenshots/fraud-desktop.png`
- `artifacts/qa/run-matrix-pass1-unpatched-r2-2026-12-09/screenshots/fraud-mobile.png`
- Evidence berulang di pass2–5 pada file `report.json` dan screenshot kunci masing-masing pass.

Pada desktop dan mobile, `visibleText` Fraud memuat:

- `Fraud`
- `Kesehatan scan`
- `healthy`
- `complete`
- `Temuan fraud`
- `af04.sensitive_change`
- `critical`
- `auth.user.create`
- `Jalankan scan manual`

Screenshot desktop menunjukkan scan health `healthy`, scan terakhir `#1`, status terakhir `complete`, dan dua baris finding critical untuk rule `af04.sensitive_change`. Screenshot mobile menunjukkan informasi yang sama dalam layout mobile; tabel finding berada dalam scroll region internal, bukan horizontal page overflow.

Semua 5 pass mempunyai hasil yang sama: `pass=true`, `failures=0`, dan Fraud desktop+mobile visible. Ini menutup gap audit sebelumnya di mana Fraud sama sekali tidak punya browser surface/coverage.

**Batasan scope:** evidence membuktikan scan dieksekusi oleh fixture dan hasilnya ter-render di browser. Evidence tidak mengklaim klik manual pada tombol `Jalankan scan manual` sebagai interaction journey terpisah.

### F7 — sen non-zero end-to-end lengkap — **CLOSED**

Evidence exact di `artifacts/qa/run-matrix-pass1-unpatched-r2-2026-12-09/report.json` dan screenshot pass1:

- **Opname**: `Rp49.504,95` terlihat pada `opname-count` desktop+mobile.
  - `screenshots/opname-count-desktop.png`
  - `screenshots/opname-count-mobile.png`
- **Refund tunai**: `Rp12.000,06` terlihat pada cashier success dan reversal chain.
  - `screenshots/refund-cashier-cash-success-desktop.png`
  - `screenshots/refund-admin-reversal-chain-mobile.png`
- **Refund/qris external claim**: `Rp24.000,12` terlihat pada claim verified chain.
  - `screenshots/refund-admin-claim-verified-chain-desktop.png`
- **Populated piutang**: `QA Piutang Sen`, bucket `H-7`, sisa `Rp5.000,06`, status `open` terlihat pada desktop+mobile.
  - `screenshots/piutang-desktop.png`
  - `screenshots/piutang-mobile.png`

Evidence piutang ini adalah gap utama yang sebelumnya membuat F7 hanya parsial. Sekarang populated outstanding piutang dengan sen non-zero benar-benar terlihat di browser, bukan hanya fixture backend. Karena opname, refund, dan piutang semua exact, F7 saya nilai closed penuh.

### R1 — evidence chain harness unmodified — **CLOSED**

Evidence utama:

- `artifacts/qa/run-matrix-pass1-unpatched-r2-2026-12-09/runner.log`
- `artifacts/qa/run-matrix-pass1-unpatched-r2-2026-12-09/report.json`
- `artifacts/qa/run-matrix-pass2-r2-2026-12-09/runner.log` sampai pass5

Hasil 5/5 run:

- `pass=true`
- `failures=[]`
- `surfaceCount=74`
- 42 deterministic surface/viewport smoke states tercapture
- nol low-contrast finding
- nol horizontal-overflow finding
- nol mobile-nav-height finding
- tidak ada `fatal-error.txt`
- `networkAndRuntimeEvents` memuat noise negative-path yang memang dieksplisitkan harness (401 login/me negatif, 403 hold sebelum approval, 409 opname posting negatif, 400 approval invalid); event ini tidak menggagalkan run dan tidak boleh dibaca sebagai runtime failure

Journey Manual Hold sekarang mencapai evidence akhir, dengan surface berikut ter-capture:

- `customer-hold-active`: `Manual hold`, `HOLD manual aktif`, alasan hold, metadata penyetel.
- `customer-hold-cleared`: `Tidak ada hold aktif`, `Hold dilepas`, alasan pelepasan.

Ini berbeda langsung dari R1 sebelumnya di mana harness unmodified berhenti sebelum matrix pada timeout Manual Hold. Tidak ada patch skip-hold atau modifikasi harness dalam lane R2 ini.

### R2 — contrast pass WCAG AA — **CLOSED**

Evidence utama:

- `artifacts/qa/contrast-r2-2026-12-09.json`
- `artifacts/qa/run-matrix-pass1-unpatched-r2-2026-12-09/report.json` sampai pass5

Hasil scanner browser:

- Total finding `low-contrast` per pass: **0, 0, 0, 0, 0**.
- Surface customer policy yang sebelumnya memuat copy offending tetap tercapture, tetapi tidak lagi memiliki low-contrast finding.

Kalkulasi supplemental untuk boundary yang sebelumnya gagal:

- Warna lama `#605a50` di atas `#d8d1c3`: **4.495941:1** — memang gagal AA normal text 4.5:1.
- Warna baru `#59534a` di atas `#d8d1c3`: **5.008412:1** — pass dengan margin nyata.
- Pada background terang lain yang dihitung, ratio baru lebih tinggi lagi.

Karena scanner browser yang menjadi evidence utama melaporkan nol violation di 5/5 pass dan boundary lama sekarang berada di atas threshold, R2 closed.

## Regression check F1–F4/F8

### F1 — race opname decision — **tetap CLOSED**

Evidence:

- `artifacts/qa/race-probe-r2-2026-12-09/race-probe.json`
- `artifacts/qa/race-probe-r2-2026-12-09/screenshots/race-trial-1.png` sampai `race-trial-10.png`
- Matrix pass1–5 `report.json`

Hasil rapid probe 10/10:

- Click interval terukur: `11,12,13,11,12,11,16,11,12,14` ms.
- Setiap trial hanya menghasilkan **1 response decision**, semuanya HTTP 200.
- HTTP 409 decision: **0/10**.
- Error/banner/console/pageerror: **0/10**.
- Final state konsisten di semua trial: item yang diklik pertama menjadi `excluded`; item kedua tetap `counted` sampai user melakukan aksi baru setelah refresh.

Matrix pass juga tidak menunjukkan HTTP 409 decision. Sequential approval handoff opname tetap tercapture desktop+mobile.

### F2 — scrollable table regions Audit/Bukti — **tetap CLOSED**

Evidence Audit:

- `artifacts/qa/race-probe-r2-2026-12-09/race-probe.json` → `a11y.auditMobile.tableRegions[0]`
  - `role="region"`
  - `ariaLabel="Daftar event audit"`
  - `tabIndex=0`
  - `scrollWidth=842`, `clientWidth=366`
  - `overflowX="auto"`
  - `focused=true`

Evidence Bukti populated:

- `artifacts/qa/attachment-smoke-r2-2026-12-09/smoke-report.json` pass tanpa failure/runtime error.
- `artifacts/qa/attachment-smoke-r2-2026-12-09/a11y-regions.json` berisi tiga region:
  1. `Antrean review bukti pembayaran`
  2. `Daftar alokasi non-tunai tanpa bukti`
  3. `Daftar penggunaan blob duplikat`
- Ketiganya `role="region"`, `tabIndex=0`, `overflowX="auto"`, focusable, dan memiliki accessible name Indonesia.
- Screenshot populated ada di `artifacts/qa/attachment-smoke-r2-2026-12-09/screenshots/`.

Caveat lama tetap berlaku tetapi tidak membuka ulang F2: masih ada inventory `.table-scroll` lain di luar Audit/Bukti yang bisa diaudit lebih luas di lane a11y lanjutan.

### F3 — Transfer mobile horizontal overflow — **tetap CLOSED**

Evidence:

- `artifacts/qa/race-probe-r2-2026-12-09/race-probe.json` → `mobile.transferMobile`
  - document `scrollWidth=390`, viewport `390`
  - region `Riwayat transfer`: internal `scrollWidth=385`, `clientWidth=366`
  - `overflowX="auto"`, `role="region"`, `tabIndex=0`
- Matrix pass1–5 juga melaporkan nol horizontal-overflow finding.

### F4 — mobile nav chrome — **tetap CLOSED**

Evidence:

- Probe R2 mobile nav height: **149px** pada Audit/Transfer/Kasir mobile.
- Matrix pass1–5 melaporkan nol mobile-nav-height finding; budget scanner tetap 180px.
- Nilai ini sedikit lebih tinggi daripada beberapa pengukuran 134px pada audit sebelumnya, tetapi masih jauh di bawah budget dan tidak menutup konten utama seperti kondisi awal ±335px.

### F8 — WCAG AA scanner — **tetap CLOSED**

Scanner tetap berjalan pada production-build browser capture dengan threshold WCAG AA. Kali ini scanner tidak hanya benar secara infrastruktur, tetapi juga menghasilkan produk bersih: nol low-contrast finding pada 5/5 matrix pass.

## Residual finding

### R3 — Low: possible text overlap pada refund external claim mobile — **OPEN, non-blocking**

Evidence:

- `artifacts/qa/run-matrix-pass1-unpatched-r2-2026-12-09/report.json`
- Warning: `refund-cashier-external-claim-success/mobile possible-text-overlap: "Rp24.000,12" overlaps "jrn_1966e210-b990-4328-a840-f13f0e9a7bce"`
- Warning yang sama muncul satu kali per pass.

Ini adalah warning overlap yang sama dengan residual audit sebelumnya. Scanner tidak menganggapnya error, evidence chain tetap pass, dan item ini bukan blocker HOLD yang diminta untuk re-audit. Namun secara visual tetap perlu triage lane UI, terutama karena nominal refund dan journal id keduanya informasi operasional penting.

## Penilaian dimensi akhir

| Dimensi | Hasil R2 |
| --- | --- |
| Race opname | **Pass kuat** — 5 matrix pass + 10 aggressive rapid trials bersih. |
| Accessibility keyboard/named regions | **Pass untuk scope F2**; manual AT tidak diklaim. |
| Mobile layout | **Pass untuk F3/F4**; nol horizontal page overflow dan nav compact. |
| Fraud browser surface/coverage | **Pass** — surface ada, scan complete, finding critical ter-render. |
| Coverage matrix | **Pass operasional** — 42 deterministic states tercapture tanpa skip. |
| Exact sen browser evidence | **Pass lengkap** — opname, refund, dan populated piutang exact. |
| WCAG contrast | **Pass** — scanner AA aktif dan produk bersih 5/5 pass. |
| Harness evidence chain | **Pass** — unmodified harness 5/5 pass end-to-end. |
| Repo verification | **Pass** — `npm run verify` 1274/1274. |

## Verdict akhir

**SIGNOFF.**

Tidak ada blocker tersisa untuk scope re-audit yang diminta. F5, F7, R1, dan R2 semua closed dengan evidence browser/artifak yang dapat dicek ulang; regression F1–F4/F8 tetap closed. Satu residual low R3 tetap terdokumentasi sebagai follow-up non-blocking, bukan disembunyikan atau dianggap selesai.
