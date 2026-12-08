# Browser QA audit — KasirSendiri — 2026-12

## Ringkasan eksekutif

Verdict: **CONDITIONAL PASS dengan high-severity gaps**. Basis unit/typecheck kuat (`1073` test pass). Harness browser utama menunjukkan hasil split dalam dua run: **run pertama abort setelah 7/29 deterministic captures** karena HTTP 409 pada decision opname; **run kedua PASS penuh** untuk 29/29 deterministic captures plus interactive refund/auth captures. Artinya coverage utama kini ada, tetapi workflow opname memiliki race/flake nyata yang dapat memutus evidence chain dan berpotensi dialami user cepat.

Temuan paling material:

1. **High — workflow review opname memiliki intermittent version race/flake.** Run pertama gagal pada langkah `Terima SP-59` dengan HTTP 409 setelah hanya 7 capture; run kedua melewati langkah yang sama dan PASS. Server fail-closed dengan benar, tetapi UX membiarkan aksi kedua dikirim sebelum detail sesi selesai dimuat ulang, sehingga suite dan user cepat sama-sama berisiko melihat conflict spurious.
2. **High — beberapa tabel horizontal-scroll tidak dapat digulir keyboard dan tidak memiliki nama region.** Terbukti populated pada Audit dan Bukti; ini persis pola `scrollable-region-focusable` WCAG/axe yang sebagian sudah diperbaiki di layar lain tetapi belum distandarkan.
3. **Medium — layar Transfer mengalami horizontal page overflow pada mobile 390px bahkan dalam keadaan kosong** (`scrollWidth` 397px vs viewport 390px).
4. **High as product/coverage gap — tidak ada surface browser Fraud sama sekali di branch ini**: tidak ada route modul, tidak ada API client, tidak ada capture. Jadi konsistensi exact-money Fraud **unauditable**, bukan terbukti benar/salah.
5. **Medium — exact-money di opname/retur/piutang konsisten pada level source (`rupiahExactMinor`), tetapi bukti browser untuk sen non-zero belum cukup.** Capture opname populated masih menunjukkan fallback `tidak tersedia`; retur populated membuktikan minor-string path tetapi hanya nominal rupiah bulat; piutang tetap empty; fraud tidak ada UI.

Tidak ada file `src/` atau `tests/` yang diubah. Laporan ini audit-only.

## Ruang lingkup dan metode

Perintah yang dijalankan di worktree `docs-browser-qa-audit-bdb2c84a4028f59a`:

| Command | Hasil |
| --- | --- |
| `npm install --no-audit --no-fund` | pass, 27 packages |
| `npm test -- --test-name-pattern='browser'` | node test run selesai: **1073 pass / 0 fail** |
| `npm run test:browser` run 1 | **FAIL** setelah 7 capture smoke; artifacts dipreserve di `artifacts/browser-qa/first-run/` |
| `npm run test:browser` run 2 | **PASS** 29 deterministic captures + refund/auth journey; artifacts terbaru di `artifacts/browser-qa/latest/` |
| `node tests/browser-qa/attachment-evidence-smoke.ts` | **PASS**, artifacts di `artifacts/attachment-smoke/` |
| probe read-only ad hoc Playwright terhadap dev-server fixture | 32 route/viewport owner-empty captures + metrik di `artifacts/browser-qa/manual/audit.json` |

Catatan evidence quality:

- Harness utama memakai production client build dan Chrome system, jadi evidence-nya paling kuat.
- Probe ad hoc memakai Vite dev server dan fixture owner kosong; dipakai hanya untuk mengisi observasi viewport/scroll yang tidak sempat dicapai harness utama. Ia tidak diperlakukan sebagai bukti feature-complete.
- Semua capture utama adalah persona **owner**. Tidak ada capture cashier/admin terbatas/identity-only/read-only, jadi permission-driven rendering hanya bisa dinilai parsial.

## Evidence baseline harness utama

Run pertama (`artifacts/browser-qa/first-run/report.md`) mencatat `Pass: false` dan hanya 7 rows sampai `opname-count`. Run kedua (`artifacts/browser-qa/latest/report.md`) mencatat `Pass: true`, semua 29 deterministic surface/viewport rows, zero anti-slop errors/warnings, dan zero failures. Coverage terbaru juga mencakup 4 capture refund populated dan `auth-login-error`.

