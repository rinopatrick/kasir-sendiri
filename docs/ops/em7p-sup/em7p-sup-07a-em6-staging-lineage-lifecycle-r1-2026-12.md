# EM7P-SUP-07A — EM6 staging lineage lifecycle R1

Tanggal: 2026-12
Status: **design-authoritative docs-only ROUND-2; contract candidate; implementation freeze tetap tertutup; bukan owner approval; bukan independent-review READY-INTEGRATE; bukan implementation-ready; bukan production GO**

Row `EM7P-SUP-07A` adalah DESIGN-AUTHORITATIVE. Block `json-machine` adalah satu-satunya machine authority untuk amendment ini; prose adalah ringkasan non-authoritative. Tidak ada addendum-supersede: redesign target diamendemen in-place dan menunjuk file ini sebagai authority tunggal untuk topik row tersebut.

## Closure scope

Amendment ini menutup technical migration-state/cleanup evidence schema, EM6 staging/lineage lifecycle dan drop-timing constraints, serta workspace/fencing/resume identity lintas stage. Tidak ada automatic drop; technical eligibility tidak pernah sama dengan owner permission.

## Normative design amendment

Workspace adalah per-stage sidecar dan bukan cross-stage authority. Resume hanya valid untuk fence token identical plus artifact-bound checkpoint. Cross-stage handoff hanya sealed target artifact refs plus chain evidence manifest digest. Staging EM6 tetap preserved sampai EM10 final verification, archive export binding, consumer inventory kosong, cleanup evidence sealed, dan owner retention/privacy decisions ada.

## Machine contract authoritative

