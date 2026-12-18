# Lane 19 — Federated Exact Reporting Bridge WS-03e

Kamu lane implementasi `post-migration-19-federated-reporting-bridge` untuk repo `kasir-sendiri`. Walaupun berada di folder `post-migration/`, lane ini adalah **WS-03e pre-migration blocker P0** untuk archive-cutoff. Tugasmu mengimplementasikan kontrak authoritative R3 `docs/ops/federated-reporting-bridge-design-2026-12.md` sehingga laporan lintas archive/exact exact, ber-provenance, performant pada data 10 tahun, dan fail-closed bila boundary/copy/projection/audit evidence belum sah.

Prompt ini adalah dispatch fokus WS-03e. Ia tidak menghapus parent `lane-prompts/post-migration/19-cutoff-security-implementation.md`. Nomor file mengikuti instruksi owner; jangan merenumber sendiri.

## PRECONDITION KERAS

1. **Owner gate dulu.** Lane ini hanya boleh mulai setelah Patrick eksplisit membuka freeze implementation WS-03e, meratifikasi OD-1..OD-6/R3 owner gates, dan menyatakan sequencing terhadap WS-03a–WS-03d serta parent cutoff-security lane. Jika belum, STOP; jangan mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
2. **Upstream artifact gate dulu.** Sebelum inventory/kartu stok/opname implementation, signed `copyforward-movement-ordinal-manifest.v1` dan allocator highwater proof harus ada. Sebelum partition federation, signed `copyforward-row-partition-manifest.v1`, `copyforward-logical-lineage-companion.v1` (OG-FB-03), boundary manifest, `copyforward-baseline-artifact.v1`, dan registry hash yang cocok harus ada. Bila artifact belum ada, bangun hanya fixture/contract/oracle atau STOP sesuai owner sequencing; jangan invent semantics upstream.
3. Wajib jalankan `git remote -v` dan pastikan `rinopatrick/kasir-sendiri`; mismatch => STOP.
4. Baca `AGENTS.md`. Invoke skill lifecycle yang relevan. Implementation wajib TDD red-green-refactor dan serial: maksimal satu writing implementation context; tidak ada parallel write subagent. Review/research subagent read-only bila Patrick mengizinkan.
5. Baca lengkap sebelum coding:
   - `docs/ops/federated-reporting-bridge-design-2026-12.md` — satu-satunya source of truth lane ini;
   - `docs/reviews/federated-bridge-amendments-r3-2026-12.md` — traceability dan residual owner gates;
   - `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` — lexicon, artifact matrix, sequencing, dan gate register lintas desain;
   - `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` terutama canonicalization, registry, manifest, baseline, production bridge requirement;
   - `docs/ops/copy-forward-engine-design-2026-12.md` section 20 terutama CF-TIME-1, partition manifest, baseline equations, key/highwater, finalization;
   - `docs/ops/cross-cutoff-domain-closure-2026-12.md`;
   - `docs/ops/cutoff-security-hardening-2026-12.md` R21;
   - `docs/ops/pre-migration-program-r2-2026-12.md` dependency WS-01/02/04;
   - evidence scale/performance dan characterization tests yang dirujuk desain.
6. Re-check HEAD aktual untuk line references. Jangan menyalin klaim line lama tanpa verifikasi.
7. Jangan menambah dependency tanpa persetujuan Patrick. Node menjalankan TypeScript langsung; tests mengimpor `.ts` dengan ekstensi eksplisit.
8. Jangan membocorkan private key material, secret, attachment bytes, HPP exact ke actor tidak berhak, internal path operator-facing, atau detail cost yang dilindungi permission.
9. Commit incremental sesuai slice TDD. Push dilarang kecuali Patrick explicitly memerintahkan. `npm run verify` wajib hijau sebelum lane dilaporkan selesai.

## Misi

Implementasikan federated exact reporting bridge sesuai R3: sealed archive read-only → deterministic exact projection artifact+manifest → verified boundary/copy/baseline artifacts → boundary-aware report router bersama exact operational DB dalam snapshot/epoch konsisten. Crossing accounting, inventory valuation, kartu stok, piutang aging/open-items, clearing aging, opname variance, audit/report export harus reconcile exact terhadap independent full-history oracle pada fixture multi-tahun. Bila bridge/evidence belum lengkap, crossing/archive report fail-closed machine-readable; silent truncation/live-only fallback dilarang.

## Keputusan R3 yang tidak boleh dilanggar

