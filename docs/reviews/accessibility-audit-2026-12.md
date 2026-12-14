# Audit aksesibilitas WCAG 2.2 AA — POS KasirSendiri — 2026-12

## Ringkasan eksekutif

**Verdict: belum siap disebut conformant WCAG 2.2 AA.** Sistem sudah mempunyai fondasi yang jauh lebih baik daripada POS internal rata-rata — transaksi kasir dapat diselesaikan keyboard-only, kontrol bernama aksesibel, focus ring terlihat, modal relock mempunyai focus trap, dan teks aktif umumnya berkontras kuat. Namun audit menemukan **2 critical, 3 high, 4 medium, dan 3 low finding** yang tetap berdampak langsung pada operasi kasir/piutang/admin.

Dua critical finding yang harus diprioritaskan:

1. **Perubahan total transaksi, total bayar, kurang, kembali, dan keberhasilan scan tidak diumumkan secara programatik.** Kasir screen-reader dapat menekan tombol yang benar tetapi tidak mendapatkan hasil inti dari aksi scan/pembayaran tanpa menjelajah manual; hanya banner error/success akhir yang mempunyai live semantics.
2. **Tabel piutang yang overflow horizontal pada mobile tidak dapat di-scroll oleh pengguna keyboard sighted.** `.table-scroll` dipakai langsung tanpa `tabIndex`/role pada beberapa tabel, dan axe melaporkan `scrollable-region-focusable` serious pada viewport 390px.

Temuan high berikutnya berkaitan dengan operasi harian: focus jatuh ke `<body>` setelah drawer/relock flow, tidak ada mekanisme bypass untuk 18 link navigasi berulang, dan boundary input utama kasir/admin berada di bawah 3:1.

Yang penting untuk tidak disalahbaca:

- **Tidak ada bukti kegagalan contrast pada teks kontrol yang enabled.** Semua low-contrast text group yang terdeteksi pada run ini adalah kontrol `disabled`, yang memang dikecualikan dari SC 1.4.3. Ini bukan alasan membiarkan teks disabled hampir tak terbaca, tetapi tidak boleh dilaporkan sebagai violation AA.
- **Tidak ada kontrol enabled tanpa accessible name** pada surface yang diaudit.
- **Tidak ada animasi/transisi yang terdeteksi**, sehingga tidak ada pelanggaran reduced-motion aktif pada scope ini.
- Audit ini **bukan klaim uji screen-reader AT penuh**. Evidence announcement berasal dari DOM/role/live-region plus keyboard/browser instrumentation, bukan NVDA/JAWS/VoiceOver.

## Scope, lingkungan, dan metode

### Scope route/surface

Audit dijalankan pada build lokal production-like dari branch `audit/accessibility-cashier-ui` terhadap surface authenticated berikut:

| Area | Route hash | Viewport |
| --- | --- | --- |
| Kasir/POS | `#/kasir` | desktop 1366×768, mobile 390×844 |
| Piutang | `#/piutang` | desktop, mobile |
| Fraud | `#/fraud` | desktop, mobile |
| Admin Pengguna | `#/admin/users` | desktop, mobile |
| Admin Peran | `#/admin/roles` | desktop |
| Admin Perangkat | `#/admin/devices` | desktop |
| Admin Persetujuan | `#/approvals` | desktop |
| Admin Audit | `#/audit` | desktop, mobile |
| Admin Akuntansi | `#/admin/akuntansi` | desktop, mobile |
| Admin Backup | `#/admin/backup` | desktop |
| Admin Bukti | `#/admin/bukti` | desktop |
| Admin Retur | `#/admin/retur` | desktop |

Interaksi tambahan yang dieksekusi di browser nyata:

- login owner fixture `qaowner`;
- membuka sesi laci dengan input keyboard;
- scan item dan menambah line penjualan;
- mengisi nominal tunai exact dan menyimpan penjualan;
- memicu error scan;
- memunculkan overlay relock, menguji focus trap, lalu unlock;
- membuka detail fraud;
- membuka detail pengguna admin;
- mengurutkan Tab/Shift+Tab dan mengukur focus rectangle/outline pada Kasir, Piutang, Fraud, dan Admin Users.

### Evidence dan tooling

Evidence mentah utama ada di worktree ini:

- JSON gabungan: `artifacts/accessibility-audit/evidence.json`
- Screenshot surface dan interaksi: `artifacts/accessibility-audit/screenshots/`
- Harness audit lokal: `artifacts/accessibility-audit/audit.ts` — **bukan bagian yang diminta untuk di-commit**
- Fixture database audit: `artifacts/accessibility-audit/audit-fixture.db` — **bukan bagian yang diminta untuk di-commit**

Tooling:

