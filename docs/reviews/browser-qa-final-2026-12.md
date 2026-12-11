# Browser QA final audit — KasirSendiri — 2026-12-11

## Ringkasan eksekutif

**Verdict akhir: HOLD. Signoff browser-quality lama tidak lagi berlaku untuk HEAD ini, dan re-signoff belum dapat diberikan.**

Alasan utama bukan money rendering atau customer-credit flow: keduanya memiliki evidence positif yang kuat pada scope yang berhasil dicapture. Alasan HOLD adalah regression operasional baru di backup:

1. `POST /api/backups` dari surface Backup gagal deterministic **HTTP 400** pada dua run harness unmodified.
2. Response server yang sebenarnya adalah: `protected backup signing key dependency is not configured; plaintext backup fallback is retired`.
3. UI Backup hanya menampilkan `Input belum valid. Periksa isian, lalu coba lagi.`, sehingga operator tidak melihat penyebab fail-closed yang sebenarnya.
4. Kegagalan ini menghentikan harness sebelum `backup-inventory` selesai dan sebelum seluruh refund journey serta auth login shell tercapture. Akibatnya evidence chain browser utama tidak lengkap.

Karena harness utama gagal dua kali berturut-turut pada titik yang sama, invariant penting dari signoff R2 — "harness browser utama unmodified pass end-to-end" — sudah tidak benar pada HEAD audit ini. Signoff lama karena itu **tidak dapat dianggap masih merepresentasikan reality**.

## Metadata audit

- Branch: `docs/browser-qa-final-audit`
- HEAD: `f8825bcfb0d2`
- Scope: audit-only. Tidak ada perubahan implementation, tidak ada push/merge/PR.
- Dependency setup: `npm ci` diperlukan karena `node_modules` belum ada; log `artifacts/qa/npm-ci-final-2026-12-11.log`.
- Repo verification: `npm run verify` pass, **1459/1459 test**, typecheck dan static exact-money check ikut pass; log `artifacts/qa/npm-verify-final-2026-12-11.log`.
- Browser: Chrome lokal lewat `playwright-core` harness repo.
- Screen reader/manual AT tidak diklaim. Evidence a11y adalah scanner DOM, keyboard-focus probe otomatis, layout measurements, dan screenshot review.

## Evidence artifacts utama

Audit artifacts yang dipertahankan:

- `artifacts/qa/run-matrix-final-pass1-2026-12-11/` — matrix run unmodified pertama; committed evidence mencakup `report.json`, `report.md`, `fatal-error.txt`, API/client logs, dan screenshots. Runtime fixture database/WAL dan bundled client tidak di-commit karena besar, volatile, dan reproducible dari harness.
- `artifacts/qa/run-matrix-final-pass2-2026-12-11/` — matrix run unmodified kedua dengan hasil dan batas evidence yang sama.
- `artifacts/qa/browser-qa-final-run-2026-12-11.log` — runner log pass1.
- `artifacts/qa/browser-qa-final-run2-2026-12-11.log` — runner log pass2.
- `artifacts/qa/final-supplemental-probe-2026-12-11.ts` — probe audit temporer yang disimpan sebagai evidence reproducibility.
- `artifacts/qa/final-supplemental-probe-2026-12-11.log` — runner log probe tambahan.
- `artifacts/qa/final-supplemental-evidence-2026-12-11/` — probe POS exact money, refund exact sen, customer exposure populated, dan backup error; termasuk `probe-results.json` plus screenshots.
- `artifacts/qa/npm-verify-final-2026-12-11.log` — verification baseline.

Probe tambahan tidak mengubah source/test harness. Probe memakai fixture database baru dan production client build hasil harness untuk mengisi gap evidence yang tidak dapat diperoleh karena matrix berhenti di backup.

## Hasil harness unmodified

`npm run test:browser` dijalankan dua kali tanpa modifikasi. Keduanya gagal pada titik yang sama:

```text
waiting for getByText('Buat salinan lokal').visible().first()
network-error: [setup-and-smoke] HTTP 400 /api/backups
```

Ringkasan kuantitatif dari `report.json` kedua pass:

| Metric | Pass1 | Pass2 |
| --- | ---: | ---: |
| Report pass | false | false |
| Surface/viewport tercapture sebelum fatal | 67 | 67 |
| Fatal failures | 1 | 1 |
| Anti-slop errors pada capture yang ada | 0 | 0 |
| Anti-slop warnings pada capture yang ada | 0 | 0 |
| Low-contrast findings | 0 | 0 |
| Horizontal overflow findings | 0 | 0 |
| Focus-check failures | 0 | 0 |
| Max mobile nav height | 134px | 149px |
| Mobile page scrollWidth di atas 390px | none | none |

