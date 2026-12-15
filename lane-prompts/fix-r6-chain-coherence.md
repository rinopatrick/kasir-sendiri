Kamu lane fix/r6-chain-coherence untuk repo KasirSendiri. Menutup findings HIGH **R6-01** dan **R6-03** dari `docs/reviews/adversarial-review-round6-2026-12.md` — BACA dokumen itu dulu bagian R6-01, R6-03, dan rekomendasi prioritas.

## Tugas

1. **R6-01 schema collision**: EM-8 dan EM-9 sama-sama target schema 903, chain mustahil dieksekusi. Renumber final map: EM-8=903, EM-9=**904**, EM-10=**905**. HATI-HATI: hash binding/report hash/references ke version numbers ada di banyak file — trace semua consumer `EXACT_MONEY_EM8_SCHEMA_VERSION`, `EXACT_MONEY_EM9_SCHEMA_VERSION`, `EXACT_MONEY_EM10_SCHEMA_VERSION`, user_version checks 902/903/904, pre-state requirements di setiap migration, dan semua test fixtures. Termasuk dormant migration registration di schema.ts bila ada. Precondition evidence yang me-refer schema version (misalnya backup evidence binding EM-6 schema 901) tidak berubah — yang berubah hanya target versions EM-9/EM-10 dan pre-state chaining.
2. **End-to-end chain test wajib** (rekomendasi R6-01 #2): test integrasi `em6 → em7 → em8 → em9 → em10` pada SATU database file-backed, membuktikan chain produksi executable berurutan. Gunakan `seedEm7CanonicalExecutionEvidence` untuk step EM-7. Test ini adalah deliverable inti — chain yang test-suite sekarang lewati EM-8 tidak boleh terulang.
3. **Static guard** (rekomendasi #3): perluas `check:exact-money-static` agar menolak duplicate migration target version di exact-money chain.
4. **R6-03 provenance preservation**: pertahankan `split_provenance` dan `split_provenance_evidence_hash` pada target schema EM-10 `sale_documents` (owner decision default: pertahankan permanen). Masukkan ke kolom yang disalin/dibuktikan hash proof EM-10 + test row preservation. Kedua kolom TIDAK boleh masuk RETIRED_OBJECTS.

## Batasan keras
- Kerja HANYA di worktree branch ini. Dilarang push/merge/rebase/PR.
- **Commit adalah deliverable wajib**.
- Scope-mu: `src/db/exact-money-*.ts` (version constants, pre-state chaining, EM-10 target schema columns), static guard, tests exact-money. Lane paralel lain (fix/r6-evidence-hardening) mengerjakan canonical artifact validation + TOCTOU di file yang sama tapi fungsi berbeda — JANGAN menyentuh `validatePreconditions`/`exact-money-precondition-artifacts.ts`/struktur transaksi migration, itu domain mereka. JANGAN menyentuh payments.ts/posting.ts/read-models.ts/src/server apapun.
- TDD red-green-refactor: end-to-end chain test harus GAGAL dulu sebelum renumber.
- `npm install`/`npm ci` di worktree WAJIB di awal — worktree fresh tidak punya node_modules, itu bukan pelanggaran scope.

## Verifikasi wajib
- `npm run verify` hijau penuh sebelum selesai.

## Laporan akhir
Ringkas bahasa Indonesia: perubahan, file, verify, keputusan owner tersisa.