- Chromium headless via `playwright-core` 1.65.1
- axe-core 4.10.2 diinjeksikan ke halaman authenticated
- DOM/instrumentation custom untuk accessible names, target rect, computed contrast, boundary input, live region, motion, horizontal overflow, focus order, dan focus visibility
- Kalkulasi contrast WCAG dari computed sRGB color menggunakan rumus relative luminance WCAG
- Screenshot visual desktop/mobile dan screenshot interaksi

### Batasan evidence

1. **Screen reader AT manual tidak diverifikasi.** Tidak ada klaim “terbaca benar di NVDA/VoiceOver”; klaim dibatasi pada semantics DOM yang menjadi input AT.
2. axe `incomplete` tidak diperlakukan sebagai violation. Beberapa `color-contrast` incomplete disebabkan element tertutup chrome/sticky atau state disabled; semua dicek manual/computed sebelum diputuskan.
3. Viewport mobile adalah emulasi Chromium 390×844, bukan device fisik Android/iOS.
4. Fixture menggunakan data audit, bukan database produksi. Ini cukup untuk struktur/interaksi POS, piutang, fraud, dan admin, tetapi tidak menguji volume data besar.
5. Audit ini read-only terhadap produk. Tidak ada remediation kode yang dijalankan di lane ini.
6. **Forced-colors/Windows High Contrast dan zoom browser 200% tidak diverifikasi sebagai pass manual.** Evidence mobile 390px dan computed contrast membantu, tetapi tidak menggantikan kedua uji tersebut. Karena itu laporan ini tidak mengklaim conformance penuh bahkan setelah finding critical/high ditutup; regression lanjutan harus menambahkannya.

## Evidence positif yang sudah kuat

1. **Keyboard-only sale benar-benar berhasil.** Flow login → buka laci → scan item `SP-59` qty exact `1.000005` → isi tunai `Rp12.000,06` → submit menghasilkan HTTP 201 dan sale ref `2/JL/UTM/1226`, change `Rp0`. Screenshot: `artifacts/accessibility-audit/screenshots/12-kasir-sale-success.png`.
2. **Focus indicator konsisten dan terukur.** Pada kontrol nyata yang diuji outline computed adalah `rgb(154,106,31)`, `solid`, `3px`, offset `2px`. Rasio focus ring: **4.18:1** pada background terang `#f3f1ec` dan **3.40:1** pada nav gelap `#24211c`, keduanya di atas 3:1. Dua `missingVisibleFocus` pada sequence Kasir/Fraud adalah stop `<body>` saat browser wrap document, bukan kontrol produk.
3. **Relock dialog semantically benar dan focus trap bekerja.** DOM memakai `role="dialog"`, `aria-modal="true"`, `aria-labelledby="relock-title"`; initial focus di password. Dua belas sampel Tab/Shift+Tab semuanya berada di dalam dialog. Screenshot: `artifacts/accessibility-audit/screenshots/20-relock-modal.png`. Source: `src/client/screens/AuthScreens.tsx:237-262` dan `:334-347`.
4. **Error/success terminal sudah memakai live semantics dasar.** Error scan: `<p class="error-banner" role="alert">Item tidak ditemukan. Scan/isi kode exact.</p>`. Success sale: `<p class="success-banner" role="status">Penjualan 2/JL/UTM/1226 tersimpan. Kembalian Rp0.</p>`. Source: `src/client/screens/KasirScreen.tsx:189-190`.
5. **Semua kontrol enabled yang terhitung mempunyai accessible name.** Total unnamed enabled controls = 0 pada semua surface run. Input scan/qty memakai wrapping visible label; payment input/select memakai label aksesibel seperti `Nominal Tunai`, `Nominal QRIS`, dan bank settlement.
6. **Detail fraud/admin memindahkan focus ke heading detail.** Fraud `#2` focus ke `<h2 tabindex="-1">Temuan fraud #2</h2>`; admin user focus ke `#user-detail-title`. Screenshot: `artifacts/accessibility-audit/screenshots/30-fraud-detail-focus.png` dan `artifacts/accessibility-audit/screenshots/31-admin-user-detail-focus.png`.
7. **Kontras teks enabled kuat.** Contoh measured pair: body `#59534a` di `#f3f1ec` **6.74:1**, di `#fffdf8` **7.48:1**, error `#6e170f` di `#fff1ef` **10.64:1**, success `#244d1d` di `#eff7e9` **8.89:1**, total-bar `#fffdf8` di `#24211c` **15.78:1**, nav `#f4efe6` di `#24211c` **14.00:1**.
8. **Tidak ada page-level horizontal overflow.** `documentElement.scrollWidth` sama dengan viewport pada semua capture: 1366/1366 desktop dan 390/390 mobile. Tabel lebar umumnya dikurung dalam scroll region internal.
9. **Core target kasir/fraud di atas minimum 24px.** Pada mobile, target kasir/fraud minimum terukur 26px tinggi; desktop minimum 30px. Input scan desktop 35px dan payment input 30px.
10. **Reduced motion tidak menemukan masalah aktif.** Probe menemukan 0 animation/transition yang berjalan pada surface audit. Tidak ada autoplay/parallax/carousel dalam scope.
11. **Bahasa dan zoom dasar benar.** `<html lang="id">` ada di `index.html`; viewport tidak memakai `maximum-scale=1`/`user-scalable=no`.

