# Final accessibility sweep WCAG 2.2 AA — KasirSendiri — 2026-12

## Ringkasan eksekutif

**Verdict akhir: BELUM conformant WCAG 2.2 Level AA.** Ada perbaikan besar dan terukur dibanding audit awal `accessibility-audit-2026-12.md`: skip-link, landmark utama, judul route dinamis, live announcement kasir, focus restoration, keyboard-scroll Piutang, kontras boundary input utama, dan nav mobile wrap/collapse semuanya kini terverifikasi di browser nyata. axe-core tidak menemukan violation otomatis pada 36 kombinasi route/viewport.

Namun sweep final masih menemukan **2 nonconformance AA** dan beberapa residual risk/low issue:

1. **A11Y-F-01 — High — indikator focus hilang pada input tanggal/jam** di Piutang, Audit, dan Akuntansi (SC 2.4.7 Focus Visible).
2. **A11Y-F-02 — High — screen Pelanggan me-render `<main>` di dalam `<main>`**, sehingga landmark utama tidak lagi unik/top-level (SC 1.3.1 Info and Relationships).
3. Residual rendah: heading halaman tidak konsisten (Kasir tanpa `<h1>` modul; shell brand selalu `<h1>`), beberapa scroll-region tabel masih mentah tanpa role/nama meskipun berisi descendant focusable, checkbox native tetap 13×13 px dengan hit-area label yang belum terbukti memenuhi SC 2.5.8, dan error login/transfer tidak memakai `aria-invalid`/`aria-describedby` meskipun sudah `role="alert"`.

Audit ini **read-only**. Tidak ada perubahan implementation; bug implementation hanya didokumentasikan.

## Scope, lingkungan, dan metode

### Route yang diaudit

18 route utama, masing-masing desktop 1366×900 dan mobile 390×844:

`#/kasir`, `#/stok`, `#/opname`, `#/transfer`, `#/piutang`, `#/fraud`, `#/pelanggan`, `#/retur`, `#/admin/retur`, `#/admin/users`, `#/admin/roles`, `#/admin/policies`, `#/admin/devices`, `#/approvals`, `#/audit`, `#/akuntansi`, `#/admin/backup`, `#/admin/attachments`.

Shell login/error login juga diprobe. Relock/drawer/mobile-nav dinilai dari evidence browser-QA dan probe DOM/keyboard.

### Evidence nyata

- `npm run test:browser` PASS: 79 surface, `failures: []`, `documented: []`; artefak `artifacts/browser-qa/latest/report.json` dan `accessibility-regression.json`.
- Supplemental sweep Playwright + Chrome lokal terhadap fixture browser-QA. Hash/device credential dinormalisasi **hanya pada copy fixture** agar login deterministik; implementation/source fixture repo tidak diubah.
- axe-core 4.10.2 di-inject ke DOM nyata, tag `wcag2a`, `wcag2aa`, `wcag22aa`, untuk semua 36 route/viewport.
- DOM measurement nyata: accessible names, roles, positive tabindex, landmarks, headings, scroll regions, contrast sampling, boundary controls, ukuran target, live regions, error wiring.
- Keyboard sampling nyata dengan `Tab` sampai 40 stop desktop / 30 stop mobile per route, termasuk computed outline/box-shadow active element.
- Evidence mentah: `artifacts/accessibility-final/evidence.json` dan screenshots per route. Artefak ini gitignored; angka penting disalin di dokumen ini.

### Batasan

- Tidak ada pengujian NVDA/JAWS/VoiceOver nyata. Klaim screen reader dibatasi pada semantics DOM, accessible name/role, live region, dan keyboard behavior; **AT verification ditandai belum dilakukan**.
- axe `incomplete` tidak diperlakukan sebagai violation tanpa verifikasi manual. Contoh: tabel cart kosong memicu `th-has-data-cells` incomplete karena belum ada data cell; itu bukan violation pada state kosong. Dua `color-contrast` incomplete di Kasir mobile tidak dapat ditentukan axe karena overlap, tetapi sampling kontras manual tidak menemukan text/boundary failure.
- Screenshot warning anti-slop `refund-cashier-external-claim-success/mobile` diperiksa visual: teks amount dan journal id wrap normal; warning overlap adalah false positive, bukan violation.

## Evidence positif final yang terverifikasi

