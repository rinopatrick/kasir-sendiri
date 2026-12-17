# Changelog owner decision worksheet r1 — 2026-12

## Ringkasan

Lane `docs-owner-decision-forms` menambahkan `docs/ops/owner-decision-worksheet-2026-12.md`, yaitu formulir keputusan yang dapat diisi owner untuk D1–D6 serta sub-keputusan baru D2a–D2d.

Formulir ini tidak memilih untuk owner. Setiap keputusan berisi pilihan exact, akibat dari tiap pilihan, rekomendasi agent yang jelas tetapi non-binding, isian kosong, checklist pemahaman, paraf, dan tanda tangan akhir.

## Sumber yang dipakai

- `docs/ops/owner-decision-packet-2026-12.md`
- `docs/ops/pre-migration-program-r2-2026-12.md`
- `docs/ops/archive-cutoff-migration-design-2026-12.md` untuk detail measurement gate dan archive-cutoff
- `docs/ops/owner-execution-playbook.md` sebagai referensi pola isian owner yang sudah ada, terutama signing-key custody dan drill fisik

## Perubahan utama

1. Membuat formulir owner yang berdiri sendiri dan bisa dicetak/diisi.
2. Menulis ulang keputusan dalam Bahasa Indonesia sederhana untuk pembaca non-teknis.
3. Menambahkan kamus kata penting agar istilah seperti host, evidence, freeze, cutoff, federated reporting, rehearsal, fail-closed, residual risk, dan GO/NO-GO tidak mengambang.
4. Menambahkan fakta dasar yang wajib dibaca owner:
   - produksi sekitar 2,9 juta sales dari sekitar 10 tahun data;
   - sekitar 800–4.000 transaksi per hari;
   - `EM6` gagal deterministic dengan `RangeError: Invalid string length` pada 100k/250k sales;
   - `EM6` fatal heap out-of-memory / exit 134 pada 500k sales;
   - lower-bound evidence-only sekitar 81–84 menit melampaui window efektif lama 58 menit;
   - bug lane-11 cost evidence dapat membuat write path self-poisoning.
5. Memberi struktur isian untuk setiap keputusan:
   - D1 trust boundary single-host;
   - D2 jalur migrasi;
   - D2a panjang cutoff;
   - D2b laporan lintas arsip;
   - D2c izin unfreeze terbatas;
   - D2d target kalender;
   - D3 signing-key custody;
   - D4 WhatsApp piutang;
   - D5 residual risk draft POS;
   - D6 rotasi USB, drill fisik, dan cleanup orphan plaintext backup.
6. Menambahkan ringkasan keputusan, pernyataan akhir owner, tanda tangan owner, dan tanda tangan saksi.

## Konsistensi wajib dengan program R2

| Keputusan | Isi yang dijaga konsisten |
|---|---|
| D2a | Rekomendasi adalah **14 hari kalender sebagai titik awal plus measurement gate**. Data lama yang masih terbuka tetap ikut. **30 hari hanya ceiling alternatif maksimum** yang boleh diuji dan hanya dapat dipilih setelah measurement produksi serta rehearsal pasca-`EM6` membuktikan aman. Pilihan lama 6/13/24 bulan tidak ditawarkan. |
| D2b | Owner memilih menerima atau menolak **federated reporting**. Bila diterima, laporan lintas cutoff wajib menggabungkan data baru dan arsip lama dengan label sumber data. Bila bridge belum siap, laporan harus fail-closed. Bila owner menolak, archive-cutoff tidak boleh dipakai. |
| D2c | Izin unfreeze yang ditawarkan hanya untuk **`WS-01` lane-11 cost fix** dan **`WS-02` `EM6` streaming/chunked redesign**. Formulir menyatakan freeze tetap berlaku untuk lane post-migration, fitur baru, dan refactor umum. |
| D2d | Tanggal exact migrasi **hanya boleh dipilih setelah rehearsal copy produksi PASS**. Owner hanya boleh memilih musim target atau menunggu evidence. Formulir meminta kolom tanggal exact ditulis `BELUM ADA` sampai rehearsal PASS. |

## Batas perubahan

- Tidak ada implementasi.
- Tidak ada perubahan pada `src/`.
- Tidak ada perubahan pada `scripts/`.
- Tidak ada perubahan pada `package.json`.
- Tidak ada perubahan pada `package-lock.json`.
- Formulir ini bukan production GO dan bukan izin implementasi umum.

## Verifikasi lane

Verifikasi dijalankan setelah deliverable ditulis:

1. Percobaan pertama `npm run verify` gagal karena dependensi worktree belum terpasang. Error exact: `'tsc' is not recognized as an internal or external command, operable program or batch file.` Exit code `1`.
2. `npm ci` dijalankan untuk memasang dependensi dari lockfile. Hasil: exit code `0`, `added 27 packages, and audited 28 packages`, `found 0 vulnerabilities`.
3. `npm run verify` diulang setelah dependensi terpasang dan dijalankan lagi pada bentuk final worksheet. Hasil run final: exit code `0`; `tests 1932`, `pass 1932`, `fail 0`, `cancelled 0`, `skipped 0`, `todo 0`, `duration_ms 55734.0768`.

Tidak ada perubahan implementation yang dilakukan untuk mencapai hasil ini.