## Tabel ranked findings

| ID | Rank | Area | Jenis perbaikan | Ringkasan |
| --- | --- | --- | --- | --- |
| A11Y-01 | **Critical** | Kasir | Quick-fix kode, perlu desain announcement | Total/cart/payment state berubah tanpa live region/status announcement |
| A11Y-02 | **Critical** | Piutang mobile | Quick-fix | Tabel horizontal overflow tidak focusable/keyboard-scrollable |
| A11Y-03 | **High** | Kasir/relock | Quick-fix lokal | Focus jatuh ke `<body>` setelah buka laci dan setelah unlock relock |
| A11Y-04 | **High** | App shell | Structural | Tidak ada bypass block; `<main>` membungkus nav 18 link berulang |
| A11Y-05 | **High** | Forms global | Quick-fix token CSS | Boundary input/select utama di bawah 3:1; beberapa fill hampir menyatu |
| A11Y-06 | **Medium** | Kasir workflow | Structural UX focus | Loop keyboard setelah add/sale tidak kembali ke scan; sampai 30 Tab forward untuk scan ulang |
| A11Y-07 | **Medium** | SPA routing | Structural | `document.title` statis `KasirSendiri` untuk semua route/hash screen |
| A11Y-08 | **Medium** | Mobile shell | Structural | Nav mobile dipaksa satu baris horizontal-scroll; tidak wrap di lebar 390px |
| A11Y-09 | **Medium** | Semantics global | Quick-fix | `aria-label` dipasang pada generic `<div>` tanpa role di `.user-menu`, `.piutang-summary`, `.admin-action-block`, `.admin-form` |
| A11Y-10 | **Low** | Forms validation | Quick-fix | Field invalid scan tidak memakai `aria-invalid`/`aria-describedby`; error tidak terasosiasi programatik dengan input |
| A11Y-11 | **Low** | Mobile/touch admin-piutang | Quick-fix CSS | Checkbox row clickable height 19px; core controls lulus, tetapi density admin/piutang rapuh untuk touch |
| A11Y-12 | **Low** | Heading structure | Structural | Brand `KasirSendiri` adalah `<h1>` shell; Kasir tidak punya h1 halaman, sedangkan halaman lain punya dua h1 |

## Detail findings dan remediation

### A11Y-01 — Critical — perubahan total/cart/payment kasir tidak diumumkan

**Prinsip/criteria:** WCAG 2.2 SC 4.1.3 Status Messages (AA) untuk hasil aksi yang muncul tanpa perpindahan focus; dampak tugas: kasir screen-reader tidak dapat memverifikasi scan/total/pembayaran saat transaksi berjalan.

**Evidence terukur:**

- `dl.payment-summary` berisi `Total belanja`, `Total bayar`, `Kurang`, `Kembali`, tetapi DOM snapshot menunjukkan `role=""`, `ariaLive=""`, `insideLiveRegion=false`.
- `footer.total-bar` berisi `Total Rp0 Simpan Penjualan`, juga `role=""`, `ariaLive=""`, `insideLiveRegion=false`.
- Pada capture Kasir desktop/mobile, array `liveRegions` kosong di luar banner conditional.
- Setelah scan valid, line bertambah dan total berubah, tetapi tidak ada announcement “item ditambahkan/total baru”. Satu-satunya live feedback terminal adalah success/error banner setelah submit atau error scan.
- Evidence JSON: `artifacts/accessibility-audit/evidence.json`, key `surfaces[kasir].dom.totalCandidates` dan `interactions.sale`.
- Screenshot: `artifacts/accessibility-audit/screenshots/11-kasir-line-added.png`, `12-kasir-sale-success.png`, `kasir-mobile.png`.
- Source: ringkasan pembayaran biasa di `src/client/screens/KasirScreen.tsx:215-220`; `footer.total-bar` biasa di `src/client/screens/KasirScreen.tsx:237`. Tabel penjualan/pembayaran sendiri sudah benar memakai scroll region focusable di `:199-214`, sehingga masalahnya khusus status total, bukan tabel.

**Mengapa critical:** scan/total/tender/change adalah output inti POS. Banner success akhir memang benar `role="status"`, tetapi itu hanya mengumumkan akhir transaksi. Selama transaksi berjalan, screen-reader user tidak tahu apakah scan berhasil, total sudah benar, atau pembayaran masih kurang tanpa meninggalkan input dan menjelajah DOM — tidak layak saat antrean ramai.