- Skip-link adalah tabbable pertama; aktivasi memindahkan focus ke `main#main-content`.
- Nav berada di luar `<main>`; nav mobile memakai button `Menu modul` dengan `aria-expanded` dan `aria-controls="module-nav-links"`; link aktif memakai `aria-current="page"`.
- Mobile nav tertutup: `display:none`, 18 link. Setelah Enter pada toggle: `display:flex`; toggle 94.2×32 px; semua 18 link tinggi 30 px; `Ganti pengguna` 101.3×26 px; `Keluar` 49.1×26 px; tidak ada horizontal page overflow (`scrollWidth=390`). Aktivasi Piutang via keyboard mengubah title menjadi `Piutang — KasirSendiri`, focus ke `main-content`, menu tertutup kembali.
- Semua target nav mobile memenuhi minimum WCAG 2.2 AA SC 2.5.8 24×24 px.
- Document title dinamis per route (`<modul> — KasirSendiri`); route change setelah initial load memindahkan focus ke main.
- Kasir live region stabil: `role="status" aria-live="polite" aria-atomic="true"`. Browser-QA merekam announcement:
  - scan: `Ditambahkan SP-59. Total Rp12.000,06.`
  - payment kurang: `Total bayar Rp10.000. Kurang Rp2.000,06.`
  - payment cukup: `Total bayar Rp12.000,06. Kembali Rp0.`
- Scan error kasir terverifikasi DOM nyata: text `Item tidak ditemukan. Scan/isi kode exact.` pada `#scan-entry-error` `role="alert"`; input scan `aria-invalid="true"`, `aria-describedby="scan-entry-error"`, focus tetap/kembali ke input dengan value terseleksi `[0,12]`.
- Control boundary utama dari browser-QA: scan input 3.812:1; payment input 4.841:1; payment select 4.841:1 — semuanya di atas 3:1.
- Piutang mobile bucket table adalah `role="region"` dengan label non-empty dan `tabIndex=0`; scrollWidth 642 > clientWidth 348; Arrow-key scrolling benar-benar bergerak (`piutangArrowScrollMoved: true`).
- Drawer open/close mengembalikan focus ke scan input. Relock tidak lagi jatuh ke `<body>`; focus mendarat pada button `Ganti pengguna` (deterministik, walau target ideal masih bisa diperdebatkan).
- axe-core: **0 violation** pada semua 36 route/viewport.
- Tidak ada positive `tabIndex` dan tidak ada control focusable tanpa accessible name pada route yang diaudit.

## Nonconformance dan exact repro

### A11Y-F-01 — High — focus tidak terlihat pada input tanggal/jam

**WCAG:** 2.4.7 Focus Visible (AA).  
**Dampak:** keyboard user tidak mendapat indikator visual saat focus masuk ke beberapa native date/time input. CSS global memang mendefinisikan `input:focus-visible { outline: 3px solid #9a6a1f; }`, tetapi pada input ini computed DOM saat focus adalah `outline: 3px none` dan `box-shadow: none`.

**Evidence browser nyata:**

- `#/piutang` desktop/mobile: input `Snooze sampai` dan `Jam kirim` — `outline 3px none`, `box-shadow none` setelah focus dicapai via Tab.
- `#/audit` desktop/mobile: input `Dari tanggal` dan `Sampai tanggal` — sama.
- `#/akuntansi` desktop/mobile: input `Dari` dan `Sampai` — sama.

**Repro exact:**

1. Login sebagai owner pada build fixture.
2. Buka `#/akuntansi` pada 1366×900 atau 390×844.
3. Focus `main#main-content`, tekan Tab sampai field `Dari`; lanjutkan sampai `Sampai`.
4. Amati computed style active element: tidak ada outline maupun box-shadow. Ulangi pada `#/audit` (`Dari tanggal`/`Sampai tanggal`) dan `#/piutang` (`Snooze sampai`/`Jam kirim`).

**Catatan:** ini adalah behavior DOM/browser nyata pada native date/time input; perlu verifikasi manual headed Chrome/NVDA sebelum remediation, tetapi evidence computed-style cukup kuat untuk menolak closure SC 2.4.7.

### A11Y-F-02 — High — Pelanggan memiliki `<main>` bersarang

**WCAG:** 1.3.1 Info and Relationships (AA).  
**Dampak:** screen `#/pelanggan` membuat landmark utama ambigu. Shell sudah me-render `<main id="main-content" class="app-main" tabindex="-1">`; `CustomerScreen` me-render `<main class="module-screen customer-screen">` di dalamnya. Navigasi landmark screen reader dapat melihat dua main/inner main dan relasi konten halaman menjadi salah.