Ringkasan coverage production-pass terbaru:

- Desktop+mobile pass: kasir, opname empty, opname-count, opname-approval-handoff, retur empty kasir/admin, pengguna, perangkat, audit, akuntansi, backup-inventory.
- Desktop-only pass by design matrix: stok, transfer, piutang, peran, kebijakan, persetujuan, backup-empty.
- Populated refund pass: cashier cash success, cashier external-claim success, admin verified chain, admin reversal chain.
- Focus visible pada semua rows yang diberi `focusCheck`; tetapi focusCheck hanya first/limited keyboard evidence, bukan keyboard audit lengkap.
- Report tetap mencatat network error expected/negative-path: HTTP 409 pada opname posting yang memang diharapkan scenario approval-unconfirmed, HTTP 400 approvals, dan HTTP 401 login negative path. Mereka bukan failure karena visible anchors error-state tercapai.

Build client harness berhasil, tetapi bundle JS adalah **571.75 kB minified** dan Vite memberi warning chunk >500 kB. Ini bukan temuan fungsional browser-QA utama, tetapi layak dipertimbangkan sebagai follow-up performance/loading di luar audit ini.

## Temuan

### F1 — High: keputusan multi-baris opname memiliki intermittent stale-version race yang dapat meng-abort browser QA

**Evidence:**

- `artifacts/browser-qa/first-run/report.md` — failure `Baris diterima.` tidak muncul; HTTP 409 pada endpoint decision.
- `artifacts/browser-qa/first-run/fatal-error.txt` — stack di `captureSurface`, preparation step.
- `artifacts/browser-qa/first-run/screenshots/opname-count-desktop.png` dan `opname-count-mobile.png` — state `in_review` dengan tombol `Terima`/`Exclude` aktif di dua baris.
- `artifacts/browser-qa/latest/report.md` — run kedua melewati decision yang sama dan PASS, jadi ini intermittent race/flake, bukan deterministic failure.
- Rencana harness mengharapkan `Exclude BUKU-38` lalu `Terima SP-59` berurutan di `tests/browser-qa/smoke-plan.ts:88-94`.
- Runner menunggu teks transient lalu langsung melanjutkan click berikutnya di `tests/browser-qa/run.ts:434-442`.

**Analisis tersangka:**

- `run()` di `src/client/screens/OpnameScreen.tsx:54` memanggil `setNotice(ok)` **sebelum** `refreshList()` dan `open(detail.sessionId)` selesai. Harness/user dapat melihat notice “Baris dikecualikan.” sementara `detail.version` di closure/render masih lama.
- Tombol `Terima` dan `Exclude` di `src/client/screens/OpnameScreen.tsx:112` tidak memakai `disabled={busy}` dan mengirim `expectedSessionVersion: detail.version`.
- Hasilnya aksi kedua dapat membawa versi lama. Server menolak 409 fail-closed (bagus untuk integritas), tetapi UI menghasilkan error avoidable; pada run pertama harness gagal total, pada run kedua timing kebetulan aman.

**Rekomendasi (tanpa fix di lane ini):**

- Buat state decision baris tidak dapat diklik selama mutation/refresh berjalan, atau pastikan aksi berikutnya membaca detail terbaru.
- Jangan anggap notice transient sebagai sinkronisasi data; harness perlu anchor yang membuktikan version/row state terbaru.
- Setelah perbaikan, jalankan matrix berulang (minimal beberapa kali) karena pass tunggal tidak cukup untuk membuktikan race hilang.

### F2 — High: scrollable table regions tidak keyboard-focusable/named pada Audit dan Bukti

**Evidence:**

- `artifacts/browser-qa/manual/audit.json`:
  - `audit/desktop`: `.table-scroll` scrollWidth 724 > clientWidth 599, `tabIndex=-1`, tanpa `role`, tanpa `aria-label`.
  - `audit/mobile`: `.table-scroll` scrollWidth 784 > clientWidth 366, `tabIndex=-1`, tanpa `role`, tanpa `aria-label`.