**Remediation quick-fix:**

1. Buat satu visually-hidden live region stabil yang selalu mounted, misalnya `<p className="sr-only" role="status" aria-live="polite">`.
2. Update isinya hanya pada event bermakna, bukan setiap keystroke:
   - line berhasil ditambah: `Ditambahkan SP-59. Total Rp12.000,06.`
   - pembayaran di-commit/cukup: `Total bayar Rp12.000,06. Kembali Rp0.`
   - pembayaran kurang saat submit/validasi: `Kurang Rp…`.
3. Hindari live-update per digit saat kasir mengetik nominal; update setelah blur/Enter/debounce pendek agar tidak noisy.
4. Pertahankan `role="alert"` untuk error blocking dan `role="status"` untuk success akhir.

**Structural follow-up:** definisikan pola announcement POS yang konsisten untuk scan, void/refund, hold/resume, payment delta, dan error; uji dengan NVDA+Chrome karena dukungan dynamically-inserted status berbeda-beda.

---

### A11Y-02 — Critical — tabel piutang mobile scrollable tetapi tidak keyboard-accessible

**Criteria:** WCAG 2.2 SC 2.1.1 Keyboard (A); axe `scrollable-region-focusable` serious.

**Evidence:**

- axe violation pada `piutang/mobile`:
  - rule `scrollable-region-focusable`
  - impact `serious`
  - target `.table-scroll`
  - HTML `<div class="table-scroll">`
  - failure: `Element should have focusable content / Element should be focusable`
- Pada mobile 390px, kolom piutang memang berada dalam region horizontal-scroll. Pengguna keyboard sighted tidak punya cara focus region tersebut untuk Arrow/horizontal scroll.
- Source menunjukkan `.table-scroll` dipakai langsung, bukan `TableScrollRegion`:
  - `src/client/screens/PiutangScreen.tsx:274` tabel prioritas follow-up
  - `src/client/screens/PiutangScreen.tsx:279` tabel dokumen bucket
  - `src/client/screens/PiutangScreen.tsx:363` tabel recipients
- Komponen yang benar sudah ada: `src/client/TableScrollRegion.tsx:3-4` mengembalikan `<div className="table-scroll" role="region" aria-label={label} tabIndex={0}>`.
- Screenshot: `artifacts/accessibility-audit/screenshots/piutang-mobile.png`.
- Evidence JSON: `surfaces` entry `piutang/mobile`, `axe.violations[0]`.

**Remediation quick-fix:**

- Ganti semua raw `<div className="table-scroll">` di Piutang dengan `<TableScrollRegion label="...">` yang deskriptif, contoh `Prioritas follow-up piutang`, `Dokumen dalam bucket`, dan `Recipient pengingat piutang`.
- Setelah perubahan, pastikan region muncul di Tab order, focus ring terlihat, dan keyboard horizontal scroll bekerja.
- Tambahkan regression browser check yang memfailkan `.table-scroll` overflow tanpa `tabIndex=0`/role ketika tidak berisi kontrol focusable.

**Structural follow-up:** audit seluruh codebase untuk raw `.table-scroll` lain dan konsolidasikan ke satu komponen; jangan mengandalkan konvensi CSS class saja.

---

### A11Y-03 — High — focus jatuh ke `<body>` setelah drawer/relock flow

**Criteria:** WCAG 2.2 SC 2.4.3 Focus Order (A) sebagai focus-management failure; dampak tugas keyboard sangat nyata pada flow kasir bersama/shared counter.

**Evidence terukur:**

- Setelah membuka laci, active element adalah `html > body`, bukan input scan atau kontrol lanjutan. Screenshot/focus state: `artifacts/accessibility-audit/screenshots/10-kasir-drawer-opened-focus.png`.
- Setelah unlock relock, active element kembali `html > body`. Screenshot/focus state: `artifacts/accessibility-audit/screenshots/21-after-relock-unlock-focus.png`.
- Relock sendiri men-trap focus dengan benar; masalahnya terjadi saat overlay hilang.
- Source drawer conditional di `src/client/screens/KasirScreen.tsx:167-181`; saat sesi berubah, form drawer unmount tanpa focus handoff.
- Source relock overlay conditional/unmount berada di shell `src/client/App.tsx` dan dialog `src/client/screens/AuthScreens.tsx:334-347`.

**Impact:** kasir keyboard harus mencari ulang posisi setelah aksi yang umum terjadi di awal shift dan setelah pergantian pengguna. Ini bukan sekadar paparan tambahan: focus ke `<body>` berarti sequence berikutnya bergantung pada posisi dokumen/browser wrap dan dapat melewati seluruh nav berulang sebelum kembali ke workflow.

**Remediation quick-fix:**