**Evidence DOM nyata:** `#/pelanggan` desktop dan mobile memiliki `landmarks.main[*].nested=true`.

**Repro exact:**

1. Login sebagai owner.
2. Buka `#/pelanggan`.
3. Inspect DOM: `<main id="main-content">` berisi `<main class="module-screen customer-screen">`.
4. Ulangi pada mobile 390 px; struktur sama.

**Source pointer:** `src/client/screens/CustomerScreen.tsx` sekitar lines 127–130 memakai `<main>` untuk unauthorized dan normal return; shell top-level berada di `src/client/App.tsx` line 434.

## Residual risk / low issues

### A11Y-F-03 — Low — struktur heading halaman belum konsisten

Shell selalu memiliki `<h1>KasirSendiri</h1>` di nav. Sebagian besar modul menambah `<h1>` sendiri, sehingga ada dua H1 per halaman; `#/kasir` tidak memiliki H1 modul sama sekali sehingga satu-satunya H1 adalah brand nav. Ini bukan failure axe dan tidak otomatis melanggar WCAG, tetapi struktur heading tidak konsisten untuk navigasi heading screen reader. Prior A11Y-12 hanya partially closed.

### A11Y-F-04 — Low — beberapa table scroll region masih tanpa role/nama/focus sendiri

`TableScrollRegion` yang benar me-render `role="region" aria-label tabIndex=0`, tetapi raw `.table-scroll` masih ada di Accounting/Opname. Evidence overflow nyata:

- `#/akuntansi` desktop: satu raw `.table-scroll` overflow 656/632 px; mobile: 656/366 px dan 492/348 px.
- `#/opname` mobile: raw `.table-scroll` overflow 611/374 px.

Semua region tersebut memiliki descendant focusable, sehingga tidak terbukti sebagai keyboard trap/content unreachable dan tidak memicu axe violation. Namun region tidak bernama dan tidak sendiri focusable, sehingga discoverability/scroll semantics lebih lemah daripada pola Piutang. Ini residual accessibility-usability issue, bukan blocker AA yang saya klaim tanpa AT.

### A11Y-F-05 — Low — target checkbox masih belum terbukti memenuhi SC 2.5.8

Mobile nav sudah pass, tetapi native checkbox tetap 13×13 px pada beberapa screen, misalnya Fraud `Hanya belum direview`, Pengguna role checks, dan Kebijakan (`Wajib approval`, `Tolak aksi`, `Aktif`). Input berada di dalam label sehingga hit-area efektif lebih besar dari checkbox visual; audit ini tidak cukup membuktikan violation karena dimensions/spacing label belum diukur lengkap dan sebagian control dapat masuk exception spacing/inline. Status: **not verified closed**, perlu measurement label-rect dan spacing target terdekat.

### A11Y-F-06 — Low — error login/transfer tidak terasosiasi programatik per-field

Probe nyata:

- login salah menampilkan `username atau password tidak cocok.` dalam `role="alert"`, tetapi password field tidak memiliki `aria-invalid`/`aria-describedby`.
- transfer qty invalid menampilkan `Qty transfer harus exact desimal scale-6 dan lebih dari nol.` dalam `role="alert"`, tetapi input Qty tidak memiliki `aria-invalid`/`aria-describedby`.

Pesan memang diumumkan dan menyebut field dalam bahasa natural, jadi ini bukan saya nilai sebagai AA blocker. Namun pola Kasir/Customer credit sudah lebih kuat; inconsistency ini residual risk untuk screen reader dan correction workflow.

## Closure matrix terhadap audit awal