1. **Temporal lexicon sinkron.** `E0` adalah canonical economic/business-effect cutoff UTC. `T0econUtc` adalah wire/provenance alias exact untuk `E0`; upstream `T0`/`T0Utc` adalah alias historis yang harus diterjemahkan ke `E0`. `H_T` adalah ingestion/membership boundary vector per table. Tidak ada comparison lintas type timestamp↔ingestion position.
2. **Partition vocabulary upstream pass-through.** Gunakan `EXACT_ACTIVITY_COPY`, `BASELINE_EFFECT`, `REFERENCE_COPY`, `ARCHIVE_ONLY_DETAIL`, `REJECT_QUARANTINED`, plus exact-side `EXACT_NEW`. Jangan memakai `COPY_FORWARD_ACTIVITY`/`QUARANTINED` pada implementation v2.
3. **Exactly-once logical identity.** Dedupe pada `logicalFactIdentity` setelah actor filter dan sebelum totals/pagination. `BASELINE_EFFECT` represented dan `REFERENCE_COPY` tidak menjadi activity baru; late-backdated apply once.
4. **Baseline bukan activity.** Baseline genesis adalah typed state/proof pada `E0`; tidak pernah tampil/dihitung sebagai journal/movement/payment activity.
5. **Non-additive algebra per family.** Running balance, moving average, clearing FIFO, receivable state, cash position, inventory valuation, opname variance direkonstruksi sesuai R3; tidak menjumlahkan saldo final legs.
6. **Exact leg mutable epoch.** Semua exact reads satu snapshot; multi-page cursor revalidates epoch/artifact digests; mismatch => `REPORT_SNAPSHOT_INCONSISTENT`.
7. **Export atomic.** Immutable generation directory + registry compare-and-swap adalah satu-satunya publish authority. Data+sidecar bukan pair atomic hanya karena dua rename.
8. **Streaming/bounded memory.** Tidak ada `.all()` tak terbatas/full-result materialization untuk facts besar.
9. **Permissions tidak berubah.** Location scope, cost visibility, blind opname, audit/export/attachment permission diterapkan sebelum totals/emission.
10. **Tidak ada production GO claim.** Lane membuktikan correctness/performance evidence; GO migration tetap owner/program gate.

## Order implementasi yang diwajibkan

Ikuti order ini; setiap slice punya red-green loop jelas.

### 1. Contract, oracle, fixture

- Implement types normalized request, temporal parser `CF-TIME-1`, classification dua-axis, canonical identity/lineage/partition, provenance v2, errors.
- Implement independent full-history oracle. Oracle tidak boleh memakai router federated sebagai source truth.
- Bangun fixture FB-T01..FB-T24 sesuai desain, termasuk exact-at-`T0econUtc`, backdated/postdated, malformed timestamps, transfer pair, reversal dua arah, active opname, clearing lot archive consumed exact, ancient receivable, concurrent writes, artifact TOCTOU, audit chain, permission/redaction, partition manipulation, ordinal gap/reuse, reference rename, CAS restore, document-number collision.

### 2. Archive projection builder streaming

- Dedicated archive read-only opener sesuai parent contract; jangan duplikasi bila sudah ada.
- Builder offline streaming ke typed projection DDL R3: partition rows, financial lines, movement deltas, receivable/opname/audit/reference, typed baseline/checkpoints.
- Manifest memuat boundary/archive/projection ids, versions, `H_T`, counts/digests, partition counts/digests, checkpoint digests, completeness, quarantine, validation ids.
- Negative tests corruption satu byte, missing table/chunk, wrong environment, stale manifest, duplicate/gap identity, incomplete projection fail-closed.

### 3. Boundary/copy/baseline verification dan router

- Verify boundary manifest, row partition manifest, baseline artifact, key/highwater registry, movement ordinal manifest, schema/registry hash equality sebelum crossing.
- Implement classification proof, deterministic merge/keyset, exact bigint merge, precedence/dedupe, structured provenance v2.
- Implement exact mutation ledger/lineage/audit-chain migration dan snapshot/cursor/export epoch semantics.
- Boundary day precision fail sesuai kontrak bila pembuktian exact tidak mungkin.

### 4. Report families

- Accounting: TB/IS additive exact, GL running continuity, BS/cash position/cash flow dimensional replay, journal inverse reversal/correction lineage.
- Clearing: unresolved FIFO lots baseline+delta; no bucket union/netting.
- Inventory valuation: current+historical rational reconstruction; negative/depleted/residual/overflow exact.
- Kartu stok: ordinal reconstruction, transfer signed, timezone manifest, keyset/export streaming.
- Opname: exact/live precedence, highwater ordinal reconstruction, blind/cost redaction regression.
- Piutang: state-set dedupe exact/live precedence, ancient open preserved, direct detail lookup, aging calendar exact, historical final reconstructible.

### 5. Export, audit, backup, permission/UI

- Export v2 two-phase generation directory + registry publish; canonical bytes/sidecar/digest verified; client-generated crossing never success.
- Audit export lintas genesis memakai retroactive archive chain + post-genesis exact chain; verify before emission; no partial file.
- Backup integration menambahkan amendment manifest yang mengikat boundary/exact/projection/archive/CAS restore evidence sesuai R3; jangan klaim HEAD sudah mencakup bila field belum ada.
- Permission/redaction matrix R3 dan UI provenance/error states regression-tested bila UI masuk owner scope.

### 6. Performance/index evidence