1. Setelah drawer berhasil dibuka/ditutup, pindahkan focus ke input scan `scanInputRef.current?.focus()` setelah commit refresh.
2. Setelah relock unlock, kembalikan focus ke trigger/context yang masih ada. Bila trigger hilang/disabled, fallback yang eksplisit: input scan untuk `#/kasir`, atau `<h1>`/main route aktif untuk route lain.
3. Gunakan pola post-commit yang sudah ada di admin (`usePostCommitFocus`) daripada timeout ad hoc.

**Structural follow-up:** bentuk satu focus-restoration contract untuk overlay shell: simpan trigger saat open, restore saat close, fallback deterministic bila trigger unmount.

---

### A11Y-04 — High — tidak ada mekanisme bypass untuk 18 link navigasi berulang

**Criteria:** WCAG 2.2 SC 2.4.1 Bypass Blocks (A).

**Evidence:**

- DOM scan pada semua surface: `skipLinks=0`.
- Navigasi modul berisi 18 link berulang (`Kasir`, `Stok`, `Opname`, `Transfer`, `Piutang`, `Fraud`, `Pelanggan`, `Retur`, `Retur Admin`, `Pengguna`, `Peran`, `Kebijakan`, `Perangkat`, `Persetujuan`, `Audit`, `Akuntansi`, `Backup`, `Bukti`) plus aksi user.
- App shell memakai `<main className="app-shell">` yang membungkus nav dan seluruh module screen; nav berada di dalam main landmark. Source: `src/client/App.tsx:342-345`.
- Dalam Tab sequence Kasir, setelah wrap/browser-chrome stop, link nav menempati stop 13–30 sebelum aksi user; dalam Fraud stop 7–24. Ini repeated block yang signifikan.
- Evidence JSON: `keyboard.kasir.stops`, `keyboard.fraud.stops`, `surfaces[*].dom.landmarks`.

**Impact:** login Kasir memang autofocus ke scan sehingga first-run cashier flow terbantu, tetapi setiap focus reset/route change/unlock memaksa keyboard user melintasi nav panjang. Landmark `main` juga tidak membantu sebagai titik lompat karena `main` dimulai sebelum nav, bukan sebelum konten modul.

**Remediation structural:**

1. Tambahkan skip link pertama di body: `Lewati ke konten utama`.
2. Ubah shell menjadi `<div className="app-shell">`; letakkan `<nav>` di luar `<main>`, lalu bungkus module screen aktif dalam `<main id="main-content">` atau beri target `<div id="main-content" tabIndex="-1">` bila restruktur besar belum memungkinkan.
3. Pada route change, update document title dan pindahkan focus ke h1/main konten, bukan membiarkan focus di link lama/body.

**Quick-fix sementara:** skip link ke anchor konten kasir/screen aktif sudah lebih baik daripada tidak ada, tetapi struktur landmark tetap harus dibenarkan agar AT tidak salah mengartikan nav sebagai bagian utama konten.

---

### A11Y-05 — High — boundary input/select utama di bawah 3:1

**Criteria:** WCAG 2.2 SC 1.4.11 Non-text Contrast (AA) untuk visual information required to identify UI components.

**Evidence measured:**

- Input scan dan qty Kasir:
  - border `#8f8778` terhadap panel `#e7e2d8`: **2.76:1**
  - fill `#fffdf8` terhadap panel `#e7e2d8`: **1.27:1**
  - selector: `form.scan-form > label:nth-of-type(1) > input` dan `label:nth-of-type(2) > input`
- Input `Nama bank` dan select `Jenis bank` pada payment panel:
  - border **2.76:1**, fill **1.27–1.29:1**
- Filter Akuntansi/Retur pada panel beige:
  - border **2.76:1**, fill **1.27:1**
- Admin forms pada panel `#eeeae1`:
  - border **2.96:1**, fill **1.18:1**
- Distinct boundary selectors terukur: 28; contoh meliputi Username, Nama tampilan, Password sementara, Mode scope, Key role, Nama perangkat, Dari/Sampai, Lokasi/Status/Settlement.
- Evidence JSON: `surfaces[*].dom.controlBoundaries`.
- Screenshot contoh: `artifacts/accessibility-audit/screenshots/kasir-mobile.png`, `artifacts/accessibility-audit/screenshots/admin-users-mobile.png`, `artifacts/accessibility-audit/screenshots/admin-akuntansi-mobile.png`.

**Impact:** pada layar kasir yang sering terang/reflective, boundary input adalah satu-satunya indikator visual di mana kasir harus menyentuh/mengetik. Ini terutama penting untuk low vision dan untuk membedakan field dari panel.

**Remediation quick-fix:**

- Naikkan token border neutral ke minimal `#77705f` atau lebih gelap. Terhadap `#e7e2d8`, `#77705f` terukur **3.81:1**; terhadap `#eeeae1` **4.10:1**.
- Alternatif: pertahankan warna border tetapi tambah indikator boundary kedua yang ≥3:1, misalnya shadow/outline yang jelas, bukan fill putih yang hanya 1.27:1.
- Uji forced-colors/high-contrast setelah token diubah; jangan mengandalkan warna saja.

