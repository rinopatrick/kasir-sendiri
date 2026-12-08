# Production-scale rehearsal harness

Rehearsal skala produksi untuk toko Indonesia nyata. Semua file harness baru berada di
`tests/scale/` dan `scripts/scale/` — tidak ada perubahan `src`.

## Dataset deterministik

`seed-production-scale.ts` menulis langsung ke SQLite (bukan lewat service layer) karena
service layer memakai jam nyata (`new Date()`) untuk tanggal dokumen, movement, dan jurnal —
mustahil membuat 100k sales historis beberapa bulan lewat API publik tanpa mengubah `src`.
Pendekatan direct-insert mematuhi seluruh constraint schema (CHECK, FK, trigger immutability
memang mengizinkan INSERT) dan exact semantics:

- uang dalam minor unit integer scale-2 sen (`*_minor` bigint) — kolom legacy REAL diisi hanya
  sebagai proyeksi kompatibel, persis seperti yang dilakukan service (`insertExact` dual-write)
- kuantitas dalam scale-6 (`qty_scaled` bigint, legacy `qty` REAL proyeksi)
- jurnal akuntansi balanced per dokumen (debit = credit), diverifikasi test
- profil produksi: 10.000 item, 500 customer, 100.000 sale documents selama 120 hari
  mulai 2025-12-01 (anchor tetap → byte-identical lintas run, `datasetHash` stabil),
  ~145k sale movements, 30k opening purchase movements per-lokasi, 1.000 transfer pairs,
  piutang untuk setiap sale ke-12 (~8.3k dokumen, 60% terbayar penuh/parsial),
  3 sesi opname posted dengan variance, adjustment, dan jurnal masing-masing

## Menjalankan

```powershell
# suite cepat (profil kecil, beberapa detik) — memverifikasi determinisme,
# exactness, struktur harness, backup smoke, memory smoke
node --test tests/scale/

# rehearsal penuh 100k sales (gated, puluhan menit worst case)
$env:KASIR_SCALE_REHEARSAL='1'; node --test tests/scale/production-scale-rehearsal.test.ts

# atau via CLI runner langsung
node scripts/scale/run-rehearsal.ts
```

Artefak (sqlite besar, backup snapshot, laporan JSON) ditulis ke `mktemp` atau
`KASIR_SCALE_ARTIFACT_ROOT` bila diset — tidak pernah masuk repo.

## Gating dan verify default

`npm test` adalah `node --test tests/*.test.ts` dan glob itu tidak menjangkau subdirektori,
sementara constraint lane melarang mengubah `package.json`. Karena itu scale suite berjalan
lewat perintah eksplisit `node --test tests/scale/` (cepat, ~2 detik untuk profil kecil) dan
rehearsal penuh digandengkan ke env `KASIR_SCALE_REHEARSAL=1`. Ini bukan kemunduran cakupan:
logika harness (seed determinisme, exactness, pengukuran benchmark, backup, memori) tetap
diverifikasi terus-menerus oleh suite kecil; hanya eksekusi skala penuh yang opt-in.

## Threshold methodology

Threshold BUKAN arbitrary. Protokolnya:

1. ukur aktual di dataset produksi penuh (100k sales) pada mesin rehearsal
2. catat angka persis di laporan akhir
3. threshold = aktual + headroom (~2-3x p50 terukur) supaya test menangkap regresi
   orde-magnitudo, bukan noise mesin

Nilai aktual terukur dicatat di laporan akhir tugas ini dan di `scale-rehearsal-report.json`.
