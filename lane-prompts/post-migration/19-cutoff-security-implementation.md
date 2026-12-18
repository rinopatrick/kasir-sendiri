# Lane 19 — Cutoff Security Implementation Pasca-Migrasi

Kamu lane implementasi `post-migration-19-cutoff-security-implementation` untuk repo `kasir-sendiri`. Tugasmu mengimplementasikan closure keamanan archive-cutoff adversarial round 21 sebelum archive-cutoff production migration boleh GO. Desain authoritative: `docs/ops/cutoff-security-hardening-2026-12.md`. Temuan sumber: `docs/reviews/adversarial-round21-2026-12.md`.

## PRECONDITION KERAS

1. Lane ini berjalan hanya setelah Patrick eksplisit membuka freeze implementation archive-cutoff. Jika freeze masih aktif, berhenti; jangan mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
2. Implementation serial. Tidak ada parallel write subagent; review/research subagents read-only saja.
3. Baca sebelum coding: desain hardening, adversarial R21, archive-cutoff design, cutoff-window analysis, program R2, migration scaling curve, ADR signing boundary `docs/decisions/0021-exact-money-evidence-signing-boundary.md`, `docs/reviews/ws03-cross-design-reconciliation-2026-12.md`, dan `ops/adversarial-round21-2026-12/evidence.json`.
4. Re-check `git rev-parse HEAD` dan line references saat mulai. Jangan menyalin klaim line lama tanpa verifikasi HEAD.
5. TDD red-green-refactor wajib untuk setiap kontrol. Focused tests dulu, implementation sempit, lalu `npm run verify`.
6. Jangan menambah dependency tanpa persetujuan Patrick. Node menjalankan TypeScript langsung; tests mengimpor `.ts` dengan ekstensi eksplisit.
7. Jangan membocorkan HPP exact, private key material, secret, attachment bytes, internal path operator-facing, atau detail cost yang dilindungi.
8. Jangan melonggarkan fail-closed, signing trust boundary, approval semantics, migration pass/fail, atau precondition owner demi green tests.
9. Evidence Ketoko teardown hanya behavioral reference; jangan menyalin implementation decompiled.
10. Commit bertahap per workstream kecil. Jangan push.


Catatan temporal: spelling `T0` pada dokumen sumber lama adalah legacy alias exact untuk `E0` menurut `docs/reviews/ws03-cross-design-reconciliation-2026-12.md`. Artifact, field, kode, dan prose baru lane ini wajib memakai canon `E0`; `E0Utc` hanya spelling field schema UTC untuk nilai yang sama, bukan cutoff kedua.

## TUJUAN AKHIR

Semua kontrol berikut executable, bukan prose: canonical partition function v1; baseline forensic/economic approval gate; archive read-only substrate; federated exact reporting bridge atau fail-closed terbukti; canonical signed boundary manifest verifier; governance cutoff konsisten pada 14 hari. Archive-cutoff production tetap NO-GO jika satu gate P0 tidak lulus.

## WORKSTREAM A — Canonical partition oracle (R21-01, P0)

Implementasikan pure deterministic partition module dan fixtures.

Kontrak minimum: input frozen snapshot descriptor berisi exact `E0`, freeze identity, per-table ingestion highwater, selection/schema/conversion versions. Classifier mengeluarkan tepat satu partition per row: `REJECT_QUARANTINED`, `REFERENCE_COPY`, `EXACT_ACTIVITY_COPY`, `BASELINE_EFFECT`, atau `ARCHIVE_ONLY_DETAIL`. Online pre-copy hanya staging; final closeout selalu recompute pada frozen snapshot yang sama.

Invariants executable: disjointness, completeness, no double representation, conservation totals, deterministic ordering/hash, snapshot pinning, zero unresolved quarantine untuk GO. Timestamp malformed/impossible fail/quarantine, bukan silent correction.

Tests wajib mereproduksi oracle R21: purchase `+10`, sale backdated `-4`, sale valid `-2`, oracle qty `4`; tidak boleh double-count `0` atau gap `8`. Uji exact-`E0`, postdated, `not-a-date`, `1970`, `9999`, reference-closure lama, hash determinism, dan snapshot/highwater mismatch.

## WORKSTREAM B — Baseline forensic/economic gate (R21-02, P0)

Implementasikan baseline derivation artifact per `(item,location)` berisi qty exact, costed quantity/cost sum, algorithm version, source movement digest/count/highwater, per-location conservation linkage, exception status, canonical hash. Accounting/clearing baseline memakai unresolved lots dan source digest, bukan net saldo saja.

Detector deterministic minimum: positive/negative adjustment pairs dalam `N` hari sebelum freeze; qty-zero value-delta; revaluation spikes/drops; over-costed dan under-costed simetris; impossible/negative denominator; per-location conservation mismatch; manual/high-permission adjustments dalam freeze window; depleted-to-zero lalu cost state non-zero.

