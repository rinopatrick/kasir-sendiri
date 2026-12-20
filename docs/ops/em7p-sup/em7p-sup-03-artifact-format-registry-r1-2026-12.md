# EM7P-SUP-03 — artifact and format registry R1

Tanggal: 2026-12
Status: **design-authoritative docs-only ROUND-2; contract candidate; implementation freeze tetap tertutup; bukan owner approval; bukan independent-review READY-INTEGRATE; bukan implementation-ready; bukan production GO**

Row `EM7P-SUP-03` adalah DESIGN-AUTHORITATIVE. Block `json-machine` adalah satu-satunya machine authority untuk amendment ini; prose adalah ringkasan non-authoritative. Tidak ada addendum-supersede: redesign target diamendemen in-place dan menunjuk file ini sebagai authority tunggal untuk topik row tersebut.

## Closure scope

Amendment ini menutup versioned artifact registry/format matrix yang enrollment-ready ke registry v1 mechanics, per-stage archive/digest/trust-chain equations, canonical empty digest behavior, dan boundary-aware invariant algebra machine-checkable. Ia tidak mengklaim registry sudah enrolled atau family normalization sudah upgraded.

## Normative design amendment

Rows didaftarkan sebagai `deferred-out-of-scope` dalam matrix enrollment-ready karena lane ini tidak boleh meng-upgrade normalizationState family tanpa owner/ratified revalidation. Yang ditutup di sini adalah machine format/identity matrix dan equations; enrollment aktual tetap memerlukan registry revision/revalidation lane.

## Machine contract authoritative