Coverage yang berhasil dibuktikan pada kedua run mencakup route desktop+mobile berikut: kasir, stok, opname empty/count/approval-handoff, transfer, piutang, fraud, retur kasir/admin empty, pengguna, peran, kebijakan, perangkat, persetujuan, audit, akuntansi, backup empty, pelanggan, dan bukti. Interactive customer master/policy/hold journey juga tercapture sebelum matrix.

Coverage yang **tidak** lengkap karena fatal backup:

- `backup-inventory` desktop+mobile.
- Interactive refund return journey (`refund-cashier-cash-success`, `refund-cashier-external-claim-success`, `refund-admin-claim-verified-chain`, `refund-admin-reversal-chain`).
- `auth-login-shell` final capture.

Karena capture yang hilang berada setelah fatal error, tidak valid menyimpulkan area tersebut regression-free dari matrix run ini.

## Finding blocker

### BQ-F1 — High/blocker: manual backup create gagal deterministic; UI menyembunyikan root cause

Evidence matrix:

- `artifacts/qa/run-matrix-final-pass1-2026-12-11/fatal-error.txt`
- `artifacts/qa/run-matrix-final-pass1-2026-12-11/report.md`
- `artifacts/qa/run-matrix-final-pass2-2026-12-11/fatal-error.txt`
- `artifacts/qa/run-matrix-final-pass2-2026-12-11/report.md`

Evidence probe langsung:

- `artifacts/qa/final-supplemental-evidence-2026-12-11/probe-results.json`
- `artifacts/qa/final-supplemental-evidence-2026-12-11/screenshots/backup-manual-create-result-desktop.png`
- `artifacts/qa/final-supplemental-evidence-2026-12-11/screenshots/backup-manual-create-result-mobile.png`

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

UI yang terlihat operator hanya:

```text
Input belum valid. Periksa isian, lalu coba lagi.
```

Ini adalah kegagalan end-to-end nyata, bukan noise network. Tombol `Buat backup manual` tidak menghasilkan backup; inventory tetap kosong; harness timeout menunggu kontrol lanjutan `Buat salinan lokal`.

Dampak tambahan: copy screen Backup menyatakan byte backup tetap plaintext SQLite karena key custody masih terbuka, sedangkan server sekarang fail-closed dengan pesan bahwa plaintext fallback sudah retired. Copy dan perilaku backend saling bertentangan. Bahkan bila fail-closed adalah postur yang diinginkan, surface browser belum jujur/operasional: root cause tidak tersampaikan kepada operator dan copy masih menggambarkan model lama.

## Money rendering pasca exact cutover

Decision 0016 yang dipakai sebagai rubric:

- Accounting/backoffice/ledger/journal/piutang/audit: fixed dua desimal.
- Cashier/retail: trailing `,00` boleh disembunyikan.
- Nonzero sen tidak pernah boleh hilang.
- Formatting exact string-based, tidak melalui float display.

### Evidence retail/cashier — PASS dalam scope probe

Artifacts:

- `artifacts/qa/final-supplemental-evidence-2026-12-11/probe-results.json`
- `artifacts/qa/final-supplemental-evidence-2026-12-11/screenshots/cashier-exact-money-presubmit-desktop.png`
- `artifacts/qa/final-supplemental-evidence-2026-12-11/screenshots/cashier-exact-money-presubmit-mobile.png`
- `artifacts/qa/final-supplemental-evidence-2026-12-11/screenshots/cashier-exact-money-sale-success-desktop.png`

DOM evidence exact dari probe:

```text
SP-59  rautan kenko besar SP-59  1.000005  Rp12.000  0  Rp12.000,06
```

Payment summary:

```text
Total belanja Rp12.000,06
Total bayar Rp12.100
Kurang Rp0
Kembali Rp99,94
```

Success notice:

```text
Penjualan 1/JL/UTM/1226 tersimpan. Kembalian Rp99,94.
```

Ini membuktikan sekaligus:

- trailing zero sen disembunyikan: `Rp12.000`, `Rp12.100`, `Rp0`;
- nonzero sen tetap dua digit: `Rp12.000,06`, `Rp99,94`;
- input qty fractional scale-6 menghasilkan total minor exact tanpa pembulatan float yang terlihat di UI.

Catatan provenance: drawer menampilkan `legacy-only Rp100.000` pada screenshot POS. Ini tidak menyembunyikan sen dan tidak melanggar decision 0016; itu adalah label provenance transitional untuk drawer float. Namun label ini juga berarti audit tidak boleh mengklaim seluruh storage drawer sudah final exact-cutover, hanya bahwa input/display wire path browser memakai exact minor contract dan rendering sesuai rubric.