- `artifacts/browser-qa/manual/screenshots/audit-mobile.png` — tabel audit jelas terpotong horizontal.
- `artifacts/attachment-smoke/screenshots/queue-mobile.png` — kolom `Aksi` antrean bukti terpotong di sisi kanan; pengguna mouse/touch masih dapat scroll, tetapi keyboard tidak punya region yang bisa menerima focus.
- Implementasi tersangka:
  - `src/client/screens/admin/AuditScreen.tsx:191` memakai `<div className="table-scroll">` tanpa `role`/`tabIndex`/`aria-label`.
  - `src/client/screens/admin/AttachmentsScreen.tsx:127`, `:147`, `:164`, `:181` memakai pola yang sama.
  - `.table-scroll` memang overflow horizontal di `src/client/styles.css:96`.
- Kontras positif: Devices dan Backup sudah memakai pola benar (`role="region"`, accessible name, `tabIndex={0}`), dan regression test existing mengunci pola itu.

**Rekomendasi:**

- Standarkan satu primitive/pola scroll-region bernama untuk semua tabel yang dapat overflow, bukan patch ad hoc per layar.
- Prioritaskan Audit, Attachments, lalu audit seluruh `table-scroll` populated di Accounting, Approvals, Piutang, Opname, dan Sales Return; banyak di antaranya belum terbukti scrollable hanya karena fixture kosong.

### F3 — Medium: Transfer mobile menyebabkan horizontal page overflow

**Evidence:**

- `artifacts/browser-qa/manual/audit.json`: `transfer/mobile` document `scrollWidth=397`, viewport `390`; offender utama `<table class="dense-table">` dengan `right≈397px`.
- `artifacts/browser-qa/manual/screenshots/transfer-mobile.png` — header `Keterangan` melewati tepi kanan dan halaman bergerak horizontal.

**Tersangka:**

- Tabel dirender langsung tanpa wrapper `.table-scroll` di `src/client/screens/TransferScreen.tsx:54-55`.
- Tidak ada responsive transformation seperti opname; document-level page yang overflow, bukan region internal.

**Rekomendasi:**

- Bungkus tabel dalam scroll region accessible atau redesign kolom mobile.
- Tambahkan transfer mobile ke smoke matrix; saat ini transfer desktop-only di `tests/browser-qa/smoke-plan.ts:97-102`.

### F4 — Medium: chrome/navigasi mobile menghabiskan sekitar 335px sebelum konten utama

**Evidence:**

- `artifacts/browser-qa/manual/audit.json`: `navHeight≈335px` pada semua mobile capture; sekitar 40% viewport 844px hilang sebelum konten.
- `artifacts/browser-qa/latest/screenshots/kasir-mobile.png`, `artifacts/browser-qa/manual/screenshots/retur-mobile.png`, dan `piutang-mobile.png` — 16 modul plus identity/user menu wrap panjang sebelum form pertama.
- Nav dirender penuh di `src/client/App.tsx:339-347`; CSS mobile hanya memperbolehkan wrap (`src/client/styles.css:1`, media sekitar `src/client/styles.css:27`).

**Rekomendasi:**

- Pertimbangkan nav mobile collapsible/horizontal-scroll/prioritas kontekstual tanpa menghapus akses modul.
- Uji first meaningful control kasir pada 390x844; scan/input harus terlihat sedini mungkin.

### F5 — High coverage/product gap: tidak ada browser surface Fraud

**Evidence:**

- Union route dan `CLIENT_MODULES` di `src/client/auth.ts:18-41` tidak memiliki route/label/permission Fraud.
- Smoke matrix `tests/browser-qa/smoke-plan.ts:39-197` tidak memiliki surface Fraud.
- Search client tidak menemukan screen/API client Fraud; fraud yang ada adalah backend (`src/fraud/*`) dan permission seperti `fraud.read`, tetapi tidak ada browser surface yang dapat diaudit.

**Rekomendasi:**

- Klarifikasi status produk: backend-only atau layar baru yang belum masuk client.
- Jika browser-facing, tambahkan route/module, API client, fixture seed, capture desktop+mobile, dan exact-money assertions.
- Jika backend-only, dokumentasikan eksplisit agar tidak tampak accidentally missing.

### F6 — Medium coverage gap: smoke matrix tidak mencakup mobile untuk beberapa modul dan tidak mencakup Bukti dalam matrix utama

**Evidence:**

