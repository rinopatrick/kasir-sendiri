# Federated bridge amendments R2 — 2026-12

Tanggal: 2026-12  
Status: **authoritative design amendment; implementation tetap frozen**  
Scope lane: docs-only WS-03e. Tidak ada perubahan `src/`, `scripts/`, `package.json`, atau `package-lock.json`; archive-boundary/copy-forward design tidak diedit.

## 1. Sumber dan keputusan

Amendment ini menurunkan `docs/reviews/federated-bridge-design-adversarial-2026-12.md` dan material WS-03e pada `docs/ops/cross-cutoff-domain-closure-2026-12.md` ke:

1. `docs/ops/federated-reporting-bridge-design-2026-12.md` §0A — kontrak normatif baru yang menang atas klausa lama yang kontradiktif;
2. `lane-prompts/post-migration/19-federated-reporting-bridge.md` — order implementasi, oracle, export, audit, performance, dan acceptance yang diselaraskan.

Keputusan scope design-authoritative dicatat sebagai OD-1..OD-6: historical as-of inventory/piutang in-scope final; timezone federated v2 `Asia/Jakarta`; export canonical data+sidecar atomic; backdate/postdate allowed tetapi ownership physical; quarantine fail-closed sampai rebuild/verify; projection artifact content-addressed/replicated dengan restore/rebuild drill. Keputusan ini tetap membutuhkan ratifikasi owner sebelum implementation gate dibuka, tetapi tidak lagi ambiguous sebagai arah desain.

## 2. Traceability findings

| Finding | Resolusi authoritative |
|---|---|
| F-01 | §0A.2 memisahkan semantic business time, physical ingestion owner, visibility/copy owner; classifier dua-axis; proof requirement untuk `ARCHIVE_ONLY`/`EXACT_ONLY`; eligibility copy-forward explicit; oracle pre/post-only ownership ditambahkan. |
| F-02 | §0A.2 menetapkan ownership archive `<T0`, exact `>=T0`, tanpa hole exact-at-`T0`; matrix economic/posted/ingestion, ordering per report, timezone `Asia/Jakarta`, dan boundary tests. |
| F-03 | §0A.3 mengganti singular `sourceRowId` dengan structured typed key `(table,keyVersion,keyParts)`; memisahkan original/physical/logical/parent identity; mendefinisikan global movement ordinal, exact-side lineage contract, document-number namespace/continuity, dan highwater typed/collation. |
| F-04 | §0A.3 menambahkan precedence matrix per family/partition/lifecycle; opname `CASE_DETAIL` live-copied memakai exact precedence, archive hanya provenance; duplicate output dibedakan dari duplicate physical yang resolved. |
| F-05 | §0A.4 menetapkan exact decimal strings/wire types, canonical JSON/CSV byte hashing, dan inventory rational cost formula integer ties-away-from-zero plus residual/depletion/negative exceptions. |
| F-06 | §0A.5 menetapkan global `canonicalMovementOrdinal`, logical highwater, baseline+delta opname/inventory equation, active-at-freeze migration contract, transfer/cost fixtures. |
| F-07 | §0A.6 mengganti exact immutable-artifact pretense dengan mutable-state provenance (`exactStateEpoch`, snapshot token/transaction, mutation highwater, row/hash commitment) dan snapshot isolation/fail semantics. |
| F-08 | §0A.7 menetapkan format versions, endpoint matrix requirement, two-phase temp→seal→verify→atomic-publish export, sidecar canonical, cleanup/idempotency, dan larangan client crossing success. |
| F-09 | §0A.6 menambahkan audit projection schema minimum, predecessor chain verification before emission, indexes/actor/entity/location, permission/redaction. |
| F-10 | §0A.8 mewajibkan logical DDL lengkap, menambah columns/indexes posted/journal/reversal/movement/audit/checkpoint grain, query→index matrix, exact DB access path, dan measurement rows-examined/temp-sort/memory/bytes. |
| F-11 | §0A.1/0A.5 memutuskan historical as-of inventory dan piutang in-scope final; unsupported hanya intermediate visible/fail-closed, bukan final escape; UI control tidak boleh misleading. |
| F-12 | §0A.5 menambahkan representation matrix baseline per family, lineage `ORIGINAL_OPENING_ACTIVITY` vs `MIGRATION_BASELINE_EFFECT`, artifact/digest/equation provenance, dan double-count/suppression fixtures. |
| N-01 | §0A.3/0A.8 menambahkan inverse reversal/correction lineage dan document-number/identity continuity dalam registry/index/test matrix. |
| N-02 | §0A.7 memisahkan `servingOwner`, `originOwner`, `partitionClass`, `copyLineage`; copy UI explicit “Exact — copy-forward dari arsip tersegel”. |
| N-03 | §0A.6 mewajibkan permission/redaction field/aggregate matrix; provenance totals hanya visible universe atau redacted explicit. |
| N-04 | §0A.1/0A.6 memutuskan artifact CAS replicated, backup manifest/reference coverage, restore order/drill dalam maintenance window, rebuild posture. |
| N-05 | §0A.6 menetapkan artifact verification lifecycle build/open/replacement/export/cache epoch/open-file pinning dan fail-closed saat verification unavailable. |
| N-06 | §0A.6/0A.8 memasukkan reference/audit dimensions dan snapshot-vs-current-label semantics melalui projection DDL/schema; report label oracle masuk matrix. |
| N-07 | §0A.9 mengubah oracle menjadi test-id matrix untuk seluruh attack yang dinamai: dual-clock, exact-`T0`, timezone, rounding, export bytes, concurrency, opname precedence, audit chain, redaction, TOCTOU, baseline/opening. |
| N-08 | §0A.9 menetapkan quarantine state machine, remediation copy, rebuild/reseal/verify availability, resolution digest, dan report failure scope. |