### Evidence refund — PASS dalam scope probe, tetapi external-claim regression belum dinilai matrix

Artifacts:

- `artifacts/qa/final-supplemental-evidence-2026-12-11/screenshots/refund-cashier-exact-sen-success-desktop.png`
- `artifacts/qa/final-supplemental-evidence-2026-12-11/screenshots/refund-cashier-exact-sen-success-mobile.png`
- `artifacts/qa/final-supplemental-evidence-2026-12-11/screenshots/refund-admin-chain-exact-sen-desktop.png`

Probe membuktikan cashier refund exact:

```text
refund server exact Rp12.000,06
```

Admin chain juga menampilkan nominal exact yang sama. Screenshot mobile cash refund menunjukkan nominal dan journal id wrap tanpa overlap visual yang terlihat. Namun ini **bukan** surface qris/external-claim yang menjadi residual R3 lama, dan scanner anti-slop tidak dijalankan pada probe supplemental. Karena matrix utama berhenti sebelum refund journey, R3 lama tetap **tidak dapat diverifikasi** pada HEAD ini.

### Evidence accounting/backoffice — PASS pada capture yang tersedia

Matrix pass1/pass2 membuktikan fixed dua desimal/nonzero sen pada surfaces berikut:

| Surface | Evidence visible text | Screenshot |
| --- | --- | --- |
| Opname count | `Rp49.504,95` | `run-matrix-final-pass1-2026-12-11/screenshots/opname-count-desktop.png`, `opname-count-mobile.png` |
| Piutang populated | `Rp5.000,06`, bucket `H-7`, status `open` | `run-matrix-final-pass1-2026-12-11/screenshots/piutang-desktop.png`, `piutang-mobile.png` |
| Bukti pembayaran | `Kredit/Piutang`, `Rp5.000,06` | `run-matrix-final-pass1-2026-12-11/screenshots/bukti-desktop.png`, `bukti-mobile.png` |
| Akuntansi | `Rp0,00` fixed dua desimal | `run-matrix-final-pass1-2026-12-11/screenshots/akuntansi-desktop.png`, `akuntansi-mobile.png` |
| Customer policy | `Rp1.250.000,50` | `run-matrix-final-pass1-2026-12-11/screenshots/customer-policy-customer-editor-lineage-desktop.png`, mobile pair |
| Customer credit evaluation | `Rp100.000,00` fixed dua desimal | `run-matrix-final-pass1-2026-12-11/screenshots/customer-credit-evaluation-exact-exposure-desktop.png`, mobile pair |
| Customer exposure populated | `Rp5.000,06`, `Dokumen terbuka 1` | `final-supplemental-evidence-2026-12-11/screenshots/customer-exposure-populated-desktop.png`, mobile pair |

Kesimpulan money rendering: pada evidence yang berhasil dicapture, tidak ada kasus nonzero sen yang disembunyikan dan tidak ada accounting surface yang kehilangan fixed dua desimal. Kesimpulan ini tetap scoped karena matrix tidak finish.

## Customer credit full flow

### Master/type/tier/contact/list — PASS pada capture matrix

Evidence di pass1/pass2 mencakup:

- global policy editor: `customer-policy-global-editor-desktop/mobile`
- tier policy editor: `customer-policy-tier-editor-desktop/mobile`
- custom type/tier settings: `customer-settings-custom-type`, `customer-settings-custom-tier`
- create customer dengan custom type/tier: `customer-detail-created-custom-type-tier-desktop/mobile`
- contact create/clear: `customer-contact-created`, `customer-contact-cleared`
- duplicate warning: `customer-duplicate-warning-created-desktop/mobile`
- validation draft preservation: `customer-policy-customer-validation`
- list filtered/reset: `customer-list-filtered-desktop/mobile`
- verification edit: `customer-detail-verification-edit-desktop/mobile`

Ini jauh lebih lengkap daripada audit lama dan memenuhi master/policy bagian sebagai flow browser nyata, bukan hanya static screen.

### Policy lineage dan exact money — PASS

`customer-policy-customer-editor-lineage` menunjukkan:

- `Kebijakan efektif dan lineage`
- `Override kebijakan customer`
- `sumber customer`
- `Rp1.250.000,50`
- `Tanpa limit`

Screenshot desktop memperlihatkan override maximum outstanding `Rp1.250.000,50`, maximum open documents `0`, sumber `customer`, dan action `Peringatan` dengan lineage tier/global.

### Evaluation — PASS pada capture matrix

`customer-credit-evaluation-exact-exposure` menunjukkan:

- `Evaluasi kredit proyeksi`
- `Exposure saat ini`
- `Butuh approval override`
- `Rp100.000,00`
- `Kredit pelanggan belum diaktifkan.`
- `Hash input`, `Hash policy`, `Sumber limit`

