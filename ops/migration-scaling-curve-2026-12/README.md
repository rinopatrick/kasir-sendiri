# Evidence lane: migration scaling curve 2026-12

Lane ini mengukur scaling aktual exact-money migration chain pada copy fixture deterministic `ops/scale-capacity-2026-12/fixtures/` tanpa menyentuh production data. Harness hanya berada di `ops/`; `src/`, `scripts/`, `package.json`, dan `package-lock.json` tidak diubah.

## Harness

- `measure-scaling.ts <sales>`: copy fixture ke runtime disposable pendek, menjalankan primitive backup/integrity, satu slice evidence EM6 tanpa quiet floor, lalu migration chain terisolasi dengan checkpoint per step. Output: `scale-<sales>-measurement.json`.
- `measure-protected-backup.ts <sales>`: copy fixture terpisah, register key/catalog measurement disposable, lalu menjalankan production `createProtectedBackup` dan `verifyProtectedBackupAuthenticity`. Output: `scale-<sales>-protected-backup.json`.
- `analyze-scaling.py`: agregasi machine-readable dan fit strict-linear, linear-intercept, serta power-law dengan R2/CI konservatif. Output: `scaling-analysis.json`.
- `drill-command-adapter-debug.mjs`: adapter drill lane-local yang dipakai harness agar artifact drill synthetic tidak bergantung pada root evidence readonly.

## Boundary measurement

1. Semua database yang dimutasi adalah copy disposable; fixture asal tidak ditulis.
2. Clock evidence dipercepat sehingga quiet observation 120 detik per slice **tidak** termasuk duration evidence. Quiet floor produksi ditambahkan analitik: 5 slice × 120 detik = 600 detik.
3. Step `sanitize-synthetic-cash-reconciliation-not-production-chain` hanya menormalkan inkonsistensi cash-session synthetic fixture pada copy agar precondition EM6/EM7 dapat dieksekusi. Step ini bukan production chain dan dikeluarkan dari estimasi chain.
4. Evidence EM9/EM10 memakai drill adapter dan drill fixture synthetic internal production code; komponen drill ini mostly fixed dan tidak mensimulasikan restore database 100k-500k penuh.
5. `backup-create-copy-sha256`/`backup-verify-restore-copy-integrity` mengukur backup operator-evidence plain copy/hash. `protected-backup-*` diukur terpisah karena final protected backup mengenkripsi, menandatangani, dan mencatat catalog.
6. Satu run per skala. Tidak ada repetisi; CI statistik karena itu hanya regression mean uncertainty, bukan noise/run-to-run variance.

## Temuan blocker awal

Pada fixture 100k, chain aktual gagal deterministic di EM6 setelah seluruh scan/conversion/staging/FK check ketika `finishReport` membuat canonical JSON dari seluruh `rows` di memory. Error terekam: `RangeError: Invalid string length`. Karena itu angka `em6-exact-money-conversion` pada skala besar adalah **time-to-failure**, bukan successful migration duration. Ini adalah evidence hard blocker production-scale, bukan artefact quiet-clock harness.