## 3. Integrasi closure lintas cutoff

1. WS-03e dibatasi tegas sebagai reporting/read-only federation. Operational mutation preconditions seperti sales-return resolution dan opname posting bukan diam-diam dipindah ke bridge; bridge hanya menyediakan reconstruction/provenance evidence yang dapat dikonsumsi workstream operational bila owner membukanya.
2. Exactly-once federation sekarang explicitly memahami physical copies `BASELINE_EFFECT` dan `REFERENCE_COPY`; union naif archive+exact dilarang dan precedence dilakukan pada `logicalFactIdentity`.
3. Export/provenance wajib membawa partition counts/digests per `(table,partitionClass)`, selection counts/digests per leg, dan total deduped output sehingga auditor dapat membedakan hot exact, baseline effect, reference copy, archive-only, dan quarantine.
4. Active opname/cash/receivable/clearing closure tidak lagi hanya “baseline”; masing-masing punya grain, lineage, digest, exception state, dan continuity equation.

## 4. Design-gate assessment setelah amendment

| Gate | Verdict R2 | Dasar |
|---|---|---|
| Exactly-once canonical activity/state/state-set/case-detail | **PASS sebagai arah desain** | Structured identity + partition class + precedence matrix + partition digests. |
| Baseline bukan activity dan continuity eksplisit | **PASS sebagai arah desain** | Exact-`T0` algebra, baseline+delta equations, migration lineage. |
| Fail-closed machine-readable | **PASS sebagai arah desain** | Snapshot consistency, artifact lifecycle, atomic export, quarantine state machine. |
| API/export/backup/audit/provenance/permission/UI tidak ambiguous | **PASS sebagai arah desain** | Format/endpoint matrix, sidecar export, audit schema, redaction and provenance labels. |
| Performance strategy sesuai skala | **PASS sebagai arah desain** | Logical DDL + query/index matrix + measurement evidence dimensions. |
| Test oracle cukup | **PASS sebagai arah desain** | Test-id matrix expanded untuk serangan fatal/nonfatal. |

Ini bukan implementation PASS. Implementation planning hanya boleh dibuka setelah owner meratifikasi OD-1..OD-6 dan lane implementation membuktikan oracle/performance pada fixture.

## 5. Konsistensi WS-03 dan batasan

Terminologi yang sekarang wajib konsisten lintas WS-03: `T0` ingestion cutoff UTC; `E0` economic continuity instant; `B0` business boundary date `Asia/Jakarta`; `economicAt`; `postedAt`; `ingestionKey`; `canonicalMovementOrdinal`; `logicalFactIdentity`; `partitionClass`; `BASELINE_EFFECT`; `REFERENCE_COPY`; `exactStateEpoch`; `MIGRATION_BASELINE_EFFECT`; `ORIGINAL_OPENING_ACTIVITY`.

Dokumen ini sengaja tidak mengedit archive-boundary atau copy-forward design. Di mana keputusan mereka dibutuhkan, bridge memakai interface contract dan eligibility registry, bukan mengubah desain upstream. Tidak ada production migration GO yang diberikan oleh amendment ini.