- Desktop-only dalam matrix: stok (`smoke-plan.ts:47-53`), transfer (`:97-102`), piutang (`:103-109`), peran (`:134-141`), kebijakan (`:142-148`), persetujuan (`:157-163`), backup-empty (`:181-187`).
- Bukti ada sebagai module browser (`src/client/auth.ts:40`) tetapi tidak ada dalam smoke matrix utama. Harness terpisah `tests/browser-qa/attachment-evidence-smoke.ts` pass, tetapi tidak terintegrasi dalam `npm run test:browser` dan tidak menjalankan scanner anti-slop/focus yang sama.
- Kegagalan Transfer mobile F3 membuktikan desktop-only coverage menyembunyikan regression nyata.

**Rekomendasi:**

- Tambahkan mobile capture minimal untuk Transfer, Piutang, Stok, Persetujuan, Backup, dan Bukti.
- Integrasikan attachment smoke atau minimal jalankan scanner anti-slop/focus yang sama pada capture attachments.

### F7 — Medium evidence gap: exact-money benar di source, tetapi sen non-zero belum terbukti browser-end-to-end

**Evidence positif source-level:**

- Formatter canonical berada di `src/client/format.ts:17-23`: minor string tidak melalui floating point, ribuan dikelompokkan, sen non-zero selalu tampil, trailing `,00` disembunyikan untuk retail.
- `tests/format.test.ts` membuktikan contoh seperti `Rp15.000,53`, `Rp0,01`, nilai besar, dan accounting fixed-scale.
- Opname memakai `rupiahExactMinor` untuk total variance/line value di `src/client/screens/OpnameScreen.tsx:104` dan `:112-113`.
- Retur memakai `rupiahExactMinor` untuk total struk/refund di `src/client/screens/SalesReturnScreen.tsx` dan `src/client/screens/admin/SalesReturnsScreen.tsx`.
- Piutang memakai `rupiahExactMinor` untuk bucket/prioritas/sisa invoice di `src/client/screens/PiutangScreen.tsx:269`, `:275`, `:281`.

**Evidence/browser gap:**

- `artifacts/browser-qa/latest/screenshots/opname-count-desktop.png` dan mobile menunjukkan `Nilai` = `tidak tersedia` serta total `tidak tersedia lengkap`; fixture smoke tidak membuktikan format nominal exact di browser.
- Smoke piutang hanya empty state (`smoke-plan.ts:103-109`).
- Populated refund journey **sudah tercapai** pada run kedua: `artifacts/browser-qa/latest/screenshots/refund-cashier-cash-success-desktop.png` menampilkan `refund server exact Rp12.000`; `refund-admin-claim-verified-chain-desktop.png` menampilkan total refund `Rp12.000`, HPP reversal `Rp8.000`, line refund `Rp12.000`, dan nominal klaim `Rp12.000`. Ini bukti browser yang baik untuk minor-string path, tetapi semua nilai adalah rupiah bulat sehingga sen non-zero tetap belum terbukti.
- Fraud tidak memiliki UI (F5).

**Rekomendasi:**

- Setelah F1 diperbaiki, buat seeded browser scenario dengan sen non-zero, misalnya minor yang menghasilkan `Rp12.345,67`, untuk opname valuation, refund retur, outstanding piutang, dan fraud bila UI ada.
- Assert exact text dalam `visibleText`, bukan hanya screenshot.
- Pertahankan perbedaan yang disengaja: retail hide trailing `,00`; accounting fixed scale. Yang perlu dibuktikan adalah konsistensi dalam family screen yang sama.

### F8 — Medium test-infrastructure gap: contrast scanner browser utama di bawah standar WCAG AA untuk normal text

**Evidence:**

- Scanner hanya melaporkan `low-contrast` bila ratio `< 3` di `tests/browser-qa/render-analysis.ts:106-114`.
- WCAG AA membutuhkan 4.5:1 untuk teks normal dan 3:1 untuk large text/UI component.
- Harness utama run kedua mencatat zero warnings pada seluruh matrix, dan probe manual empty owner surfaces juga tidak menemukan contrast failure; tetapi threshold lemah + state/persona coverage terbatas berarti itu **bukan** contrast pass.
- Regression static existing menunjukkan tim sudah pernah menemukan ratio sekitar 4.456:1 yang gagal AA — persis kelas issue yang tidak ditandai scanner `<3`.

