# Browser QA re-audit pasca-fix — KasirSendiri — 2026-12

## Ringkasan eksekutif

**Verdict akhir: HOLD untuk full browser-quality signoff.**

Hasilnya membaik besar dibanding audit awal: race opname F1 tidak lagi ter-reproduce, a11y/mobile F2–F4 terbukti diperbaiki, matrix coverage desktop+mobile kini ada, scanner contrast sudah memakai threshold WCAG AA, dan sen non-zero sekarang benar-benar terlihat exact di browser untuk opname serta refund. `npm run verify` juga pass penuh: **1227/1227 test**.

Namun signoff belum bisa diberikan karena:

1. **F5 tetap terbuka**: tidak ada browser surface Fraud sama sekali. Premis “fraud surface baru masuk coverage” tidak benar di HEAD ini; yang ada hanya parity guard untuk surface Fraud di masa depan.
2. **Harness browser utama yang tidak dimodifikasi sekarang gagal deterministik sebelum matrix** pada journey Manual Hold customer: server mengembalikan HTTP 409 approval-required pasca perubahan approval-backed manual hold. Ini temuan baru R1.
3. **F7 hanya parsial**: sen non-zero sudah terbukti untuk opname dan refund, tetapi outstanding piutang populated dengan sen non-zero belum ada evidence browser.
4. Scanner WCAG AA yang sudah benar justru menemukan **contrast violation nyata** pada teks customer policy (`~4.4959:1`, di bawah `4.5:1`). Ini temuan baru R2.

Audit ini **audit-only**: tidak ada perbaikan produk, tidak ada perubahan source/test harness yang di-commit. Semua capture evidence berada di `artifacts/qa/`.

## Metode dan batasan evidence

- Branch audit: `docs/browser-qa-reaudit-postfix`, HEAD awal `d622e7f` (`origin/main`).
- Verifikasi repo: `npm run verify` di copy temporer worktree; hasil **pass, 1227/1227**, log di `artifacts/qa/npm-verify-2026-12-08.log`.
- Harness utama dijalankan dari copy temporer agar artifacts generated tidak menulis path repo di luar `artifacts/qa/`.
- Run pertama memakai harness **tanpa modifikasi** dan gagal sebelum matrix pada Manual Hold; evidence di `artifacts/qa/run-unpatched-2026-12-08/`.
- Karena R1 memblokir matrix, copy temporer harness dipotong hanya pada segmen journey Manual Hold yang baru memerlukan approval. Ini bukan fix dan tidak di-commit; tujuannya hanya mengaudit matrix downstream. Lima run matrix berikutnya pass. Evidence utama di `artifacts/qa/run-matrix-pass1-skip-hold-2026-12-08/` sampai `run-matrix-pass5-skip-hold-2026-12-08/`.
- Rapid race probe khusus opname dijalankan 10 kali dengan click jarak 13–18 ms. Evidence di `artifacts/qa/race-probe-2026-12-08/race-probe.json` plus screenshots.
- Attachment/Bukti populated smoke dijalankan; evidence di `artifacts/qa/attachment-smoke-2026-12-08/`.
- Screen reader manual AT tidak diklaim: audit keyboard/DOM/browser otomatis dilakukan, tetapi tidak ada bukti NVDA/VoiceOver dalam lane ini.

## Status per finding

