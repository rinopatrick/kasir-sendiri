# Desain WS-03b/c: canonical signed boundary manifest dan opening baselines

Tanggal: 2026-12  
Lane: `plan-archive-cutoff-boundary`  
Status: **design-only siap menjadi kontrak implementasi; belum implementation**

Dokumen ini merinci WS-03b/c dari `docs/ops/pre-migration-program-r2-2026-12.md`. Ia mengikat desain induk `docs/ops/archive-cutoff-migration-design-2026-12.md`, hardening R21 `docs/ops/cutoff-security-hardening-2026-12.md`, dan EM6 streaming `docs/ops/em6-streaming-redesign-2026-12.md`. Owner belum membuka freeze implementation; dokumen ini tidak mengubah `src/`.

## 0. Keputusan desain

1. Archive-cutoff memakai satu frozen snapshot `S`, satu canonical partition function v1, satu boundary manifest v1 yang disigning Ed25519, dan opening baselines genesis yang fully-evidenced.
2. `T0` adalah timestamp UTC inclusive-exact. Row dengan canonical business time tepat `T0` masuk exact/copy-forward, bukan archive-only/baseline effect.
3. Baseline adalah genesis state, bukan activity row dan bukan transaksi historis palsu.
4. Manifest tidak berisi klaim boolean semantik. Semua klaim harus berupa measurement, equation, count, digest, artifact identity, approval/witness id, atau policy reference yang dapat direcompute verifier.
5. Signing adalah seal setelah validation pass. Signature tidak menggantikan semantic recomputation.
6. Production default cutoff awal tetap 14 hari kalender; dokumen ini tidak memilih tanggal produksi dan tidak mengubah owner decision.

## 1. Versioning exact

Gunakan label eksplisit, jangan version implisit:

- manifest schema: `kasir-sendiri.archive-cutoff-boundary-manifest.v1`
- canonical JSON: `kasir-sendiri-canonical-json-sha256-v1`, mewarisi aturan byte EM6: key sort UTF-16, `undefined` dihilangkan, array order stabil, bigint decimal string, finite shortest-round-trip number, JSON string escaping exact.
- partition function: `archive-cutoff-partition-v1`
- baseline inventory algorithm: `archive-opening-inventory-moving-average-v1`
- baseline accounting algorithm: `archive-opening-accounting-lots-v1`
- archive row digest: `archive-cutoff-row-digest-v1`
- boundary hash chain: `kasir-sendiri/archive-cutoff-boundary-chain/v1`
- artifact content id format: `sha256:<64 lowercase hex>`
- signature payload: `kasir-sendiri/archive-cutoff-boundary-manifest-signature/v1`

Perubahan byte canonical, ordering, classifier, baseline equation, field critical, domain separation, atau signature payload adalah version baru. Field additive non-critical hanya boleh melalui `extensions` namespaced dan tidak boleh memengaruhi validasi production.

## 2. Frozen snapshot descriptor `S`

`S` adalah input tunggal untuk partition oracle, baseline derivation, dan manifest builder:

```text
snapshotId, installationId, environment, databaseInstanceId
T0Utc, businessTimezone="Asia/Jakarta", businessDateInterpretation
freezeStartedUtc, freezeCompletedUtc, freezeActor
schemaVersionBefore, schemaVersionAfter, appVersion, gitCommit
selectionVersion, conversionVersion, reportVersion, baselineAlgorithmVersions
perTable: { table, rowIdColumn/ingestionKey, lowHighwater, finalHighwater,
            sourceRowCount, sourceRowDigest, ordering }
semanticSnapshotChecksum, fraudPaymentInputDigest, archiveByteDigest
```

Ingestion highwater adalah membership proof. `created_at` host hanya input klasifikasi waktu bisnis. Low highwater hanya diagnostic pre-copy; final highwater yang authoritative. Snapshot mismatch di mana pun fail-closed.

## 3. Canonical partition function v1

Input row canonical minimal: table, typed row id, ingestion key, canonical business timestamp, mutation class, referential/live-state flags, exact conversion feasibility, domain closure flags.

Output tepat satu partisi:

