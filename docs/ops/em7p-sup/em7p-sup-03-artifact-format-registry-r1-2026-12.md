# EM7P-SUP-03 — artifact and format registry R1

Tanggal: 2026-12
Status: **design-authoritative docs-only ROUND-2; contract candidate; implementation freeze tetap tertutup; bukan owner approval; bukan independent-review READY-INTEGRATE; bukan implementation-ready; bukan production GO**

Row `EM7P-SUP-03` adalah DESIGN-AUTHORITATIVE. Block `json-machine` adalah satu-satunya machine authority untuk amendment ini; prose adalah ringkasan non-authoritative. Tidak ada addendum-supersede: redesign target diamendemen in-place dan menunjuk file ini sebagai authority tunggal untuk topik row tersebut.

## Closure scope

Amendment ini menutup versioned artifact registry/format matrix yang enrollment-ready ke registry v1 mechanics, per-stage archive/digest/trust-chain equations, canonical empty digest behavior, dan boundary-aware invariant algebra machine-checkable. Ia tidak mengklaim registry sudah enrolled atau family normalization sudah upgraded.

## Normative design amendment

Rows didaftarkan sebagai `deferred-out-of-scope` dalam matrix enrollment-ready karena lane ini tidak boleh meng-upgrade normalizationState family tanpa owner/ratified revalidation. Yang ditutup di sini adalah machine format/identity matrix dan equations; enrollment aktual tetap memerlukan registry revision/revalidation lane.

## Machine contract authoritative