| Finding | Status | Ringkasan verdict |
| --- | --- | --- |
| F1 race opname decision | **CLOSED** | Tidak ter-reproduce dalam 5 matrix pass + 10 rapid aggressive trials; nol HTTP 409 decision. |
| F2 scrollable table regions Audit/Bukti | **CLOSED untuk scope finding** | Audit dan Bukti populated kini named `role="region"` + `tabIndex=0`; residual inventory non-Audit/Bukti dicatat di bawah. |
| F3 Transfer mobile horizontal overflow | **CLOSED** | `transfer/mobile` document `scrollWidth=390` pada viewport 390 di semua matrix pass; overflow hilang. |
| F4 mobile nav chrome terlalu tinggi | **CLOSED** | Nav mobile turun dari ±335px menjadi 134–149px, di bawah budget 180px. |
| F5 tidak ada browser surface Fraud | **NOT CLOSED** | Tetap tidak ada route/module/screen/API client Fraud; smoke matrix tidak memuat fraud capture. |
| F6 coverage gaps smoke matrix | **CLOSED secara struktural, dengan caveat R1** | Matrix kini mencakup semua client module routes desktop+mobile termasuk Transfer mobile dan Bukti; tetapi harness unmodified tidak mencapainya karena R1. |
| F7 sen non-zero browser end-to-end | **NOT CLOSED — parsial** | Opname dan refund cash/qris non-zero sen terbukti exact; outstanding piutang populated sen non-zero belum dibuktikan. |
| F8 contrast scanner di bawah WCAG AA | **CLOSED sebagai infrastructure gap** | Scanner kini 4.5:1 normal / 3:1 large berbasis font metrics; hasilnya menemukan violation produk baru R2. |

## Detail evidence per finding

### F1 — race opname decision — **CLOSED**

**Perubahan terlihat di source post-fix:**

- `run()` di `src/client/screens/OpnameScreen.tsx` kini menunggu mutation, `refreshList()`, dan `open(detail.sessionId)` sebelum notice sukses ditampilkan.
- Tombol `Recount`, `Terima`, dan `Exclude` kini `disabled={busy}`.

**Evidence browser:**

1. Lima matrix pass berturut-turut:
   - `artifacts/qa/run-matrix-pass1-skip-hold-2026-12-08/report.json`
   - `artifacts/qa/run-matrix-pass2-skip-hold-2026-12-08/report.json`
   - `artifacts/qa/run-matrix-pass3-skip-hold-2026-12-08/report.json`
   - `artifacts/qa/run-matrix-pass4-skip-hold-2026-12-08/report.json`
   - `artifacts/qa/run-matrix-pass5-skip-hold-2026-12-08/report.json`
   - Semua `pass=true`, `failures=0`, dan **nol network event pada `/decision`**.
2. Rapid probe 10/10 trial:
   - `artifacts/qa/race-probe-2026-12-08/race-probe.json`
   - Click interval measured: `15,15,17,15,16,13,18,15,14,17` ms.
   - Setiap trial hanya menghasilkan **1 response decision HTTP 200**; click kedua terblokir oleh busy/disabled state, sehingga tidak ada request stale-version kedua.
   - HTTP 409 decision: **0/10**.
   - Final state konsisten: baris pertama yang diklik berubah (`excluded`), baris kedua tetap `counted` sampai user memicu lagi setelah refresh.
3. Harness matrix normal tetap membuktikan sequential flow `Exclude BUKU-38` lalu `Terima SP-59` berhasil setelah refresh; screenshots `opname-approval-handoff-*` ada di setiap run pass.

**Catatan metode:** matrix pass memakai copy temporer yang me-skip segmen Manual Hold karena R1. Patch temporer itu tidak menyentuh flow opname dan tidak di-commit.

### F2 — scrollable table regions Audit/Bukti — **CLOSED untuk scope finding**

**Audit:**

- `artifacts/qa/race-probe-2026-12-08/race-probe.json` → `a11y.auditMobile.tableRegions[0]`:
  - `role="region"`
  - `ariaLabel="Daftar event audit"`
  - `tabIndex=0`
  - `scrollWidth=842`, `clientWidth=366` — benar-benar scrollable pada mobile
  - `overflowX="auto"`
  - programmatic focus berhasil (`focused=true`)
- Matrix pass menandai focus keyboard `visible` untuk `audit/desktop` dan `audit/mobile`.

**Bukti/attachments populated:**

