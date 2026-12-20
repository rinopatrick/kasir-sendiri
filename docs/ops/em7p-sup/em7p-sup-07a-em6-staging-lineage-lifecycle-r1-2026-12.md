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
    "arrays": "ordered and significant; no implicit sorting",
    "charset": "UTF-8 without BOM; malformed UTF-8 fail-closed",
    "literals": "true, false, null lowercase exact; null is meaningful only where recursive shape type is null",
    "mediaType": "application/vnd.em7plus.canonical-json-v1",
    "newline": "no LF or CR bytes are produced inside canonical JSON payload; digest pre-image has no trailing LF",
    "numbers": "JSON integers only in range [-(2^53)+1,(2^53)-1], no leading zero, negative zero forbidden; non-integer/measured decimals must be decimal strings; NaN/Infinity invalid",
    "objectKeys": "ASCII keys only; sorted ascending by UTF-8 bytes (equivalently Unicode scalar order for ASCII); duplicate keys fail-closed at parse",
    "profile": "em7plus-canonical-json-r1",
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
  "machinePayloadDigestSha256": "74d99ec06dc84d76b433d1c123cdc1f213cb2649f2048620bb099ab012f8dac6",
  "machineSchema": {
    "contractShape": {
      "additionalProperties": "fail-closed",
      "keysExactly": [
        "cleanupEvidenceSchema",
        "consumerMatrix",
        "dropTiming",
        "lineageEvidenceObjects",
        "stageAttemptStateMachine",
        "stagingLifecycle",
        "stagingObjects",
        "workspaceIdentityContract"
      ],
      "properties": {
        "cleanupEvidenceSchema": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "artifactSchema",
            "entryDigestFormula",
            "entryRequiredFields",
            "evidenceDigestFormula",
            "lifecycleStateEnum",
            "objectKindEnum",
            "requiredRootFields"
          ],
          "properties": {
            "artifactSchema": {
              "type": "string"
            },
            "entryDigestFormula": {
              "type": "string"
            },
            "entryRequiredFields": {
              "items": {
                "type": "string"
              },
              "maxItems": 12,
              "minItems": 12,
              "ordered": true,
              "type": "array"
            },
            "evidenceDigestFormula": {
              "type": "string"
            },
            "lifecycleStateEnum": {
              "items": {
                "type": "string"
              },
              "maxItems": 8,
              "minItems": 8,
              "ordered": true,
              "type": "array"
            },
            "objectKindEnum": {
              "items": {
                "type": "string"
              },
              "maxItems": 5,
              "minItems": 5,
              "ordered": true,
              "type": "array"
            },
            "requiredRootFields": {
              "items": {
                "type": "string"
              },
              "maxItems": 12,
              "minItems": 12,
              "ordered": true,
              "type": "array"
            }
          },
          "requiredExactly": [
            "artifactSchema",
            "entryDigestFormula",
            "entryRequiredFields",
            "evidenceDigestFormula",
            "lifecycleStateEnum",
            "objectKindEnum",
            "requiredRootFields"
          ],
          "type": "object"
        },
        "consumerMatrix": {
          "items": {
            "anyOf": [
              {
                "additionalProperties": "fail-closed",
                "keysExactly": [
                  "consumer",
                  "lastTechnicalUse",
                  "requires"
                ],
                "properties": {
                  "consumer": {
                    "type": "string"
                  },
                  "lastTechnicalUse": {
                    "type": "string"
                  },
                  "requires": {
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
                  "consumer",
                  "lastTechnicalUse",
                  "requires"
                ],
                "type": "object"
              },
              {
                "additionalProperties": "fail-closed",
                "keysExactly": [
                  "consumer",
                  "lastTechnicalUse",
                  "requires"
                ],
                "properties": {
                  "consumer": {
                    "type": "string"
                  },
                  "lastTechnicalUse": {
                    "type": "string"
                  },
                  "requires": {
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
                  "consumer",
                  "lastTechnicalUse",
                  "requires"
                ],
                "type": "object"
              },
              {
                "additionalProperties": "fail-closed",
                "keysExactly": [
                  "consumer",
                  "lastTechnicalUse",
                  "requires"
                ],
                "properties": {
                  "consumer": {
                    "type": "string"
                  },
                  "lastTechnicalUse": {
                    "type": "string"
                  },
                  "requires": {
                    "items": {
                      "type": "string"
                    },
                    "maxItems": 4,
                    "minItems": 4,
                    "ordered": true,
                    "type": "array"
                  }
                },
                "requiredExactly": [
                  "consumer",
                  "lastTechnicalUse",
                  "requires"
                ],
                "type": "object"
              },
              {
                "additionalProperties": "fail-closed",
                "keysExactly": [
                  "consumer",
                  "lastTechnicalUse",
                  "requires"
                ],
                "properties": {
                  "consumer": {
                    "type": "string"
                  },
                  "lastTechnicalUse": {
                    "type": "string"
                  },
                  "requires": {
                    "items": {
                      "type": "string"
                    },
                    "maxItems": 7,
                    "minItems": 7,
                    "ordered": true,
                    "type": "array"
                  }
                },
                "requiredExactly": [
                  "consumer",
                  "lastTechnicalUse",
                  "requires"
                ],
                "type": "object"
              }
            ]
          },
          "maxItems": 5,
          "minItems": 5,
          "ordered": true,
          "type": "array"
        },
        "dropTiming": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "currentRoundProductionDrop",
            "earliestTechnicalEligibility",
            "ownerBlockers",
            "technicalEligibilityIsNotPermission"
          ],
          "properties": {
            "currentRoundProductionDrop": {
              "type": "string"
            },
            "earliestTechnicalEligibility": {
              "type": "string"
            },
            "ownerBlockers": {
              "items": {
                "type": "string"
              },
              "maxItems": 3,
              "minItems": 3,
              "ordered": true,
              "type": "array"
            },
            "technicalEligibilityIsNotPermission": {
              "type": "boolean"
            }
          },
          "requiredExactly": [
            "currentRoundProductionDrop",
            "earliestTechnicalEligibility",
            "ownerBlockers",
            "technicalEligibilityIsNotPermission"
          ],
          "type": "object"
        },
        "lineageEvidenceObjects": {
          "items": {
            "type": "string"
          },
          "maxItems": 4,
          "minItems": 4,
          "ordered": true,
          "type": "array"
        },
        "stageAttemptStateMachine": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "states",
            "terminalStates",
            "unknownStateRule",
            "validTransitionPairs"
          ],
          "properties": {
            "states": {
              "items": {
                "type": "string"
              },
              "maxItems": 12,
              "minItems": 12,
              "ordered": true,
              "type": "array"
            },
            "terminalStates": {
              "items": {
                "type": "string"
              },
              "maxItems": 4,
              "minItems": 4,
              "ordered": true,
              "type": "array"
            },
            "unknownStateRule": {
              "type": "string"
            },
            "validTransitionPairs": {
              "items": {
                "items": {
                  "type": "string"
                },
                "maxItems": 2,
                "minItems": 2,
                "ordered": true,
                "type": "array"
              },
              "maxItems": 15,
              "minItems": 15,
              "ordered": true,
              "type": "array"
            }
          },
          "requiredExactly": [
            "states",
            "terminalStates",
            "unknownStateRule",
            "validTransitionPairs"
          ],
          "type": "object"
        },
        "stagingLifecycle": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "dropForbiddenInCurrentRound",
            "noAutomaticDrop",
            "states",
            "validTransitionPairs"
          ],
          "properties": {
            "dropForbiddenInCurrentRound": {
              "type": "boolean"
            },
            "noAutomaticDrop": {
              "type": "boolean"
            },
            "states": {
              "items": {
                "type": "string"
              },
              "maxItems": 8,
              "minItems": 8,
              "ordered": true,
              "type": "array"
            },
            "validTransitionPairs": {
              "items": {
                "items": {
                  "type": "string"
                },
                "maxItems": 2,
                "minItems": 2,
                "ordered": true,
                "type": "array"
              },
              "maxItems": 11,
              "minItems": 11,
              "ordered": true,
              "type": "array"
            }
          },
          "requiredExactly": [
            "dropForbiddenInCurrentRound",
            "noAutomaticDrop",
            "states",
            "validTransitionPairs"
          ],
          "type": "object"
        },
        "stagingObjects": {
          "items": {
            "type": "string"
          },
          "maxItems": 4,
          "minItems": 4,
          "ordered": true,
          "type": "array"
        },
        "workspaceIdentityContract": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "artifactSchema",
            "chainRunIdRule",
            "crossStageHandoffRule",
            "executionBindingHashFormula",
            "fenceTokenDigestFormula",
            "fenceTokenFields",
            "inputBindingHashFormula",
            "resumeRule",
            "stageAttemptIdRule",
            "workspacePlacement",
            "workspaceReuseRule"
          ],
          "properties": {
            "artifactSchema": {
              "type": "string"
            },
            "chainRunIdRule": {
              "type": "string"
            },
            "crossStageHandoffRule": {
              "type": "string"
            },
            "executionBindingHashFormula": {
              "type": "string"
            },
            "fenceTokenDigestFormula": {
              "type": "string"
            },
            "fenceTokenFields": {
              "items": {
                "type": "string"
              },
              "maxItems": 5,
              "minItems": 5,
              "ordered": true,
              "type": "array"
            },
            "inputBindingHashFormula": {
              "type": "string"
            },
            "resumeRule": {
              "type": "string"
            },
            "stageAttemptIdRule": {
              "type": "string"
            },
            "workspacePlacement": {
              "type": "string"
            },
            "workspaceReuseRule": {
              "type": "string"
            }
          },
          "requiredExactly": [
            "artifactSchema",
            "chainRunIdRule",
            "crossStageHandoffRule",
            "executionBindingHashFormula",
            "fenceTokenDigestFormula",
            "fenceTokenFields",
            "inputBindingHashFormula",
            "resumeRule",
            "stageAttemptIdRule",
            "workspacePlacement",
            "workspaceReuseRule"
          ],
          "type": "object"
        }
      },
      "requiredExactly": [
        "cleanupEvidenceSchema",
        "consumerMatrix",
        "dropTiming",
        "lineageEvidenceObjects",
        "stageAttemptStateMachine",
        "stagingLifecycle",
        "stagingObjects",
        "workspaceIdentityContract"
      ],
      "type": "object"
    },
    "enumValues": {
      "closureDisposition": [
        "CONTRACT-CANDIDATE-MACHINE-VALIDATION-PENDING"
      ],
      "failureTokens": [
        "automatic-staging-drop-forbidden",
        "enum-violation",
        "machine-payload-digest-mismatch",
        "owner-retention-overclaim",
        "resume-binding-mismatch",
        "workspace-not-cross-stage-authority"
      ]
    },
    "enumVersions": {
      "canonicalization": "em7plus-canonical-json-r1",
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
            "cleanupEvidenceSchema",
            "lifecycleStateEnum",
            0
          ],
          "value": "BAD"
        }
      ],
      "positiveNegativeDisjointness": "positive object must pass with zero failures; after applying exactly this patch the validator must produce exactly the singleton expectedFailure and no positive interpretation",
      "recomputeDigestAfterMutation": true,
      "validatorOutcome": "invalid-exact-singleton"
    },
    {
      "expectedFailure": "automatic-staging-drop-forbidden",
      "failureTokenVersion": "em7p-sup-failure-tokens.v2",
      "id": "NEG-AUTO-DROP",
      "mutation": "",
      "mutationPatch": [
        {
          "op": "set",
          "path": [
            "contract",
            "stagingLifecycle",
            "noAutomaticDrop"
          ],
          "value": false
        }
      ],
      "positiveNegativeDisjointness": "positive object must pass with zero failures; after applying exactly this patch the validator must produce exactly the singleton expectedFailure and no positive interpretation",
      "recomputeDigestAfterMutation": true,
      "validatorOutcome": "invalid-exact-singleton"
    },
    {
      "expectedFailure": "resume-binding-mismatch",
      "failureTokenVersion": "em7p-sup-failure-tokens.v2",
      "id": "NEG-CROSS-RESUME",
      "mutation": "",
      "mutationPatch": [
        {
          "op": "set",
          "path": [
            "contract",
            "workspaceIdentityContract",
            "resumeRule"
          ],
          "value": "changed input may resume same attemptEpoch"
        }
      ],
      "positiveNegativeDisjointness": "positive object must pass with zero failures; after applying exactly this patch the validator must produce exactly the singleton expectedFailure and no positive interpretation",
      "recomputeDigestAfterMutation": true,
      "validatorOutcome": "invalid-exact-singleton"
    },
    {
      "expectedFailure": "owner-retention-overclaim",
      "failureTokenVersion": "em7p-sup-failure-tokens.v2",
      "id": "NEG-OWNER-ROW-OVERCLAIM",
      "mutation": "",
      "mutationPatch": [
        {
          "op": "set",
          "path": [
            "contract",
            "dropTiming",
            "technicalEligibilityIsNotPermission"
          ],
          "value": false
        }
      ],
      "positiveNegativeDisjointness": "positive object must pass with zero failures; after applying exactly this patch the validator must produce exactly the singleton expectedFailure and no positive interpretation",
      "recomputeDigestAfterMutation": true,
      "validatorOutcome": "invalid-exact-singleton"
    },
    {
      "expectedFailure": "workspace-not-cross-stage-authority",
      "failureTokenVersion": "em7p-sup-failure-tokens.v2",
      "id": "NEG-WORKSPACE-AUTHORITY",
      "mutation": "",
      "mutationPatch": [
        {
          "op": "set",
          "path": [
            "contract",
            "workspaceIdentityContract",
            "crossStageHandoffRule"
          ],
          "value": "workspace content may authorize next stage"
        }
      ],
      "positiveNegativeDisjointness": "positive object must pass with zero failures; after applying exactly this patch the validator must produce exactly the singleton expectedFailure and no positive interpretation",
      "recomputeDigestAfterMutation": true,
      "validatorOutcome": "invalid-exact-singleton"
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
  "r1HolesAddressedInDesignCandidate": [
    "E7R1-07",
    "E7R1-08-sequencing-evidence-portion",
    "staging-lineage-lifecycle-supplement"
  ],
  "registryIntegration": {
    "artifactVersion": "r1-templatefix-2026-12",
    "canonicalizationDialectRegistration": "em7plus-canonical-json-r1 is proposed by this amendment family but is not registered in registry v1; registry artifact-row enrollment requires explicit dialect amendment",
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
  "rowId": "EM7P-SUP-07A",
  "schemaVersion": "em7p-sup07a-em6-staging-lineage-lifecycle.v2",
  "xgRowsNotDecided": "XG-01..XG-28"
}
```

## Canonicalization dan golden evidence

Canonicalization authority adalah `em7plus-canonical-json-r1` sesuai object machine di atas. Digest logical payload exact:

`SHA256(UTF8("em7plus/amendment-payload/v2" || 0x00) || canonicalJsonBytes(root object dengan root field machinePayloadDigestSha256 absent))`

Exclusion hanya root field `machinePayloadDigestSha256`; field digest nested tidak pernah dikecualikan. Tidak ada trailing LF/padding/domain tambahan sesudah canonical bytes. `machinePayloadDigestSha256` adalah validation self-digest logical payload, bukan registry `artifactContentId`.

Digest dokumen amendment untuk closure/registry adapter adalah SHA-256 lowercase hex atas git blob content bytes file markdown ini. Digest itu external dan dihitung validator/transcript; ia tidak ditanam di dalam file karena circular.

Golden-vector bytes adalah tepat isi satu baris `canonicalBytes`; tidak ada LF dalam payload. Positive/negative fixture machine-enumerable berada pada `negativeExpectations[].mutationPatch`; semantic negative menormalkan digest setelah mutation hanya bila `recomputeDigestAfterMutation=true`, sedangkan `NEG-DIGEST` sengaja tidak menormalkan digest. Validator sentral harus menolak vocabulary `CLOSED*` pada artifact sendiri bila digest/schema/golden/negative tidak pass.

Registry integration model: file ini dependency-document git-tracked, bukan registry artifact row canonical JSON. `em7plus-canonical-json-r1` belum registered di registry v1; amendment/revalidation path exact ada pada `registryIntegration.registryRevalidationPath` dan tidak diam-diam meng-upgrade family/registry state.

## Dependencies yang sengaja tidak ditutup

EM7P-SUP-05/06/07B tetap OWNER rows; XG-01..XG-28 tetap undecided. Artefak ini tidak membuka freeze, tidak memberi implementation dispatch, dan tidak memberi production authorization.

## Verdict row

`CONTRACT-CANDIDATE-MACHINE-VALIDATION-PENDING`.