1. `REJECT_QUARANTINED` — timestamp malformed/impossible atau critical conversion impossible.
2. `REFERENCE_COPY` — row lama yang dibutuhkan untuk FK/evidence/open-state closure, bukan activity.
3. `EXACT_ACTIVITY_COPY` — `canonicalBusinessTime >= T0` dan eligible hot/copy-forward.
4. `BASELINE_EFFECT` — `canonicalBusinessTime < T0` dan memengaruhi opening state.
5. `ARCHIVE_ONLY_DETAIL` — historis, tidak live-referenced, tidak memengaruhi opening state.

Ordering canonical classifier: quarantine dulu, lalu reference closure, lalu exact activity, baseline effect, archive-only. Ordering ini hanya menentukan tie-breaker klasifikasi; row fact tetap exactly-once. Invariants wajib executable:

- disjointness dan completeness atas universe `ingestionKey <= finalHighwater`;
- no double representation antara exact activity, reference, baseline effect, archive-only;
- conservation qty, debit, credit, dan value terhadap archive source aggregate;
- deterministic ordering/hash;
- snapshot/highwater pinning;
- zero unresolved critical quarantine untuk GO.

Online pre-copy hanya staging optimization. Final closeout wajib recompute pada final frozen snapshot yang sama. Backdating/postdating tidak dipercaya sebagai kebenaran fisik, tetapi tidak boleh menghasilkan gap/double-count. Oracle wajib tetap: purchase `+10`, sale ingestion-baru backdated `-4`, sale valid post-cutoff `-2` menghasilkan qty final `4`, bukan double-count `0` atau gap `8`.

## 4. Boundary manifest v1 — schema logical exact

Manifest root object critical minimum:

```text
schemaVersion, manifestId, environment, installationId, executionWindow
actor, technicalApprover, economicApprover, ownerDecisionRef
versions { app, gitCommit, schemaBefore/After, selection, conversion,
           report, partition, inventoryBaseline, accountingBaseline }
boundary { T0Utc, businessTimezone, businessDateInterpretation,
           selectionPredicateHash, cutoffPolicy }
snapshot { snapshotId, freezeIdentity, databaseInstanceId,
           semanticSnapshotChecksum, fraudPaymentInputDigest,
           archiveByteDigest, perTable[] }
partition { algorithm, universeRule, perTableCounts, perPartitionCounts,
            aggregateDigests, quarantineDigest, conservationEquations[] }
artifacts[] { role, contentId, byteCount, mediaType, locatorHint?,
              digestAlgorithm, required }
baseline { inventoryInputDigest, inventoryOutputDigest, inventoryExceptionDigest,
           accountingInputDigest, accountingOutputDigest, accountingExceptionDigest,
           resolutionDigest, sourceHighwaters, equations[] }
validation { partitionOracleDigest, readOnlyDrillDigest, restoreDrillDigest,
             federatedBridgeDigest?, reconciliationDigest, negativeTestDigest }
chain { archiveTerminalEvidenceDigest, em6ReportChecksum,
        em6EvidenceManifestHash?, em6EvidenceChainDigest?, em7AcceptedReportHash?,
        exactGenesisAuditEventHash?, firstPostCutoverEvidenceHash? }
approvals[] { approvalId, kind, actor, witnessTranscriptId, approvedArtifactDigest,
              approvalPayloadDigest, createdUtc }
keyCustody { algorithm="Ed25519", trustedFingerprint, keyEpoch,
             witnessTranscriptId, custodyCatalogDigest }
rollbackPolicyRef, quarantinePolicyRef, extensions?
signature { algorithm, payloadEncoding, fingerprint, keyEpoch,
            canonicalPayloadHash, signature }
```

Critical-field missing, unknown schema version, wrong environment/role, wrong fingerprint/key epoch, atau rehearsal artifact dipresentasikan sebagai production harus fail-closed. Path/locator hanya diagnostic; identity adalah content id dan role. Basename collision tidak pernah cukup.

`environment` adalah `production|rehearsal|fixture`. `role` minimum: `archive`, `archive-seal`, `exact-target`, `baseline-input`, `baseline-output`, `exception-report`, `resolution`, `projection`, `validation`, `approval`, `witness`, `rollback-drill`.

## 5. Canonical serialization, signer, trust anchor

Payload yang disigning adalah canonical bytes root manifest dengan properti `signature` dihilangkan. Hash payload:

```text
canonicalPayloadHash = sha256_utf8(canonicalJson(manifestWithoutSignature))
```

Signature Ed25519 dibuat atas byte domain-separated:

```text
"kasir-sendiri/archive-cutoff-boundary-manifest-signature/v1\0" || raw32(canonicalPayloadHash)
```