**Catatan:** failure ini berbeda dari text contrast. Teks input/value sendiri umumnya gelap dan lulus.

---

### A11Y-06 — Medium — loop keyboard kasir tidak kembali ke scan setelah add/sale

**Sifat:** bukan kegagalan normatif tunggal yang pasti, tetapi failure terhadap requirement operasional owner: kasir harus efisien tanpa mouse saat ramai. Berkaitan dengan SC 2.4.3 sebagai focus-order ergonomics.

**Evidence terukur:**

- Setelah line ditambahkan, focus tetap pada tombol `Tambah`.
- Setelah sale success, focus tetap pada input `Nominal Tunai`.
- Untuk mencapai scan input lagi setelah sale/error scan dalam sequence forward, probe memerlukan **30 Tab** (`scan error reach true 30`).
- Setelah membuka laci, scan input memang dapat dicapai dalam 2 Tab, tetapi itu karena focus reset bukan focus handoff yang disengaja.
- Screenshot: `artifacts/accessibility-audit/screenshots/10-kasir-drawer-opened-focus.png`, `artifacts/accessibility-audit/screenshots/11-kasir-line-added.png`, `artifacts/accessibility-audit/screenshots/12-kasir-sale-success.png`, `artifacts/accessibility-audit/screenshots/13-kasir-scan-error.png`.

**Impact:** scanning adalah tight loop. Pada POS, interaksi ideal adalah scan → tambah → scan berikutnya tanpa berpikir tentang arah Tab/Shift+Tab. Focus yang tetap di tombol/payment membuat operator keyboard harus navigasi balik manual setiap transaksi.

**Remediation structural UX:**

- Setelah line berhasil ditambahkan: kembalikan focus ke scan input dan select isi input agar scan berikutnya menimpa kode lama.
- Setelah sale tersimpan: reset transaksi lalu focus scan input untuk sale berikutnya.
- Setelah error scan: pertahankan/kembalikan focus di scan input, select input agar kasir dapat langsung rescan.
- Pertahankan shortcut Enter yang sudah ada; jangan menambah shortcut custom yang tidak terdokumentasi.

---

### A11Y-07 — Medium — document title statis untuk semua hash route

**Criteria:** WCAG 2.2 SC 2.4.2 Page Titled (A) dalam konteks SPA route yang mengganti seluruh tujuan layar.

**Evidence:**

- `index.html` memuat `<title>KasirSendiri</title>`.
- DOM capture Kasir, Piutang, Fraud, dan semua admin surface menunjukkan title yang sama `KasirSendiri`.
- Tidak ada evidence route handler mengupdate `document.title`.

**Impact:** user yang membuka beberapa tab/window, memakai history/AT, atau berpindah task tidak mendapatkan nama konteks yang bermakna. Screen reader juga tidak mendapat perubahan konteks saat hash route berpindah.

**Remediation structural:**

- Update title per route, misalnya `Kasir — KasirSendiri`, `Piutang — KasirSendiri`, `Pengguna Admin — KasirSendiri`.
- Lakukan bersamaan dengan focus route change ke h1/main (A11Y-04).
- Regression test: assert `document.title` berubah untuk minimal Kasir, Piutang, Fraud, Admin Users.

---

### A11Y-08 — Medium — nav mobile dipaksa horizontal-scroll alih-alih wrap

**Criteria:** risiko/kegagalan WCAG 2.2 SC 1.4.10 Reflow (AA) pada lebar mobile; nav text tidak termasuk exception data table/map/diagram.

**Evidence:**

- Pada capture `artifacts/accessibility-audit/screenshots/kasir-mobile.png` 390px, hanya sebagian link nav terlihat (`Kasir`, `Stok`, `Opname`, `Transfer`, `Piutang`, `Fraud`, dan awal link berikutnya); sisanya memerlukan scroll horizontal internal.
- CSS mobile untuk `.module-nav-links` memakai flex satu baris dan `overflow-x:auto` daripada wrapping. Ini terlihat langsung pada screenshot mobile semua surface.
- Page-level scroll tetap 390/390, jadi ini bukan overflow dokumen; masalahnya adalah repeated nav menjadi dua dimensi untuk dibaca/dijangkau.

**Impact:** pengguna mobile/keyboard zoom tidak melihat seluruh modul dan harus scroll horizontal pada chrome sebelum scroll vertikal konten. Pada POS, ini juga membuang ruang dan menambah motoric burden.

**Remediation structural:**