- Terapkan projection indexes R3. Hot exact DB index baru hanya setelah EXPLAIN regression.
- Bangun/reconcile checkpoints typed, bukan opaque payload.
- Ukur EXPLAIN per family, rows examined, temp sort/memory/bytes, cold/warm latency, builder wall time/peak memory/batch/disk.
- Simpan evidence di `ops/` dengan nama jelas dan batas synthetic/disposable. Jangan overwrite evidence lama.

## Test plan minimum

Semua wajib pass sebelum implementation-complete:

1. Unit temporal/classification exact: `T0econUtc`, `H_T` typed boundary, boundary day `Asia/Jakarta`, backdated/postdated, malformed/mixed grammar, exact-at-cutoff.
2. Partition/identity exactly-once: no missing/unexpected/duplicate; `BASELINE_EFFECT`/`REFERENCE_COPY` suppression/effect rules; count/digest per class reconcile; manipulated partition fail.
3. Ordinal: dense archive mapping, first exact ordinal highwater+1, no gap/reuse/collision.
4. Projection builder golden deterministic roundtrip, streaming/memory bound, kill/resume/corruption negatives.
5. Crossing accounting/GL/BS/cash/clearing reconcile exact ke oracle.
6. Inventory valuation/stock card current+historical reconcile; rational residual/negative/depleted/overflow exact.
7. Piutang includePaid/aging/detail/ancient open/reversal exact.
8. Opname archive/active-boundary/exact-new precedence and variance exact.
9. Export canonical bytes, sidecar registry, crash matrix, detached/replaced artifact, partial export negatives.
10. Audit chain positive pre/post genesis dan tamper fail.
11. Permission/redaction totals visible-universe, cost-hidden, blind opname, audit/attachment scope.
12. Snapshot/cursor concurrency dan epoch invalidation exact.
13. Reference snapshot rename/valid-time/correction chain.
14. Backup/CAS replica missing/corrupt/repair/restore rebuild drill.
15. Performance EXPLAIN/bounded memory/static guard/latency/bytes evidence.
16. `npm run verify` hijau.

## Acceptance criteria

Lane selesai hanya bila:

- semua report family scope equal independent full-history oracle pada fixture multi-tahun;
- exactly-once provenance terbukti pada detail/export dengan vocabulary R3;
- baseline tidak double-count/missing/suppressed-salah, termasuk original opening vs migration baseline;
- exact snapshot/cursor/export tidak pernah mixed epoch;
- export publish authority registry/generation atomic terbukti dalam crash matrix;
- audit chain archive terminal → exact genesis → boundary manifest → first post-cutover event valid;
- archive/projection/boundary/copy/artifact tamper negatives fail-closed dengan kode mesin benar;
- inventory cost continuation exact rational/residual conservation;
- piutang/open-items tidak menjatuhkan ancient open atau double-count identity;
- performance evidence indexed/streaming/bounded pada fixture multi-tahun;
- dokumentasi implemented-truth diperbarui;
- `npm run verify` hijau;
- ringkasan final memisahkan terbukti/belum dan menegaskan production migration GO belum diberikan.

## Out of scope

- Owner-approved perubahan cutoff length atau production GO.
- Implementasi WS-03a–WS-03d yang belum dibuka: profiling production, final partition migration engine, baseline derivation production engine, copy-forward executor.
- Operational resolver sales-return/opname posting/cash/fraud/clearing milik workstream lain.
- Perubahan signing key custody/backup encryption architecture di luar integration boundary bridge.
- Menghapus/menulis ulang evidence lama.
- Menaikkan heap Node atau menambah dependency sebagai substitute bounded streaming.
- Menjadikan 14 hari cutoff bukti safety tanpa rehearsal production copy.

## Risiko khusus

- **HIGH:** type confusion `T0econUtc` vs `H_T`; mitigasi parser/registry typed tests.
- **HIGH:** duplicate/gap partition/copy lineage; mitigasi signed manifest + complement digests.
- **HIGH:** baseline double-count/non-additive union; mitigasi algebra oracle dan fixture residual/backdated.
- **HIGH:** movement ordinal mismatch; mitigasi upstream signed highwater + allocator proof.
- **HIGH:** mixed exact epoch pada pagination/export; mitigasi snapshot/cursor invalidation tests.
- **HIGH:** export pair non-atomic; mitigasi generation directory + registry CAS crash matrix.
- **MEDIUM:** provenance payload besar; mitigasi leg-level metadata + compact row identity.
- **MEDIUM:** semantic drift timezone/reference rename; mitigasi CF-TIME-1 dan valid-time snapshots.

## Output wajib commit

1. implementation bridge/projection/router/export beserta schema/migration yang disetujui owner;
2. tests lengkap dan fixture/oracle artifacts;
3. performance/scale evidence baru di `ops/` dengan batas synthetic/disposable jelas;
4. dokumentasi/runbook amendment implemented-truth yang diperlukan;
5. ringkasan `npm run verify` hijau, oracle coverage, performance measurements, deviation;
6. explicit note bahwa lane ini **bukan owner GO production migration**.

Lane prompt ini siap dispatch hanya setelah precondition owner/upstream gate di awal terpenuhi.