Signer adalah owner-held evidence signing key sesuai ADR 0021. Private key tidak pernah masuk database, artifact, audit log, proof summary, repository, atau lane output. Trust anchor adalah fingerprint/key epoch yang dibaca operator dari owner-controlled custody record/write-protected/offsite catalog, bukan dari artifact root atau database yang sedang diverifikasi. Witness transcript menghubungkan identity key, actor, owner approval, dan waktu signing.

Pipeline verifier wajib:

1. parse dan reject schema unknown/missing critical;
2. validate environment, installation, roles, artifact uniqueness;
3. resolve content ids dan recompute artifact digests;
4. recompute partition counts/conservation equations dari frozen snapshot evidence;
5. recompute baseline equations/exception closure;
6. validate technical/economic approvals dan witness custody;
7. validate EM6/EM7/hash-chain linkage;
8. validate archive immutable/read-only drill;
9. baru verify signature Ed25519.

Signing hanya setelah langkah validasi generator pass. Verifier tetap independent dan tidak boleh mempercayai klaim “sudah valid”.

## 6. Immutable archive enforcement

Archive seal procedure:

1. checkpoint/backup konsisten dan close database legacy;
2. verify tidak ada `-wal`/`-shm` pending;
3. hitung canonical archive byte digest, semantic snapshot checksum, row digest, size, schema/app identity;
4. buat archive seal artifact dan witness;
5. sign seal/boundary hanya setelah validation pass.

Runtime wajib memakai dedicated `openArchiveReadOnly` atau setara: SQLite `readOnly:true`, tidak memakai durable writable opener, tidak menjalankan write pragmas/migration/checkpoint/repair, dan tidak membuat sidecar di archive directory. Reporting/projection membaca verified copy-on-read bila memungkinkan; sealed original bukan working file. Hash-before/hash-after tiap session; logical write ditolak; satu byte corrupt menyebabkan fail sebelum query. OS read-only permission hanya defense-in-depth.

## 7. Opening baselines

### 7.1 Inventory quantity/cost baseline

Untuk tiap `(itemId,locationId)` pada `T0`:

```text
itemId, locationId, qtyScaled, costedQtyScaled, costSumMinor,
movingAverageStateHash, sourceMovementCount, sourceMovementDigest,
sourceMovementHighwater, partitionContributionsDigest,
conservationLinkage, exceptionStatus, baselineRowHash
```

Derivation algorithm v1:

1. ambil semua movement `BASELINE_EFFECT` sampai final highwater;
2. urutkan canonical berdasarkan business time lalu ingestion key/row id sebagai tie-breaker deterministic;
3. replay moving-average exact sesuai conversion version WS-01/WS-02 yang berlaku;
4. jangan memasukkan movement `>=T0` ke baseline;
5. jangan menyalin movement lama sebagai activity exact hanya untuk mendapatkan valuation;
6. expose costed qty/cost sum yang cukup melanjutkan moving average, termasuk depleted/zero denominator state;
7. conserve total qty/value terhadap aggregate archive dan referential closure per location.

Baseline hash adalah hash canonical array rows yang diurutkan `(itemId,locationId)` plus domain separation inventory. Baseline bukan row movement/journal tiruan; read model masa depan harus memperlakukannya sebagai genesis input.

### 7.2 Accounting, clearing, receivable baseline

Accounting baseline menyimpan per akun/dimensi lokasi: opening debit/credit/balance minor, count/digest journal source, highwater, algorithm version, dan baseline hash. Clearing menyimpan unresolved debit/credit lots, bukan net saldo saja, karena aging berasal dari lot tertua. Customer receivable baseline menyimpan open/partial positions, allocation lineage yang masih diperlukan reversal/audit, credit exposure/hold state, source digest, highwater, exception status, dan hash.

Semua open state ditutup exactly-once: row sumber dapat menjadi `REFERENCE_COPY`, sementara economic effect menjadi baseline; tidak boleh keduanya dihitung sebagai activity. Open cash/opname sessions, refundable/returnable windows, unsettled clearing, dan open receivables tidak dibatasi umur.

## 8. Fraud dan open-state closure

`fraudPaymentInputDigest` dari EM6 binding ikut dalam snapshot/manifest. Payment/allocation lineage yang masih live dipartisi `REFERENCE_COPY` atau `EXACT_ACTIVITY_COPY` sesuai waktu/eligibility, sedangkan effect historis masuk baseline. Tidak ada fraud check yang hanya membandingkan net total tanpa lineage.