```json-contract
{
  "authorityClass": "DESIGN-AUTHORITATIVE",
  "canonicalization": {
    "arrays": "ordered and significant; no implicit sorting",
    "charset": "UTF-8 without BOM; malformed UTF-8 fail-closed",
    "digestAlgorithm": "em7plus-amendment-payload-digest-v2",
    "digestDomainSeparator": "em7plus/amendment-payload/v2\\0",
    "digestDomainSeparatorHex": "656d37706c75732f616d656e646d656e742d7061796c6f61642f763200",
    "digestOutput": "lowercase-hex-sha256-64-chars",
    "digestPreimage": "SHA256(UTF8(domain-label) || 0x00 || canonical root bytes with root-only machinePayloadDigestSha256 exclusion)",
    "duplicateKeys": "reject-first-error",
    "literals": "true, false, null lowercase exact; null is meaningful only where recursive shape type is null",
    "mediaType": "application/vnd.kasirsendiri.canonical-json",
    "newline": "no LF or CR bytes are produced inside canonical JSON payload; digest pre-image has no trailing LF",
    "numberDomain": "integer-only-json-safe-range",
    "numbers": "JSON integers only in range [-(2^53)+1,(2^53)-1], no leading zero, negative zero forbidden; non-integer/measured decimals must be decimal strings; NaN/Infinity invalid",
    "objectKeys": "ASCII keys only; sorted ascending by UTF-16 code-unit order; duplicate keys fail-closed at parse",
    "profile": "em7plus-canonical-json-r1",
    "rootDigestExclusion": "machinePayloadDigestSha256-root-only",
    "specificationArtifactRef": "docs/ops/em7p-sup/em7p-canonical-json-r1-spec-2026-12.md",
    "stringEncoding": "utf8-literal-nonascii-minimal-control-escapes",
    "strings": "Unicode scalar values encoded literally as UTF-8 except quotation mark, reverse solidus, and U+0000..U+001F; solidus is not escaped; shortest escaping exact: quote/backslash escaped; backspace/tab/LF/formfeed/CR use shorthand escapes; other controls use lowercase \\u00xx; unpaired surrogates invalid",
    "trailingBytes": "none",
    "whitespace": "no insignificant whitespace: exactly one canonical byte form using separators comma/colon with no spaces"
  },
  "closureAdapter": {
    "adapterSchema": "em7p-sup-closure-adapter.v4",
    "artifactClass": "design-authoritative-amendment-document",
    "artifactPurpose": "design-contract-validation-evidence",
    "artifactRefScheme": "git-path artifactRef exact amendmentArtifactPath",
    "artifactRefsV2Construction": "actual artifact digest is external SHA-256 over git blob content bytes of amendmentArtifactPath and must be inserted by validator/transcript; embedding that digest inside the artifact would be circular",
    "decisionBindingState": {
      "bindings": [],
      "registrySnapshotDigestSha256": null,
      "registrySnapshotRef": null,
      "schemaVersion": "xg-decision-binding-v1"
    },
    "environment": "fixture",
    "environmentSemantics": "fixture/synthetic design validation only; not runtime evidence, rehearsal evidence, production-copy evidence, or production evidence"
  },
  "closureDisposition": "PARTIAL-DESIGN-CANDIDATE-CLOSURE-EVIDENCE-INCOMPLETE",
  "contract": {
    "archiveDigestEquations": {
      "canonicalizationProfile": "em7plus-canonical-json-r1",
      "chunkCompressedDigest": "sha256 compressed gzip chunk bytes exact",
      "chunkLogicalBytes": "uncompressed JSONL bytes exact, one LF terminator after each canonical row line; LF is transport framing and excluded from rowLineDigest",
      "chunkLogicalDigest": "sha256 uncompressed JSONL bytes exact; empty chunk file is forbidden for zero-row archives",
      "compressedVsLogicalRule": "compressed digest never substitutes for logical digest; neither substitutes for typed SQLite rowDigest",
      "emptyArchiveDigest": "chain0 for domain label \"em7plus-stage-archive-rows/v1|<stage>|<table>\"; chain0 is present digest evidence and never absent/null",
      "manifestDigest": "sha256(utf8(\"em7plus-stage-archive-manifest/v1\\0\") || canonical manifest object bytes with manifestDigestSha256 absent)",
      "replayEquation": "replayed rows exactly reproduce rowOrdering,rowCount,rowChainDigest,chunkLogicalDigest,chunkCompressedDigest,wholePayloadDigest",
      "rowChainDigest": "orderedDigestChain(\"em7plus-stage-archive-rows/v1|<stage>|<table>\", rowLineDigests in rowOrdering)",
      "rowLineDigest": "sha256(utf8(\"em7plus-stage-archive-row/v1\\0\") || canonical row object bytes excluding JSONL LF)",
      "rowObjectCardinality": "exactly one row object per archived row; no aggregate-only substitution when row-level proof is required",
      "rowObjectRequiredFields": [
        "artifactSchema",
        "stage",
        "tableName",
        "canonicalKeyHex",
        "rowDigest",
        "validationOutcome",
        "partitionClass",
        "sourceRowRef"
      ],
      "rowOrdering": "lexicographic ascending bytes of concatenated tuple (stage,tableName,canonicalKeyHex); stage and table are closed controlled ASCII tokens and canonicalKeyHex is lowercase fixed-width hex",
      "typedRowDigestAlgorithm": "archive-cutoff-row-digest-v1 typed SQLite encoding inherited without reinterpretation",
      "wholePayloadDigest": "orderedDigestChain(\"em7plus-stage-archive-payload/v1\", compressed chunk digests in manifest order followed by sorted required sidecar digests)",
      "zeroRowShape": "chunkCount=0,rowCount=0,chunks=[],emptyArchiveDigest explicit non-null"
    },
    "artifactRows": [
      {
        "artifactRole": "canonicalization-suite",
        "artifactSchema": "em7plus-canonicalization-suite.v1",
        "custodyFamily": "em6-em10",
        "familyId": "em7plus-proposal-formats",
        "matrixRoleText": "canonicalization-suite",
        "normalizationState": "deferred-out-of-scope",
        "registrySection": "2.8-proposed-em7plus-r1",
        "roleAnnotations": [],
        "rowId": "EM7PLUS-CANONICALIZATION-SUITE-V1"
      },
      {
        "artifactRole": "input-inventory",
        "artifactSchema": "em7plus-input-inventory.v1",
        "custodyFamily": "em6-em10",
        "familyId": "em7plus-proposal-formats",
        "matrixRoleText": "input-inventory",
        "normalizationState": "deferred-out-of-scope",
        "registrySection": "2.8-proposed-em7plus-r1",
        "roleAnnotations": [
          "mandatory",
          "input"
        ],
        "rowId": "EM7PLUS-INPUT-INVENTORY-V1"
      },
      {
        "artifactRole": "execution-contract",
        "artifactSchema": "em7plus-execution-contract.v1",
        "custodyFamily": "em6-em10",
        "familyId": "em7plus-proposal-formats",
        "matrixRoleText": "execution-contract",
        "normalizationState": "deferred-out-of-scope",
        "registrySection": "2.8-proposed-em7plus-r1",
        "roleAnnotations": [
          "mandatory",
          "input"
        ],
        "rowId": "EM7PLUS-EXECUTION-CONTRACT-V1"
      },
      {
        "artifactRole": "workspace-descriptor",
        "artifactSchema": "em7plus-stage-workspace-descriptor.v1",
        "custodyFamily": "em6-em10",
        "familyId": "em7plus-proposal-formats",
        "matrixRoleText": "workspace-descriptor",
        "normalizationState": "deferred-out-of-scope",
        "registrySection": "2.8-proposed-em7plus-r1",
        "roleAnnotations": [
          "mandatory",
          "ledger"
        ],
        "rowId": "EM7PLUS-STAGE-WORKSPACE-DESCRIPTOR-V1"
      },
      {
        "artifactRole": "archive-row",
        "artifactSchema": "em7plus-stage-archive-row.v1",
        "custodyFamily": "em6-em10",
        "familyId": "em7plus-proposal-formats",
        "matrixRoleText": "archive-row",
        "normalizationState": "deferred-out-of-scope",
        "registrySection": "2.8-proposed-em7plus-r1",
        "roleAnnotations": [
          "evidence"
        ],
        "rowId": "EM7PLUS-STAGE-ARCHIVE-ROW-V1"
      },
      {
        "artifactRole": "archive-chunk",
        "artifactSchema": "em7plus-stage-archive-chunk.v1",
        "custodyFamily": "em6-em10",
        "familyId": "em7plus-proposal-formats",
        "matrixRoleText": "archive-chunk",
        "normalizationState": "deferred-out-of-scope",
        "registrySection": "2.8-proposed-em7plus-r1",
        "roleAnnotations": [
          "evidence"
        ],
        "rowId": "EM7PLUS-STAGE-ARCHIVE-CHUNK-V1"
      },
      {
        "artifactRole": "archive-manifest",
        "artifactSchema": "em7plus-stage-archive-manifest.v1",
        "custodyFamily": "em6-em10",
        "familyId": "em7plus-proposal-formats",
        "matrixRoleText": "archive-manifest",
        "normalizationState": "deferred-out-of-scope",
        "registrySection": "2.8-proposed-em7plus-r1",
        "roleAnnotations": [
          "mandatory",
          "evidence"
        ],
        "rowId": "EM7PLUS-STAGE-ARCHIVE-MANIFEST-V1"
      },
      {
        "artifactRole": "chain-evidence-manifest",
        "artifactSchema": "em7plus-chain-evidence-manifest.v1",
        "custodyFamily": "em6-em10",
        "familyId": "em7plus-proposal-formats",
        "matrixRoleText": "chain-evidence-manifest",
        "normalizationState": "deferred-out-of-scope",
        "registrySection": "2.8-proposed-em7plus-r1",
        "roleAnnotations": [
          "mandatory",
          "evidence",
          "ledger"
        ],
        "rowId": "EM7PLUS-CHAIN-EVIDENCE-MANIFEST-V1"
      },
      {
        "artifactRole": "evidence-cadence",
        "artifactSchema": "em7plus-evidence-cadence.v1",
        "custodyFamily": "em6-em10",
        "familyId": "em7plus-proposal-formats",
        "matrixRoleText": "evidence-cadence",
        "normalizationState": "deferred-out-of-scope",
        "registrySection": "2.8-proposed-em7plus-r1",
        "roleAnnotations": [
          "mandatory",
          "evidence"
        ],
        "rowId": "EM7PLUS-EVIDENCE-CADENCE-V1"
      },
      {
        "artifactRole": "orchestrator-result",
        "artifactSchema": "em7plus-orchestrator-result.v1",
        "custodyFamily": "em6-em10",
        "familyId": "em7plus-proposal-formats",
        "matrixRoleText": "orchestrator-result",
        "normalizationState": "deferred-out-of-scope",
        "registrySection": "2.8-proposed-em7plus-r1",
        "roleAnnotations": [
          "evidence",
          "HOUT"
        ],
        "rowId": "EM7PLUS-ORCHESTRATOR-RESULT-V1"
      },
      {
        "artifactRole": "scale-measurement",
        "artifactSchema": "em7plus-scale-measurement.v1",
        "custodyFamily": "em6-em10",
        "familyId": "em7plus-proposal-formats",
        "matrixRoleText": "scale-measurement",
        "normalizationState": "deferred-out-of-scope",
        "registrySection": "2.8-proposed-em7plus-r1",
        "roleAnnotations": [
          "mandatory",
          "evidence",
          "HOUT"
        ],
        "rowId": "EM7PLUS-SCALE-MEASUREMENT-V1"
      },
      {
        "artifactRole": "schema-inventory",
        "artifactSchema": "em7plus-schema-inventory.v1",
        "custodyFamily": "em6-em10",
        "familyId": "em7plus-proposal-formats",
        "matrixRoleText": "schema-inventory",
        "normalizationState": "deferred-out-of-scope",
        "registrySection": "2.8-proposed-em7plus-r1",
        "roleAnnotations": [
          "mandatory",
          "evidence"
        ],
        "rowId": "EM7PLUS-SCHEMA-INVENTORY-V1"
      },
      {
        "artifactRole": "publication-plan",
        "artifactSchema": "em7plus-publication-plan.v1",
        "custodyFamily": "em6-em10",
        "familyId": "em7plus-proposal-formats",
        "matrixRoleText": "publication-plan",
        "normalizationState": "deferred-out-of-scope",
        "registrySection": "2.8-proposed-em7plus-r1",
        "roleAnnotations": [
          "mandatory",
          "input"
        ],
        "rowId": "EM7PLUS-PUBLICATION-PLAN-V1"
      },
      {
        "artifactRole": "runtime-writer-inventory",
        "artifactSchema": "em7plus-runtime-writer-inventory.v1",
        "custodyFamily": "em6-em10",
        "familyId": "em7plus-proposal-formats",
        "matrixRoleText": "runtime-writer-inventory",
        "normalizationState": "deferred-out-of-scope",
        "registrySection": "2.8-proposed-em7plus-r1",
        "roleAnnotations": [
          "mandatory",
          "evidence"
        ],
        "rowId": "EM7PLUS-RUNTIME-WRITER-INVENTORY-V1"
      },
      {
        "artifactRole": "migration-state-cleanup-evidence",
        "artifactSchema": "em7plus-migration-state-cleanup-evidence.v1",
        "custodyFamily": "em6-em10",
        "familyId": "em7plus-proposal-formats",
        "matrixRoleText": "migration-state-cleanup-evidence",
        "normalizationState": "deferred-out-of-scope",
        "registrySection": "2.8-proposed-em7plus-r1",
        "roleAnnotations": [
          "mandatory",
          "evidence",
          "ledger"
        ],
        "rowId": "EM7PLUS-MIGRATION-STATE-CLEANUP-EVIDENCE-V1"
      },
      {
        "artifactRole": "validation-transcript",
        "artifactSchema": "em7plus-validation-transcript.v1",
        "custodyFamily": "em6-em10",
        "familyId": "em7plus-proposal-formats",
        "matrixRoleText": "validation-transcript",
        "normalizationState": "deferred-out-of-scope",
        "registrySection": "2.8-proposed-em7plus-r1",
        "roleAnnotations": [
          "mandatory",
          "evidence",
          "HOUT"
        ],
        "rowId": "EM7PLUS-VALIDATION-TRANSCRIPT-V1"
      }
    ],
    "boundaryInvariantMatrix": [
      {
        "domain": "archive-complement",
        "equation": "keySet(sourceUniverse) - keySet(copiedRows) = keySet(archiveOnlyRows); pairwise intersections empty",
        "failureCode": "archive-complement-mismatch",
        "fallbackFullCoverageEquation": "archiveOnlyRows empty and copiedRows keySet equals sourceUniverse keySet",
        "grain": "canonical key set per table",
        "id": "INV-ARCH-COMPLEMENT",
        "negativeOracleIds": [
          "ORACLE-COMPLEMENT-MISSING-KEY",
          "ORACLE-COMPLEMENT-EXTRA-KEY"
        ]
      },
      {
        "domain": "copied-facts",
        "equation": "countCopies(logicalFactIdentity)=1 for every copied fact and union target/lineage has no duplicate or gap",
        "failureCode": "duplicate-or-missing-copied-key",
        "fallbackFullCoverageEquation": "same equation with copiedRows=sourceUniverse",
        "grain": "logical fact identity",
        "id": "INV-EXACT-ONCE",
        "negativeOracleIds": [
          "ORACLE-DUPLICATE-COPIED-KEY",
          "ORACLE-MISSING-COPIED-KEY"
        ]
      },
      {
        "domain": "inventory",
        "equation": "baselineQtyScaled + sum(copiedMovementQtyScaledEffects) = targetOpeningQtyScaled; canonical oracle +10/-4/-2 yields 4",
        "failureCode": "inventory-vector-mismatch",
        "fallbackFullCoverageEquation": "sum(all movement effects through boundary) reconciles target opening vector",
        "grain": "(itemId,locationId)",
        "id": "INV-INVENTORY",
        "negativeOracleIds": [
          "ORACLE-INVENTORY-PLUS10-MINUS4-MINUS2"
        ]
      },
      {
        "domain": "receivable",
        "equation": "baselineOpenAmount + copiedCharges - copiedAllocations - copiedCancellations = targetOpenAmount",
        "failureCode": "receivable-vector-mismatch",
        "fallbackFullCoverageEquation": "same equation over full source universe",
        "grain": "receivableId/allocation grain",
        "id": "INV-RECEIVABLE",
        "negativeOracleIds": [
          "ORACLE-RECEIVABLE-DOUBLE-ALLOCATION"
        ]
      },
      {
        "domain": "cash",
        "equation": "baselineExpectedCash + copiedSignedCashEffects = targetExpectedCash and closed-session counted/difference invariants hold",
        "failureCode": "cash-vector-mismatch",
        "fallbackFullCoverageEquation": "same equation over full source universe",
        "grain": "cashSessionId",
        "id": "INV-CASH",
        "negativeOracleIds": [
          "ORACLE-CASH-SESSION-MISSING-EFFECT"
        ]
      },
      {
        "domain": "journal",
        "equation": "sum(debitLines)=sum(creditLines) per entry and boundary totals reconcile exactly once",
        "failureCode": "journal-imbalance",
        "fallbackFullCoverageEquation": "same equation over full source universe",
        "grain": "journalEntryId/journalLineId",
        "id": "INV-JOURNAL",
        "negativeOracleIds": [
          "ORACLE-JOURNAL-UNBALANCED-ENTRY"
        ]
      },
      {
        "domain": "sale-payment-allocation",
        "equation": "sum allocation amounts per sale equals sale exact total with archive/exact split disjoint and complete",
        "failureCode": "sale-payment-allocation-mismatch",
        "fallbackFullCoverageEquation": "same equation over full source universe",
        "grain": "saleRef/allocationId",
        "id": "INV-SALE-PAYMENT",
        "negativeOracleIds": [
          "ORACLE-SALE-PAYMENT-SPLIT-DOUBLE-COUNT"
        ]
      },
      {
        "domain": "movement-lineage",
        "equation": "ordinal order is dense per allocator scope, parent references preserved, no rewrite/remap, highwater continuity holds",
        "failureCode": "movement-lineage-mismatch",
        "fallbackFullCoverageEquation": "same equation over full source universe",
        "grain": "movement logical identity/ordinal",
        "id": "INV-MOVEMENT-LINEAGE",
        "negativeOracleIds": [
          "ORACLE-ORDINAL-GAP",
          "ORACLE-LINEAGE-PARENT-REWRITE"
        ]
      },
      {
        "domain": "reference-copy",
        "equation": "referenceCopyRows economicEffect=0 and ledgerAuthority=false for every row",
        "failureCode": "reference-copy-economic-effect",
        "fallbackFullCoverageEquation": "same equation; reference copies never acquire authority in fallback",
        "grain": "reference copied row",
        "id": "INV-REFERENCE-COPY",
        "negativeOracleIds": [
          "ORACLE-REFERENCE-COPY-WITH-ECONOMIC-EFFECT"
        ]
      }
    ],
    "formatMatrix": [
      {
        "artifactRole": "canonicalization-suite",
        "artifactSchema": "em7plus-canonicalization-suite.v1",
        "artifactVersion": "r1",
        "canonicalization": "em7plus-canonical-json-r1",
        "cardinality": "exactly one logical artifact per declared content identity unless artifactSchema explicitly denotes a row stream",
        "consumer": "all em7plus verifiers",
        "digestBinding": "domain labels/golden vectors exact",
        "failureBehavior": "canonicalization drift fail-closed",
        "mediaType": "application/vnd.kasirsendiri.canonical-json",
        "ordering": "explicit in artifact contract; absent ordering requirement means single-object artifact",
        "producer": "all em7plus JSON producers",
        "unknownFieldPolicy": "fail-closed"
      },
      {
        "artifactRole": "input-inventory",
        "artifactSchema": "em7plus-input-inventory.v1",
        "artifactVersion": "r1",
        "canonicalization": "em7plus-canonical-json-r1",
        "cardinality": "exactly one logical artifact per declared content identity unless artifactSchema explicitly denotes a row stream",
        "consumer": "all stages/verifiers",
        "digestBinding": "input database/content/predecessor/environment binding",
        "failureBehavior": "missing or mismatched input binding fail-closed",
        "mediaType": "application/vnd.kasirsendiri.canonical-json",
        "ordering": "explicit in artifact contract; absent ordering requirement means single-object artifact",
        "producer": "prepare",
        "unknownFieldPolicy": "fail-closed"
      },
      {
        "artifactRole": "execution-contract",
        "artifactSchema": "em7plus-execution-contract.v1",
        "artifactVersion": "r1",
        "canonicalization": "em7plus-canonical-json-r1",
        "cardinality": "exactly one logical artifact per declared content identity unless artifactSchema explicitly denotes a row stream",
        "consumer": "all stages/verifiers",
        "digestBinding": "ordering/batch/source/mode/algorithm binding",
        "failureBehavior": "contract drift or unknown field fail-closed",
        "mediaType": "application/vnd.kasirsendiri.canonical-json",
        "ordering": "explicit in artifact contract; absent ordering requirement means single-object artifact",
        "producer": "prepare",
        "unknownFieldPolicy": "fail-closed"
      },
      {
        "artifactRole": "workspace-descriptor",
        "artifactSchema": "em7plus-stage-workspace-descriptor.v1",
        "artifactVersion": "r1",
        "canonicalization": "em7plus-canonical-json-r1",
        "cardinality": "exactly one logical artifact per declared content identity unless artifactSchema explicitly denotes a row stream",
        "consumer": "resume/verifier/cleanup evidence",
        "digestBinding": "workspace file identity, fence token, checkpoint schema versions",
        "failureBehavior": "workspace identity mismatch fail-closed",
        "mediaType": "application/vnd.kasirsendiri.canonical-json",
        "ordering": "explicit in artifact contract; absent ordering requirement means single-object artifact",
        "producer": "prepare/status",
        "unknownFieldPolicy": "fail-closed"
      },
      {
        "artifactRole": "archive-row",
        "artifactSchema": "em7plus-stage-archive-row.v1",
        "artifactVersion": "r1",
        "canonicalization": "em7plus-canonical-json-r1",
        "cardinality": "exactly one logical artifact per declared content identity unless artifactSchema explicitly denotes a row stream",
        "consumer": "archive-replay/verifier",
        "digestBinding": "row ordering, typed row digest, canonical key",
        "failureBehavior": "row order/digest/shape mismatch fail-closed",
        "mediaType": "application/vnd.kasirsendiri.canonical-jsonl",
        "ordering": "explicit in artifact contract; absent ordering requirement means single-object artifact",
        "producer": "archive-exporter",
        "unknownFieldPolicy": "fail-closed"
      },
      {
        "artifactRole": "archive-chunk",
        "artifactSchema": "em7plus-stage-archive-chunk.v1",
        "artifactVersion": "r1",
        "canonicalization": "em7plus-canonical-json-r1",
        "cardinality": "exactly one logical artifact per declared content identity unless artifactSchema explicitly denotes a row stream",
        "consumer": "archive-replay/verifier",
        "digestBinding": "compressed byte digest distinct from logical row chain",
        "failureBehavior": "compressed/logical digest confusion fail-closed",
        "mediaType": "application/octet-stream",
        "ordering": "explicit in artifact contract; absent ordering requirement means single-object artifact",
        "producer": "archive-exporter",
        "unknownFieldPolicy": "fail-closed"
      },
      {
        "artifactRole": "archive-manifest",
        "artifactSchema": "em7plus-stage-archive-manifest.v1",
        "artifactVersion": "r1",
        "canonicalization": "em7plus-canonical-json-r1",
        "cardinality": "exactly one logical artifact per declared content identity unless artifactSchema explicitly denotes a row stream",
        "consumer": "chain-verifier/independent-verifier",
        "digestBinding": "chunk inventory, counts, empty digest, logical/byte chains",
        "failureBehavior": "missing chunk/sidecar/zero-row ambiguity fail-closed",
        "mediaType": "application/vnd.kasirsendiri.canonical-json",
        "ordering": "explicit in artifact contract; absent ordering requirement means single-object artifact",
        "producer": "archive-exporter",
        "unknownFieldPolicy": "fail-closed"
      },
      {
        "artifactRole": "chain-evidence-manifest",
        "artifactSchema": "em7plus-chain-evidence-manifest.v1",
        "artifactVersion": "r1",
        "canonicalization": "em7plus-canonical-json-r1",
        "cardinality": "exactly one logical artifact per declared content identity unless artifactSchema explicitly denotes a row stream",
        "consumer": "independent-verifier/owner packet",
        "digestBinding": "ordered stage refs, report hashes, artifact refs, trust-chain heads",
        "failureBehavior": "sequence gap/fork/cross-incarnation fail-closed",
        "mediaType": "application/vnd.kasirsendiri.canonical-json",
        "ordering": "explicit in artifact contract; absent ordering requirement means single-object artifact",
        "producer": "chain-finalizer",
        "unknownFieldPolicy": "fail-closed"
      },
      {
        "artifactRole": "evidence-cadence",
        "artifactSchema": "em7plus-evidence-cadence.v1",
        "artifactVersion": "r1",
        "canonicalization": "em7plus-canonical-json-r1",
        "cardinality": "exactly one logical artifact per declared content identity unless artifactSchema explicitly denotes a row stream",
        "consumer": "operator/owner packet/verifier",
        "digestBinding": "cadence variant/package plan/owner selection binding",
        "failureBehavior": "owner-selection absent for production fail-closed",
        "mediaType": "application/vnd.kasirsendiri.canonical-json",
        "ordering": "explicit in artifact contract; absent ordering requirement means single-object artifact",
        "producer": "chain orchestrator",
        "unknownFieldPolicy": "fail-closed"
      },
      {
        "artifactRole": "orchestrator-result",
        "artifactSchema": "em7plus-orchestrator-result.v1",
        "artifactVersion": "r1",
        "canonicalization": "em7plus-canonical-json-r1",
        "cardinality": "exactly one logical artifact per declared content identity unless artifactSchema explicitly denotes a row stream",
        "consumer": "operator/verifier",
        "digestBinding": "command/result/exit/state/idempotency binding",
        "failureBehavior": "unknown result/exit or idempotency mismatch fail-closed",
        "mediaType": "application/vnd.kasirsendiri.canonical-json",
        "ordering": "explicit in artifact contract; absent ordering requirement means single-object artifact",
        "producer": "chain CLI",
        "unknownFieldPolicy": "fail-closed"
      },
      {
        "artifactRole": "scale-measurement",
        "artifactSchema": "em7plus-scale-measurement.v1",
        "artifactVersion": "r1",
        "canonicalization": "em7plus-canonical-json-r1",
        "cardinality": "exactly one logical artifact per declared content identity unless artifactSchema explicitly denotes a row stream",
        "consumer": "acceptance reviewer/owner packet",
        "digestBinding": "environment/scale/phase/mode/fallback/missing measurement binding",
        "failureBehavior": "proxy-as-measured or missing required cell fail-closed",
        "mediaType": "application/vnd.kasirsendiri.canonical-json",
        "ordering": "explicit in artifact contract; absent ordering requirement means single-object artifact",
        "producer": "measure command",
        "unknownFieldPolicy": "fail-closed"
      },
      {
        "artifactRole": "schema-inventory",
        "artifactSchema": "em7plus-schema-inventory.v1",
        "artifactVersion": "r1",
        "canonicalization": "em7plus-canonical-json-r1",
        "cardinality": "exactly one logical artifact per declared content identity unless artifactSchema explicitly denotes a row stream",
        "consumer": "publication verifier/independent verifier",
        "digestBinding": "object-by-object inventory and digest binding",
        "failureBehavior": "unregistered object or inventory mismatch fail-closed",
        "mediaType": "application/vnd.kasirsendiri.canonical-json",
        "ordering": "explicit in artifact contract; absent ordering requirement means single-object artifact",
        "producer": "schema-inspector",
        "unknownFieldPolicy": "fail-closed"
      },
      {
        "artifactRole": "publication-plan",
        "artifactSchema": "em7plus-publication-plan.v1",
        "artifactVersion": "r1",
        "canonicalization": "em7plus-canonical-json-r1",
        "cardinality": "exactly one logical artifact per declared content identity unless artifactSchema explicitly denotes a row stream",
        "consumer": "prepare/finalize/verifier",
        "digestBinding": "object publication order, cost class, crash matrix binding",
        "failureBehavior": "unplanned publication action fail-closed",
        "mediaType": "application/vnd.kasirsendiri.canonical-json",
        "ordering": "explicit in artifact contract; absent ordering requirement means single-object artifact",
        "producer": "schema design/publication planner",
        "unknownFieldPolicy": "fail-closed"
      },
      {
        "artifactRole": "runtime-writer-inventory",
        "artifactSchema": "em7plus-runtime-writer-inventory.v1",
        "artifactVersion": "r1",
        "canonicalization": "em7plus-canonical-json-r1",
        "cardinality": "exactly one logical artifact per declared content identity unless artifactSchema explicitly denotes a row stream",
        "consumer": "EM9 activation verifier",
        "digestBinding": "writer identity/classification/exactness evidence binding",
        "failureBehavior": "unknown/unclassified writer fail-closed",
        "mediaType": "application/vnd.kasirsendiri.canonical-json",
        "ordering": "explicit in artifact contract; absent ordering requirement means single-object artifact",
        "producer": "static plus runtime scan",
        "unknownFieldPolicy": "fail-closed"
      },
      {
        "artifactRole": "migration-state-cleanup-evidence",
        "artifactSchema": "em7plus-migration-state-cleanup-evidence.v1",
        "artifactVersion": "r1",
        "canonicalization": "em7plus-canonical-json-r1",
        "cardinality": "exactly one logical artifact per declared content identity unless artifactSchema explicitly denotes a row stream",
        "consumer": "owner audit/independent verifier",
        "digestBinding": "staging lifecycle, consumer refs, drop eligibility evidence binding",
        "failureBehavior": "automatic drop or missing consumer inventory fail-closed",
        "mediaType": "application/vnd.kasirsendiri.canonical-json",
        "ordering": "explicit in artifact contract; absent ordering requirement means single-object artifact",
        "producer": "chain-finalizer/cleanup auditor",
        "unknownFieldPolicy": "fail-closed"
      },
      {
        "artifactRole": "validation-transcript",
        "artifactSchema": "em7plus-validation-transcript.v1",
        "artifactVersion": "r1",
        "canonicalization": "em7plus-canonical-json-r1",
        "cardinality": "exactly one logical artifact per declared content identity unless artifactSchema explicitly denotes a row stream",
        "consumer": "independent reviewer/owner packet",
        "digestBinding": "committed blob hashes, machine digests, positive/negative oracle results",
        "failureBehavior": "nonreproducing transcript fail-closed",
        "mediaType": "application/vnd.kasirsendiri.canonical-json",
        "ordering": "explicit in artifact contract; absent ordering requirement means single-object artifact",
        "producer": "unified strict validator",
        "unknownFieldPolicy": "fail-closed"
      }
    ],
    "registryEnrollment": {
      "addedPathsExpectedSorted": [
        "docs/ops/em7p-sup/em7p-sup-01-shadow-target-architecture-r1-2026-12.md",
        "docs/ops/em7p-sup/em7p-sup-02-evidence-cadence-contract-r1-2026-12.md",
        "docs/ops/em7p-sup/em7p-sup-03-artifact-format-registry-r1-2026-12.md",
        "docs/ops/em7p-sup/em7p-sup-04-schema-publication-strategy-r1-2026-12.md",
        "docs/ops/em7p-sup/em7p-sup-07a-em6-staging-lineage-lifecycle-r1-2026-12.md"
      ],
      "addedPathsRule": "sorted ascending byte-equal path disclosure in any future registry revalidation artifact; digests are computed at evaluatedCommit, never copied from this design artifact",
      "currentFamilyNormalizationState": "deferred-out-of-scope",
      "dependencyDocumentsToAddSorted": [
        "docs/ops/em7p-sup/em7p-canonical-json-r1-spec-2026-12.md",
        "docs/ops/em7p-sup/em7p-sup-01-shadow-target-architecture-r1-2026-12.md",
        "docs/ops/em7p-sup/em7p-sup-02-evidence-cadence-contract-r1-2026-12.md",
        "docs/ops/em7p-sup/em7p-sup-03-artifact-format-registry-r1-2026-12.md",
        "docs/ops/em7p-sup/em7p-sup-04-schema-publication-strategy-r1-2026-12.md",
        "docs/ops/em7p-sup/em7p-sup-07a-em6-staging-lineage-lifecycle-r1-2026-12.md",
        "docs/ops/em7p-sup/em7p-sup-adversarial-fixtures-r1-2026-12.json",
        "docs/ops/em7p-sup/em7p-sup-strict-validator-r1.py",
        "docs/ops/em7p-sup/em7p-sup-validation-executor-r1.py"
      ],
      "enrollmentModelDecision": "markdown design documents are dependency documents; future canonical production artifacts are disjoint deferred artifact rows",
      "enrollmentState": "ENROLLMENT-MODEL-EXACT-DRAFT-NOT-ENROLLED",
      "familyId": "em7plus-proposal-formats",
      "noEnrollmentClaim": true,
      "ownerOrRatifiedRevalidationRequiredForUpgrade": true,
      "postRatificationFamilyNormalizationStateCandidate": "contract-exact-candidate",
      "registryAmendmentDraft": {
        "amendmentSchema": "em7plus-registry-amendment-draft.v1",
        "artifactRowOperation": {
          "operation": "add-rows-if-absent-as-deferred-out-of-scope",
          "rowCount": 16,
          "rowKey": "artifactSchema",
          "rows": [
            {
              "artifactRole": "canonicalization-suite",
              "artifactSchema": "em7plus-canonicalization-suite.v1",
              "custodyFamily": "em6-em10",
              "familyId": "em7plus-proposal-formats",
              "matrixRoleText": "canonicalization-suite",
              "normalizationState": "deferred-out-of-scope",
              "registrySection": "2.8-proposed-em7plus-r1",
              "roleAnnotations": [],
              "rowId": "EM7PLUS-CANONICALIZATION-SUITE-V1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1"
            },
            {
              "artifactRole": "input-inventory",
              "artifactSchema": "em7plus-input-inventory.v1",
              "custodyFamily": "em6-em10",
              "familyId": "em7plus-proposal-formats",
              "matrixRoleText": "input-inventory",
              "normalizationState": "deferred-out-of-scope",
              "registrySection": "2.8-proposed-em7plus-r1",
              "roleAnnotations": [
                "mandatory",
                "input"
              ],
              "rowId": "EM7PLUS-INPUT-INVENTORY-V1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1"
            },
            {
              "artifactRole": "execution-contract",
              "artifactSchema": "em7plus-execution-contract.v1",
              "custodyFamily": "em6-em10",
              "familyId": "em7plus-proposal-formats",
              "matrixRoleText": "execution-contract",
              "normalizationState": "deferred-out-of-scope",
              "registrySection": "2.8-proposed-em7plus-r1",
              "roleAnnotations": [
                "mandatory",
                "input"
              ],
              "rowId": "EM7PLUS-EXECUTION-CONTRACT-V1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1"
            },
            {
              "artifactRole": "workspace-descriptor",
              "artifactSchema": "em7plus-stage-workspace-descriptor.v1",
              "custodyFamily": "em6-em10",
              "familyId": "em7plus-proposal-formats",
              "matrixRoleText": "workspace-descriptor",
              "normalizationState": "deferred-out-of-scope",
              "registrySection": "2.8-proposed-em7plus-r1",
              "roleAnnotations": [
                "mandatory",
                "ledger"
              ],
              "rowId": "EM7PLUS-STAGE-WORKSPACE-DESCRIPTOR-V1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1"
            },
            {
              "artifactRole": "archive-row",
              "artifactSchema": "em7plus-stage-archive-row.v1",
              "custodyFamily": "em6-em10",
              "familyId": "em7plus-proposal-formats",
              "matrixRoleText": "archive-row",
              "normalizationState": "deferred-out-of-scope",
              "registrySection": "2.8-proposed-em7plus-r1",
              "roleAnnotations": [
                "evidence"
              ],
              "rowId": "EM7PLUS-STAGE-ARCHIVE-ROW-V1",
              "mediaType": "application/vnd.kasirsendiri.canonical-jsonl",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1"
            },
            {
              "artifactRole": "archive-chunk",
              "artifactSchema": "em7plus-stage-archive-chunk.v1",
              "custodyFamily": "em6-em10",
              "familyId": "em7plus-proposal-formats",
              "matrixRoleText": "archive-chunk",
              "normalizationState": "deferred-out-of-scope",
              "registrySection": "2.8-proposed-em7plus-r1",
              "roleAnnotations": [
                "evidence"
              ],
              "rowId": "EM7PLUS-STAGE-ARCHIVE-CHUNK-V1",
              "mediaType": "application/octet-stream",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1"
            },
            {
              "artifactRole": "archive-manifest",
              "artifactSchema": "em7plus-stage-archive-manifest.v1",
              "custodyFamily": "em6-em10",
              "familyId": "em7plus-proposal-formats",
              "matrixRoleText": "archive-manifest",
              "normalizationState": "deferred-out-of-scope",
              "registrySection": "2.8-proposed-em7plus-r1",
              "roleAnnotations": [
                "mandatory",
                "evidence"
              ],
              "rowId": "EM7PLUS-STAGE-ARCHIVE-MANIFEST-V1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1"
            },
            {
              "artifactRole": "chain-evidence-manifest",
              "artifactSchema": "em7plus-chain-evidence-manifest.v1",
              "custodyFamily": "em6-em10",
              "familyId": "em7plus-proposal-formats",
              "matrixRoleText": "chain-evidence-manifest",
              "normalizationState": "deferred-out-of-scope",
              "registrySection": "2.8-proposed-em7plus-r1",
              "roleAnnotations": [
                "mandatory",
                "evidence",
                "ledger"
              ],
              "rowId": "EM7PLUS-CHAIN-EVIDENCE-MANIFEST-V1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1"
            },
            {
              "artifactRole": "evidence-cadence",
              "artifactSchema": "em7plus-evidence-cadence.v1",
              "custodyFamily": "em6-em10",
              "familyId": "em7plus-proposal-formats",
              "matrixRoleText": "evidence-cadence",
              "normalizationState": "deferred-out-of-scope",
              "registrySection": "2.8-proposed-em7plus-r1",
              "roleAnnotations": [
                "mandatory",
                "evidence"
              ],
              "rowId": "EM7PLUS-EVIDENCE-CADENCE-V1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1"
            },
            {
              "artifactRole": "orchestrator-result",
              "artifactSchema": "em7plus-orchestrator-result.v1",
              "custodyFamily": "em6-em10",
              "familyId": "em7plus-proposal-formats",
              "matrixRoleText": "orchestrator-result",
              "normalizationState": "deferred-out-of-scope",
              "registrySection": "2.8-proposed-em7plus-r1",
              "roleAnnotations": [
                "evidence",
                "HOUT"
              ],
              "rowId": "EM7PLUS-ORCHESTRATOR-RESULT-V1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1"
            },
            {
              "artifactRole": "scale-measurement",
              "artifactSchema": "em7plus-scale-measurement.v1",
              "custodyFamily": "em6-em10",
              "familyId": "em7plus-proposal-formats",
              "matrixRoleText": "scale-measurement",
              "normalizationState": "deferred-out-of-scope",
              "registrySection": "2.8-proposed-em7plus-r1",
              "roleAnnotations": [
                "mandatory",
                "evidence",
                "HOUT"
              ],
              "rowId": "EM7PLUS-SCALE-MEASUREMENT-V1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1"
            },
            {
              "artifactRole": "schema-inventory",
              "artifactSchema": "em7plus-schema-inventory.v1",
              "custodyFamily": "em6-em10",
              "familyId": "em7plus-proposal-formats",
              "matrixRoleText": "schema-inventory",
              "normalizationState": "deferred-out-of-scope",
              "registrySection": "2.8-proposed-em7plus-r1",
              "roleAnnotations": [
                "mandatory",
                "evidence"
              ],
              "rowId": "EM7PLUS-SCHEMA-INVENTORY-V1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1"
            },
            {
              "artifactRole": "publication-plan",
              "artifactSchema": "em7plus-publication-plan.v1",
              "custodyFamily": "em6-em10",
              "familyId": "em7plus-proposal-formats",
              "matrixRoleText": "publication-plan",
              "normalizationState": "deferred-out-of-scope",
              "registrySection": "2.8-proposed-em7plus-r1",
              "roleAnnotations": [
                "mandatory",
                "input"
              ],
              "rowId": "EM7PLUS-PUBLICATION-PLAN-V1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1"
            },
            {
              "artifactRole": "runtime-writer-inventory",
              "artifactSchema": "em7plus-runtime-writer-inventory.v1",
              "custodyFamily": "em6-em10",
              "familyId": "em7plus-proposal-formats",
              "matrixRoleText": "runtime-writer-inventory",
              "normalizationState": "deferred-out-of-scope",
              "registrySection": "2.8-proposed-em7plus-r1",
              "roleAnnotations": [
                "mandatory",
                "evidence"
              ],
              "rowId": "EM7PLUS-RUNTIME-WRITER-INVENTORY-V1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1"
            },
            {
              "artifactRole": "migration-state-cleanup-evidence",
              "artifactSchema": "em7plus-migration-state-cleanup-evidence.v1",
              "custodyFamily": "em6-em10",
              "familyId": "em7plus-proposal-formats",
              "matrixRoleText": "migration-state-cleanup-evidence",
              "normalizationState": "deferred-out-of-scope",
              "registrySection": "2.8-proposed-em7plus-r1",
              "roleAnnotations": [
                "mandatory",
                "evidence",
                "ledger"
              ],
              "rowId": "EM7PLUS-MIGRATION-STATE-CLEANUP-EVIDENCE-V1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1"
            },
            {
              "artifactRole": "validation-transcript",
              "artifactSchema": "em7plus-validation-transcript.v1",
              "custodyFamily": "em6-em10",
              "familyId": "em7plus-proposal-formats",
              "matrixRoleText": "validation-transcript",
              "normalizationState": "deferred-out-of-scope",
              "registrySection": "2.8-proposed-em7plus-r1",
              "roleAnnotations": [
                "mandatory",
                "evidence",
                "HOUT"
              ],
              "rowId": "EM7PLUS-VALIDATION-TRANSCRIPT-V1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1"
            }
          ]
        },
        "canonicalizationDialectAmendment": {
          "appliesToArtifactSchemasSorted": [
            "em7plus-canonicalization-suite.v1",
            "em7plus-chain-evidence-manifest.v1",
            "em7plus-evidence-cadence.v1",
            "em7plus-execution-contract.v1",
            "em7plus-input-inventory.v1",
            "em7plus-migration-state-cleanup-evidence.v1",
            "em7plus-orchestrator-result.v1",
            "em7plus-publication-plan.v1",
            "em7plus-runtime-writer-inventory.v1",
            "em7plus-scale-measurement.v1",
            "em7plus-schema-inventory.v1",
            "em7plus-stage-archive-chunk.v1",
            "em7plus-stage-archive-manifest.v1",
            "em7plus-stage-archive-row.v1",
            "em7plus-stage-workspace-descriptor.v1",
            "em7plus-validation-transcript.v1"
          ],
          "dialect": "em7plus-canonical-json-r1",
          "fallback": "crossdesign-canonical-json.v1 remains default outside exact schemas",
          "operation": "register-family-scoped-override",
          "specificationRef": "docs/ops/em7p-sup/em7p-canonical-json-r1-spec-2026-12.md"
        },
        "custodyFamilyAmendment": {
          "entries": [
            {
              "artifactSchema": "em7plus-canonicalization-suite.v1",
              "custodyFamily": "em6-em10"
            },
            {
              "artifactSchema": "em7plus-input-inventory.v1",
              "custodyFamily": "em6-em10"
            },
            {
              "artifactSchema": "em7plus-execution-contract.v1",
              "custodyFamily": "em6-em10"
            },
            {
              "artifactSchema": "em7plus-stage-workspace-descriptor.v1",
              "custodyFamily": "em6-em10"
            },
            {
              "artifactSchema": "em7plus-stage-archive-row.v1",
              "custodyFamily": "em6-em10"
            },
            {
              "artifactSchema": "em7plus-stage-archive-chunk.v1",
              "custodyFamily": "em6-em10"
            },
            {
              "artifactSchema": "em7plus-stage-archive-manifest.v1",
              "custodyFamily": "em6-em10"
            },
            {
              "artifactSchema": "em7plus-chain-evidence-manifest.v1",
              "custodyFamily": "em6-em10"
            },
            {
              "artifactSchema": "em7plus-evidence-cadence.v1",
              "custodyFamily": "em6-em10"
            },
            {
              "artifactSchema": "em7plus-orchestrator-result.v1",
              "custodyFamily": "em6-em10"
            },
            {
              "artifactSchema": "em7plus-scale-measurement.v1",
              "custodyFamily": "em6-em10"
            },
            {
              "artifactSchema": "em7plus-schema-inventory.v1",
              "custodyFamily": "em6-em10"
            },
            {
              "artifactSchema": "em7plus-publication-plan.v1",
              "custodyFamily": "em6-em10"
            },
            {
              "artifactSchema": "em7plus-runtime-writer-inventory.v1",
              "custodyFamily": "em6-em10"
            },
            {
              "artifactSchema": "em7plus-migration-state-cleanup-evidence.v1",
              "custodyFamily": "em6-em10"
            },
            {
              "artifactSchema": "em7plus-validation-transcript.v1",
              "custodyFamily": "em6-em10"
            }
          ],
          "failClosedRemainder": "no match remains fail-closed",
          "operation": "add-exact-match-table-entries"
        },
        "dependencyDocumentOperation": {
          "digestRule": "sha256-over-git-blob-content-bytes at evaluated integration commit; digests copied only by registry executor, never by this design artifact",
          "operation": "add-dependency-documents",
          "pathsSorted": [
            "docs/ops/em7p-sup/em7p-canonical-json-r1-spec-2026-12.md",
            "docs/ops/em7p-sup/em7p-sup-01-shadow-target-architecture-r1-2026-12.md",
            "docs/ops/em7p-sup/em7p-sup-02-evidence-cadence-contract-r1-2026-12.md",
            "docs/ops/em7p-sup/em7p-sup-03-artifact-format-registry-r1-2026-12.md",
            "docs/ops/em7p-sup/em7p-sup-04-schema-publication-strategy-r1-2026-12.md",
            "docs/ops/em7p-sup/em7p-sup-07a-em6-staging-lineage-lifecycle-r1-2026-12.md",
            "docs/ops/em7p-sup/em7p-sup-adversarial-fixtures-r1-2026-12.json",
            "docs/ops/em7p-sup/em7p-sup-strict-validator-r1.py",
            "docs/ops/em7p-sup/em7p-sup-validation-executor-r1.py"
          ],
          "dependencyBoundaryRule": "exactly these nine design/canonicalization/validation inputs are dependency documents; registry amendment, revalidation, validation transcript, and disclosure artifacts are generated evidence outputs and are not semantic dependency inputs"
        },
        "mediaTypeAmendment": {
          "assignments": [
            {
              "artifactSchema": "em7plus-canonicalization-suite.v1",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "rowId": "EM7PLUS-CANONICALIZATION-SUITE-V1"
            },
            {
              "artifactSchema": "em7plus-input-inventory.v1",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "rowId": "EM7PLUS-INPUT-INVENTORY-V1"
            },
            {
              "artifactSchema": "em7plus-execution-contract.v1",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "rowId": "EM7PLUS-EXECUTION-CONTRACT-V1"
            },
            {
              "artifactSchema": "em7plus-stage-workspace-descriptor.v1",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "rowId": "EM7PLUS-STAGE-WORKSPACE-DESCRIPTOR-V1"
            },
            {
              "artifactSchema": "em7plus-stage-archive-row.v1",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1",
              "mediaType": "application/vnd.kasirsendiri.canonical-jsonl",
              "rowId": "EM7PLUS-STAGE-ARCHIVE-ROW-V1"
            },
            {
              "artifactSchema": "em7plus-stage-archive-chunk.v1",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1",
              "mediaType": "application/octet-stream",
              "rowId": "EM7PLUS-STAGE-ARCHIVE-CHUNK-V1"
            },
            {
              "artifactSchema": "em7plus-stage-archive-manifest.v1",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "rowId": "EM7PLUS-STAGE-ARCHIVE-MANIFEST-V1"
            },
            {
              "artifactSchema": "em7plus-chain-evidence-manifest.v1",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "rowId": "EM7PLUS-CHAIN-EVIDENCE-MANIFEST-V1"
            },
            {
              "artifactSchema": "em7plus-evidence-cadence.v1",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "rowId": "EM7PLUS-EVIDENCE-CADENCE-V1"
            },
            {
              "artifactSchema": "em7plus-orchestrator-result.v1",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "rowId": "EM7PLUS-ORCHESTRATOR-RESULT-V1"
            },
            {
              "artifactSchema": "em7plus-scale-measurement.v1",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "rowId": "EM7PLUS-SCALE-MEASUREMENT-V1"
            },
            {
              "artifactSchema": "em7plus-schema-inventory.v1",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "rowId": "EM7PLUS-SCHEMA-INVENTORY-V1"
            },
            {
              "artifactSchema": "em7plus-publication-plan.v1",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "rowId": "EM7PLUS-PUBLICATION-PLAN-V1"
            },
            {
              "artifactSchema": "em7plus-runtime-writer-inventory.v1",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "rowId": "EM7PLUS-RUNTIME-WRITER-INVENTORY-V1"
            },
            {
              "artifactSchema": "em7plus-migration-state-cleanup-evidence.v1",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "rowId": "EM7PLUS-MIGRATION-STATE-CLEANUP-EVIDENCE-V1"
            },
            {
              "artifactSchema": "em7plus-validation-transcript.v1",
              "artifactVersion": "r1",
              "canonicalization": "em7plus-canonical-json-r1",
              "mediaType": "application/vnd.kasirsendiri.canonical-json",
              "rowId": "EM7PLUS-VALIDATION-TRANSCRIPT-V1"
            }
          ],
          "controlledMediaTypeEnum": [
            "application/vnd.kasirsendiri.canonical-json",
            "application/vnd.kasirsendiri.canonical-jsonl",
            "application/octet-stream"
          ],
          "rule": "assignment exact per artifactSchema; markdown SUP files are dependency documents and do not receive mediaType rows"
        },
        "registryCandidateRevisionAtDesign": "r14",
        "revisionEffect": "next registry revision increment; no in-place silent mutation",
        "selfEmbeddedDigestException": {
          "rule": "markdown dependency documents use external git-blob content digest; embedded payload digest is validation-only. Future canonical artifact rows must not self-embed artifactContentId; no circular exception is granted.",
          "versioning": "artifactSchema exact plus artifactVersion r1; correction changes row content and requires registry revision increment; supersession absent at initial enrollment"
        },
        "targetRegistryPath": "docs/ops/cross-design-artifact-registry-v1-2026-12.md"
      },
      "registryCandidateRevisionAtDesign": "r14",
      "registryRevalidationArtifactDraft": {
        "evaluatedIntegrationCommit": null,
        "note": "populated after committed remediation checkpoint; until then this object is not revalidation evidence",
        "schema": "crossdesign-registry-revalidation.v1",
        "status": "PENDING-COMMITTED-EVALUATION-NOT-EVIDENCE"
      },
      "targetRegistryPath": "docs/ops/cross-design-artifact-registry-v1-2026-12.md"
    },
    "trustChainObjectContract": {
      "artifactObjectShape": "{family:str(80),kind:str(120),role:str(80),contentId:contentId,contentDigest:hex64,byteSize:uint,environment:environment,installationId:str(120),incarnationId:str(120),branchSequence:seq}",
      "chainHeadRule": "stage evidence entries are ordered complete artifact refs with previous-head digest binding; fork/gap/cross-incarnation fail-closed",
      "digestRefShape": "{contentId:contentId,digest:hex64,byteSize:uint}",
      "evidenceRefShape": "{kind:str(120),contentId:contentId,digest:hex64,byteSize:uint,schemaRef:str(160)|null}",
      "nestedObjectRule": "compatible with signing-trust-custody runbook sections 5.2A/5.2B; digestRef/evidenceRef/artifactObject are nested complete shapes, never bare labels"
    }
  },
  "designAmendment": {
    "amendmentArtifactPath": "docs/ops/em7p-sup/em7p-sup-03-artifact-format-registry-r1-2026-12.md",
    "baselineBlobContentDigestRule": "sha256-over-git-blob-content-bytes",
    "baselineRedesignGitBlobSha256": "9c3a2936e2ea564cb03a0b429c4ac610172f088ee14b1a2f8ac64dc7794a8629",
    "baselineRedesignGitBlobSha256Rule": "SHA-256 lowercase hex over exact git blob content bytes, excluding git object header",
    "digestAlgorithm": "em7plus-amendment-payload-digest-v2",
    "targetPath": "docs/ops/em7plus-scale-redesign-2026-12.md"
  },
  "goldenVectors": [
    {
      "canonicalBytes": "{\"control\":\"\\b\\t\\n\\f\\r\\u0001\",\"quote\":\"\\\"\\\\\",\"unicode\":\"é😀\"}",
      "id": "GV-00-canonical-escaping",
      "sha256": "91d0b6bd8bd419754da55c20a27c08bf11cf68300c6f16a15c57341e7e7f0a8c",
      "value": {
        "control": "\b\t\n\f\r\u0001",
        "quote": "\"\\",
        "unicode": "é😀"
      }
    },
    {
      "canonicalBytes": "{\"artifactRole\":\"canonicalization-suite\",\"artifactSchema\":\"em7plus-canonicalization-suite.v1\",\"custodyFamily\":\"em6-em10\",\"familyId\":\"em7plus-proposal-formats\",\"matrixRoleText\":\"canonicalization-suite\",\"normalizationState\":\"deferred-out-of-scope\",\"registrySection\":\"2.8-proposed-em7plus-r1\",\"roleAnnotations\":[],\"rowId\":\"EM7PLUS-CANONICALIZATION-SUITE-V1\"}",
      "id": "GV-01-artifact-row",
      "sha256": "78bf047e7bc8d87e2c1d43aeb739790e0f5bdb7bbfb83ee25ba8fe827e6d10bb",
      "value": {
        "artifactRole": "canonicalization-suite",
        "artifactSchema": "em7plus-canonicalization-suite.v1",
        "custodyFamily": "em6-em10",
        "familyId": "em7plus-proposal-formats",
        "matrixRoleText": "canonicalization-suite",
        "normalizationState": "deferred-out-of-scope",
        "registrySection": "2.8-proposed-em7plus-r1",
        "roleAnnotations": [],
        "rowId": "EM7PLUS-CANONICALIZATION-SUITE-V1"
      }
    },
    {
      "canonicalBytes": "{\"domain\":\"archive-complement\",\"equation\":\"keySet(sourceUniverse) - keySet(copiedRows) = keySet(archiveOnlyRows); pairwise intersections empty\",\"failureCode\":\"archive-complement-mismatch\",\"fallbackFullCoverageEquation\":\"archiveOnlyRows empty and copiedRows keySet equals sourceUniverse keySet\",\"grain\":\"canonical key set per table\",\"id\":\"INV-ARCH-COMPLEMENT\",\"negativeOracleIds\":[\"ORACLE-COMPLEMENT-MISSING-KEY\",\"ORACLE-COMPLEMENT-EXTRA-KEY\"]}",
      "id": "GV-02-invariant",
      "sha256": "47986240323958e9d3682f3f119c8d253654a9524c9fcd72db16f5dc0ac9f9fa",
      "value": {
        "domain": "archive-complement",
        "equation": "keySet(sourceUniverse) - keySet(copiedRows) = keySet(archiveOnlyRows); pairwise intersections empty",
        "failureCode": "archive-complement-mismatch",
        "fallbackFullCoverageEquation": "archiveOnlyRows empty and copiedRows keySet equals sourceUniverse keySet",
        "grain": "canonical key set per table",
        "id": "INV-ARCH-COMPLEMENT",
        "negativeOracleIds": [
          "ORACLE-COMPLEMENT-MISSING-KEY",
          "ORACLE-COMPLEMENT-EXTRA-KEY"
        ]
      }
    },
    {
      "canonicalBytes": "{\"chunkCount\":0,\"chunks\":[],\"emptyArchiveDigest\":\"explicit-chain0-present\",\"rowCount\":0}",
      "id": "GV-03-zero-row-archive",
      "sha256": "612f9ba5b54eb049ab885d929c0bc84c4b17ae696b9922ec157f07db68d63a6c",
      "value": {
        "chunkCount": 0,
        "chunks": [],
        "emptyArchiveDigest": "explicit-chain0-present",
        "rowCount": 0
      }
    }
  ],
  "implementationAuthorization": false,
  "machinePayloadDigestSha256": "2f84654aea7c9d58ae7262e8597620b443aae91ad926fc034aaf3bb4fe85e9af",
  "machineSchema": {
    "contractShape": {
      "additionalProperties": "fail-closed",
      "keysExactly": [
        "archiveDigestEquations",
        "artifactRows",
        "boundaryInvariantMatrix",
        "formatMatrix",
        "registryEnrollment",
        "trustChainObjectContract"
      ],
      "properties": {
        "archiveDigestEquations": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "canonicalizationProfile",
            "chunkCompressedDigest",
            "chunkLogicalBytes",
            "chunkLogicalDigest",
            "compressedVsLogicalRule",
            "emptyArchiveDigest",
            "manifestDigest",
            "replayEquation",
            "rowChainDigest",
            "rowLineDigest",
            "rowObjectCardinality",
            "rowObjectRequiredFields",
            "rowOrdering",
            "typedRowDigestAlgorithm",
            "wholePayloadDigest",
            "zeroRowShape"
          ],
          "properties": {
            "canonicalizationProfile": {
              "minLength": 1,
              "type": "string"
            },
            "chunkCompressedDigest": {
              "minLength": 1,
              "type": "string"
            },
            "chunkLogicalBytes": {
              "minLength": 1,
              "type": "string"
            },
            "chunkLogicalDigest": {
              "minLength": 1,
              "type": "string"
            },
            "compressedVsLogicalRule": {
              "minLength": 1,
              "type": "string"
            },
            "emptyArchiveDigest": {
              "minLength": 1,
              "type": "string"
            },
            "manifestDigest": {
              "minLength": 1,
              "type": "string"
            },
            "replayEquation": {
              "minLength": 1,
              "type": "string"
            },
            "rowChainDigest": {
              "minLength": 1,
              "type": "string"
            },
            "rowLineDigest": {
              "minLength": 1,
              "type": "string"
            },
            "rowObjectCardinality": {
              "minLength": 1,
              "type": "string"
            },
            "rowObjectRequiredFields": {
              "items": {
                "minLength": 1,
                "type": "string"
              },
              "maxItems": 8,
              "minItems": 8,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "rowOrdering": {
              "minLength": 1,
              "type": "string"
            },
            "typedRowDigestAlgorithm": {
              "minLength": 1,
              "type": "string"
            },
            "wholePayloadDigest": {
              "minLength": 1,
              "type": "string"
            },
            "zeroRowShape": {
              "minLength": 1,
              "type": "string"
            }
          },
          "type": "object"
        },
        "artifactRows": {
          "items": {
            "anyOf": [
              {
                "additionalProperties": "fail-closed",
                "keysExactly": [
                  "artifactRole",
                  "artifactSchema",
                  "custodyFamily",
                  "familyId",
                  "matrixRoleText",
                  "normalizationState",
                  "registrySection",
                  "roleAnnotations",
                  "rowId"
                ],
                "properties": {
                  "artifactRole": {
                    "minLength": 1,
                    "type": "string",
                    "enum": [
                      "canonicalization-suite",
                      "input-inventory",
                      "execution-contract",
                      "workspace-descriptor",
                      "archive-row",
                      "archive-chunk",
                      "archive-manifest",
                      "chain-evidence-manifest",
                      "evidence-cadence",
                      "orchestrator-result",
                      "scale-measurement",
                      "schema-inventory",
                      "publication-plan",
                      "runtime-writer-inventory",
                      "migration-state-cleanup-evidence",
                      "validation-transcript"
                    ]
                  },
                  "artifactSchema": {
                    "minLength": 1,
                    "type": "string",
                    "enum": [
                      "em7plus-canonicalization-suite.v1",
                      "em7plus-input-inventory.v1",
                      "em7plus-execution-contract.v1",
                      "em7plus-stage-workspace-descriptor.v1",
                      "em7plus-stage-archive-row.v1",
                      "em7plus-stage-archive-chunk.v1",
                      "em7plus-stage-archive-manifest.v1",
                      "em7plus-chain-evidence-manifest.v1",
                      "em7plus-evidence-cadence.v1",
                      "em7plus-orchestrator-result.v1",
                      "em7plus-scale-measurement.v1",
                      "em7plus-schema-inventory.v1",
                      "em7plus-publication-plan.v1",
                      "em7plus-runtime-writer-inventory.v1",
                      "em7plus-migration-state-cleanup-evidence.v1",
                      "em7plus-validation-transcript.v1"
                    ]
                  },
                  "custodyFamily": {
                    "minLength": 1,
                    "type": "string",
                    "enum": [
                      "em6-em10"
                    ]
                  },
                  "familyId": {
                    "minLength": 1,
                    "type": "string",
                    "enum": [
                      "em7plus-proposal-formats"
                    ]
                  },
                  "matrixRoleText": {
                    "minLength": 1,
                    "type": "string",
                    "enum": [
                      "canonicalization-suite",
                      "input-inventory",
                      "execution-contract",
                      "workspace-descriptor",
                      "archive-row",
                      "archive-chunk",
                      "archive-manifest",
                      "chain-evidence-manifest",
                      "evidence-cadence",
                      "orchestrator-result",
                      "scale-measurement",
                      "schema-inventory",
                      "publication-plan",
                      "runtime-writer-inventory",
                      "migration-state-cleanup-evidence",
                      "validation-transcript"
                    ]
                  },
                  "normalizationState": {
                    "minLength": 1,
                    "type": "string",
                    "enum": [
                      "deferred-out-of-scope"
                    ]
                  },
                  "registrySection": {
                    "minLength": 1,
                    "type": "string",
                    "enum": [
                      "2.8-proposed-em7plus-r1"
                    ]
                  },
                  "roleAnnotations": {
                    "items": {
                      "anyOf": [
                        {
                          "type": "null"
                        }
                      ],
                      "type": "anyOf"
                    },
                    "maxItems": 0,
                    "minItems": 0,
                    "ordered": true,
                    "type": "array",
                    "uniqueItems": true
                  },
                  "rowId": {
                    "minLength": 1,
                    "type": "string"
                  }
                },
                "type": "object"
              },
              {
                "additionalProperties": "fail-closed",
                "keysExactly": [
                  "artifactRole",
                  "artifactSchema",
                  "custodyFamily",
                  "familyId",
                  "matrixRoleText",
                  "normalizationState",
                  "registrySection",
                  "roleAnnotations",
                  "rowId"
                ],
                "properties": {
                  "artifactRole": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "artifactSchema": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "custodyFamily": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "familyId": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "matrixRoleText": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "normalizationState": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "registrySection": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "roleAnnotations": {
                    "items": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "maxItems": 2,
                    "minItems": 2,
                    "ordered": true,
                    "type": "array",
                    "uniqueItems": true
                  },
                  "rowId": {
                    "minLength": 1,
                    "type": "string"
                  }
                },
                "type": "object"
              },
              {
                "additionalProperties": "fail-closed",
                "keysExactly": [
                  "artifactRole",
                  "artifactSchema",
                  "custodyFamily",
                  "familyId",
                  "matrixRoleText",
                  "normalizationState",
                  "registrySection",
                  "roleAnnotations",
                  "rowId"
                ],
                "properties": {
                  "artifactRole": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "artifactSchema": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "custodyFamily": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "familyId": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "matrixRoleText": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "normalizationState": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "registrySection": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "roleAnnotations": {
                    "items": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "maxItems": 1,
                    "minItems": 1,
                    "ordered": true,
                    "type": "array",
                    "uniqueItems": true
                  },
                  "rowId": {
                    "minLength": 1,
                    "type": "string"
                  }
                },
                "type": "object"
              },
              {
                "additionalProperties": "fail-closed",
                "keysExactly": [
                  "artifactRole",
                  "artifactSchema",
                  "custodyFamily",
                  "familyId",
                  "matrixRoleText",
                  "normalizationState",
                  "registrySection",
                  "roleAnnotations",
                  "rowId"
                ],
                "properties": {
                  "artifactRole": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "artifactSchema": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "custodyFamily": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "familyId": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "matrixRoleText": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "normalizationState": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "registrySection": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "roleAnnotations": {
                    "items": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "maxItems": 3,
                    "minItems": 3,
                    "ordered": true,
                    "type": "array",
                    "uniqueItems": true
                  },
                  "rowId": {
                    "minLength": 1,
                    "type": "string"
                  }
                },
                "type": "object"
              }
            ],
            "type": "anyOf"
          },
          "maxItems": 16,
          "minItems": 16,
          "ordered": true,
          "type": "array",
          "uniqueItems": true
        },
        "boundaryInvariantMatrix": {
          "items": {
            "anyOf": [
              {
                "additionalProperties": "fail-closed",
                "keysExactly": [
                  "domain",
                  "equation",
                  "failureCode",
                  "fallbackFullCoverageEquation",
                  "grain",
                  "id",
                  "negativeOracleIds"
                ],
                "properties": {
                  "domain": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "equation": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "failureCode": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "fallbackFullCoverageEquation": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "grain": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "id": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "negativeOracleIds": {
                    "items": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "maxItems": 2,
                    "minItems": 2,
                    "ordered": true,
                    "type": "array",
                    "uniqueItems": true
                  }
                },
                "type": "object"
              },
              {
                "additionalProperties": "fail-closed",
                "keysExactly": [
                  "domain",
                  "equation",
                  "failureCode",
                  "fallbackFullCoverageEquation",
                  "grain",
                  "id",
                  "negativeOracleIds"
                ],
                "properties": {
                  "domain": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "equation": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "failureCode": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "fallbackFullCoverageEquation": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "grain": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "id": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "negativeOracleIds": {
                    "items": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "maxItems": 1,
                    "minItems": 1,
                    "ordered": true,
                    "type": "array",
                    "uniqueItems": true
                  }
                },
                "type": "object"
              }
            ],
            "type": "anyOf"
          },
          "maxItems": 9,
          "minItems": 9,
          "ordered": true,
          "type": "array",
          "uniqueItems": true
        },
        "formatMatrix": {
          "items": {
            "additionalProperties": "fail-closed",
            "keysExactly": [
              "artifactRole",
              "artifactSchema",
              "artifactVersion",
              "canonicalization",
              "cardinality",
              "consumer",
              "digestBinding",
              "failureBehavior",
              "mediaType",
              "ordering",
              "producer",
              "unknownFieldPolicy"
            ],
            "properties": {
              "artifactRole": {
                "minLength": 1,
                "type": "string",
                "enum": [
                  "canonicalization-suite",
                  "input-inventory",
                  "execution-contract",
                  "workspace-descriptor",
                  "archive-row",
                  "archive-chunk",
                  "archive-manifest",
                  "chain-evidence-manifest",
                  "evidence-cadence",
                  "orchestrator-result",
                  "scale-measurement",
                  "schema-inventory",
                  "publication-plan",
                  "runtime-writer-inventory",
                  "migration-state-cleanup-evidence",
                  "validation-transcript"
                ]
              },
              "artifactSchema": {
                "minLength": 1,
                "type": "string",
                "enum": [
                  "em7plus-canonicalization-suite.v1",
                  "em7plus-input-inventory.v1",
                  "em7plus-execution-contract.v1",
                  "em7plus-stage-workspace-descriptor.v1",
                  "em7plus-stage-archive-row.v1",
                  "em7plus-stage-archive-chunk.v1",
                  "em7plus-stage-archive-manifest.v1",
                  "em7plus-chain-evidence-manifest.v1",
                  "em7plus-evidence-cadence.v1",
                  "em7plus-orchestrator-result.v1",
                  "em7plus-scale-measurement.v1",
                  "em7plus-schema-inventory.v1",
                  "em7plus-publication-plan.v1",
                  "em7plus-runtime-writer-inventory.v1",
                  "em7plus-migration-state-cleanup-evidence.v1",
                  "em7plus-validation-transcript.v1"
                ]
              },
              "artifactVersion": {
                "minLength": 1,
                "type": "string",
                "enum": [
                  "r1"
                ]
              },
              "canonicalization": {
                "minLength": 1,
                "type": "string",
                "enum": [
                  "em7plus-canonical-json-r1"
                ]
              },
              "cardinality": {
                "minLength": 1,
                "type": "string"
              },
              "consumer": {
                "minLength": 1,
                "type": "string"
              },
              "digestBinding": {
                "minLength": 1,
                "type": "string",
                "enum": [
                  "domain labels/golden vectors exact",
                  "input database/content/predecessor/environment binding",
                  "ordering/batch/source/mode/algorithm binding",
                  "workspace file identity, fence token, checkpoint schema versions",
                  "row ordering, typed row digest, canonical key",
                  "compressed byte digest distinct from logical row chain",
                  "chunk inventory, counts, empty digest, logical/byte chains",
                  "ordered stage refs, report hashes, artifact refs, trust-chain heads",
                  "cadence variant/package plan/owner selection binding",
                  "command/result/exit/state/idempotency binding",
                  "environment/scale/phase/mode/fallback/missing measurement binding",
                  "object-by-object inventory and digest binding",
                  "object publication order, cost class, crash matrix binding",
                  "writer identity/classification/exactness evidence binding",
                  "staging lifecycle, consumer refs, drop eligibility evidence binding",
                  "committed blob hashes, machine digests, positive/negative oracle results"
                ]
              },
              "failureBehavior": {
                "minLength": 1,
                "type": "string",
                "enum": [
                  "canonicalization drift fail-closed",
                  "missing or mismatched input binding fail-closed",
                  "contract drift or unknown field fail-closed",
                  "workspace identity mismatch fail-closed",
                  "row order/digest/shape mismatch fail-closed",
                  "compressed/logical digest confusion fail-closed",
                  "missing chunk/sidecar/zero-row ambiguity fail-closed",
                  "sequence gap/fork/cross-incarnation fail-closed",
                  "owner-selection absent for production fail-closed",
                  "unknown result/exit or idempotency mismatch fail-closed",
                  "proxy-as-measured or missing required cell fail-closed",
                  "unregistered object or inventory mismatch fail-closed",
                  "unplanned publication action fail-closed",
                  "unknown/unclassified writer fail-closed",
                  "automatic drop or missing consumer inventory fail-closed",
                  "nonreproducing transcript fail-closed"
                ]
              },
              "mediaType": {
                "minLength": 1,
                "type": "string",
                "enum": [
                  "application/vnd.kasirsendiri.canonical-json",
                  "application/vnd.kasirsendiri.canonical-jsonl",
                  "application/octet-stream"
                ]
              },
              "ordering": {
                "minLength": 1,
                "type": "string",
                "enum": [
                  "explicit in artifact contract; absent ordering requirement means single-object artifact"
                ]
              },
              "producer": {
                "minLength": 1,
                "type": "string"
              },
              "unknownFieldPolicy": {
                "minLength": 1,
                "type": "string",
                "enum": [
                  "fail-closed"
                ]
              }
            },
            "type": "object"
          },
          "maxItems": 16,
          "minItems": 16,
          "ordered": true,
          "type": "array",
          "uniqueItems": true
        },
        "registryEnrollment": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "addedPathsExpectedSorted",
            "addedPathsRule",
            "currentFamilyNormalizationState",
            "dependencyDocumentsToAddSorted",
            "enrollmentModelDecision",
            "enrollmentState",
            "familyId",
            "noEnrollmentClaim",
            "ownerOrRatifiedRevalidationRequiredForUpgrade",
            "postRatificationFamilyNormalizationStateCandidate",
            "registryAmendmentDraft",
            "registryCandidateRevisionAtDesign",
            "registryRevalidationArtifactDraft",
            "targetRegistryPath"
          ],
          "properties": {
            "addedPathsExpectedSorted": {
              "items": {
                "minLength": 1,
                "type": "string"
              },
              "maxItems": 5,
              "minItems": 5,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "addedPathsRule": {
              "minLength": 1,
              "type": "string"
            },
            "currentFamilyNormalizationState": {
              "minLength": 1,
              "type": "string"
            },
            "dependencyDocumentsToAddSorted": {
              "items": {
                "minLength": 1,
                "type": "string"
              },
              "maxItems": 9,
              "minItems": 9,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "enrollmentModelDecision": {
              "minLength": 1,
              "type": "string"
            },
            "enrollmentState": {
              "minLength": 1,
              "type": "string"
            },
            "familyId": {
              "minLength": 1,
              "type": "string",
              "enum": [
                "em7plus-proposal-formats"
              ]
            },
            "noEnrollmentClaim": {
              "type": "boolean"
            },
            "ownerOrRatifiedRevalidationRequiredForUpgrade": {
              "type": "boolean"
            },
            "postRatificationFamilyNormalizationStateCandidate": {
              "minLength": 1,
              "type": "string"
            },
            "registryAmendmentDraft": {
              "additionalProperties": "fail-closed",
              "keysExactly": [
                "amendmentSchema",
                "artifactRowOperation",
                "canonicalizationDialectAmendment",
                "custodyFamilyAmendment",
                "dependencyDocumentOperation",
                "mediaTypeAmendment",
                "registryCandidateRevisionAtDesign",
                "revisionEffect",
                "selfEmbeddedDigestException",
                "targetRegistryPath"
              ],
              "properties": {
                "amendmentSchema": {
                  "minLength": 1,
                  "type": "string"
                },
                "artifactRowOperation": {
                  "additionalProperties": "fail-closed",
                  "keysExactly": [
                    "operation",
                    "rowCount",
                    "rowKey",
                    "rows"
                  ],
                  "properties": {
                    "operation": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "rowCount": {
                      "type": "integer"
                    },
                    "rowKey": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "rows": {
                      "items": {
                        "additionalProperties": "fail-closed",
                        "keysExactly": [
                          "artifactRole",
                          "artifactSchema",
                          "artifactVersion",
                          "canonicalization",
                          "custodyFamily",
                          "familyId",
                          "matrixRoleText",
                          "mediaType",
                          "normalizationState",
                          "registrySection",
                          "roleAnnotations",
                          "rowId"
                        ],
                        "properties": {
                          "artifactRole": {
                            "minLength": 1,
                            "type": "string",
                            "enum": [
                              "canonicalization-suite",
                              "input-inventory",
                              "execution-contract",
                              "workspace-descriptor",
                              "archive-row",
                              "archive-chunk",
                              "archive-manifest",
                              "chain-evidence-manifest",
                              "evidence-cadence",
                              "orchestrator-result",
                              "scale-measurement",
                              "schema-inventory",
                              "publication-plan",
                              "runtime-writer-inventory",
                              "migration-state-cleanup-evidence",
                              "validation-transcript"
                            ]
                          },
                          "artifactSchema": {
                            "minLength": 1,
                            "type": "string",
                            "enum": [
                              "em7plus-canonicalization-suite.v1",
                              "em7plus-input-inventory.v1",
                              "em7plus-execution-contract.v1",
                              "em7plus-stage-workspace-descriptor.v1",
                              "em7plus-stage-archive-row.v1",
                              "em7plus-stage-archive-chunk.v1",
                              "em7plus-stage-archive-manifest.v1",
                              "em7plus-chain-evidence-manifest.v1",
                              "em7plus-evidence-cadence.v1",
                              "em7plus-orchestrator-result.v1",
                              "em7plus-scale-measurement.v1",
                              "em7plus-schema-inventory.v1",
                              "em7plus-publication-plan.v1",
                              "em7plus-runtime-writer-inventory.v1",
                              "em7plus-migration-state-cleanup-evidence.v1",
                              "em7plus-validation-transcript.v1"
                            ]
                          },
                          "artifactVersion": {
                            "minLength": 1,
                            "type": "string",
                            "enum": [
                              "r1"
                            ]
                          },
                          "canonicalization": {
                            "minLength": 1,
                            "type": "string",
                            "enum": [
                              "em7plus-canonical-json-r1"
                            ]
                          },
                          "custodyFamily": {
                            "minLength": 1,
                            "type": "string",
                            "enum": [
                              "em6-em10"
                            ]
                          },
                          "familyId": {
                            "minLength": 1,
                            "type": "string",
                            "enum": [
                              "em7plus-proposal-formats"
                            ]
                          },
                          "matrixRoleText": {
                            "minLength": 1,
                            "type": "string",
                            "enum": [
                              "canonicalization-suite",
                              "input-inventory",
                              "execution-contract",
                              "workspace-descriptor",
                              "archive-row",
                              "archive-chunk",
                              "archive-manifest",
                              "chain-evidence-manifest",
                              "evidence-cadence",
                              "orchestrator-result",
                              "scale-measurement",
                              "schema-inventory",
                              "publication-plan",
                              "runtime-writer-inventory",
                              "migration-state-cleanup-evidence",
                              "validation-transcript"
                            ]
                          },
                          "mediaType": {
                            "minLength": 1,
                            "type": "string",
                            "enum": [
                              "application/vnd.kasirsendiri.canonical-json",
                              "application/vnd.kasirsendiri.canonical-jsonl",
                              "application/octet-stream"
                            ]
                          },
                          "normalizationState": {
                            "minLength": 1,
                            "type": "string",
                            "enum": [
                              "deferred-out-of-scope"
                            ]
                          },
                          "registrySection": {
                            "minLength": 1,
                            "type": "string",
                            "enum": [
                              "2.8-proposed-em7plus-r1"
                            ]
                          },
                          "roleAnnotations": {
                            "items": {
                              "minLength": 1,
                              "type": "string"
                            },
                            "maxItems": 12,
                            "minItems": 0,
                            "ordered": true,
                            "type": "array",
                            "uniqueItems": true
                          },
                          "rowId": {
                            "minLength": 1,
                            "type": "string"
                          }
                        },
                        "type": "object"
                      },
                      "maxItems": 16,
                      "minItems": 16,
                      "ordered": true,
                      "type": "array",
                      "uniqueItems": true
                    }
                  },
                  "type": "object"
                },
                "canonicalizationDialectAmendment": {
                  "additionalProperties": "fail-closed",
                  "keysExactly": [
                    "appliesToArtifactSchemasSorted",
                    "dialect",
                    "fallback",
                    "operation",
                    "specificationRef"
                  ],
                  "properties": {
                    "appliesToArtifactSchemasSorted": {
                      "items": {
                        "minLength": 1,
                        "type": "string"
                      },
                      "maxItems": 16,
                      "minItems": 16,
                      "ordered": true,
                      "type": "array",
                      "uniqueItems": true
                    },
                    "dialect": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "fallback": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "operation": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "specificationRef": {
                      "minLength": 1,
                      "type": "string"
                    }
                  },
                  "type": "object"
                },
                "custodyFamilyAmendment": {
                  "additionalProperties": "fail-closed",
                  "keysExactly": [
                    "entries",
                    "failClosedRemainder",
                    "operation"
                  ],
                  "properties": {
                    "entries": {
                      "items": {
                        "additionalProperties": "fail-closed",
                        "keysExactly": [
                          "artifactSchema",
                          "custodyFamily"
                        ],
                        "properties": {
                          "artifactSchema": {
                            "minLength": 1,
                            "type": "string",
                            "enum": [
                              "em7plus-canonicalization-suite.v1",
                              "em7plus-input-inventory.v1",
                              "em7plus-execution-contract.v1",
                              "em7plus-stage-workspace-descriptor.v1",
                              "em7plus-stage-archive-row.v1",
                              "em7plus-stage-archive-chunk.v1",
                              "em7plus-stage-archive-manifest.v1",
                              "em7plus-chain-evidence-manifest.v1",
                              "em7plus-evidence-cadence.v1",
                              "em7plus-orchestrator-result.v1",
                              "em7plus-scale-measurement.v1",
                              "em7plus-schema-inventory.v1",
                              "em7plus-publication-plan.v1",
                              "em7plus-runtime-writer-inventory.v1",
                              "em7plus-migration-state-cleanup-evidence.v1",
                              "em7plus-validation-transcript.v1"
                            ]
                          },
                          "custodyFamily": {
                            "minLength": 1,
                            "type": "string",
                            "enum": [
                              "em6-em10"
                            ]
                          }
                        },
                        "type": "object"
                      },
                      "maxItems": 16,
                      "minItems": 16,
                      "ordered": true,
                      "type": "array",
                      "uniqueItems": true
                    },
                    "failClosedRemainder": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "operation": {
                      "minLength": 1,
                      "type": "string"
                    }
                  },
                  "type": "object"
                },
                "dependencyDocumentOperation": {
                  "additionalProperties": "fail-closed",
                  "keysExactly": [
                    "dependencyBoundaryRule",
                    "digestRule",
                    "operation",
                    "pathsSorted"
                  ],
                  "properties": {
                    "digestRule": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "operation": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "pathsSorted": {
                      "items": {
                        "minLength": 1,
                        "type": "string"
                      },
                      "maxItems": 9,
                      "minItems": 9,
                      "ordered": true,
                      "type": "array",
                      "uniqueItems": true
                    },
                    "dependencyBoundaryRule": {
                      "minLength": 1,
                      "type": "string"
                    }
                  },
                  "type": "object"
                },
                "mediaTypeAmendment": {
                  "additionalProperties": "fail-closed",
                  "keysExactly": [
                    "assignments",
                    "controlledMediaTypeEnum",
                    "rule"
                  ],
                  "properties": {
                    "assignments": {
                      "items": {
                        "additionalProperties": "fail-closed",
                        "keysExactly": [
                          "artifactSchema",
                          "artifactVersion",
                          "canonicalization",
                          "mediaType",
                          "rowId"
                        ],
                        "properties": {
                          "artifactSchema": {
                            "minLength": 1,
                            "type": "string",
                            "enum": [
                              "em7plus-canonicalization-suite.v1",
                              "em7plus-input-inventory.v1",
                              "em7plus-execution-contract.v1",
                              "em7plus-stage-workspace-descriptor.v1",
                              "em7plus-stage-archive-row.v1",
                              "em7plus-stage-archive-chunk.v1",
                              "em7plus-stage-archive-manifest.v1",
                              "em7plus-chain-evidence-manifest.v1",
                              "em7plus-evidence-cadence.v1",
                              "em7plus-orchestrator-result.v1",
                              "em7plus-scale-measurement.v1",
                              "em7plus-schema-inventory.v1",
                              "em7plus-publication-plan.v1",
                              "em7plus-runtime-writer-inventory.v1",
                              "em7plus-migration-state-cleanup-evidence.v1",
                              "em7plus-validation-transcript.v1"
                            ]
                          },
                          "artifactVersion": {
                            "minLength": 1,
                            "type": "string",
                            "enum": [
                              "r1"
                            ]
                          },
                          "canonicalization": {
                            "minLength": 1,
                            "type": "string",
                            "enum": [
                              "em7plus-canonical-json-r1"
                            ]
                          },
                          "mediaType": {
                            "minLength": 1,
                            "type": "string",
                            "enum": [
                              "application/vnd.kasirsendiri.canonical-json",
                              "application/vnd.kasirsendiri.canonical-jsonl",
                              "application/octet-stream"
                            ]
                          },
                          "rowId": {
                            "minLength": 1,
                            "type": "string"
                          }
                        },
                        "type": "object"
                      },
                      "maxItems": 16,
                      "minItems": 16,
                      "ordered": true,
                      "type": "array",
                      "uniqueItems": true
                    },
                    "controlledMediaTypeEnum": {
                      "items": {
                        "minLength": 1,
                        "type": "string"
                      },
                      "maxItems": 3,
                      "minItems": 3,
                      "ordered": true,
                      "type": "array",
                      "uniqueItems": true
                    },
                    "rule": {
                      "minLength": 1,
                      "type": "string"
                    }
                  },
                  "type": "object"
                },
                "registryCandidateRevisionAtDesign": {
                  "minLength": 1,
                  "type": "string"
                },
                "revisionEffect": {
                  "minLength": 1,
                  "type": "string",
                  "enum": [
                    "next registry revision increment; no in-place silent mutation"
                  ]
                },
                "selfEmbeddedDigestException": {
                  "additionalProperties": "fail-closed",
                  "keysExactly": [
                    "rule",
                    "versioning"
                  ],
                  "properties": {
                    "rule": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "versioning": {
                      "minLength": 1,
                      "type": "string"
                    }
                  },
                  "type": "object"
                },
                "targetRegistryPath": {
                  "minLength": 1,
                  "type": "string"
                }
              },
              "type": "object"
            },
            "registryCandidateRevisionAtDesign": {
              "minLength": 1,
              "type": "string"
            },
            "registryRevalidationArtifactDraft": {
              "additionalProperties": "fail-closed",
              "keysExactly": [
                "evaluatedIntegrationCommit",
                "note",
                "schema",
                "status"
              ],
              "properties": {
                "evaluatedIntegrationCommit": {
                  "type": "null"
                },
                "note": {
                  "minLength": 1,
                  "type": "string"
                },
                "schema": {
                  "minLength": 1,
                  "type": "string"
                },
                "status": {
                  "minLength": 1,
                  "type": "string",
                  "enum": [
                    "PENDING-COMMITTED-EVALUATION-NOT-EVIDENCE"
                  ]
                }
              },
              "type": "object"
            },
            "targetRegistryPath": {
              "minLength": 1,
              "type": "string"
            }
          },
          "type": "object"
        },
        "trustChainObjectContract": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "artifactObjectShape",
            "chainHeadRule",
            "digestRefShape",
            "evidenceRefShape",
            "nestedObjectRule"
          ],
          "properties": {
            "artifactObjectShape": {
              "minLength": 1,
              "type": "string"
            },
            "chainHeadRule": {
              "minLength": 1,
              "type": "string"
            },
            "digestRefShape": {
              "minLength": 1,
              "type": "string"
            },
            "evidenceRefShape": {
              "minLength": 1,
              "type": "string"
            },
            "nestedObjectRule": {
              "minLength": 1,
              "type": "string"
            }
          },
          "type": "object"
        }
      },
      "type": "object"
    },
    "enumVersions": {
      "closureDisposition": "em7p-sup-closure-disposition.v3",
      "failureTokens": "em7p-sup-failure-tokens.v3"
    },
    "envelopeShapes": {
      "canonicalization": {
        "additionalProperties": "fail-closed",
        "keysExactly": [
          "arrays",
          "charset",
          "digestAlgorithm",
          "digestDomainSeparator",
          "digestDomainSeparatorHex",
          "digestOutput",
          "digestPreimage",
          "duplicateKeys",
          "literals",
          "mediaType",
          "newline",
          "numberDomain",
          "numbers",
          "objectKeys",
          "profile",
          "rootDigestExclusion",
          "specificationArtifactRef",
          "stringEncoding",
          "strings",
          "trailingBytes",
          "whitespace"
        ],
        "properties": {
          "arrays": {
            "minLength": 1,
            "type": "string"
          },
          "charset": {
            "minLength": 1,
            "type": "string"
          },
          "digestAlgorithm": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "em7plus-amendment-payload-digest-v2"
            ]
          },
          "digestDomainSeparator": {
            "minLength": 1,
            "type": "string"
          },
          "digestDomainSeparatorHex": {
            "minLength": 1,
            "type": "string"
          },
          "digestOutput": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "lowercase-hex-sha256-64-chars"
            ]
          },
          "digestPreimage": {
            "minLength": 1,
            "type": "string"
          },
          "duplicateKeys": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "reject-first-error"
            ]
          },
          "literals": {
            "minLength": 1,
            "type": "string"
          },
          "mediaType": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "application/vnd.kasirsendiri.canonical-json"
            ]
          },
          "newline": {
            "minLength": 1,
            "type": "string"
          },
          "numberDomain": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "integer-only-json-safe-range"
            ]
          },
          "numbers": {
            "minLength": 1,
            "type": "string"
          },
          "objectKeys": {
            "minLength": 1,
            "type": "string"
          },
          "profile": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "em7plus-canonical-json-r1"
            ]
          },
          "rootDigestExclusion": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "machinePayloadDigestSha256-root-only"
            ]
          },
          "specificationArtifactRef": {
            "minLength": 1,
            "type": "string"
          },
          "stringEncoding": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "utf8-literal-nonascii-minimal-control-escapes"
            ]
          },
          "strings": {
            "minLength": 1,
            "type": "string"
          },
          "trailingBytes": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "none"
            ]
          },
          "whitespace": {
            "minLength": 1,
            "type": "string"
          }
        },
        "type": "object"
      },
      "closureAdapter": {
        "additionalProperties": "fail-closed",
        "keysExactly": [
          "adapterSchema",
          "artifactClass",
          "artifactPurpose",
          "artifactRefScheme",
          "artifactRefsV2Construction",
          "decisionBindingState",
          "environment",
          "environmentSemantics"
        ],
        "properties": {
          "adapterSchema": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "em7p-sup-closure-adapter.v4"
            ]
          },
          "artifactClass": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "design-authoritative-amendment-document"
            ]
          },
          "artifactPurpose": {
            "minLength": 1,
            "type": "string"
          },
          "artifactRefScheme": {
            "minLength": 1,
            "type": "string"
          },
          "artifactRefsV2Construction": {
            "minLength": 1,
            "type": "string"
          },
          "decisionBindingState": {
            "additionalProperties": "fail-closed",
            "keysExactly": [
              "bindings",
              "registrySnapshotDigestSha256",
              "registrySnapshotRef",
              "schemaVersion"
            ],
            "properties": {
              "bindings": {
                "items": {
                  "anyOf": [
                    {
                      "type": "null"
                    }
                  ],
                  "type": "anyOf"
                },
                "maxItems": 0,
                "minItems": 0,
                "ordered": true,
                "type": "array",
                "uniqueItems": true
              },
              "registrySnapshotDigestSha256": {
                "type": "null"
              },
              "registrySnapshotRef": {
                "type": "null"
              },
              "schemaVersion": {
                "minLength": 1,
                "type": "string",
                "enum": [
                  "xg-decision-binding-v1"
                ]
              }
            },
            "type": "object"
          },
          "environment": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "fixture"
            ]
          },
          "environmentSemantics": {
            "minLength": 1,
            "type": "string"
          }
        },
        "type": "object"
      },
      "designAmendment": {
        "additionalProperties": "fail-closed",
        "keysExactly": [
          "amendmentArtifactPath",
          "baselineBlobContentDigestRule",
          "baselineRedesignGitBlobSha256",
          "baselineRedesignGitBlobSha256Rule",
          "digestAlgorithm",
          "targetPath"
        ],
        "properties": {
          "amendmentArtifactPath": {
            "minLength": 1,
            "type": "string"
          },
          "baselineBlobContentDigestRule": {
            "minLength": 1,
            "type": "string"
          },
          "baselineRedesignGitBlobSha256": {
            "minLength": 1,
            "type": "string"
          },
          "baselineRedesignGitBlobSha256Rule": {
            "minLength": 1,
            "type": "string"
          },
          "digestAlgorithm": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "em7plus-amendment-payload-digest-v2"
            ]
          },
          "targetPath": {
            "minLength": 1,
            "type": "string"
          }
        },
        "type": "object"
      },
      "goldenVectors": {
        "items": {
          "anyOf": [
            {
              "additionalProperties": "fail-closed",
              "keysExactly": [
                "canonicalBytes",
                "id",
                "sha256",
                "value"
              ],
              "properties": {
                "canonicalBytes": {
                  "minLength": 1,
                  "type": "string"
                },
                "id": {
                  "minLength": 1,
                  "type": "string"
                },
                "sha256": {
                  "minLength": 1,
                  "type": "string"
                },
                "value": {
                  "additionalProperties": "fail-closed",
                  "keysExactly": [
                    "control",
                    "quote",
                    "unicode"
                  ],
                  "properties": {
                    "control": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "quote": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "unicode": {
                      "minLength": 1,
                      "type": "string"
                    }
                  },
                  "type": "object"
                }
              },
              "type": "object"
            },
            {
              "additionalProperties": "fail-closed",
              "keysExactly": [
                "canonicalBytes",
                "id",
                "sha256",
                "value"
              ],
              "properties": {
                "canonicalBytes": {
                  "minLength": 1,
                  "type": "string"
                },
                "id": {
                  "minLength": 1,
                  "type": "string"
                },
                "sha256": {
                  "minLength": 1,
                  "type": "string"
                },
                "value": {
                  "additionalProperties": "fail-closed",
                  "keysExactly": [
                    "artifactRole",
                    "artifactSchema",
                    "custodyFamily",
                    "familyId",
                    "matrixRoleText",
                    "normalizationState",
                    "registrySection",
                    "roleAnnotations",
                    "rowId"
                  ],
                  "properties": {
                    "artifactRole": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "artifactSchema": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "custodyFamily": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "familyId": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "matrixRoleText": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "normalizationState": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "registrySection": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "roleAnnotations": {
                      "items": {
                        "anyOf": [
                          {
                            "type": "null"
                          }
                        ],
                        "type": "anyOf"
                      },
                      "maxItems": 0,
                      "minItems": 0,
                      "ordered": true,
                      "type": "array",
                      "uniqueItems": true
                    },
                    "rowId": {
                      "minLength": 1,
                      "type": "string"
                    }
                  },
                  "type": "object"
                }
              },
              "type": "object"
            },
            {
              "additionalProperties": "fail-closed",
              "keysExactly": [
                "canonicalBytes",
                "id",
                "sha256",
                "value"
              ],
              "properties": {
                "canonicalBytes": {
                  "minLength": 1,
                  "type": "string"
                },
                "id": {
                  "minLength": 1,
                  "type": "string"
                },
                "sha256": {
                  "minLength": 1,
                  "type": "string"
                },
                "value": {
                  "additionalProperties": "fail-closed",
                  "keysExactly": [
                    "domain",
                    "equation",
                    "failureCode",
                    "fallbackFullCoverageEquation",
                    "grain",
                    "id",
                    "negativeOracleIds"
                  ],
                  "properties": {
                    "domain": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "equation": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "failureCode": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "fallbackFullCoverageEquation": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "grain": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "id": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "negativeOracleIds": {
                      "items": {
                        "minLength": 1,
                        "type": "string"
                      },
                      "maxItems": 2,
                      "minItems": 2,
                      "ordered": true,
                      "type": "array",
                      "uniqueItems": true
                    }
                  },
                  "type": "object"
                }
              },
              "type": "object"
            },
            {
              "additionalProperties": "fail-closed",
              "keysExactly": [
                "canonicalBytes",
                "id",
                "sha256",
                "value"
              ],
              "properties": {
                "canonicalBytes": {
                  "minLength": 1,
                  "type": "string"
                },
                "id": {
                  "minLength": 1,
                  "type": "string"
                },
                "sha256": {
                  "minLength": 1,
                  "type": "string"
                },
                "value": {
                  "additionalProperties": "fail-closed",
                  "keysExactly": [
                    "chunkCount",
                    "chunks",
                    "emptyArchiveDigest",
                    "rowCount"
                  ],
                  "properties": {
                    "chunkCount": {
                      "type": "integer"
                    },
                    "chunks": {
                      "items": {
                        "anyOf": [
                          {
                            "type": "null"
                          }
                        ],
                        "type": "anyOf"
                      },
                      "maxItems": 0,
                      "minItems": 0,
                      "ordered": true,
                      "type": "array",
                      "uniqueItems": true
                    },
                    "emptyArchiveDigest": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "rowCount": {
                      "type": "integer"
                    }
                  },
                  "type": "object"
                }
              },
              "type": "object"
            }
          ],
          "type": "anyOf"
        },
        "maxItems": 4,
        "minItems": 4,
        "ordered": true,
        "type": "array",
        "uniqueItems": true
      },
      "negativeExpectations": {
        "items": {
          "anyOf": [
            {
              "additionalProperties": "fail-closed",
              "keysExactly": [
                "expectedFailure",
                "failureTokenVersion",
                "id",
                "mutation",
                "mutationPatch",
                "positiveNegativeDisjointness",
                "recomputeDigestAfterMutation",
                "validatorOutcome"
              ],
              "properties": {
                "expectedFailure": {
                  "minLength": 1,
                  "type": "string"
                },
                "failureTokenVersion": {
                  "minLength": 1,
                  "type": "string"
                },
                "id": {
                  "minLength": 1,
                  "type": "string"
                },
                "mutation": {
                  "minLength": 1,
                  "type": "string"
                },
                "mutationPatch": {
                  "items": {
                    "additionalProperties": "fail-closed",
                    "keysExactly": [
                      "op",
                      "path",
                      "value"
                    ],
                    "properties": {
                      "op": {
                        "minLength": 1,
                        "type": "string"
                      },
                      "path": {
                        "items": {
                          "minLength": 1,
                          "type": "string"
                        },
                        "maxItems": 1,
                        "minItems": 1,
                        "ordered": true,
                        "type": "array",
                        "uniqueItems": true
                      },
                      "value": {
                        "minLength": 1,
                        "type": "string"
                      }
                    },
                    "type": "object"
                  },
                  "maxItems": 1,
                  "minItems": 1,
                  "ordered": true,
                  "type": "array",
                  "uniqueItems": true
                },
                "positiveNegativeDisjointness": {
                  "minLength": 1,
                  "type": "string"
                },
                "recomputeDigestAfterMutation": {
                  "type": "boolean"
                },
                "validatorOutcome": {
                  "minLength": 1,
                  "type": "string"
                }
              },
              "type": "object"
            },
            {
              "additionalProperties": "fail-closed",
              "keysExactly": [
                "expectedFailure",
                "failureTokenVersion",
                "id",
                "mutation",
                "mutationPatch",
                "positiveNegativeDisjointness",
                "recomputeDigestAfterMutation",
                "validatorOutcome"
              ],
              "properties": {
                "expectedFailure": {
                  "minLength": 1,
                  "type": "string"
                },
                "failureTokenVersion": {
                  "minLength": 1,
                  "type": "string"
                },
                "id": {
                  "minLength": 1,
                  "type": "string"
                },
                "mutation": {
                  "minLength": 1,
                  "type": "string"
                },
                "mutationPatch": {
                  "items": {
                    "additionalProperties": "fail-closed",
                    "keysExactly": [
                      "op",
                      "path",
                      "value"
                    ],
                    "properties": {
                      "op": {
                        "minLength": 1,
                        "type": "string"
                      },
                      "path": {
                        "items": {
                          "anyOf": [
                            {
                              "minLength": 1,
                              "type": "string"
                            },
                            {
                              "type": "integer"
                            }
                          ],
                          "type": "anyOf"
                        },
                        "maxItems": 4,
                        "minItems": 4,
                        "ordered": true,
                        "type": "array",
                        "uniqueItems": true
                      },
                      "value": {
                        "minLength": 1,
                        "type": "string"
                      }
                    },
                    "type": "object"
                  },
                  "maxItems": 1,
                  "minItems": 1,
                  "ordered": true,
                  "type": "array",
                  "uniqueItems": true
                },
                "positiveNegativeDisjointness": {
                  "minLength": 1,
                  "type": "string"
                },
                "recomputeDigestAfterMutation": {
                  "type": "boolean"
                },
                "validatorOutcome": {
                  "minLength": 1,
                  "type": "string"
                }
              },
              "type": "object"
            },
            {
              "additionalProperties": "fail-closed",
              "keysExactly": [
                "expectedFailure",
                "failureTokenVersion",
                "id",
                "mutation",
                "mutationPatch",
                "positiveNegativeDisjointness",
                "recomputeDigestAfterMutation",
                "validatorOutcome"
              ],
              "properties": {
                "expectedFailure": {
                  "minLength": 1,
                  "type": "string"
                },
                "failureTokenVersion": {
                  "minLength": 1,
                  "type": "string"
                },
                "id": {
                  "minLength": 1,
                  "type": "string"
                },
                "mutation": {
                  "minLength": 1,
                  "type": "string"
                },
                "mutationPatch": {
                  "items": {
                    "additionalProperties": "fail-closed",
                    "keysExactly": [
                      "op",
                      "path",
                      "value"
                    ],
                    "properties": {
                      "op": {
                        "minLength": 1,
                        "type": "string"
                      },
                      "path": {
                        "items": {
                          "minLength": 1,
                          "type": "string"
                        },
                        "maxItems": 3,
                        "minItems": 3,
                        "ordered": true,
                        "type": "array",
                        "uniqueItems": true
                      },
                      "value": {
                        "minLength": 1,
                        "type": "string"
                      }
                    },
                    "type": "object"
                  },
                  "maxItems": 1,
                  "minItems": 1,
                  "ordered": true,
                  "type": "array",
                  "uniqueItems": true
                },
                "positiveNegativeDisjointness": {
                  "minLength": 1,
                  "type": "string"
                },
                "recomputeDigestAfterMutation": {
                  "type": "boolean"
                },
                "validatorOutcome": {
                  "minLength": 1,
                  "type": "string"
                }
              },
              "type": "object"
            },
            {
              "additionalProperties": "fail-closed",
              "keysExactly": [
                "expectedFailure",
                "failureTokenVersion",
                "id",
                "mutation",
                "mutationPatch",
                "positiveNegativeDisjointness",
                "recomputeDigestAfterMutation",
                "validatorOutcome"
              ],
              "properties": {
                "expectedFailure": {
                  "minLength": 1,
                  "type": "string"
                },
                "failureTokenVersion": {
                  "minLength": 1,
                  "type": "string"
                },
                "id": {
                  "minLength": 1,
                  "type": "string"
                },
                "mutation": {
                  "minLength": 1,
                  "type": "string"
                },
                "mutationPatch": {
                  "items": {
                    "additionalProperties": "fail-closed",
                    "keysExactly": [
                      "key",
                      "match",
                      "op",
                      "path",
                      "value"
                    ],
                    "properties": {
                      "key": {
                        "minLength": 1,
                        "type": "string"
                      },
                      "match": {
                        "additionalProperties": "fail-closed",
                        "keysExactly": [
                          "id"
                        ],
                        "properties": {
                          "id": {
                            "minLength": 1,
                            "type": "string"
                          }
                        },
                        "type": "object"
                      },
                      "op": {
                        "minLength": 1,
                        "type": "string"
                      },
                      "path": {
                        "items": {
                          "minLength": 1,
                          "type": "string"
                        },
                        "maxItems": 2,
                        "minItems": 2,
                        "ordered": true,
                        "type": "array",
                        "uniqueItems": true
                      },
                      "value": {
                        "minLength": 1,
                        "type": "string"
                      }
                    },
                    "type": "object"
                  },
                  "maxItems": 1,
                  "minItems": 1,
                  "ordered": true,
                  "type": "array",
                  "uniqueItems": true
                },
                "positiveNegativeDisjointness": {
                  "minLength": 1,
                  "type": "string"
                },
                "recomputeDigestAfterMutation": {
                  "type": "boolean"
                },
                "validatorOutcome": {
                  "minLength": 1,
                  "type": "string"
                }
              },
              "type": "object"
            }
          ],
          "type": "anyOf"
        },
        "maxItems": 6,
        "minItems": 6,
        "ordered": true,
        "type": "array",
        "uniqueItems": true
      },
      "r1HoleAdjudications": {
        "items": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "acceptanceTest",
            "evidenceBoundary",
            "holeId",
            "status"
          ],
          "properties": {
            "acceptanceTest": {
              "additionalProperties": "fail-closed",
              "keysExactly": [
                "exactFieldRefs",
                "missingExternalArtifacts",
                "oracleRefs",
                "requirement"
              ],
              "properties": {
                "exactFieldRefs": {
                  "items": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "maxItems": 12,
                  "minItems": 1,
                  "ordered": true,
                  "type": "array",
                  "uniqueItems": true
                },
                "oracleRefs": {
                  "items": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "maxItems": 12,
                  "minItems": 1,
                  "ordered": true,
                  "type": "array",
                  "uniqueItems": true
                },
                "requirement": {
                  "minLength": 1,
                  "type": "string"
                },
                "missingExternalArtifacts": {
                  "items": {
                    "additionalProperties": "fail-closed",
                    "keysExactly": [
                      "artifactRef",
                      "reason"
                    ],
                    "properties": {
                      "artifactRef": {
                        "minLength": 1,
                        "type": "string"
                      },
                      "reason": {
                        "minLength": 1,
                        "type": "string"
                      }
                    },
                    "type": "object"
                  },
                  "maxItems": 12,
                  "minItems": 0,
                  "ordered": true,
                  "type": "array",
                  "uniqueItems": true
                }
              },
              "type": "object"
            },
            "evidenceBoundary": {
              "minLength": 1,
              "type": "string",
              "enum": [
                "design-candidate-only"
              ]
            },
            "holeId": {
              "minLength": 1,
              "type": "string",
              "enum": [
                "E7R1-06",
                "E7R1-09",
                "E7R1-23-design-matrix-portion"
              ]
            },
            "status": {
              "minLength": 1,
              "type": "string",
              "enum": [
                "DESIGN-SCHEMA-PORTION",
                "OWNER-BOUND"
              ]
            }
          },
          "type": "object"
        },
        "maxItems": 3,
        "minItems": 3,
        "ordered": true,
        "type": "array",
        "uniqueItems": true
      },
      "registryIntegration": {
        "additionalProperties": "fail-closed",
        "keysExactly": [
          "artifactVersion",
          "canonicalizationDialectRegistration",
          "contentIdentityRule",
          "enrollmentModel",
          "mediaTypeDisposition",
          "registryAmendmentRef",
          "registryRevalidationArtifactRef",
          "registryRevalidationPath",
          "revisionEffect",
          "selfEmbeddedDigestException"
        ],
        "properties": {
          "artifactVersion": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "r1-r4-remediation-2026-12"
            ]
          },
          "canonicalizationDialectRegistration": {
            "minLength": 1,
            "type": "string"
          },
          "contentIdentityRule": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "markdown document identity is external SHA-256 over git blob content bytes; embedded machinePayloadDigestSha256 is a validation self-digest only and is not artifactContentId"
            ]
          },
          "enrollmentModel": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "dependency-documents-plus-disjoint-deferred-artifact-rows"
            ]
          },
          "mediaTypeDisposition": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "markdown with embedded machine JSON is a git-tracked dependency document, not a registry canonical JSON artifact envelope"
            ]
          },
          "registryAmendmentRef": {
            "minLength": 1,
            "type": "string"
          },
          "registryRevalidationArtifactRef": {
            "minLength": 1,
            "type": "string"
          },
          "registryRevalidationPath": {
            "items": {
              "minLength": 1,
              "type": "string"
            },
            "maxItems": 6,
            "minItems": 6,
            "ordered": true,
            "type": "array",
            "uniqueItems": true
          },
          "revisionEffect": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "amend-document-in-place within lane; no registry row effect until explicit registry amendment ratified; supersedes r1-templatefix-2026-12 machine template; supersededBy absent"
            ]
          },
          "selfEmbeddedDigestException": {
            "minLength": 1,
            "type": "string"
          }
        },
        "type": "object"
      }
    },
    "ordering": "arrays ordered exactly as contract shape; object keys canonical UTF-16 order at serialization",
    "root": [
      "authorityClass",
      "canonicalization",
      "closureAdapter",
      "closureDisposition",
      "contract",
      "designAmendment",
      "goldenVectors",
      "implementationAuthorization",
      "machinePayloadDigestSha256",
      "machineSchema",
      "negativeExpectations",
      "ownerDependenciesRecordedNotClosed",
      "ownerRowsNotClosed",
      "productionGo",
      "r1HoleAdjudications",
      "r1HolesAddressedInDesignCandidate",
      "registryIntegration",
      "rowId",
      "schemaVersion",
      "xgRowsNotDecided"
    ],
    "rootNullability": "no root field nullable; null allowed only where recursive shape says type null",
    "schemaLanguage": "em7p-recursive-closed-shape.v1",
    "schemaVersion": "em7p-sup-machine-schema.v4",
    "unknownFields": "fail-closed"
  },
  "negativeExpectations": [
    {
      "expectedFailure": "machine-payload-digest-mismatch",
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-DIGEST",
      "mutation": "change payload bytes without recomputing digest",
      "mutationPatch": [
        {
          "op": "append",
          "path": [
            "r1HolesAddressedInDesignCandidate"
          ],
          "value": "NEGATIVE-MUTATION"
        }
      ],
      "positiveNegativeDisjointness": "positive object must pass with zero failures; after applying exactly this patch the validator must produce exactly the singleton expectedFailure and no positive interpretation",
      "recomputeDigestAfterMutation": false,
      "validatorOutcome": "invalid-exact-singleton"
    },
    {
      "expectedFailure": "schema-enum-violation:$.artifactRows[*].normalizationState",
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-ENUM",
      "mutation": "mutation executable exact: NEG-ENUM applies mutationPatch then optionally reseals digest according to recomputeDigestAfterMutation",
      "mutationPatch": [
        {
          "op": "set",
          "path": [
            "contract",
            "artifactRows",
            0,
            "normalizationState"
          ],
          "value": "contract-exact-candidate"
        }
      ],
      "positiveNegativeDisjointness": "positive object must pass with zero failures; after applying exactly this patch the validator must produce exactly the singleton expectedFailure and no positive interpretation",
      "recomputeDigestAfterMutation": true,
      "validatorOutcome": "invalid-exact-singleton"
    },
    {
      "expectedFailure": "unverified-registry-enrollment-claim",
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-ENROLLED-CLAIM",
      "mutation": "mutation executable exact: NEG-ENROLLED-CLAIM applies mutationPatch then optionally reseals digest according to recomputeDigestAfterMutation",
      "mutationPatch": [
        {
          "op": "set",
          "path": [
            "contract",
            "registryEnrollment",
            "enrollmentState"
          ],
          "value": "ENROLLED"
        }
      ],
      "positiveNegativeDisjointness": "positive object must pass with zero failures; after applying exactly this patch the validator must produce exactly the singleton expectedFailure and no positive interpretation",
      "recomputeDigestAfterMutation": true,
      "validatorOutcome": "invalid-exact-singleton"
    },
    {
      "expectedFailure": "empty-digest-not-absent",
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-EMPTY-DIGEST",
      "mutation": "mutation executable exact: NEG-EMPTY-DIGEST applies mutationPatch then optionally reseals digest according to recomputeDigestAfterMutation",
      "mutationPatch": [
        {
          "op": "set",
          "path": [
            "contract",
            "archiveDigestEquations",
            "emptyArchiveDigest"
          ],
          "value": "absent or null allowed"
        }
      ],
      "positiveNegativeDisjointness": "positive object must pass with zero failures; after applying exactly this patch the validator must produce exactly the singleton expectedFailure and no positive interpretation",
      "recomputeDigestAfterMutation": true,
      "validatorOutcome": "invalid-exact-singleton"
    },
    {
      "expectedFailure": "reference-copy-economic-effect",
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-REFERENCE-ECONOMIC",
      "mutation": "mutation executable exact: NEG-REFERENCE-ECONOMIC applies mutationPatch then optionally reseals digest according to recomputeDigestAfterMutation",
      "mutationPatch": [
        {
          "key": "equation",
          "match": {
            "id": "INV-REFERENCE-COPY"
          },
          "op": "set-in-matching",
          "path": [
            "contract",
            "boundaryInvariantMatrix"
          ],
          "value": "reference rows may carry economic effect"
        }
      ],
      "positiveNegativeDisjointness": "positive object must pass with zero failures; after applying exactly this patch the validator must produce exactly the singleton expectedFailure and no positive interpretation",
      "recomputeDigestAfterMutation": true,
      "validatorOutcome": "invalid-exact-singleton"
    },
    {
      "expectedFailure": "compressed-logical-digest-confusion",
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-COMPRESSED-LOGICAL-CONFUSION",
      "mutation": "mutation executable exact: NEG-COMPRESSED-LOGICAL-CONFUSION applies mutationPatch then optionally reseals digest according to recomputeDigestAfterMutation",
      "mutationPatch": [
        {
          "op": "set",
          "path": [
            "contract",
            "archiveDigestEquations",
            "compressedVsLogicalRule"
          ],
          "value": "compressed digest may substitute logical digest"
        }
      ],
      "positiveNegativeDisjointness": "positive object must pass with zero failures; after applying exactly this patch the validator must produce exactly the singleton expectedFailure and no positive interpretation",
      "recomputeDigestAfterMutation": true,
      "validatorOutcome": "invalid-exact-singleton"
    }
  ],
  "ownerDependenciesRecordedNotClosed": [
    "actual registry revision/enrollment remains future registry lane plus owner/ratified revalidation",
    "XG-06 evidence trust/custody"
  ],
  "ownerRowsNotClosed": [
    "EM7P-SUP-05",
    "EM7P-SUP-06",
    "EM7P-SUP-07B"
  ],
  "productionGo": false,
  "r1HoleAdjudications": [
    {
      "acceptanceTest": {
        "exactFieldRefs": [
          "contract.archiveDigestEquations",
          "contract.trustChainObjectContract",
          "contract.formatMatrix[*].digestBinding"
        ],
        "missingExternalArtifacts": [
          {
            "artifactRef": "registry-ratified-format-enrollment",
            "reason": "archive/digest equations are not registry-ratified"
          }
        ],
        "oracleRefs": [
          "internal-negative:NEG-EMPTY-DIGEST",
          "internal-negative:NEG-COMPRESSED-LOGICAL-CONFUSION",
          "golden-vector:GV-03-zero-row-archive"
        ],
        "requirement": "accept archive digest equations only when empty input, compressed-vs-logical, and zero-row archive oracles fail/pass exactly"
      },
      "evidenceBoundary": "design-candidate-only",
      "holeId": "E7R1-06",
      "status": "DESIGN-SCHEMA-PORTION"
    },
    {
      "acceptanceTest": {
        "exactFieldRefs": [
          "contract.boundaryInvariantMatrix[*].equation",
          "contract.boundaryInvariantMatrix[*].failureCode",
          "contract.boundaryInvariantMatrix[*].grain"
        ],
        "missingExternalArtifacts": [
          {
            "artifactRef": "runtime-invariant-evaluation-evidence",
            "reason": "invariant algebra lacks runtime evaluated evidence"
          }
        ],
        "oracleRefs": [
          "internal-negative:NEG-REFERENCE-ECONOMIC",
          "golden-vector:GV-02-invariant"
        ],
        "requirement": "accept invariant algebra only when exact equations bind economicEffect=0 and ledgerAuthority=false"
      },
      "evidenceBoundary": "design-candidate-only",
      "holeId": "E7R1-09",
      "status": "DESIGN-SCHEMA-PORTION"
    },
    {
      "acceptanceTest": {
        "exactFieldRefs": [
          "contract.registryEnrollment",
          "contract.artifactRows",
          "contract.formatMatrix[*].mediaType",
          "contract.formatMatrix[*].artifactVersion",
          "contract.formatMatrix[*].canonicalization"
        ],
        "missingExternalArtifacts": [
          {
            "artifactRef": "ratified-registry-amendment",
            "reason": "registry amendment remains lane-attested and unratified"
          },
          {
            "artifactRef": "owner-family-upgrade-decision",
            "reason": "normalization/family upgrade is owner-bound"
          }
        ],
        "oracleRefs": [
          "internal-negative:NEG-ENROLLED-CLAIM",
          "golden-vector:GV-01-artifact-row"
        ],
        "requirement": "accept registry design matrix only when enrollment remains unclaimed and each format row has controlled media type/version/canonicalization"
      },
      "evidenceBoundary": "design-candidate-only",
      "holeId": "E7R1-23-design-matrix-portion",
      "status": "OWNER-BOUND"
    }
  ],
  "r1HolesAddressedInDesignCandidate": [
    "E7R1-06-DESIGN-SCHEMA-PORTION",
    "E7R1-09-DESIGN-SCHEMA-PORTION",
    "E7R1-23-design-matrix-portion-OWNER-BOUND"
  ],
  "registryIntegration": {
    "artifactVersion": "r1-r4-remediation-2026-12",
    "canonicalizationDialectRegistration": "unregistered-at-registry-r14; amendment draft proposes exact family-scoped dialect override and does not claim registration",
    "contentIdentityRule": "markdown document identity is external SHA-256 over git blob content bytes; embedded machinePayloadDigestSha256 is a validation self-digest only and is not artifactContentId",
    "enrollmentModel": "dependency-documents-plus-disjoint-deferred-artifact-rows",
    "mediaTypeDisposition": "markdown with embedded machine JSON is a git-tracked dependency document, not a registry canonical JSON artifact envelope",
    "registryAmendmentRef": "docs/ops/em7p-sup/em7p-sup-registry-amendment-draft-r1-2026-12.json",
    "registryRevalidationArtifactRef": "docs/ops/em7p-sup/em7p-sup-registry-revalidation-r1-2026-12.json",
    "registryRevalidationPath": [
      "classify redesign semantic movement as amendment candidate",
      "update dependency manifest redesign pin to evaluated final git blob digest in a registry lane",
      "record five em7p-sup markdown paths as added dependency paths with external blob digests at the evaluated commit",
      "run registry candidate revalidation executor and transcript",
      "keep em7plus-proposal-formats deferred-out-of-scope until owner/ratified registry upgrade",
      "do not silently upgrade normalization state or family effects"
    ],
    "revisionEffect": "amend-document-in-place within lane; no registry row effect until explicit registry amendment ratified; supersedes r1-templatefix-2026-12 machine template; supersededBy absent",
    "selfEmbeddedDigestException": "explicit template exception: self-exclusion is root-only machinePayloadDigestSha256 for logical payload validation; it does not satisfy or replace registry external content identity"
  },
  "rowId": "EM7P-SUP-03",
  "schemaVersion": "em7p-sup03-artifact-format-registry.v4",
  "xgRowsNotDecided": "XG-01..XG-28"
}
```