```json-machine
{
  "authorityClass": "DESIGN-AUTHORITATIVE",
  "canonicalization": {
    "arrays": "ordered and significant",
    "charset": "UTF-8 no BOM",
    "duplicateKeys": "fail-closed",
    "newline": "none in canonical payload",
    "numbers": "safe integer JSON numbers only; measured decimals are decimal strings",
    "objectKeys": "sorted by UTF-16 code unit",
    "profile": "em7plus-canonical-json-r1",
    "strings": "byte-preserving Unicode, no normalization"
  },
  "closureDisposition": "CLOSED-CONTRACT-CANDIDATE-NOT-IMPLEMENTATION-AUTHORIZATION",
  "contract": {
    "cleanupEvidenceSchema": {
      "artifactSchema": "em7plus-migration-state-cleanup-evidence.v1",
      "entryDigestFormula": "sha256(utf8(\"em7plus/cleanup-entry/v1\\0\") || canonical entry object bytes with entryDigestSha256 absent)",
      "entryRequiredFields": [
        "objectName",
        "objectKind",
        "lifecycleState",
        "firstConsumingStage",
        "lastConsumingStage",
        "consumerRefs",
        "preservationReason",
        "dropEligibilityProof",
        "ownerRetentionDecisionRef",
        "archiveBindingRef",
        "observedAtUtcMicros",
        "entryDigestSha256"
      ],
      "evidenceDigestFormula": "sha256(utf8(\"em7plus/cleanup-evidence/v1\\0\") || canonical root object bytes with evidenceDigestSha256 absent)",
      "lifecycleStateEnum": [
        "REQUIRED-INPUT",
        "REBUILD-CONSUMED",
        "VERIFICATION-PRESERVED",
        "CONSUMER-PRESERVED",
        "EXPORT-BOUND",
        "ELIGIBLE-FOR-DROP",
        "DROPPED",
        "QUARANTINED"
      ],
      "objectKindEnum": [
        "staging-table",
        "migration-report-table",
        "external-evidence-artifact",
        "workspace-file",
        "derived-target-file"
      ],
      "requiredRootFields": [
        "schemaVersion",
        "cleanupEvidenceId",
        "chainRunId",
        "environment",
        "installationId",
        "incarnationId",
        "branchSequence",
        "entries",
        "chainEvidenceManifestRef",
        "consumerInventoryDigestSha256",
        "ownerDecisionRefs",
        "evidenceDigestSha256"
      ]
    },
    "consumerMatrix": [
      {
        "consumer": "EM7 rebuild/validation",
        "lastTechnicalUse": "EM7 prefinal validation",
        "requires": [
          "exact_money_em6_movement_staging",
          "exact_money_em6_sale_document_staging",
          "exact_money_em6_payment_allocation_staging",
          "exact_money_em6_cash_session_staging"
        ]
      },
      {
        "consumer": "EM8 predecessor evidence",
        "lastTechnicalUse": "predecessor evidence validation",
        "requires": [
          "exact_money_migration_reports",
          "exact_money_migration_column_reports"
        ]
      },
      {
        "consumer": "EM9 lineage/audit evidence",
        "lastTechnicalUse": "activation readiness evidence",
        "requires": [
          "exact_money_migration_reports",
          "exact_money_migration_rejected_rows"
        ]
      },
      {
        "consumer": "EM10 retirement audit/archive binding",
        "lastTechnicalUse": "EM10 final verification/archive export binding",
        "requires": [
          "exact_money_em6_movement_staging",
          "exact_money_em6_sale_document_staging",
          "exact_money_em6_payment_allocation_staging",
          "exact_money_em6_cash_session_staging",
          "exact_money_migration_reports",
          "exact_money_migration_column_reports",
          "exact_money_migration_rejected_rows"
        ]
      },
      {
        "consumer": "federated lineage/audit",
        "lastTechnicalUse": "owner-controlled audit retention window",
        "requires": [
          "em6 external evidence package/archive descriptors"
        ]
      }
    ],
    "dropTiming": {
      "currentRoundProductionDrop": "forbidden",
      "earliestTechnicalEligibility": "after EM10 final verification, archive export binding, consumer inventory empty, cleanup evidence artifact sealed, and owner retention/privacy decisions present",
      "ownerBlockers": [
        "EM7P-SUP-07B privacy retention",
        "XG-06 evidence trust/custody",
        "XG-17 data retention"
      ],
      "technicalEligibilityIsNotPermission": true
    },
    "lineageEvidenceObjects": [
      "exact_money_migration_reports",
      "exact_money_migration_column_reports",
      "exact_money_migration_rejected_rows",
      "em6 external evidence package/archive descriptors"
    ],
    "stageAttemptStateMachine": {
      "states": [
        "CREATED",
        "INPUT-BOUND",
        "WORKSPACE-OPEN",
        "PREPARE-RUNNING",
        "CHECKPOINTED",
        "PRESEAL-VALIDATED",
        "FINAL-READY",
        "FINAL-COMMITTED",
        "EVIDENCE-SEALED",
        "FAILED-CLOSED",
        "QUARANTINED",
        "DISCARDED"
      ],
      "terminalStates": [
        "EVIDENCE-SEALED",
        "FAILED-CLOSED",
        "QUARANTINED",
        "DISCARDED"
      ],
      "unknownStateRule": "unknown state or transition fail-closed",
      "validTransitionPairs": [
        [
          "CREATED",
          "INPUT-BOUND"
        ],
        [
          "INPUT-BOUND",
          "WORKSPACE-OPEN"
        ],
        [
          "WORKSPACE-OPEN",
          "PREPARE-RUNNING"
        ],
        [
          "PREPARE-RUNNING",
          "CHECKPOINTED"
        ],
        [
          "CHECKPOINTED",
          "PREPARE-RUNNING"
        ],
        [
          "CHECKPOINTED",
          "PRESEAL-VALIDATED"
        ],
        [
          "PRESEAL-VALIDATED",
          "FINAL-READY"
        ],
        [
          "FINAL-READY",
          "FINAL-COMMITTED"
        ],
        [
          "FINAL-COMMITTED",
          "EVIDENCE-SEALED"
        ],
        [
          "PREPARE-RUNNING",
          "FAILED-CLOSED"
        ],
        [
          "CHECKPOINTED",
          "FAILED-CLOSED"
        ],
        [
          "PRESEAL-VALIDATED",
          "FAILED-CLOSED"
        ],
        [
          "FAILED-CLOSED",
          "QUARANTINED"
        ],
        [
          "QUARANTINED",
          "DISCARDED"
        ],
        [
          "EVIDENCE-SEALED",
          "DISCARDED"
        ]
      ]
    },
    "stagingLifecycle": {
      "dropForbiddenInCurrentRound": true,
      "noAutomaticDrop": true,
      "states": [
        "REQUIRED-INPUT",
        "REBUILD-CONSUMED",
        "VERIFICATION-PRESERVED",
        "CONSUMER-PRESERVED",
        "EXPORT-BOUND",
        "ELIGIBLE-FOR-DROP",
        "DROPPED",
        "QUARANTINED"
      ],
      "validTransitionPairs": [
        [
          "REQUIRED-INPUT",
          "REBUILD-CONSUMED"
        ],
        [
          "REBUILD-CONSUMED",
          "VERIFICATION-PRESERVED"
        ],
        [
          "VERIFICATION-PRESERVED",
          "CONSUMER-PRESERVED"
        ],
        [
          "CONSUMER-PRESERVED",
          "EXPORT-BOUND"
        ],
        [
          "EXPORT-BOUND",
          "ELIGIBLE-FOR-DROP"
        ],
        [
          "ELIGIBLE-FOR-DROP",
          "DROPPED"
        ],
        [
          "REQUIRED-INPUT",
          "QUARANTINED"
        ],
        [
          "REBUILD-CONSUMED",
          "QUARANTINED"
        ],
        [
          "VERIFICATION-PRESERVED",
          "QUARANTINED"
        ],
        [
          "CONSUMER-PRESERVED",
          "QUARANTINED"
        ],
        [
          "EXPORT-BOUND",
          "QUARANTINED"
        ]
      ]
    },
    "stagingObjects": [
      "exact_money_em6_movement_staging",
      "exact_money_em6_sale_document_staging",
      "exact_money_em6_payment_allocation_staging",
      "exact_money_em6_cash_session_staging"
    ],
    "workspaceIdentityContract": {
      "artifactSchema": "em7plus-stage-workspace-descriptor.v1",
      "chainRunIdRule": "stable across one EM6 through EM10 chain attempt family",
      "crossStageHandoffRule": "only sealed target artifact refs plus chain evidence manifest digest cross stages; workspace content never implicitly authorizes next stage",
      "executionBindingHashFormula": "sha256(utf8(\"em7plus/execution-binding/v1\\0\") || raw32(inputBindingHash) || canonical execution contract artifact bytes)",
      "fenceTokenDigestFormula": "sha256(utf8(\"em7plus/fence-token/v1\\0\") || canonical fence token object bytes)",
      "fenceTokenFields": [
        "chainRunId",
        "stage",
        "attemptEpoch",
        "inputBindingHash",
        "executionBindingHash"
      ],
      "inputBindingHashFormula": "sha256(utf8(\"em7plus/input-binding/v1\\0\") || canonical input inventory artifact bytes)",
      "resumeRule": "resume is valid only for same fence token plus artifact-bound checkpoint; any input/contract/environment/schema mismatch requires new attemptEpoch",
      "stageAttemptIdRule": "unique per stage and attemptEpoch",
      "workspacePlacement": "per-stage sidecar SQLite file outside artifact root authority; never runtime overlay",
      "workspaceReuseRule": "no implicit cross-stage reuse; reuse inside same stage requires exact fence equality"
    }
  },
  "designAmendment": {
    "amendmentArtifactPath": "docs/ops/em7p-sup/em7p-sup-07a-em6-staging-lineage-lifecycle-r1-2026-12.md",
    "baselineRedesignGitBlobSha256": "ab3976b0364d3dd4dd9cd6ec4751c66b6f64160d1424b80e991a7410a7e9bc60",
    "digestAlgorithm": "em7plus-amendment-payload-digest-v1",
    "targetPath": "docs/ops/em7plus-scale-redesign-2026-12.md"
  },
  "goldenVectors": [
    {
      "canonicalBytes": "{\"dropAllowed\":false,\"lifecycleState\":\"VERIFICATION-PRESERVED\",\"objectName\":\"exact_money_em6_movement_staging\"}",
      "id": "GV-01-lifecycle",
      "sha256": "7c667e3ed5db55ce28246e376f0277cdb0d2676e8dd2fae612c46e34a3058d54",
      "value": {
        "dropAllowed": false,
        "lifecycleState": "VERIFICATION-PRESERVED",
        "objectName": "exact_money_em6_movement_staging"
      }
    },
    {
      "canonicalBytes": "{\"attemptEpoch\":1,\"chainRunId\":\"chain-example\",\"executionBindingHash\":\"hex64-placeholder-shape-only\",\"inputBindingHash\":\"hex64-placeholder-shape-only\",\"stage\":\"EM7\"}",
      "id": "GV-02-fence-token",
      "sha256": "2f2997002f52f3835a0c3c214a5ae5bcfc9bf3b400fcd4579b2fd30e48a1d7ba",
      "value": {
        "attemptEpoch": 1,
        "chainRunId": "chain-example",
        "executionBindingHash": "hex64-placeholder-shape-only",
        "inputBindingHash": "hex64-placeholder-shape-only",
        "stage": "EM7"
      }
    },
    {
      "canonicalBytes": "{\"dropEligibilityProof\":null,\"lifecycleState\":\"CONSUMER-PRESERVED\",\"objectName\":\"exact_money_em6_sale_document_staging\",\"ownerRetentionDecisionRef\":null}",
      "id": "GV-03-cleanup-entry",
      "sha256": "a1a9cc08e02fa8e328be768cff34a7e2512adc90eb3caca554cde05b3a9b39c0",
      "value": {
        "dropEligibilityProof": null,
        "lifecycleState": "CONSUMER-PRESERVED",
        "objectName": "exact_money_em6_sale_document_staging",
        "ownerRetentionDecisionRef": null
      }
    }
  ],
  "implementationAuthorization": false,
  "machinePayloadDigestSha256": "72a693558b7ac13fd6e9daf9f4ff64297ca45ca12937919ab67b20a457436bc3",
  "negativeExpectations": [
    {
      "expectedFailure": "machine-payload-digest-mismatch",
      "id": "NEG-DIGEST",
      "mutation": "change payload bytes without recomputing digest"
    },
    {
      "expectedFailure": "enum-violation",
      "id": "NEG-ENUM",
      "mutation": "set a closed enum to an unknown token"
    },
    {
      "expectedFailure": "automatic-staging-drop-forbidden",
      "id": "NEG-AUTO-DROP",
      "mutation": "drop EM6 staging automatically after rebuild consumption"
    },
    {
      "expectedFailure": "resume-binding-mismatch",
      "id": "NEG-CROSS-RESUME",
      "mutation": "resume changed input or execution binding under same attemptEpoch"
    },
    {
      "expectedFailure": "owner-retention-overclaim",
      "id": "NEG-OWNER-ROW-OVERCLAIM",
      "mutation": "treat technical drop eligibility as owner retention permission"
    },
    {
      "expectedFailure": "workspace-not-cross-stage-authority",
      "id": "NEG-WORKSPACE-AUTHORITY",
      "mutation": "use workspace content as cross-stage authority instead of sealed artifact refs"
    }
  ],
  "ownerDependenciesRecordedNotClosed": [
    "EM7P-SUP-07B privacy/retention remains OWNER-open",
    "XG-06 evidence trust/custody",
    "XG-17 data retention"
  ],
  "ownerRowsNotClosed": [
    "EM7P-SUP-05",
    "EM7P-SUP-06",
    "EM7P-SUP-07B"
  ],
  "productionGo": false,
  "r1HolesClosed": [
    "E7R1-07",
    "E7R1-08-sequencing-evidence-portion",
    "staging-lineage-lifecycle-supplement"
  ],
  "rowId": "EM7P-SUP-07A",
  "schemaVersion": "em7p-sup07a-em6-staging-lineage-lifecycle.v1",
  "xgRowsNotDecided": "XG-01..XG-28"
}
```

## Canonicalization dan golden evidence

Golden-vector bytes adalah tepat isi satu baris `canonicalBytes`; tidak ada LF dalam payload. Digest machine payload adalah SHA-256 atas canonical JSON object dengan field `machinePayloadDigestSha256` absent. Formula domain-separated exact didefinisikan dan dieksekusi oleh unified strict validator pada consistency sweep terkonsolidasi di redesign doc; validator duplikatif sengaja tidak dibuat per file agar tidak drift.

## Negative validator expectations enumerable

Semua `negativeExpectations` pada machine object bersifat executable oleh unified strict validator. Failure token harus exact, bukan prose umum. Positive artifact wajib pass; setiap mutation negative wajib fail dengan token yang dinyatakan.

## Dependencies yang sengaja tidak ditutup

EM7P-SUP-05/06/07B tetap OWNER rows; XG-01..XG-28 tetap undecided. Artefak ini tidak membuka freeze, tidak memberi implementation dispatch, dan tidak memberi production authorization.

## Verdict row

`CLOSED-CONTRACT-CANDIDATE-NOT-IMPLEMENTATION-AUTHORIZATION`.