- Izinkan `.module-nav-links` wrap menjadi dua baris atau ubah menjadi menu overflow disclosure yang jelas.
- Bila overflow tetap dipakai, region harus focusable/scrollable keyboard dan diberi accessible label; namun wrapping lebih sederhana untuk reflow.
- Regression check pada 320–390px: semua nav primary harus terlihat tanpa horizontal-scroll internal atau collapse dengan tombol menu bernama aksesibel.

---

### A11Y-09 — Medium — `aria-label` pada generic `<div>` tanpa role

**Criteria:** WCAG 2.2 SC 4.1.2 Name, Role, Value (A) / aturan ARIA-in-HTML; axe `aria-prohibited-attr` serious incomplete pada 18 surface captures.

**Evidence axe/DOM:**

- `.user-menu` — `<div class="user-menu" aria-label="Sesi pengguna">`
- `.piutang-summary` — `<div class="piutang-summary" aria-label="Ringkasan bucket pengingat">`
- `.admin-action-block` — `<div class="admin-action-block" aria-label="Run manual pengingat">`
- `.admin-form.attachment-report-controls` — `<div class="admin-form attachment-report-controls" aria-label="Kontrol laporan bukti">`
- Failure axe konsisten: `aria-label attribute is not well supported on a div with no valid role attribute`.

**Impact:** label ini mungkin diabaikan AT karena element generic tidak dapat dinamai secara valid. Akibatnya intent grouping tidak terekspos, dan markup terlihat accessible padahal tidak reliable.

**Remediation quick-fix:**

- Jika grouping diperlukan, gunakan `<section aria-labelledby>` dengan heading, `<fieldset><legend>`, atau `<div role="group" aria-label="...">`.
- Jika grouping tidak diperlukan, hapus `aria-label` dan biarkan struktur/heading bekerja.
- Jangan menambah `role` hanya untuk membenarkan label bila tidak ada semantic group yang benar.

---

### A11Y-10 — Low — error scan tidak terasosiasi programatik dengan input invalid

**Criteria/prinsip:** robustness untuk SC 3.3.1 Error Identification dan SC 4.1.2 state exposure; tidak saya hitung sebagai hard violation karena teks error sudah spesifik dan `role="alert"` ada.

**Evidence:**

- Error scan HTML: `<p class="error-banner" role="alert">Item tidak ditemukan. Scan/isi kode exact.</p>`
- Setelah error, input scan terukur `aria-invalid: null` dan `aria-describedby: null`.
- Screenshot: `artifacts/accessibility-audit/screenshots/13-kasir-scan-error.png`.

**Impact:** alert kemungkinan diumumkan, tetapi ketika user kembali/berada di input, AT tidak diberi state invalid atau penjelasan error yang terasosiasi. Pola ini menjadi lebih penting bila error payment lebih generik atau ada beberapa field invalid sekaligus.

**Remediation quick-fix:**

- Saat scan invalid: set `aria-invalid="true"` pada input scan dan `aria-describedby` ke id error.
- Bersihkan state invalid saat input berubah/scan berikutnya.
- Untuk error multi-field pembayaran, sebut channel/field spesifik dalam teks error dan hubungkan ke input bersangkutan.

---

### A11Y-11 — Low — checkbox admin/piutang hanya 19px clickable height

**Criteria:** WCAG 2.2 SC 2.5.8 Target Size Minimum (AA) perlu penilaian exception; dilaporkan low sebagai touch hardening, bukan hard failure pasti.

**Evidence measured:**

- Piutang reminder checkbox H-7/H-1/Jatuh tempo/Overdue:
  - input visual 13×13px
  - label clickable effective width ±330px tetapi height **19px**
- Admin Users permission checkbox:
  - input 13×13px
  - label effective height **19px**
- Vertical spacing antar checkbox berada sekitar 24px sehingga spacing exception mungkin berlaku; link audit object height 19px berada inline dalam paragraf dan kemungkinan memenuhi inline exception.
- Core Kasir/Fraud mobile controls tetap ≥26px dan tidak masuk finding ini.
- Evidence JSON: `surfaces[*].dom.smallEffective`.

**Impact:** pada touchscreen counter, checkbox row kecil rapuh terutama saat dipakai berdiri/bergeser. Meskipun exception mungkin membuatnya tidak technically fail, margin error sangat kecil.

**Remediation quick-fix:**

- Beri checkbox label `min-height:24px`/`align-items:center` atau padding vertikal kecil; jangan memperbesar checkbox visual bila density penting.
- Pertahankan spacing antar target minimal 24px center-to-center; idealnya sentuh 32–40px untuk admin/piutang mobile.
- Regression scanner sebaiknya membedakan strict violation dan hardening agar tidak noisy.

---

### A11Y-12 — Low — heading/brand structure tidak konsisten antar screen

**Sifat:** struktur informasi/navigation robustness; one-h1 bukan strict WCAG violation, jadi tidak dirank medium/high hanya karena konvensi.

**Evidence:**