Ini membuktikan projected evaluation memakai server-side exposure contract dan menampilkan hash/provenance, bukan input openDocuments client.

### Hold — PASS pada capture matrix

`customer-hold-active` dan `customer-hold-cleared` desktop/mobile membuktikan:

- manual hold aktif dengan reason, setter metadata, dan copy batas dampak (`cash sale`, `pembayaran kewajiban` tidak diblokir);
- release hold dengan reason pelepasan;
- approval-request handoff bekerja sampai hold tersimpan/dilepas.

Network 403/401 yang tercatat di report adalah bagian handshake approval/fresh approver login dan tidak menjadi fatal event menurut harness; tidak ada indikasi hold flow gagal.

### Exposure populated — PASS lewat supplemental probe

Matrix customer journey terjadi sebelum piutang fixture dibuat, sehingga supplemental probe menambahkan bukti populated exposure end-to-end:

- sale credit exact `totalFinancedMinor: "500006"`;
- receivable document id ada di response;
- customer tab Kredit menampilkan `Exposure Rp5.000,06`, `Dokumen terbuka 1`, `Maks. overdue 0`, `Per tanggal 2026-12-11`;
- tab Evaluasi juga menampilkan exposure populated yang sama.

Screenshot:

- `customer-exposure-populated-desktop.png`
- `customer-exposure-populated-mobile.png`
- `customer-evaluation-exposure-populated-desktop.png`

Kesimpulan customer credit: master/policy/hold/exposure semuanya memiliki browser evidence positif. Tidak ada blocker baru ditemukan di flow ini.

## Regression a11y, mobile, contrast

Pada 67 surface/viewport yang berhasil tercapture di masing-masing pass:

- low-contrast findings: **0**;
- horizontal overflow findings: **0**;
- possible text overlap warnings: **0**;
- anti-slop errors: **0**;
- focus-check failures: **0**;
- mobile nav maksimum 134px/149px, di bawah budget 180px;
- mobile document scrollWidth tetap 390px pada viewport 390px;
- fraud desktop+mobile tetap menunjukkan `healthy`, `complete`, critical finding, dan tombol scan manual.

Ini berarti tidak ada regression a11y/mobile/contrast yang terdeteksi pada capture yang ada. Namun hasil ini tidak cukup untuk signoff penuh karena matrix berhenti sebelum backup-inventory dan refund captures. Khusus residual R3 lama pada refund external-claim mobile, statusnya di HEAD ini adalah **unverified**, bukan closed dan bukan newly reproduced.

## Penilaian terhadap signoff lama

| Dimensi | Hasil final audit |
| --- | --- |
| Harness unmodified end-to-end | **FAIL** — 2/2 run berhenti di backup HTTP 400. |
| Full capture matrix | **INCOMPLETE** — 67 surfaces per run, tetapi backup-inventory, refund journey, auth shell hilang. |
| Money rendering decision 0016 | **PASS scoped** — bukti retail/accounting kuat pada surface yang dicapture/probe. |
| Customer credit master/policy/hold/exposure | **PASS scoped** — full flow ter-browse, exposure populated dibuktikan supplemental. |
| A11y/mobile/contrast | **PASS scoped** — nol finding pada capture yang ada, tetapi coverage tidak lengkap. |
| Backup/drill UI | **FAIL** — create manual backup tidak operasional dan copy/root cause misleading. |
| Signoff lama | **TIDAK BERLAKU untuk HEAD ini** karena invariant harness pass end-to-end sudah patah. |

## Verdict dan rekomendasi

**Verdict: HOLD — jangan re-signoff.**

Re-signoff hanya boleh dipertimbangkan setelah lane implementasi terpisah:

1. Menyelesaikan konfigurasi/dependency protected backup signing/key/catalog pada server startup atau mengubah product decision secara eksplisit bila backup manual memang harus fail-closed.
2. Membuat UI Backup menyampaikan root cause fail-closed secara jujur dan membersihkan copy plaintext/legacy yang sudah bertentangan dengan backend.
3. Menjalankan ulang `npm run test:browser` unmodified sampai pass end-to-end; idealnya minimal dua run bersih karena regression ini deterministic 2/2.
4. Mengembalikan evidence refund journey lengkap, khususnya external-claim mobile, agar residual R3 dapat dinilai sebagai closed atau masih open.
5. Mempertahankan evidence money exact yang sudah positif: nonzero sen POS/refund/piutang/customer exposure dan fixed accounting decimals tidak boleh regress saat backup diperbaiki.

Audit ini tidak menemukan bukti bahwa money rendering atau customer-credit UI adalah penyebab hold. Evidence menunjukkan backup/evidence-chain regression adalah blocker utama.