```json-machine
{
  "authorityClass": "DESIGN-AUTHORITATIVE",
  "canonicalization": {
    "arrays": "ordered and significant; no implicit sorting",
    "charset": "UTF-8 without BOM; malformed UTF-8 fail-closed",
    "literals": "true, false, null lowercase exact; null is meaningful only where recursive shape type is null",
    "mediaType": "application/vnd.em7plus.canonical-json-v2",
    "newline": "no LF or CR bytes are produced inside canonical JSON payload; digest pre-image has no trailing LF",
    "numbers": "JSON integers only in range [-(2^53)+1,(2^53)-1], no leading zero, negative zero forbidden; non-integer/measured decimals must be decimal strings; NaN/Infinity invalid",
    "objectKeys": "ASCII keys only; sorted ascending by UTF-8 bytes (equivalently Unicode scalar order for ASCII); duplicate keys fail-closed at parse",
    "profile": "em7plus-canonical-json-r2",
    "strings": "Unicode scalar values encoded literally as UTF-8 except quotation mark, reverse solidus, and U+0000..U+001F; solidus is not escaped; shortest escaping exact: quote/backslash escaped; backspace/tab/LF/formfeed/CR use shorthand escapes; other controls use lowercase \\u00xx; unpaired surrogates invalid",
    "trailingBytes": "none after closing root brace",
    "whitespace": "no insignificant whitespace: exactly one canonical byte form using separators comma/colon with no spaces"
  },
  "closureAdapter": {
    "adapterSchema": "em7p-sup-closure-adapter.v2",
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
  "closureDisposition": "CONTRACT-CANDIDATE-MACHINE-VALIDATION-PENDING",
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
        "mediaType": "canonicalization specification",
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
        "mediaType": "canonical JSON",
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
        "mediaType": "canonical JSON",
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
        "mediaType": "canonical JSON",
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
        "mediaType": "canonical JSONL row",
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
        "mediaType": "gzip JSONL bytes plus sidecar",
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
        "mediaType": "canonical JSON",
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
        "mediaType": "canonical JSON",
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
        "mediaType": "canonical JSON",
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
        "mediaType": "canonical JSON stdout/file",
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
        "mediaType": "canonical JSON",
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
        "mediaType": "canonical JSON",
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
        "mediaType": "canonical JSON",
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
        "mediaType": "canonical JSON",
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
        "mediaType": "canonical JSON",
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
        "mediaType": "canonical JSON transcript",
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
      "enrollmentState": "ENROLLMENT-READY-AS-DEFERRED-ROWS-NOT-ENROLLED",
      "familyId": "em7plus-proposal-formats",
      "noEnrollmentClaim": true,
      "ownerOrRatifiedRevalidationRequiredForUpgrade": true,
      "postRatificationFamilyNormalizationStateCandidate": "contract-exact-candidate",
      "registryCandidateRevisionAtDesign": "r14",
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
    "baselineRedesignGitBlobSha256": "9c3a2936e2ea564cb03a0b429c4ac610172f088ee14b1a2f8ac64dc7794a8629",
    "baselineRedesignGitBlobSha256Rule": "SHA-256 lowercase hex over git blob content bytes of targetPath at baseline commit, excluding git object header",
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
  "machinePayloadDigestSha256": "5f6ae881d69109e7347b30f06316f6ff66c01f5fc14efd7b05adaf7d817970a8",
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
              "type": "string"
            },
            "chunkCompressedDigest": {
              "type": "string"
            },
            "chunkLogicalBytes": {
              "type": "string"
            },
            "chunkLogicalDigest": {
              "type": "string"
            },
            "compressedVsLogicalRule": {
              "type": "string"
            },
            "emptyArchiveDigest": {
              "type": "string"
            },
            "manifestDigest": {
              "type": "string"
            },
            "replayEquation": {
              "type": "string"
            },
            "rowChainDigest": {
              "type": "string"
            },
            "rowLineDigest": {
              "type": "string"
            },
            "rowObjectCardinality": {
              "type": "string"
            },
            "rowObjectRequiredFields": {
              "items": {
                "type": "string"
              },
              "maxItems": 8,
              "minItems": 8,
              "ordered": true,
              "type": "array"
            },
            "rowOrdering": {
              "type": "string"
            },
            "typedRowDigestAlgorithm": {
              "type": "string"
            },
            "wholePayloadDigest": {
              "type": "string"
            },
            "zeroRowShape": {
              "type": "string"
            }
          },
          "requiredExactly": [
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
                    "type": "string"
                  },
                  "artifactSchema": {
                    "type": "string"
                  },
                  "custodyFamily": {
                    "type": "string"
                  },
                  "familyId": {
                    "type": "string"
                  },
                  "matrixRoleText": {
                    "type": "string"
                  },
                  "normalizationState": {
                    "type": "string"
                  },
                  "registrySection": {
                    "type": "string"
                  },
                  "roleAnnotations": {
                    "items": {
                      "type": "string"
                    },
                    "maxItems": 1,
                    "minItems": 1,
                    "ordered": true,
                    "type": "array"
                  },
                  "rowId": {
                    "type": "string"
                  }
                },
                "requiredExactly": [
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
                    "type": "string"
                  },
                  "artifactSchema": {
                    "type": "string"
                  },
                  "custodyFamily": {
                    "type": "string"
                  },
                  "familyId": {
                    "type": "string"
                  },
                  "matrixRoleText": {
                    "type": "string"
                  },
                  "normalizationState": {
                    "type": "string"
                  },
                  "registrySection": {
                    "type": "string"
                  },
                  "roleAnnotations": {
                    "items": {
                      "type": "string"
                    },
                    "maxItems": 2,
                    "minItems": 2,
                    "ordered": true,
                    "type": "array"
                  },
                  "rowId": {
                    "type": "string"
                  }
                },
                "requiredExactly": [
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
                    "type": "string"
                  },
                  "artifactSchema": {
                    "type": "string"
                  },
                  "custodyFamily": {
                    "type": "string"
                  },
                  "familyId": {
                    "type": "string"
                  },
                  "matrixRoleText": {
                    "type": "string"
                  },
                  "normalizationState": {
                    "type": "string"
                  },
                  "registrySection": {
                    "type": "string"
                  },
                  "roleAnnotations": {
                    "items": {
                      "type": "string"
                    },
                    "maxItems": 3,
                    "minItems": 3,
                    "ordered": true,
                    "type": "array"
                  },
                  "rowId": {
                    "type": "string"
                  }
                },
                "requiredExactly": [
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
                    "type": "string"
                  },
                  "artifactSchema": {
                    "type": "string"
                  },
                  "custodyFamily": {
                    "type": "string"
                  },
                  "familyId": {
                    "type": "string"
                  },
                  "matrixRoleText": {
                    "type": "string"
                  },
                  "normalizationState": {
                    "type": "string"
                  },
                  "registrySection": {
                    "type": "string"
                  },
                  "roleAnnotations": {
                    "maxItems": 0,
                    "minItems": 0,
                    "ordered": true,
                    "type": "array"
                  },
                  "rowId": {
                    "type": "string"
                  }
                },
                "requiredExactly": [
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
                "type": "object"
              }
            ]
          },
          "maxItems": 16,
          "minItems": 16,
          "ordered": true,
          "type": "array"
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
                    "type": "string"
                  },
                  "equation": {
                    "type": "string"
                  },
                  "failureCode": {
                    "type": "string"
                  },
                  "fallbackFullCoverageEquation": {
                    "type": "string"
                  },
                  "grain": {
                    "type": "string"
                  },
                  "id": {
                    "type": "string"
                  },
                  "negativeOracleIds": {
                    "items": {
                      "type": "string"
                    },
                    "maxItems": 1,
                    "minItems": 1,
                    "ordered": true,
                    "type": "array"
                  }
                },
                "requiredExactly": [
                  "domain",
                  "equation",
                  "failureCode",
                  "fallbackFullCoverageEquation",
                  "grain",
                  "id",
                  "negativeOracleIds"
                ],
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
                    "type": "string"
                  },
                  "equation": {
                    "type": "string"
                  },
                  "failureCode": {
                    "type": "string"
                  },
                  "fallbackFullCoverageEquation": {
                    "type": "string"
                  },
                  "grain": {
                    "type": "string"
                  },
                  "id": {
                    "type": "string"
                  },
                  "negativeOracleIds": {
                    "items": {
                      "type": "string"
                    },
                    "maxItems": 2,
                    "minItems": 2,
                    "ordered": true,
                    "type": "array"
                  }
                },
                "requiredExactly": [
                  "domain",
                  "equation",
                  "failureCode",
                  "fallbackFullCoverageEquation",
                  "grain",
                  "id",
                  "negativeOracleIds"
                ],
                "type": "object"
              }
            ]
          },
          "maxItems": 9,
          "minItems": 9,
          "ordered": true,
          "type": "array"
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
                "type": "string"
              },
              "artifactSchema": {
                "type": "string"
              },
              "artifactVersion": {
                "type": "string"
              },
              "canonicalization": {
                "type": "string"
              },
              "cardinality": {
                "type": "string"
              },
              "consumer": {
                "type": "string"
              },
              "digestBinding": {
                "type": "string"
              },
              "failureBehavior": {
                "type": "string"
              },
              "mediaType": {
                "type": "string"
              },
              "ordering": {
                "type": "string"
              },
              "producer": {
                "type": "string"
              },
              "unknownFieldPolicy": {
                "type": "string"
              }
            },
            "requiredExactly": [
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
            "type": "object"
          },
          "maxItems": 16,
          "minItems": 16,
          "ordered": true,
          "type": "array"
        },
        "registryEnrollment": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "addedPathsExpectedSorted",
            "addedPathsRule",
            "currentFamilyNormalizationState",
            "enrollmentState",
            "familyId",
            "noEnrollmentClaim",
            "ownerOrRatifiedRevalidationRequiredForUpgrade",
            "postRatificationFamilyNormalizationStateCandidate",
            "registryCandidateRevisionAtDesign",
            "targetRegistryPath"
          ],
          "properties": {
            "addedPathsExpectedSorted": {
              "items": {
                "type": "string"
              },
              "maxItems": 5,
              "minItems": 5,
              "ordered": true,
              "type": "array"
            },
            "addedPathsRule": {
              "type": "string"
            },
            "currentFamilyNormalizationState": {
              "type": "string"
            },
            "enrollmentState": {
              "type": "string"
            },
            "familyId": {
              "type": "string"
            },
            "noEnrollmentClaim": {
              "type": "boolean"
            },
            "ownerOrRatifiedRevalidationRequiredForUpgrade": {
              "type": "boolean"
            },
            "postRatificationFamilyNormalizationStateCandidate": {
              "type": "string"
            },
            "registryCandidateRevisionAtDesign": {
              "type": "string"
            },
            "targetRegistryPath": {
              "type": "string"
            }
          },
          "requiredExactly": [
            "addedPathsExpectedSorted",
            "addedPathsRule",
            "currentFamilyNormalizationState",
            "enrollmentState",
            "familyId",
            "noEnrollmentClaim",
            "ownerOrRatifiedRevalidationRequiredForUpgrade",
            "postRatificationFamilyNormalizationStateCandidate",
            "registryCandidateRevisionAtDesign",
            "targetRegistryPath"
          ],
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
              "type": "string"
            },
            "chainHeadRule": {
              "type": "string"
            },
            "digestRefShape": {
              "type": "string"
            },
            "evidenceRefShape": {
              "type": "string"
            },
            "nestedObjectRule": {
              "type": "string"
            }
          },
          "requiredExactly": [
            "artifactObjectShape",
            "chainHeadRule",
            "digestRefShape",
            "evidenceRefShape",
            "nestedObjectRule"
          ],
          "type": "object"
        }
      },
      "requiredExactly": [
        "archiveDigestEquations",
        "artifactRows",
        "boundaryInvariantMatrix",
        "formatMatrix",
        "registryEnrollment",
        "trustChainObjectContract"
      ],
      "type": "object"
    },
    "enumValues": {
      "closureDisposition": [
        "CONTRACT-CANDIDATE-MACHINE-VALIDATION-PENDING"
      ],
      "failureTokens": [
        "compressed-logical-digest-confusion",
        "empty-digest-not-absent",
        "enum-violation",
        "machine-payload-digest-mismatch",
        "reference-copy-economic-effect",
        "unverified-registry-enrollment-claim"
      ]
    },
    "enumVersions": {
      "canonicalization": "em7plus-canonical-json-r2",
      "closureDisposition": "em7p-sup-closure-disposition.v2",
      "failureTokens": "em7p-sup-failure-tokens.v2",
      "machineSchema": "em7p-sup-machine-schema.v2"
    },
    "ordering": "arrays are ordered exactly as canonical object; sorting is semantic only where a named contract field explicitly says sorted",
    "root": {
      "additionalProperties": "fail-closed",
      "keysExactly": [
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
        "r1HolesAddressedInDesignCandidate",
        "registryIntegration",
        "rowId",
        "schemaVersion",
        "xgRowsNotDecided"
      ],
      "requiredExactly": [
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
        "r1HolesAddressedInDesignCandidate",
        "registryIntegration",
        "rowId",
        "schemaVersion",
        "xgRowsNotDecided"
      ],
      "type": "object"
    },
    "rootNullability": "no root field may be null",
    "schemaVersion": "em7p-sup-machine-schema.v2",
    "unknownFields": "fail-closed at root, canonicalization, closureAdapter, registryIntegration, negativeExpectations entries, and every object inside contractShape; validators must not ignore unknown keys"
  },
  "negativeExpectations": [
    {
      "expectedFailure": "machine-payload-digest-mismatch",
      "failureTokenVersion": "em7p-sup-failure-tokens.v2",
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
      "expectedFailure": "enum-violation",
      "failureTokenVersion": "em7p-sup-failure-tokens.v2",
      "id": "NEG-ENUM",
      "mutation": "",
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
      "failureTokenVersion": "em7p-sup-failure-tokens.v2",
      "id": "NEG-ENROLLED-CLAIM",
      "mutation": "",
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
      "failureTokenVersion": "em7p-sup-failure-tokens.v2",
      "id": "NEG-EMPTY-DIGEST",
      "mutation": "",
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
      "failureTokenVersion": "em7p-sup-failure-tokens.v2",
      "id": "NEG-REFERENCE-ECONOMIC",
      "mutation": "",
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
      "failureTokenVersion": "em7p-sup-failure-tokens.v2",
      "id": "NEG-COMPRESSED-LOGICAL-CONFUSION",
      "mutation": "",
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
  "r1HolesAddressedInDesignCandidate": [
    "E7R1-06",
    "E7R1-09",
    "E7R1-23-design-matrix-portion"
  ],
  "registryIntegration": {
    "artifactVersion": "r1-templatefix-2026-12",
    "canonicalizationDialectRegistration": "em7plus-canonical-json-r2 is proposed by this amendment family but is not registered in registry v1; registry artifact-row enrollment requires explicit dialect amendment",
    "contentIdentityRule": "markdown document identity is external SHA-256 over git blob content bytes; embedded machinePayloadDigestSha256 is a validation self-digest only and is not artifactContentId",
    "enrollmentModel": "dependency-document-not-registry-artifact-row",
    "mediaTypeDisposition": "markdown with embedded machine JSON is a git-tracked dependency document, not a registry canonical JSON artifact envelope",
    "registryRevalidationPath": [
      "classify redesign semantic movement as amendment candidate",
      "update dependency manifest redesign pin to evaluated final git blob digest in a registry lane",
      "record five em7p-sup markdown paths as added dependency paths with external blob digests at the evaluated commit",
      "run registry candidate revalidation executor and transcript",
      "keep em7plus-proposal-formats deferred-out-of-scope until owner/ratified registry upgrade",
      "do not silently upgrade normalization state or family effects"
    ],
    "revisionEffect": "amend-document-in-place; add-row none; supersedes absent; supersededBy absent",
    "selfEmbeddedDigestException": "explicit template exception: self-exclusion is root-only machinePayloadDigestSha256 for logical payload validation; it does not satisfy or replace registry external content identity"
  },
  "rowId": "EM7P-SUP-03",
  "schemaVersion": "em7p-sup03-artifact-format-registry.v2",
  "xgRowsNotDecided": "XG-01..XG-28"
}
```

