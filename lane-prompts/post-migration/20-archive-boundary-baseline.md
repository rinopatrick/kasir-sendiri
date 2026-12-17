# Lane 20 — Archive Boundary Manifest dan Opening Baselines

Kamu lane implementasi `post-migration-20-archive-boundary-baseline` untuk repo `kasir-sendiri`. Tugasmu mengimplementasikan WS-03b/c: canonical signed boundary manifest, archive seal linkage, dan opening baselines archive-cutoff. Desain authoritative: `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md`. Desain ini melengkapi, bukan menggantikan, hardening R21 di `docs/ops/cutoff-security-hardening-2026-12.md` dan lane 19.

## PRECONDITION KERAS

1. Lane ini berjalan hanya setelah Patrick eksplisit membuka freeze implementation archive-cutoff dan scope WS-03b/c. Jika freeze masih aktif, berhenti; jangan mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
2. Implementation serial. Tidak ada parallel write subagent; review/research subagents read-only saja.
3. Baca sebelum coding: desain boundary/baseline, hardening R21, archive-cutoff design, cutoff-window analysis, program R2, EM6 streaming design, lane 18/19, ADR signing boundary `docs/decisions/0021-exact-money-evidence-signing-boundary.md`, ADR streaming export `docs/decisions/0026-exact-money-evidence-export-streaming.md`, rehearsal report terbaru, dan evidence adversarial R21.
4. Re-check `git rev-parse HEAD`, file references, dan interface aktual. Jangan menyalin line reference lama tanpa verifikasi.
5. TDD red-green-refactor wajib. Focused negative/positive tests dulu, implementation sempit, lalu `npm run verify`.
6. Jangan menambah dependency tanpa persetujuan Patrick. Node menjalankan TypeScript langsung; tests mengimpor `.ts` dengan ekstensi eksplisit.
7. Jangan membocorkan private key material, secret, HPP exact yang dilindungi, attachment bytes, internal path operator-facing, atau detail cost yang tidak boleh tampil.
8. Jangan melonggarkan fail-closed, signing trust boundary, approval semantics, archive immutability, EM6/EM7 hash-lock, atau precondition owner demi green tests.
9. Evidence Ketoko teardown hanya behavioral reference; jangan menyalin implementation decompiled.
10. Commit bertahap per workstream kecil. Jangan push.

## TUJUAN AKHIR

Boundary manifest v1 dapat dibangun, disigning, dan diverifikasi independent dari trusted fingerprint eksternal. Frozen snapshot dan partition oracle menghasilkan exactly-once partition. Opening inventory/accounting/clearing/receivable baselines reconcile ke archive pada `T0`, bukan sekadar net saldo. Archive immutable enforcement dan hash-chain archive→seal→manifest→genesis→EM6/EM7→post-cutover terbukti. Semua negative tests fail-closed. Production tetap NO-GO sampai rehearsal copy produksi dan owner gates lengkap.

## WORKSTREAM A — Frozen snapshot descriptor dan canonical serialization

Implementasikan descriptor `S` sesuai desain: installation/environment/database instance, exact UTC `T0`, timezone/business-date interpretation, freeze identity/window/actor, schema/app/git/conversion/selection/report/baseline versions, per-table ingestion keys dan low/final highwater, semantic snapshot checksum, fraud payment input digest, archive byte digest.

Implementasikan canonical JSON helper atau reuse boundary existing hanya bila byte-parity terbukti. Labels exact: `kasir-sendiri.archive-cutoff-boundary-manifest.v1`, `archive-cutoff-partition-v1`, `archive-opening-inventory-moving-average-v1`, `archive-opening-accounting-lots-v1`, `archive-cutoff-row-digest-v1`, dan domain separation signature/chain sesuai desain.

Tests: canonical bytes deterministic; version unknown/missing critical fail; highwater/snapshot mismatch fail; exact-`T0` boundary inclusive; locator tidak menjadi identity.

## WORKSTREAM B — Partition oracle integration

Implementasikan pure deterministic partition function v1 dan evidence artifacts. Classifier mengeluarkan tepat satu nilai: `REJECT_QUARANTINED`, `REFERENCE_COPY`, `EXACT_ACTIVITY_COPY`, `BASELINE_EFFECT`, `ARCHIVE_ONLY_DETAIL`.

Invariants executable: disjointness, completeness, no double representation, conservation qty/debit/credit/value, deterministic ordering/hash, snapshot pinning, zero unresolved critical quarantine untuk GO. Online pre-copy hanya staging; final closeout recompute pada final frozen snapshot yang sama.

Tests wajib oracle R21: purchase `+10`, sale ingestion-baru backdated `-4`, sale valid post-cutoff `-2` menghasilkan qty `4`; regresi double-count `0` atau gap `8` harus red. Uji `not-a-date`, `1970`, `9999`, postdated, exact-`T0`, reference closure, overlap/gap, highwater mismatch, hash determinism.

## WORKSTREAM C — Opening baselines

Implementasikan inventory baseline per `(itemId,locationId)` berisi qty scaled, costed qty/cost sum, moving-average state hash, source movement count/digest/highwater, partition contribution digest, conservation linkage, exception status, baseline row hash. Derivation replay deterministic atas `BASELINE_EFFECT` saja; movement `>=T0` tidak masuk baseline; baseline bukan movement/journal tiruan.

Implementasikan accounting/clearing/receivable baselines: opening account debit/credit/balance per dimension, unresolved clearing lots, customer open/partial receivable positions, allocation/reversal/audit lineage yang masih live, credit exposure/hold state, source digest/highwater, exception status, canonical hash. Open state tidak dibatasi umur.