| ID awal | Status final | Evidence |
|---|---|---|
| A11Y-01 cashier totals/payment/scan results tidak diumumkan | **Closed — browser-verified** | live region dan exact announcements scan/payment terekam di browser-QA |
| A11Y-02 Piutang mobile table tidak keyboard-scrollable | **Closed — browser-verified** | region berlabel/tabIndex 0; Arrow-key scroll bergerak |
| A11Y-03 focus jatuh ke body setelah drawer/relock | **Mostly closed** | drawer kembali ke scan; relock ke `Ganti pengguna`, bukan body; target ideal dapat direview |
| A11Y-04 tidak ada bypass nav berulang | **Closed — browser-verified** | skip-link first tabbable dan activation ke main |
| A11Y-05 boundary input/select <3:1 | **Closed — measured** | 3.812–4.841:1 pada kontrol utama |
| A11Y-06 loop keyboard kasir tidak kembali ke scan | **Closed — browser/source regression** | scan refocus dan selection terverifikasi |
| A11Y-07 document title statis | **Closed — browser-verified** | title dinamis per route |
| A11Y-08 mobile nav horizontal-scroll | **Closed — browser-verified** | collapse/wrap; scrollWidth 390; semua target >=24px tinggi |
| A11Y-09 aria-label pada generic div tanpa role | **Closed dalam sampled routes** | tidak ada `genericAria` pada evidence final |
| A11Y-10 scan errors tidak terasosiasi | **Closed — browser-verified** | `aria-invalid` + `aria-describedby` + alert |
| A11Y-11 checkbox click height kecil | **Not verified closed / residual low** | checkbox visual masih 13×13; hit-area label belum cukup diukur |
| A11Y-12 heading/brand tidak konsisten | **Partially closed / residual low** | kebanyakan halaman punya H1 modul, tetapi Kasir tidak; brand tetap H1 sehingga banyak halaman dua H1 |

## Verdict per screen

| Screen | Verdict final | Catatan utama |
|---|---|---|
| Login/setup/relock shell | **Fail ringan/residual** | login error `role=alert`, tetapi tidak per-field; relock tidak jatuh ke body |
| Kasir | **Pass dengan residual heading** | live regions/focus/error scan kuat; tidak ada H1 modul |
| Stok | **Pass sampled AA** | tidak ada axe violation; link inline kecil masuk konteks text/table |
| Opname | **Pass dengan residual scroll semantics** | raw overflow region 611/374 mobile, tetapi focusable descendants ada |
| Transfer | **Pass dengan residual error association** | alert ada, field tidak `aria-invalid` |
| Piutang | **Fail** | A11Y-F-01 pada date/time input; table bucket sendiri sudah accessible |
| Fraud | **Pass dengan residual target-size verification** | checkbox visual 13×13 |
| Pelanggan | **Fail** | A11Y-F-02 nested `<main>`; list/detail tidak sempat diprobe sampai credit editor karena fixture timing, tetapi struktur landing terverifikasi |
| Retur kasir | **Pass sampled AA** | tidak ada axe violation/control tanpa nama |
| Retur admin | **Pass sampled AA** | tidak ada axe violation/control tanpa nama |
| Pengguna | **Pass dengan residual target-size verification** | role checkbox visual 13×13 |
| Peran | **Pass sampled AA** | permission matrix scroll berlabel/focusable |
| Kebijakan | **Pass dengan residual target-size verification** | policy checkbox visual 13×13 |
| Perangkat | **Pass sampled AA** | tidak ada axe violation/control tanpa nama |
| Persetujuan | **Pass sampled AA** | radio 13×32 tinggi memenuhi 24px walaupun width 13; label/hit-area perlu polish |
| Audit | **Fail** | A11Y-F-01 pada date inputs |
| Akuntansi | **Fail** | A11Y-F-01 pada date inputs + residual raw scroll regions |
| Backup | **Pass sampled AA** | tidak ada axe violation/control tanpa nama |
| Bukti | **Pass sampled AA** | status/error upload memakai role status/alert |

## Regression acceptance checks minimum untuk remediation lanjutan

1. Semua input date/time yang dapat difocus keyboard harus memiliki computed focus indicator non-empty (`outline`/`box-shadow` atau visual state setara) di Chrome desktop/mobile.
2. `#/pelanggan` hanya boleh memiliki satu `<main>` top-level; screen root harus `section`/container non-main.
3. Setiap `.table-scroll` yang overflow harus memakai `TableScrollRegion` atau membuktikan keyboard-scroll + nama/role setara.
4. Checkbox/radio hit-area efektif diukur sebagai label+input dan memenuhi 24×24 px atau exception SC 2.5.8.
5. Error form konsisten: visible text + `role="alert"` + `aria-invalid` + `aria-describedby` untuk field invalid.
6. Kasir memiliki heading modul yang jelas; keputusan pola brand vs page heading distandarkan.
7. Ulangi axe-core pada 18 route × 2 viewport dan keyboard sampling; tetap 0 violation dan tanpa focus stop non-body tanpa indikator.
8. Lakukan verifikasi AT nyata minimal NVDA+Chrome untuk skip-link, landmark, heading, table scroll, error form, live announcement kasir, dan tabs customer.

## Batasan freeze dan integritas lane

- Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
- Deliverable lane ini hanya dokumen audit final.
- Implementasi bug **tidak diperbaiki** di lane ini, sesuai freeze.