- `artifacts/qa/attachment-smoke-2026-12-08/a11y-regions.json` berisi tiga region populated:
  1. `Antrean review bukti pembayaran`
  2. `Daftar alokasi non-tunai tanpa bukti`
  3. `Daftar penggunaan blob duplikat`
- Ketiganya `role="region"`, punya accessible name bahasa Indonesia, `tabIndex=0`, dan dapat menerima focus.
- `artifacts/qa/attachment-smoke-2026-12-08/smoke-report.json` pass tanpa failure/runtime error; populated screenshots ada di folder yang sama.

**Residual caveat, bukan reopening F2:** masih ada banyak `.table-scroll` mentah di luar Audit/Bukti (misalnya Accounting, Approvals, customer panels, opname list/detail). Beberapa belum punya populated browser evidence yang membuktikan apakah region itu benar-benar overflow. Ini tetap inventory risiko a11y lanjutan, meski finding spesifik Audit/Bukti sudah tertutup.

### F3 — Transfer mobile horizontal page overflow — **CLOSED**

**Evidence:**

- Matrix pass 1–5: `transfer/mobile` selalu `scrollWidth=390` pada viewport `390`, `antiSlop errors=0`.
- `artifacts/qa/race-probe-2026-12-08/race-probe.json` → `mobile.transferMobile`:
  - document `scrollWidth=390`, viewport `390`
  - table internal `scrollWidth=385`, `clientWidth=366`
  - region bernama `Riwayat transfer`, `role="region"`, `tabIndex=0`
- Screenshot: `artifacts/qa/run-matrix-pass1-skip-hold-2026-12-08/screenshots/transfer-mobile.png`.

Overflow tidak lagi terjadi pada dokumen; konten lebar dikendalikan dalam scroll region.

### F4 — mobile nav chrome terlalu tinggi — **CLOSED**

**Evidence:**

- Matrix pass mayoritas `navHeight=134` untuk mobile; satu run menunjukkan `149`. Keduanya jauh di bawah evidence awal ±335px dan di bawah budget scanner 180px.
- Probe manual: `kasirMobile.navHeight=134`, `transferMobile.navHeight=134`, `auditMobile.navHeight=134`.
- Contoh screenshots: `kasir-mobile.png`, `transfer-mobile.png`, `audit-mobile.png` dalam matrix pass1.

Nav mobile kini horizontal-scroll/compact; konten utama muncul jauh lebih awal.

### F5 — tidak ada browser surface Fraud — **NOT CLOSED**

Ini tetap terbuka.

**Evidence negatif saat ini:**

- `src/client/auth.ts` tidak memiliki href/module Fraud di `CLIENT_MODULES`.
- Tidak ada screen client Fraud; satu-satunya file client yang memuat kata `fraud` adalah copy boundary di `AttachmentsScreen` yang justru mengatakan evidence bukan penilaian fraud.
- `tests/browser-qa/smoke-plan.ts` dan `tests/browser-qa/run.ts` tidak memiliki surface/capture Fraud.
- `src/identity/permission-registry.ts` sendiri masih menulis justification bahwa fraud read-models ada **“before any HTTP slice exists”**.
- Commit coverage expansion `eea8108` memang menambahkan parity guard masa depan, tetapi commit message-nya juga menyatakan fraud browser surface tidak ada sehingga capture fraud tidak dapat ditambahkan.

**Kesimpulan:** klaim/premis “fraud surface yang baru masuk coverage” tidak sesuai HEAD ini. Fraud tetap **unauditable dari browser**, bukan terbukti salah/benar. Jika produk memang backend-only sengaja, perlu keputusan produk terdokumentasi; jika browser-facing, F5 masih membutuhkan UI + capture desktop/mobile.

### F6 — smoke matrix coverage gaps — **CLOSED secara struktural, caveat R1**

**Evidence struktural:**