- App shell menjadikan brand `KasirSendiri` sebagai `<h1>` dalam nav (`src/client/App.tsx:342-345`).
- Kasir sendiri tidak punya visible h1 halaman; satu-satunya h1 terlihat pada capture Kasir adalah brand shell.
- Piutang/Fraud/Admin punya page h1 sendiri sehingga capture menunjukkan `visibleH1Count=2`: brand + halaman.
- Screenshot: `artifacts/accessibility-audit/screenshots/kasir-desktop.png` vs `artifacts/accessibility-audit/screenshots/piutang-desktop.png`/`artifacts/accessibility-audit/screenshots/fraud-desktop.png`.

**Impact:** navigasi heading AT tidak konsisten. Pada Kasir, heading utama tidak menyatakan konteks transaksi; pada halaman lain brand bersaing dengan heading halaman.

**Remediation structural:**

- Brand shell jangan `<h1>`; gunakan `<p>`/`<div className="brand">`.
- Setiap screen punya satu `<h1>` deskriptif. Untuk Kasir, tampilkan `Kasir` atau heading visually-hidden bila desain counter sengaja minimal — tetapi visible heading lebih konsisten dengan modul lain.
- Selaraskan dengan focus route change/title route.

## Matriks quick-fix vs structural

### Quick-fix aman, scope kecil

1. **A11Y-02** — ganti raw `.table-scroll` Piutang dengan `TableScrollRegion`.
2. **A11Y-05** — update token border input/select menjadi ≥3:1 pada semua panel.
3. **A11Y-09** — koreksi/remove invalid `aria-label` pada generic div.
4. **A11Y-10** — tambahkan `aria-invalid`/`aria-describedby` untuk invalid fields.
5. **A11Y-11** — tinggikan clickable row checkbox menjadi ≥24px.
6. **A11Y-01 sebagian** — implementasi teknis live region lokal Kasir dapat kecil, tetapi copy/debounce harus dirancang hati-hati.

### Structural / perlu desain pola

1. **A11Y-04** — landmark shell, skip link, route focus, pemisahan nav/main.
2. **A11Y-06** — focus loop POS scan/payment/sale sebagai workflow design.
3. **A11Y-07** — route title lifecycle SPA.
4. **A11Y-08** — responsive navigation strategy.
5. **A11Y-12** — heading architecture konsisten.
6. **A11Y-01 end-to-end** — announcement grammar POS yang diuji di NVDA/Chrome dan tidak noisy di operasi nyata.

## Urutan remediation yang direkomendasikan

1. **Segera:** A11Y-02 dan A11Y-01. Keduanya menghalangi akses informasi inti, bukan hanya kenyamanan.
2. **Batch focus/navigation:** A11Y-03, A11Y-04, A11Y-06, A11Y-07, A11Y-12. Batch ini saling bergantung dan sebaiknya diuji bersama.
3. **Batch visual/form:** A11Y-05, A11Y-10, A11Y-11. Ini cepat dan bisa diverifikasi computed style.
4. **Batch semantics/responsive:** A11Y-09 dan A11Y-08.

## Regression acceptance checks minimum

Setelah remediation, browser regression harus membuktikan minimal:

- Setelah scan valid, live region berisi nama item dan total baru; setelah payment cukup, live region berisi total bayar/kembali pada event bermakna.
- `piutang/mobile` tidak lagi memunculkan axe `scrollable-region-focusable`; setiap `.table-scroll` overflow dapat difokuskan atau berisi focusable widget by design.
- Setelah buka laci dan unlock relock, `document.activeElement` bukan `<body>`; target focus adalah scan input/route h1 yang disengaja.
- Skip link adalah focusable element pertama; aktivasinya memindahkan focus ke konten utama setelah nav.
- Border/fill boundary semua input enabled pada panel beige/admin mencapai ≥3:1 terhadap warna adjacent yang relevan.
- `document.title` berubah per route.
- Pada 390px, nav tidak memerlukan horizontal-scroll internal atau memakai disclosure menu yang keyboard/AT accessible.
- Scanner assertion: semua interactive enabled mempunyai accessible name; semua focus stops kontrol nyata mempunyai visible indicator; reduced-motion tetap tidak memperkenalkan non-essential motion.

## Verdict akhir

Fondasi aksesibilitas KasirSendiri nyata dan patut dipertahankan: native controls, visible focus, label, dialog trap, error/success roles, dan keyboard completion sudah ada. Tetapi POS produksi yang dipakai harian belum boleh disebut WCAG 2.2 AA conformant selama **hasil transaksi dinamis tidak diumumkan** dan **tabel piutang mobile tidak keyboard-scrollable**. Keduanya adalah blocker critical. Setelah dua blocker itu ditutup, batch focus/landmark/nav dan contrast boundary akan mengangkat aplikasi dari “bisa dipakai dengan usaha ekstra” menjadi operasional yang layak untuk keyboard/AT user.