## Canonicalization dan golden evidence

Canonicalization authority adalah `em7plus-canonical-json-r2` sesuai object machine di atas. Digest logical payload exact:

`SHA256(UTF8("em7plus/amendment-payload/v2" || 0x00) || canonicalJsonBytes(root object dengan root field machinePayloadDigestSha256 absent))`

Exclusion hanya root field `machinePayloadDigestSha256`; field digest nested tidak pernah dikecualikan. Tidak ada trailing LF/padding/domain tambahan sesudah canonical bytes. `machinePayloadDigestSha256` adalah validation self-digest logical payload, bukan registry `artifactContentId`.

Digest dokumen amendment untuk closure/registry adapter adalah SHA-256 lowercase hex atas git blob content bytes file markdown ini. Digest itu external dan dihitung validator/transcript; ia tidak ditanam di dalam file karena circular.

Golden-vector bytes adalah tepat isi satu baris `canonicalBytes`; tidak ada LF dalam payload. Positive/negative fixture machine-enumerable berada pada `negativeExpectations[].mutationPatch`; semantic negative menormalkan digest setelah mutation hanya bila `recomputeDigestAfterMutation=true`, sedangkan `NEG-DIGEST` sengaja tidak menormalkan digest. Validator sentral harus menolak vocabulary `CLOSED*` pada artifact sendiri bila digest/schema/golden/negative tidak pass.

Registry integration model: file ini dependency-document git-tracked, bukan registry artifact row canonical JSON. `em7plus-canonical-json-r2` belum registered di registry v1; amendment/revalidation path exact ada pada `registryIntegration.registryRevalidationPath` dan tidak diam-diam meng-upgrade family/registry state.

## Dependencies yang sengaja tidak ditutup

EM7P-SUP-05/06/07B tetap OWNER rows; XG-01..XG-28 tetap undecided. Artefak ini tidak membuka freeze, tidak memberi implementation dispatch, dan tidak memberi production authorization.

## Verdict row

`CONTRACT-CANDIDATE-MACHINE-VALIDATION-PENDING`.
