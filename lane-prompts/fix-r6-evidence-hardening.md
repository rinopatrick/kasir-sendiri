Kamu lane fix/r6-evidence-hardening untuk repo KasirSendiri. Menutup findings HIGH **R6-04** dan **R6-05** dari `docs/reviews/adversarial-review-round6-2026-12.md` — BACA dokumen itu dulu, plus pelajari validator canonical EM-7 di `src/db/exact-money-precondition-artifacts.ts` dan helper test `tests/helpers/exact-money-em7-execution-evidence.ts`.

## Tugas

1. **R6-04 canonical artifact validation untuk EM-8/EM-9/EM-10**: sekarang ketiga slice itu menerima bare hex hash (regex 64-char) yang forgeable — test suite sendiri membuktikan `'a'.repeat(64)` pass. Generalisasikan validator byte-level EM-7 (file artifact on-disk, sha256 bytes, format/kind, installation/schema/app/backup/window binding, freshness, semantic body) ke tiga slice itu dengan artifact kinds per slice: owner read-retirement approval, no-supported-consumer evidence, audit export archive, migration report archive, strict static guard evidence, EM-9 activation report artifact. Bind backup/drill ke installation id, schema/app version, timestamps, freshness window, integrity/FK flags.
   - Negative tests wajib: random hex tidak boleh pass; artifact valid tapi stale/wrong-window/wrong-installation/wrong-backup/wrong-schema tidak boleh pass.
   - Buat helper test `seedEmCanonicalExecutionEvidence` generik (atau perluas yang ada) agar test EM-8/9/10 memakai canonical artifacts nyata, menggantikan bare hashes — pola yang sama seperti yang sudah dilakukan untuk EM-7 di test em9/em10.
   - PENTING: lane paralel fix/r6-chain-coherence sedang me-renumber schema versions EM-9→904/EM-10→905 di file yang sama. JANGAN menyentuh version constants/pre-state chaining/target schema columns — itu domain mereka. Kalau kamu butuh refer schema version dalam binding, gunakan constant yang diekspor, bukan hardcode angka.
2. **R6-05 TOCTOU writer race EM-7**: restructure `runExactMoneyEm7Migration` agar write exclusion (`BEGIN IMMEDIATE` atau mekanisme single-writer enforced) diperoleh SEBELUM semantic snapshot comparison + rebuild-plan construction, dan ketiganya berada dalam satu transaction/lock epoch. Verifikasi ulang semantic snapshot/data-version di dalam transaction tepat sebelum rebuild. Race regression test wajib: writer concurrent mencoba insert di celah validation→begin — migration harus reject atau include row tersebut, tidak boleh silent-drop.

## Batasan keras
- Kerja HANYA di worktree branch ini. Dilarang push/merge/rebase/PR.
- **Commit adalah deliverable wajib**.
- Scope-mu: `src/db/exact-money-precondition-artifacts.ts`, validate/precondition functions di `exact-money-em7-migration.ts`/`exact-money-em9-cutover.ts`/`exact-money-em10-retirement.ts`/`exact-money-credit-policy-migration.ts`, test helpers + tests exact-money. JANGAN menyentuh version constants/pre-state chaining/target schema (domain lane chain-coherence), JANGAN menyentuh payments/posting/read-models/server apapun.
- TDD red-green-refactor: negative tests gagal dulu.
- `npm install`/`npm ci` di worktree WAJIB di awal.

## Verifikasi wajib
- `npm run verify` hijau penuh.

## Laporan akhir
Ringkas bahasa Indonesia: perubahan, file, verify, keputusan owner tersisa.