Critical exception wajib resolution `accepted-explained`, `corrected-before-freeze`, atau `excluded-by-domain-rule` dengan actor/owner witness. Technical hash approval dan economic baseline approval terpisah; keduanya wajib sebelum signing.

Fixture wajib pola R21: dua adjustment legitimate menaikkan valuation 60.000 pada qty sama. Aggregate boleh reconcile, tetapi exception harus muncul dan signing menolak sampai economic approval eksplisit.

## WORKSTREAM C — Archive read-only substrate (R21-04, P0)

Implementasikan dedicated `openArchiveReadOnly` atau setara yang membuka SQLite `readOnly:true` dan tidak memakai durable writable opener. Tidak ada write pragmas, migration, checkpoint, repair, atau process-lock sidecar pada archive path.

Seal procedure: checkpoint/backup konsisten sebelum seal, close, verify no pending sidecars, hash, sign, lalu zero-mutation open test. Runtime projection/reporting membaca verified copy-on-read bila memungkinkan; sealed original bukan working file. Hash-before/hash-after setiap session; mismatch fail-closed.

Tests wajib: logical write ditolak; open/read/close zero byte mutation; tidak ada sidecar baru; corrupt artifact fail sebelum query; bridge tidak memakai durable production opener; restore/read drill PASS.

## WORKSTREAM D — Federated exact reporting bridge (R21-03, P0)

Implementasikan bridge sesuai desain. Jika bridge penuh belum selesai, crossing report tetap wajib fail-closed executable; silent truncation dilarang.

Minimum: deterministic offline archive exact projection builder dari verified archive copy; projection manifest berisi source hash, conversion version, completeness, counts/digests; boundary-aware router mengklasifikasi `ARCHIVE_ONLY`, `EXACT_ONLY`, `CROSSING`; crossing dua leg deterministic; aggregate exact minor/scaled units; detail rows membawa `sourceBoundary` dan artifact provenance; tidak ada raw SQL union legacy REAL dengan exact units; baseline bukan activity dan tidak double-count; export crossing membawa manifest provenance per leg.

Oracle acceptance: fixture multi-tahun before/after boundary; crossing GL, inventory valuation/stock card/detail, dan export reconcile exact ke full-conversion oracle; pre/post-only benar; baseline continuity benar; provenance ada; missing/corrupt/incomplete projection fail-closed machine-readable.

## WORKSTREAM E — Canonical signed boundary manifest (R21-05, P1 tetapi wajib sebelum GO)

Implementasikan schema, builder, canonical serialization, signer integration, dan independent verifier sesuai desain. Manifest v1 minimal memuat environment/installation/execution window, actor/approver, versions, exact `E0` + timezone interpretation, canonical selection predicate, ingestion keys/highwaters, row counts/digests, archive/exact/projection artifact ids, baseline input/output/exception/resolution digests, validation artifacts, fingerprint/key epoch/witness transcript, owner decision reference, rollback/quarantine policy.

Aturan keras: tidak ada semantic boolean self-assertion tanpa machine-checkable evidence; artifact identity content-addressed + role-labelled; basename diagnostic saja; verifier recompute independently sebelum verify signature; signing hanya setelah validation pass; missing critical/unknown schema/wrong environment/role/fingerprint mismatch fail-closed; rehearsal artifact tidak bisa dipresentasikan sebagai production.

Tests wajib: valid pass; byte tamper fail; false semantic claim fail; missing critical field fail; wrong environment/role fail; basename collision insufficient; wrong/unwitnessed fingerprint fail.

## WORKSTREAM F — Governance dan integration evidence (R21-06, P1)

Pastikan docs/runbook/owner-facing decision state konsisten: 14 hari kalender cutoff awal; 30 hari ceiling alternatif hanya dengan measurement+rehearsal proof; 6/13/24 bulan deprecated sebagai cutoff migration choices; 13 bulan hanya reporting federation requirement. Jangan memilih cutoff final sendiri; manifest menyimpan exact UTC `E0` (field schema `E0Utc` bila dipakai) dan owner decision reference.

## URUTAN EKSEKUSI

1. A partition oracle.
2. C read-only substrate.
3. B baseline forensic gate.
4. D federated bridge.
5. E manifest verifier.
6. F docs/integration alignment.

Fixture/oracle B–E boleh disiapkan read-only lebih awal, tetapi write integration tetap serial.

## DELIVERABLES

Implementation modules/tests A–E sesuai scope yang dibuka Patrick; evidence fixture/report committed bila sesuai convention; update docs hanya untuk implemented truth; ringkasan akhir per R21-01..R21-06 (`closed/partially closed/not closed`) dengan command verification; `npm run verify` PASS pada HEAD akhir.

## STOP CONDITIONS

Berhenti dan laporkan bila freeze belum dibuka; perubahan schema/API besar belum disetujui; baseline/bridge tidak reconcile pada oracle; archive read-only tidak dapat menjamin zero byte mutation; signing key/custody evidence tidak tersedia; atau `npm run verify` gagal karena regression luar scope yang tidak dapat diisolasi aman.
