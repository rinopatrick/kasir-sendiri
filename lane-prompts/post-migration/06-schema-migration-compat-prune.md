Kamu lane `post-migration-schema-migration-compat-prune`. Repo kasir-sendiri, base `origin/main`. Baca `AGENTS.md`; TDD, implementation serial, `npm run verify`; commit di branch, dilarang push. Ini lane paling berisiko dan harus berjalan setelah semua runtime consumer exact-only lanes selesai.

PRECONDITION KERAS:
1. Produksi final schema `905`, EM10 `retired`, smoke dan backup protected final pass.
2. Lane 01-05 selesai dan tidak ada runtime production path yang membutuhkan cabang legacy.
3. Patrick/owner decision tercatat tentang apakah repository masih harus dapat me-replay migrasi dari schema legacy v25 setelah produksi migrated, atau cukup mendukung boot/restore final exact-only. Jangan mengambil keputusan ini diam-diam.

CLUSTER/ENTRY BASELINE: 27 entries `no-new-real-money-column`:
- `src/db/schema.ts` 15 entries (18-32): 14 deklarasi legacy REAL yang retired plus `stock_balance_projection.qty REAL` yang menurut audit adalah controlled projection yang disengaja, bukan retired object.
- `src/db/exact-money-em7-migration.ts` 12 entries (6-17): rebuild DDL yang mempertahankan kolom legacy selama dual-write/transition.

SCOPE:
- `src/db/schema.ts`, `src/db/exact-money-em7-migration.ts`, migration/boot/schema contract files hanya bila benar-benar diperlukan.
- tests migration/schema/backup/restore: `tests/exact-money-*migration*.test.ts`, `tests/exact-money-chain-integration.test.ts`, `tests/exact-money-schema-boot-contract.test.ts`, backup/legacy-forward-restore tests terkait.
- docs/ADR bila keputusan replayability atau controlled projection berubah.
- baseline hanya lewat writer resmi.
JANGAN mengubah runtime business modules kecuali type/compile glue minimal; mereka harus sudah bersih.

PEKERJAAN/ANALISIS WAJIB SEBELUM IMPLEMENTASI:
1. Pisahkan tiga kategori:
   A. DDL historis yang diperlukan untuk replay migration lama (jika replayability tetap requirement).
   B. compatibility transitional yang memang boleh dihapus setelah produksi retired.
   C. `stock_balance_projection.qty` controlled projection yang tidak retired.
2. Buat keputusan eksplisit untuk C: migrasikan projection ke authority scaled/exact dalam design terpisah, atau pertahankan REAL dan ubah guard/allowlist/ADR sehingga bukan violation/baseline debt. Jangan menyamaratakan C dengan kolom retired.
3. Tentukan apakah fresh install pasca-migrasi harus langsung membuat schema final exact-only atau tetap menapaki migration chain historis. Dokumentasikan tradeoff continuity/restore.

IMPLEMENTASI YANG DITERIMA:
- Jika replayability dipertahankan: jangan menghapus DDL historis buta. Perbaiki static guard scoping/annotations sehingga historical migration authority tidak dihitung sebagai debt baru, sambil ratchet tetap melarang REAL baru di runtime schema. Ini adalah resolution berbasis reclassification, bukan penghapusan fisik.
- Jika replayability dipangkas: hapus/prune compatibility transitional dengan migration/boot contract yang koheren, update tests rehearsal/chain agar tidak menuntut path yang dipensiunkan, dan buat ADR continuity.
- Untuk `stock_balance_projection.qty`: pilih satu jalur saja. Preferred default bila tidak ada keputusan produk baru adalah reclassify sebagai controlled projection dengan ADR dan scanner exception yang sempit; jangan mengubah projection semantics dalam lane yang sama kecuali owner memerintahkan redesign exact scaled.

VERIFIKASI:
1. Tambahkan tests yang membedakan historical migration DDL/controlled projection dari new runtime REAL violations; scanner harus tetap menangkap seeded `no-new-real-money-column`.
2. Schema final exact-only tetap tidak memuat retired columns; backup lane classifier/validator tetap menolak legacy shape di live final database.
3. Focused migration/schema/backup tests, lalu `npm run verify` penuh.
4. Regenerate baseline resmi. Idealnya setelah lane ini entries REAL tersisa nol atau hanya kategori yang secara eksplisit direclassify sehingga scanner tidak lagi menghasilkan violation.

RISIKO: VERY HIGH. File ini adalah migration authority dan continuity surface. Kesalahan dapat menghilangkan kemampuan recovery/replay atau mengubah arti historical evidence. Jangan melakukan deletion massal tanpa owner decision.

DEPENDENCY: semua lane 01-05. Output lane ini menjadi input wajib final closeout static guard.

OUTPUT: keputusan/reclassification/DDL cleanup yang koheren, tests, docs/ADR bila perlu, baseline resmi, evidence verify hijau.
