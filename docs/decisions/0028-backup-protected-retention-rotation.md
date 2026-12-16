# 0028 — Protected backup retention rotation count policy

Status: implementation decision, 2026-12-15

Catatan numbering: ADR ini awalnya terbit sebagai `0023` pada 2026-12-15, lalu di-renumber menjadi `0028` pada 2026-12-16 untuk menyelesaikan collision dengan ADR POS cart draft. Isi keputusan retention tidak berubah; shorthand `docs/decisions/0023` bukan referensi valid untuk dokumen ini.

## Konteks

Audit pertumbuhan data `docs/reviews/data-retention-growth-2026-12.md` mengukur bahwa satu protected backup package berukuran sekitar dua kali snapshot database karena package membawa plaintext snapshot internal, encrypted payload, manifest, dan signature. Pada skala audit, 23 package jangka panjang dapat mencapai sekitar 76.77 GiB pada tahun kelima. Audit karena itu merekomendasikan lifecycle package dengan count-based rotation: 7 daily, 4 weekly, dan 12 monthly.

ADR 0013 mencatat arah owner lama: interval 24–48 jam, daily 14 hari, weekly 8 minggu, monthly 12 bulan bila storage memungkinkan. ADR 0013 tetap menjadi catatan canonical tentang apa yang owner putuskan saat itu; dokumen ini tidak menulis ulang keputusan historis tersebut.

## Keputusan implementasi

1. Rotation lokal untuk protected backup package memakai union count-based **7 daily + 4 weekly + 12 monthly** sesuai rekomendasi audit pertumbuhan terbaru. Count dipilih dari restore point yang ada, bukan calendar day/week/month kosong.
2. Coverage interval **48 jam** tetap dipertahankan sebagai floor operasional dari keputusan owner lama. Ini adalah tambahan safety, bukan pengganti count policy.
3. Retention count ini adalah capacity-control implementation decision yang lebih sempit daripada arah lama daily 14/weekly 8. Bila owner ingin mempertahankan horizon lama, diperlukan keputusan owner baru dengan storage budget eksplisit.
4. Package evidence `pre_update`, `pre_restore`, dan `drill`, investigation hold, custody retention hold, active/prepared restore incarnation, dan live copy-package reference tidak pernah dihapus oleh rotation otomatis. Primitive evidence-first `retireBackupPackage` tetap menjadi satu-satunya jalur deletion.
5. Package verified terbaru tidak pernah dipruned. Package lokal hanya boleh dihapus bila ada successor yang lebih baru, terverifikasi authentic, dan masih memiliki package members yang konsisten. CLI `--execute` menjalankan fresh protected authenticity verification untuk successor dan candidate tepat sebelum deletion; verification evidence lama tidak diperlakukan sebagai bukti catalog state saat ini.
6. Operator workflow adalah dry-run default:
   - review: `npm run backup:operator -- retention --username owner --reason "<owner decision reference>"`
   - eksekusi nyata hanya dengan flag eksplisit `--execute` pada command yang sama.
   Setiap eksekusi prune menulis audit `backup.package_retired` dan terminal custody evidence melalui primitive existing sebelum bytes dihapus.
7. Retensi yearly/annual closing tidak diotomatisasi dalam lane ini. Schema inventory saat ini tidak memiliki kind annual-closing, dan kewajiban fiscal/yearly owner masih memerlukan keputusan owner tersendiri. Jangan menyamarkan backup manual tahunan sebagai evidence kind lain hanya untuk menghindari pruning.

## Alternatif yang ditolak

1. **Mempertahankan 14 daily + 8 weekly sebagai default implementation** — ditolak untuk lane ini karena audit terbaru menunjukkan amplifikasi storage protected package dan merekomendasikan 7/4/12; horizon yang lebih panjang harus menjadi owner/storage decision baru.
2. **Menghapus file package langsung dari planner** — ditolak. Planner hanya read-only; deletion harus melalui primitive evidence-first agar custody/audit terminal terjadi sebelum byte deletion.
3. **Mempercayai plan stale** — ditolak. Executor selalu membaca ulang inventory/verification state saat eksekusi sebelum memanggil primitive deletion.
4. **Menghapus evidence backup otomatis untuk menghemat storage** — ditolak. Evidence backups dan holds memiliki fungsi investigasi/legal dan memerlukan lifecycle owner terpisah.

## Konsekuensi

1. Worst-case long-term local protected package count mengikuti union bucket, bukan penjumlahan naif. Pada backup harian kontinu targetnya mendekati 23 restore point ditambah overlap interval/newest-verified safety.
2. Rotation tidak membuktikan production readiness, tidak membuka copy/export/retention-hold capabilities yang masih `reserved-future`, dan tidak membuat klaim malware safety.
3. Rotation tidak menyentuh USB copies. `usb-rotate` tetap filesystem-oriented dan hanya menyalin member protected portable; pruning lokal tidak boleh dianggap sebagai evidence bahwa media-floor USB/offsite sudah terpenuhi.
4. Restore drill continuity tetap fail-closed. Inventory fake/legacy tanpa catalog-anchor continuity tidak valid untuk drill; test fixture harus memakai sequence zero untuk row sintetis atau anchor nyata.
5. Attachment source-store bytes tetap di luar scope deletion backup retention.