Exception/fraud forensic gate minimal: adjustment pairs berlawanan dalam freeze window, qty-zero value-delta, revaluation spike/drop, over/under-costed simetris, impossible denominator, per-location mismatch, manual/high-permission adjustment, depleted-to-zero lalu cost non-zero, timestamp invalid/future/cluster, allocation reversal anomaly, dan open-state lineage putus.

Critical exception wajib resolution `accepted-explained`, `corrected-before-freeze`, atau `excluded-by-domain-rule` dengan actor/owner witness. Technical hash approval dan economic baseline approval terpisah; keduanya wajib. Dua adjustment legitimate yang menaikkan valuation 60.000 pada qty sama boleh reconcile secara hash, tetapi tetap exception dan menolak signing sampai economic approval eksplisit.

## 9. Hash-chain linkage ke EM6/EM7 dan chain kelahiran exact

Boundary chain menghubungkan, bukan menyalin ulang history:

```text
archive terminal evidence digest
  -> signed archive seal
  -> boundary manifest content id
  -> exact operational genesis audit event
  -> EM6 report checksum / streaming evidence metadata
  -> EM7 hash-lock atas report_hash
  -> first exact post-cutover evidence event
```

Rumus chain v1:

```text
chain0 = sha256("kasir-sendiri/archive-cutoff-boundary-chain/v1\0")
chain1 = sha256(chain0 || raw32(archiveTerminalEvidenceDigest)
              || raw32(archiveSealDigest) || raw32(boundaryManifestHash))
chain2 = sha256(chain1 || raw32(exactGenesisAuditEventHash)
              || raw32(em6ReportChecksum))
chain3 = sha256(chain2 || raw32(em7AcceptedReportHash)
              || raw32(firstPostCutoverEvidenceHash))
```

Jika EM6 streaming metadata tersedia, manifest juga menyimpan `em6EvidenceManifestHash` dan `em6EvidenceChainDigest`; verifier memvalidasi algorithm `em6-legacy-canonical-json-sha256-v1`, chunk/count/sequence continuity, dan bahwa metadata immutable DB cocok. EM7 tetap hash-lock `report_hash`; descriptor archive tidak menggantikan hash-lock. Metadata unknown/algorithm unknown fail-closed; tidak ada silent fallback selain compatibility path legacy yang sah secara eksplisit.

## 10. Negative tests wajib

Minimum test matrix implementasi:

1. valid production manifest pass end-to-end;
2. byte tamper archive/chunk/baseline/projection fail;
3. false semantic claim atau count/digest tidak cocok fail;
4. missing critical field/unknown schema version fail;
5. wrong environment atau rehearsal-as-production fail;
6. artifact role salah/missing atau basename collision fail;
7. wrong/untrusted/unwitnessed fingerprint/key epoch fail;
8. signature valid atas payload berbeda fail;
9. partition overlap/gap/highwater mismatch/snapshot mismatch fail;
10. malformed `not-a-date`, `1970`, `9999`, exact-`T0`, postdated, backdated oracle pass/fail sesuai kontrak;
11. baseline qty/value/GL/clearing mismatch fail;
12. exception critical tanpa economic approval menolak signing;
13. archive write/open mutation/sidecar creation fail;
14. EM6 metadata missing/unknown/chunk hilang/chain discontinuity fail closed;
15. EM7 report hash mismatch fail;
16. crossing report tanpa projection complete fail-closed, tidak silent truncate;
17. rollback/quarantine artifact salah role atau tidak reconcile fail.

## 11. Acceptance criteria design-to-implementation

WS-03b/c implementation hanya boleh dianggap siap rehearsal bila:

- schema/version labels di atas diimplementasikan persis atau amendment tertulis owner ada;
- independent verifier recompute sebelum verify signature;
- baseline inventory/accounting/clearing/receivable reconcile terhadap archive oracle;
- zero unresolved critical quarantine/exception;
- archive read-only drill zero byte mutation;
- EM6/EM7 linkage valid;
- negative tests seluruhnya red-to-green;
- `npm run verify` PASS pada HEAD implementation.

Design ini tetap NO-GO untuk production sampai lane implementation, rehearsal copy produksi, owner custody/witness, dan runbook final pass.
