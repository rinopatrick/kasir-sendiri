# Owner packet evidence update — 2026-12

> **Catatan test-count:** exact count pada dokumen ini adalah **lane-time evidence** pada merge order/HEAD saat lane berjalan, bukan invariant current. Gate current adalah `npm run verify` exit 0 dan `fail 0`.


**Lane:** `docs-owner-packet-evidence-r2`  
**Scope:** dokumentasi saja. Implementation surface (`src/`, `scripts/`, `package.json`, `package-lock.json`) tidak diubah.

## Tujuan

`docs/ops/owner-decision-packet-2026-12.md` ditulis sebelum evidence wave lanjutan tersedia. Lane ini memperbarui packet in-place agar keputusan owner tidak lagi memakai asumsi lama yang sudah di-supersede oleh pengukuran migration timing, power-loss validation, dan dry-run EM-9 path-length.

## Audit terkait yang dipakai, bukan diduplikat

1. `ops/migration-timing-analysis-2026-12/README.md` — evidence timing realistic 3k, sensitivity 100k, dan verdict bahwa window 90 menit tidak evidence-backed pada target mendekati 100k sales.
2. `docs/reviews/power-loss-validation-2026-12.md` — verdict PASS-with-deviations untuk crash-shaped software validation, termasuk orphan plaintext backup dan late-stage kill window yang belum terbukti.
3. `docs/reviews/migration-runbook-dryrun-r3-2026-12.md` — penutupan blocker EM-9 path-length melalui short-root constraint dan executable preflight, dengan production runbook tetap conditional pada owner/fisik/window gates.

## Perubahan pada owner packet

### 1. Referensi runbook ditambah constraint EM-9 short-root

Packet sekarang memiliki section “Referensi runbook yang wajib dipakai”. Isinya menegaskan bahwa ops/scratch root harus pendek, continuity snapshot path probe harus di bawah 240 chars, dan operator harus STOP sebelum evidence pertama bila probe `>=240`.

Alasan: r3 menutup blocker EM-9 path-length hanya melalui mitigasi operator eksplisit dan preflight executable, bukan melalui perubahan implementation (`docs/reviews/migration-runbook-dryrun-r3-2026-12.md:28`, `docs/reviews/migration-runbook-dryrun-r3-2026-12.md:29`). Production tetap NO-GO bila probe `>=240` atau gate owner/fisik belum PASS (`docs/reviews/migration-runbook-dryrun-r3-2026-12.md:133`, `docs/reviews/migration-runbook-dryrun-r3-2026-12.md:135`).

### 2. D2 direvisi dari “lebih aman 90 menit” menjadi keputusan evidence-backed

D2 sebelumnya merekomendasikan minimal 60 menit dan lebih aman 90 menit untuk toko 100k sales. Sekarang D2 menyatakan:

- realistic measured 3k chain adalah 11m31.963s, bukan janji production-scale (`ops/migration-timing-analysis-2026-12/README.md:101`);
- strict-linear contingency untuk 100k adalah 84,075 menit dan completion jatuh sekitar T+94,075 (`ops/migration-timing-analysis-2026-12/README.md:127`, `ops/migration-timing-analysis-2026-12/README.md:132`, `ops/migration-timing-analysis-2026-12/README.md:134`);
- window 90 menit tidak evidence-backed untuk target mendekati 100k sales tanpa rehearsal production-scale atau measurement tambahan (`ops/migration-timing-analysis-2026-12/README.md:141`, `ops/migration-timing-analysis-2026-12/README.md:142`).

Karena itu owner sekarang harus memilih salah satu jalur tertulis:

- **production-scale rehearsal dulu** — rekomendasi agent; atau
- **accepted risk tertulis** bila tetap memakai window tanpa measurement skala produksi, dengan abort/incident criteria yang tidak dilonggarkan.

Ringkasan signature D2 juga diubah agar tidak lagi menyebut “60-90 menit” sebagai rekomendasi evidence-backed.

### 3. D6 diperkuat dengan deviasi power-loss validation

D6 sekarang memasukkan dua deviasi nyata:

1. **Orphan plaintext backup 136.114.176 byte** yang tidak terdaftar di inventory/catalog/custody context setelah kill mid-backup (`docs/reviews/power-loss-validation-2026-12.md:180`, `docs/reviews/power-loss-validation-2026-12.md:210`). Masalahnya adalah artifact orphan/unreferenced dan belum adanya prosedur cleanup/reconciliation pasca-interruption (`docs/reviews/power-loss-validation-2026-12.md:212`, `docs/reviews/power-loss-validation-2026-12.md:252`, `docs/reviews/power-loss-validation-2026-12.md:259`).
2. **Late-stage kill window belum terbukti** karena percobaan kill setelah `.sig` muncul kalah cepat dengan proses backup (`docs/reviews/power-loss-validation-2026-12.md:20`). Review penutup menyatakan crash window post-signature/catalog tidak dibuktikan (`docs/reviews/power-loss-validation-2026-12.md:296`).

D6 juga menegaskan bahwa power drill fisik pada mesin POS nyata tetap wajib; software crash-shaped PASS hanya precondition evidence, bukan substitusi UPS/hardware drill (`docs/reviews/power-loss-validation-2026-12.md:269`, `docs/reviews/power-loss-validation-2026-12.md:271`).

Ringkasan signature D6 diperluas dari sekadar jadwal rotasi/drill menjadi jadwal plus penanggung jawab orphan-backup reconciliation.

## Hal yang sengaja tidak diubah

- Tidak ada implementation fix. Orphan plaintext backup dan late-stage kill window didokumentasikan sebagai deviasi/risiko operasional karena freeze implementation.
- Tidak ada pelonggaran gate production. Packet tetap menyatakan production verdict NO-GO sampai owner decisions tertulis dan runbook final tervalidasi pada HEAD frozen.
- Tidak ada klaim bahwa realistic 3k atau crash-shaped simulation membuktikan kesiapan production 100k/hardware fisik.

## Verifikasi lane

`npm run verify` dijalankan setelah `npm ci --no-audit --no-fund` pada worktree ini dan **PASS** (`VERIFY_EXIT=0`): 1.895 tests pass, 0 fail, duration ±60,7 detik.