## Canonicalization dan golden evidence

Canonicalization authority independen adalah `docs/ops/em7p-sup/em7p-canonical-json-r1-spec-2026-12.md`. Machine object di atas mereferensikan spec itu; validator hanya executor, bukan authority. Digest logical payload exact memakai domain separator byte sequence hex `656d37706c75732f616d656e646d656e742d7061796c6f61642f763200` dan root-only exclusion `machinePayloadDigestSha256`. `baselineRedesignGitBlobSha256` berarti SHA-256 lowercase hex atas exact git blob content bytes, excluding git object header.

Digest dokumen amendment untuk closure/registry adapter adalah SHA-256 lowercase hex atas git blob content bytes file markdown ini. Digest itu external dan tidak ditanam circular dalam file. `machinePayloadDigestSha256` adalah validation self-digest logical payload, bukan registry `artifactContentId`.

Registry integration model explicit: file ini dependency-document git-tracked, bukan registry artifact row canonical JSON. Future canonical artifact rows berada disjoint di draft amendment SUP-03. Dialect `em7plus-canonical-json-r1` belum registered; tidak ada enrollment/family upgrade claim.

## Dependencies yang sengaja tidak ditutup

EM7P-SUP-05/06/07B tetap OWNER rows; XG-01..XG-28 tetap undecided. Artefak ini tidak membuka freeze, tidak memberi implementation dispatch, dan tidak memberi production authorization.

## Verdict row

`PARTIAL-DESIGN-CANDIDATE-CLOSURE-EVIDENCE-INCOMPLETE`.