Tests: oracle multi-tahun reconcile ke archive; baseline tidak double-count saat crossing/as-of report; depleted-to-zero dan impossible denominator terdeteksi; unresolved lots mempertahankan aging; open receivable lama tetap exactly-once; tamper satu qty/value mengubah baseline hash.

## WORKSTREAM D — Fraud/open-state forensic closure

Implementasikan deterministic exception report dan resolution workflow. Detector minimum: positive/negative adjustment pairs dalam freeze window, qty-zero value-delta, revaluation spikes/drops, over/under-costed simetris, impossible/negative denominator, per-location mismatch, manual/high-permission adjustments, depleted-to-zero lalu cost non-zero, timestamp invalid/future/cluster, allocation reversal anomaly, open-state lineage putus.

Critical exception wajib resolution `accepted-explained`, `corrected-before-freeze`, atau `excluded-by-domain-rule` dengan actor/owner witness. Technical hash approval dan economic baseline approval terpisah dan keduanya wajib sebelum signing.

Test pola R21: dua adjustment legitimate menaikkan valuation 60.000 pada qty sama boleh reconcile aggregate, tetapi exception muncul dan signing ditolak sampai economic approval eksplisit.

## WORKSTREAM E — Immutable archive enforcement

Implementasikan/integrasikan archive seal dan dedicated `openArchiveReadOnly` sesuai desain: checkpoint/backup konsisten, close, no pending `-wal`/`-shm`, hash canonical bytes/semantic snapshot/row digest/size/schema identity, witness, lalu sign setelah validation pass. Runtime archive opener tidak memakai durable writable opener, write pragmas, migration, checkpoint, repair, atau sidecar pada archive path. Hash-before/hash-after tiap session; corrupt artifact fail sebelum query.

Tests: logical write ditolak; open/read/close zero byte mutation; tidak ada sidecar baru; restore/read drill pass; satu byte corrupt fail; reporting/projection tidak memakai sealed original sebagai working file.

## WORKSTREAM F — Signed boundary manifest builder/verifier

Implementasikan schema, builder, canonical serialization, signer integration, independent verifier, dan artifacts content-addressed role-labelled. Manifest memuat seluruh critical field desain: environment/installation/window/actors/approvals/versions, exact `T0`+timezone, selection predicate hash, ingestion keys/highwaters, per-table counts/digests, artifact ids, baseline input/output/exception/resolution digests, validation artifacts, EM6/EM7 linkage, fingerprint/key epoch/witness transcript, owner decision reference, rollback/quarantine policy.

Signature Ed25519 dibuat atas domain-separated canonical payload hash. Trusted fingerprint dibaca dari owner-controlled custody evidence eksternal, bukan artifact/database yang diverifikasi. Private key tidak pernah masuk repo/db/artifact/log.

Pipeline verifier: parse/schema → environment/roles → recompute artifact digests → recompute partition/baseline equations → validate approvals/witness/custody → validate chain/EM6/EM7/read-only/projection evidence → verify signature. Signing hanya setelah validation pass.

Negative tests minimum desain: valid pass; byte tamper fail; false semantic claim fail; missing critical/unknown schema fail; wrong environment/role fail; rehearsal-as-production fail; basename collision insufficient; wrong/unwitnessed fingerprint fail; signature valid atas payload berbeda fail.

## WORKSTREAM G — Hash-chain EM6/EM7/post-cutover

Implementasikan chain `kasir-sendiri/archive-cutoff-boundary-chain/v1` sesuai rumus desain. Manifest menyimpan archive terminal evidence digest, archive seal digest, exact genesis audit event hash, EM6 report checksum, bila tersedia EM6 streaming manifest hash/chain digest, EM7 accepted report hash, dan first post-cutover evidence hash.

Integrasi EM6 streaming: validate algorithm `em6-legacy-canonical-json-sha256-v1`, manifest/chunk counts, sequence continuity, chain continuity, immutable metadata DB. EM7 tetap hash-lock `report_hash`; descriptor tambahan tidak menggantikan hash-lock. Missing/unknown metadata atau chunk hilang fail-closed; legacy compatibility hanya pada path eksplisit yang sah.

Tests: valid chain pass; satu digest salah fail; EM6 chunk hilang fail meskipun manifest hash cocok; EM7 mismatch fail; reordering chain fail; chain tidak boleh dipresentasikan ulang sebagai installation lain.

## URUTAN EKSEKUSI

1. A canonical/frozen snapshot.
2. B partition oracle.
3. C opening baselines.
4. D forensic/economic closure.
5. E immutable archive enforcement.
6. F manifest builder/verifier.
7. G EM6/EM7/post-cutover integration evidence.

Fixture/oracle boleh disiapkan read-only lebih awal, tetapi write integration tetap serial.

## DELIVERABLES

Modules/tests A–G sesuai scope yang dibuka Patrick; fixture/evidence report committed bila sesuai convention; update docs hanya untuk implemented truth; ringkasan akhir per workstream (`closed/partially closed/not closed`) dengan command verification; `npm run verify` PASS pada HEAD akhir.

## STOP CONDITIONS

Berhenti dan laporkan bila freeze belum dibuka; schema/API besar belum disetujui; baseline tidak reconcile ke archive oracle; partition overlap/gap tidak dapat dihilangkan; archive read-only tidak dapat menjamin zero byte mutation; signing key/custody/witness evidence tidak tersedia; EM6/EM7 linkage incompatible dengan implementation aktual; atau `npm run verify` gagal karena regression luar scope yang tidak dapat diisolasi aman.