**Rekomendasi:**

- Naikkan scanner ke perhitungan 4.5/3 berdasarkan font size/weight, atau integrasikan axe-core pada capture production.
- Tambahkan populated/dark/disabled/selected-row states karena contrast sering muncul di state non-empty.

### F9 — Medium evidence gap: permission-driven rendering belum dapat dibuktikan via captures

**Evidence:**

- Matrix mendeklarasikan dirinya “deterministic owner-first” di `tests/browser-qa/smoke-plan.ts:33-38`; semua screenshot owner memperlihatkan semua 16 modul.
- Filtering module memang any-of permission di `src/client/auth.ts:24-41` dan `visibleModules` di `src/client/auth.ts:191-192`.
- Source-level permission gates terlihat granular pada Kasir, Opname, Retur, dan Piutang.
- Namun tidak ada capture untuk cashier read-only, cashier tanpa cost, admin tanpa decision power, identity-only admin, atau user tanpa `bootstrap.read`. Correctness rendering permission hanya plausible by code, belum browser-proven.

**Rekomendasi:**

- Tambahkan persona capture matrix minimal: cashier operasional, cashier tanpa `inventory.cost.read`, admin backoffice tanpa reversal/claim verification, identity-only admin tanpa bootstrap, dan user tanpa module permission.
- Untuk tiap persona assert nav yang hilang, empty-state permission, tidak ada form/action terlarang, dan tidak ada network 4xx/5xx yang berarti.

## Penilaian dimensi audit

### Screens tanpa capture coverage

- **Tidak ada sama sekali:** Fraud.
- **Ada harness terpisah tetapi tidak di matrix utama:** Bukti/Attachments.
- **Sudah tercapture pada production run kedua:** seluruh deterministic matrix, termasuk transfer, piutang empty, retur empty+populated refund, pengguna, peran, kebijakan, perangkat, persetujuan, audit, akuntansi, backup empty/inventory.
- **Mobile missing by design matrix:** stok, transfer, piutang, peran, kebijakan, persetujuan, backup-empty.
- **Masih missing oleh state/persona:** exact sen non-zero, piutang populated, non-owner permission personas, fraud surface.

### Accessibility

- Focus visible: bukti positif terbatas — semua rows production yang diberi `focusCheck` pass dan probe manual menemukan first focusable control visible di route empty. Ini bukan keyboard audit end-to-end.
- Scroll region: **fail confirmed** pada Audit/Bukti (F2), dengan risiko pola sama di tabel populated lain.
- Contrast: tidak ada failure terbukti pada capture yang tersedia, tetapi scanner terlalu lemah dan coverage tidak cukup untuk klaim pass (F8).
- Screen reader/manual AT dan axe-core/pa11y penuh: tidak dilakukan; jangan klaim conformance WCAG penuh.

### Mobile viewport

- Transfer: **fail confirmed** (F3).
- Nav density: **medium UX breakage** (F4).
- Kasir/opname/piutang/retur empty tidak menunjukkan document overflow dalam probe; retur populated mobile sudah pass pada harness, tetapi piutang populated belum diuji.

### Exact-money display

- Source consistency opname/retur/piutang: **good, canonical minor-string path**.
- Browser proof populated refund rupiah bulat: **present**; browser proof sen non-zero: **insufficient** (F7).
- Fraud: **unauditable/no surface** (F5).
- Opname current capture menunjukkan permission/cost fallback, bukan money-format proof.

### Permission-driven rendering

- Source gates exist and are granular.
- Browser proof: **owner-only**, hence insufficient (F9).
- Positive: hidden cost/book values in opname explicitly modeled rather than leaked, but screenshots do not yet prove low-privilege personas.

## Coverage matrix akhir

Legend evidence-quality:

- **A** = production harness capture, explicit state anchors + scanner/focus.
- **B** = real browser populated/pass tetapi harness terpisah atau scanner lebih lemah.
- **C** = manual/dev-server/empty-state only, atau production capture tanpa interaksi cukup.
- **D** = intended but missing due harness abort / no capture.
- **N/A** = no browser surface exists.