- `tests/browser-qa/smoke-plan.ts` kini memuat 20 surface owner-first, semuanya desktop+mobile = **40 deterministic surface/viewport states**.
- Mobile kini mencakup Stok, Transfer, Piutang, Peran, Kebijakan, Persetujuan, Backup, Bukti, dan lainnya.
- `tests/browser-qa-support.test.ts` punya parity guard yang menurunkan required desktop+mobile coverage langsung dari `CLIENT_MODULES`; bila Fraud suatu hari masuk module registry, guard gagal sampai capture-nya ada.
- Lima run matrix downstream pass: 68 total captured surfaces per run termasuk interactive customer/refund/auth captures.

**Caveat penting:** harness **tanpa modifikasi** tidak mencapai matrix pada HEAD ini karena R1. Jadi struktur coverage sudah benar, tetapi evidence chain operasional masih rusak sampai harness/manual-hold approval flow disesuaikan oleh lane implementasi.

### F7 — sen non-zero browser end-to-end — **NOT CLOSED; parsial kuat**

**Evidence positif yang sekarang kuat:**

- Opname:
  - fixture cost layer `Rp5.500,55`/unit dan variance `-9` menghasilkan exact `Rp49.504,95`.
  - `visibleText` matrix memuat `Rp49.504,95` pada `opname-count` desktop+mobile.
  - Screenshot evidence: `artifacts/qa/run-matrix-pass1-skip-hold-2026-12-08/screenshots/opname-count-desktop.png` dan `opname-count-mobile.png`.
- Refund tunai:
  - qty fractional `1.000005` × `Rp12.000` menghasilkan `Rp12.000,06`.
  - Teks exact ada pada cashier success dan admin reversal chain.
  - Evidence: `refund-cashier-cash-success-desktop.png`, `refund-admin-reversal-chain-mobile.png`.
- Refund/qris external claim:
  - qty fractional `2.000010` × `Rp12.000` menghasilkan `Rp24.000,12`.
  - Evidence: `refund-admin-claim-verified-chain-desktop.png`; screenshot juga menunjukkan qty `2.000010`, refund server `Rp24.000,12`, HPP `Rp16.000,08`, status klaim verified.
- Assertions bukan hanya screenshot: nominal exact masuk `visibleText` dan `report.json`.

**Gap tersisa terhadap rekomendasi audit awal:**

- `piutang` tetap hanya empty-state dalam smoke matrix; tidak ada populated outstanding piutang dengan sen non-zero.
- Fraud tidak dapat dinilai karena F5.
- Karena rekomendasi awal eksplisit memasukkan outstanding piutang, F7 saya nilai **parsial / belum closed penuh**, meskipun bukti opname+refund sudah exact end-to-end dan jauh lebih kuat dari audit awal.

### F8 — WCAG AA contrast scanner — **CLOSED sebagai infrastructure gap**

**Evidence scanner post-fix:**

- `tests/browser-qa/render-analysis.ts` kini memakai:
  - `4.5:1` untuk normal text
  - `3:1` untuk large text menurut definisi WCAG (`>=24px`, atau `>=18.66px` bold `>=700`)
  - fallback strict normal-text bila font metrics tidak ada
- `tests/browser-qa-support.test.ts` menguji boundary: ratio sekitar 4:1 gagal untuk normal text tetapi pass untuk large text; pesan finding menyebut threshold 4.5.
- Scanner berjalan pada setiap capture matrix production-build.

**Akibat penting:** scanner yang benar sekarang menemukan violation nyata R2. Jadi F8 sebagai **test-infrastructure gap** tertutup, tetapi contrast produk belum bersih.

## Temuan baru

### R1 — High: harness browser utama unmodified gagal sebelum matrix karena Manual Hold sekarang approval-backed

**Evidence:**

- `artifacts/qa/run-unpatched-2026-12-08/report.md`
- `artifacts/qa/run-unpatched-2026-12-08/fatal-error.txt`
- Fatal: timeout menunggu teks `Manual hold customer tersimpan.` di `captureCustomerJourney` (`run.ts:652`).
- Network evidence: HTTP 409 pada `POST /api/customers/<id>/hold`.
- Hanya 18 customer pre-matrix surfaces yang sempat tercapture; 40 deterministic matrix states tidak pernah mulai.

