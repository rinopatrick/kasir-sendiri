Kamu lane fix/mobile-nav-height untuk repo kasir-sendiri, base origin/main. Baca AGENTS.md, TDD.

MASALAH: CI main MERAH — gate browser-qa gagal konsisten di semua halaman mobile: "mobile navigation chrome height 230px exceeds the 180px compact-navigation budget" (kasir, stok, opname, transfer, piutang, fraud, dll). Ini kemungkinan besar regresi dari merge UI baru-baru ini (accessibility/fraud workflow) ATAU kondisi lama yang baru terekspos gate CI — tentukan yang mana dengan git archaeology ringan.

TUGAS:
1. Reproduksi lokal: jalankan browser-qa matrix atau probe mobile viewport, ukur nav chrome aktual.
2. Perbaiki navigation chrome mobile agar masuk budget 180px tanpa mengorbankan aksesibilitas (touch target minimum WCAG 24px tetap wajib — hati-hati, jangan menyelesaikan satu constraint dengan melanggar constraint lain; accessibility lanes baru saja merge kerja di area ini). Solusi umum: compact/collapsible nav, reduce padding berlebih, horizontal scroll nav, atau hide-on-scroll — pilih yang paling sederhana sesuai pola existing.
3. HATI-HATI collision: lane fix-qa-r3-nonfraud sedang bekerja di client UI — batasi scope kamu pada navigation chrome (layout/nav components + CSS terkait) dan test-nya saja.
4. Verifikasi dengan menjalankan probe browser-qa yang sama seperti CI (lihat .github/workflows/ci.yml untuk command-nya) sampai hijau, plus npm run verify. Commit bertahap.