| Screen | Desktop evidence | Mobile evidence | Catatan verdict |
| --- | --- | --- | --- |
| Kasir empty | A pass | A pass | owner-only; populated sale/payment belum matrix |
| Stok | A pass | C manual empty | mobile tidak ada di smoke plan |
| Opname empty | A pass | A pass | owner-only |
| Opname count/review | A pass capture, no focusCheck | A pass capture, no focusCheck | money fallback visible; race intermittent F1 |
| Opname approval handoff | A pass | A pass | expected approval-unconfirmed error state captured |
| Transfer | A pass desktop-only | C manual empty **fail overflow** | harus masuk mobile matrix |
| Piutang empty | A pass desktop-only | C manual empty | populated/exact-money piutang belum ada |
| Retur kasir empty | A pass | A pass | populated refund covered separately |
| Retur kasir success/claim | A pass populated cash desktop | A pass populated external-claim mobile | nominal rupiah bulat; sen non-zero absent |
| Retur admin empty | A pass | A pass | chain/reversal covered separately |
| Retur admin chain/claim/reversal | A pass populated verified-chain desktop | A pass populated reversal-chain mobile | exact path proven for round-rupiah fixture |
| Fraud | N/A | N/A | tidak ada browser surface |
| Pengguna | A pass | A pass | owner-only; persona permission matrix absent |
| Peran | A pass desktop-only | C manual populated-owner | mobile tidak ada di smoke plan |
| Kebijakan | A pass desktop-only | C manual empty | mobile tidak ada di smoke plan |
| Perangkat | A pass | A pass | scroll-region pattern positive |
| Persetujuan | A pass desktop-only | C manual empty | mobile tidak ada di smoke plan |
| Audit | A pass capture, tetapi manual a11y **fail** | A pass capture, tetapi manual a11y **fail** | F2 confirmed outside anti-slop scanner |
| Akuntansi | A pass empty-filter state | A pass empty-filter state | exact accounting money belum populated |
| Backup empty | A pass desktop-only | C manual empty | mobile tidak ada di smoke plan |
| Backup inventory | A pass | A pass | inventory/action path captured |
| Bukti/attachments | B pass populated | B pass populated, tetapi visual clipping/a11y risk | harness terpisah pass; F2/F6 |
| Auth setup | C production screenshot | D | bukan matrix row |
| Auth login error | A pass desktop shell | D | negative path captured desktop-only |

## Prioritas rekomendasi

1. **Perbaiki/investigasi intermittent blocker F1 dahulu.** Pass tunggal tidak cukup; race ini sudah terbukti dapat meng-abort seluruh evidence chain.
2. **Standarisasi accessible scroll-region** dan tambahkan regression real-browser/axe untuk Audit + Attachments.
3. **Masukkan Transfer mobile ke smoke matrix** dan perbaiki overflow.
4. **Tambahkan exact-money seeded scenarios dengan sen non-zero** untuk opname/retur/piutang, lalu assert text exact.
5. **Tambahkan persona permission matrix** owner/cashier/admin terbatas.
6. **Klarifikasi Fraud browser scope.** Jika browser-facing, bangun coverage; jika tidak, dokumentasikan eksplisit.
7. **Perkuat contrast scanner** ke WCAG AA atau integrasikan axe.
8. **Rancang mobile navigation** agar first operational control tidak turun terlalu jauh.

## Kesimpulan

KasirSendiri sudah memiliki fondasi browser QA yang jauh lebih baik daripada tidak ada sama sekali: production harness nyata, explicit state anchors, screenshot artifacts, focus heuristic, network/runtime capture, dan harness attachments terpisah yang pass. Namun state saat ini belum cukup untuk klaim browser-quality pass. Satu intermittent race/stale-version di opname sempat memotong evidence chain pada run pertama meskipun run kedua pass; a11y scroll-region terbukti gagal pada populated surfaces; Transfer mobile benar-benar overflow; Fraud tidak memiliki surface browser; dan exact-money/permission correctness masih belum cukup dalam state sen non-zero/persona terbatas.

**Final verdict: CONDITIONAL PASS untuk smoke harness saat ini, tetapi HOLD untuk full browser-quality signoff — perbaiki/mitigasi F1–F3 dan lengkapi exact-sen + persona + fraud coverage sebelum UI browser dapat dianggap terverifikasi end-to-end.**