**Analisis audit:** perubahan approval-backed manual hold membuat ekspektasi lama harness (`Manual hold customer tersimpan.` langsung) tidak lagi valid. Client memang tampak memiliki jalur approval-request handoff, tetapi harness belum mengikuti flow itu. Ini bukan saya klasifikasikan sebagai bug produk pasti; yang pasti ini adalah **test-infrastructure/evidence-chain regression high** karena browser QA utama tidak dapat berjalan end-to-end tanpa modifikasi.

### R2 — Medium: WCAG AA contrast failure nyata pada teks customer policy editor

**Evidence:**

- `artifacts/qa/run-matrix-pass1-skip-hold-2026-12-08/report.md` memuat 21 warning `low-contrast` pada surface customer policy.
- Contoh teks:
  - `Kosong berarti tanpa limit; angka 0 tetap limit nol literal.`
  - `Pilih eksplisit: ikut level di atas, tanpa limit, atau nilai sendiri.`
- Scanner melaporkan `4.50:1` karena pembulatan 2 desimal, tetapi perhitungan warna static memberi `#605a50` di atas `#d8d1c3` = **4.495941:1**, yaitu di bawah WCAG AA `4.5:1` untuk normal text.
- Ini adalah boundary failure kecil tetapi nyata; tidak boleh dibulatkan menjadi pass.

### R3 — Low: possible text overlap pada refund external claim mobile

**Evidence:**

- `artifacts/qa/run-matrix-pass1-skip-hold-2026-12-08/report.md`:
  - `refund-cashier-external-claim-success/mobile possible-text-overlap: "Rp24.000,12" overlaps "jrn_ed9d82ab-d1b8-4139-84ed-fca1ab0f4335"`
- Severity scanner warning, bukan error; perlu triage visual oleh lane UI.

## Penilaian dimensi akhir

| Dimensi | Hasil re-audit |
| --- | --- |
| Race opname | **Pass kuat** untuk original repro dan aggressive rapid click. |
| Accessibility keyboard/named regions | **Pass untuk Audit/Bukti**; residual inventory table lain belum lengkap. |
| Mobile layout | **Pass untuk F3/F4**; tidak ada horizontal page overflow pada matrix; nav compact. |
| Fraud browser surface | **Fail/tidak ada surface**; F5 tetap terbuka. |
| Coverage matrix | **Struktur pass**, tetapi harness unmodified blocked oleh R1. |
| Exact sen browser evidence | **Opname/refund pass kuat**; piutang populated belum ada, jadi F7 parsial. |
| WCAG contrast scanner | **Scanner pass/closed**; produk punya violation R2. |
| Repo verification | `npm run verify` pass 1227/1227. |

## Verdict akhir

**HOLD — jangan berikan full browser-quality signoff.**

F1–F4 dan F8 closed; F6 structurally closed. Tetapi F5 tetap terbuka, F7 masih parsial, R1 memutus evidence chain harness unmodified, dan R2 adalah WCAG AA contrast violation nyata. Rekomendasi minimal sebelum signoff berikutnya:

1. Putuskan/implementasikan status Fraud browser surface; bila browser-facing, tambahkan UI + desktop/mobile capture. Bila backend-only, dokumentasikan keputusan produk dan keluarkan dari scope parity browser.
2. Perbaiki lane terpisah untuk harness/manual-hold approval flow agar `npm run test:browser` unmodified kembali mencapai matrix.
3. Tambahkan populated piutang sen non-zero ke capture matrix.
4. Perbaiki contrast `.form-note`/teks customer policy terhadap header/table background hingga ≥4.5:1.
5. Triage overlap mobile refund R3 dan residual `.table-scroll` non-Audit/Bukti.
