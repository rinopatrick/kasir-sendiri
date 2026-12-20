# EM7P-SUP-07A — EM6 staging lineage lifecycle R1

Tanggal: 2026-12
Status: **design-authoritative docs-only ROUND-2; contract candidate; implementation freeze tetap tertutup; bukan owner approval; bukan independent-review READY-INTEGRATE; bukan implementation-ready; bukan production GO**

Row `EM7P-SUP-07A` adalah DESIGN-AUTHORITATIVE. Block `json-machine` adalah satu-satunya machine authority untuk amendment ini; prose adalah ringkasan non-authoritative. Tidak ada addendum-supersede: redesign target diamendemen in-place dan menunjuk file ini sebagai authority tunggal untuk topik row tersebut.

## Closure scope

Amendment ini menutup technical migration-state/cleanup evidence schema, EM6 staging/lineage lifecycle dan drop-timing constraints, serta workspace/fencing/resume identity lintas stage. Tidak ada automatic drop; technical eligibility tidak pernah sama dengan owner permission.

## Normative design amendment

Workspace adalah per-stage sidecar dan bukan cross-stage authority. Resume hanya valid untuk fence token identical plus artifact-bound checkpoint. Cross-stage handoff hanya sealed target artifact refs plus chain evidence manifest digest. Staging EM6 tetap preserved sampai EM10 final verification, archive export binding, consumer inventory kosong, cleanup evidence sealed, dan owner retention/privacy decisions ada.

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
      "initialState": "CREATED",
      "stageSuccessStates": [
        "EVIDENCE-SEALED"
      ],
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
      "terminalSemanticsExact": "terminalStates means no outgoing machine transitions. EVIDENCE-SEALED is successful stage completion but not terminal because retention authority may explicitly discard sealed evidence; FAILED-CLOSED and QUARANTINED are containment states with explicit escalation paths.",
      "terminalStates": [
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
      "environmentBindingHashFormula": "sha256(utf8(\"em7plus/environment-binding/v1\\0\") || canonical environment binding object bytes)",
      "executionBindingHashFormula": "sha256(utf8(\"em7plus/execution-binding/v1\\0\") || raw32(inputBindingHash) || canonical execution contract artifact bytes)",
      "fenceTokenDigestFormula": "sha256(utf8(\"em7plus/fence-token/v1\\0\") || canonical fence token object bytes)",
      "fenceTokenFields": [
        "chainRunId",
        "stage",
        "attemptEpoch",
        "inputBindingHash",
        "executionBindingHash",
        "environmentBindingHash",
        "schemaBindingHash"
      ],
      "inputBindingHashFormula": "sha256(utf8(\"em7plus/input-binding/v1\\0\") || canonical input inventory artifact bytes)",
      "resumeRule": "resume is valid only for same fence token plus artifact-bound checkpoint; any input/contract/environment/schema mismatch requires new attemptEpoch",
      "schemaBindingHashFormula": "sha256(utf8(\"em7plus/schema-binding/v1\\0\") || canonical schema binding object bytes)",
      "stageAttemptIdRule": "unique per stage and attemptEpoch",
      "workspacePlacement": "per-stage sidecar SQLite file outside artifact root authority; never runtime overlay",
      "workspaceReuseRule": "no implicit cross-stage reuse; reuse inside same stage requires exact fence equality"
    }
  },
  "designAmendment": {
    "amendmentArtifactPath": "docs/ops/em7p-sup/em7p-sup-07a-em6-staging-lineage-lifecycle-r1-2026-12.md",
    "baselineBlobContentDigestRule": "sha256-over-git-blob-content-bytes",
    "baselineRedesignGitBlobSha256": "ab3976b0364d3dd4dd9cd6ec4751c66b6f64160d1424b80e991a7410a7e9bc60",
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
  "machinePayloadDigestSha256": "adc85b3cb01c181ef51c2a7406692e00bad674da9cbb3c63d3d92670d339cacf",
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
              "minLength": 1,
              "type": "string",
              "enum": [
                "em7plus-migration-state-cleanup-evidence.v1"
              ]
            },
            "entryDigestFormula": {
              "minLength": 1,
              "type": "string"
            },
            "entryRequiredFields": {
              "items": {
                "minLength": 1,
                "type": "string"
              },
              "maxItems": 12,
              "minItems": 12,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "evidenceDigestFormula": {
              "minLength": 1,
              "type": "string"
            },
            "lifecycleStateEnum": {
              "items": {
                "minLength": 1,
                "type": "string",
                "enum": [
                  "REQUIRED-INPUT",
                  "REBUILD-CONSUMED",
                  "VERIFICATION-PRESERVED",
                  "CONSUMER-PRESERVED",
                  "EXPORT-BOUND",
                  "ELIGIBLE-FOR-DROP",
                  "DROPPED",
                  "QUARANTINED"
                ]
              },
              "maxItems": 8,
              "minItems": 8,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "objectKindEnum": {
              "items": {
                "minLength": 1,
                "type": "string",
                "enum": [
                  "staging-table",
                  "migration-report-table",
                  "external-evidence-artifact",
                  "workspace-file",
                  "derived-target-file"
                ]
              },
              "maxItems": 5,
              "minItems": 5,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "requiredRootFields": {
              "items": {
                "minLength": 1,
                "type": "string"
              },
              "maxItems": 12,
              "minItems": 12,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            }
          },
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
                    "minLength": 1,
                    "type": "string"
                  },
                  "lastTechnicalUse": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "requires": {
                    "items": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "maxItems": 4,
                    "minItems": 4,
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
                  "consumer",
                  "lastTechnicalUse",
                  "requires"
                ],
                "properties": {
                  "consumer": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "lastTechnicalUse": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "requires": {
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
                  "consumer",
                  "lastTechnicalUse",
                  "requires"
                ],
                "properties": {
                  "consumer": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "lastTechnicalUse": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "requires": {
                    "items": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "maxItems": 7,
                    "minItems": 7,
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
                  "consumer",
                  "lastTechnicalUse",
                  "requires"
                ],
                "properties": {
                  "consumer": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "lastTechnicalUse": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "requires": {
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
          "maxItems": 5,
          "minItems": 5,
          "ordered": true,
          "type": "array",
          "uniqueItems": true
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
              "minLength": 1,
              "type": "string"
            },
            "earliestTechnicalEligibility": {
              "minLength": 1,
              "type": "string"
            },
            "ownerBlockers": {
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
            "technicalEligibilityIsNotPermission": {
              "type": "boolean"
            }
          },
          "type": "object"
        },
        "lineageEvidenceObjects": {
          "items": {
            "minLength": 1,
            "type": "string"
          },
          "maxItems": 4,
          "minItems": 4,
          "ordered": true,
          "type": "array",
          "uniqueItems": true
        },
        "stageAttemptStateMachine": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "initialState",
            "stageSuccessStates",
            "states",
            "terminalSemanticsExact",
            "terminalStates",
            "unknownStateRule",
            "validTransitionPairs"
          ],
          "properties": {
            "initialState": {
              "minLength": 1,
              "type": "string",
              "enum": [
                "CREATED"
              ]
            },
            "stageSuccessStates": {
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
            "states": {
              "items": {
                "minLength": 1,
                "type": "string",
                "enum": [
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
                ]
              },
              "maxItems": 12,
              "minItems": 12,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "terminalSemanticsExact": {
              "minLength": 1,
              "type": "string"
            },
            "terminalStates": {
              "items": {
                "minLength": 1,
                "type": "string",
                "enum": [
                  "DISCARDED"
                ]
              },
              "maxItems": 1,
              "minItems": 1,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "unknownStateRule": {
              "minLength": 1,
              "type": "string"
            },
            "validTransitionPairs": {
              "items": {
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
              "maxItems": 15,
              "minItems": 15,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            }
          },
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
                "minLength": 1,
                "type": "string",
                "enum": [
                  "REQUIRED-INPUT",
                  "REBUILD-CONSUMED",
                  "VERIFICATION-PRESERVED",
                  "CONSUMER-PRESERVED",
                  "EXPORT-BOUND",
                  "ELIGIBLE-FOR-DROP",
                  "DROPPED",
                  "QUARANTINED"
                ]
              },
              "maxItems": 8,
              "minItems": 8,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "validTransitionPairs": {
              "items": {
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
              "maxItems": 11,
              "minItems": 11,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            }
          },
          "type": "object"
        },
        "stagingObjects": {
          "items": {
            "minLength": 1,
            "type": "string"
          },
          "maxItems": 4,
          "minItems": 4,
          "ordered": true,
          "type": "array",
          "uniqueItems": true
        },
        "workspaceIdentityContract": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "artifactSchema",
            "chainRunIdRule",
            "crossStageHandoffRule",
            "environmentBindingHashFormula",
            "executionBindingHashFormula",
            "fenceTokenDigestFormula",
            "fenceTokenFields",
            "inputBindingHashFormula",
            "resumeRule",
            "schemaBindingHashFormula",
            "stageAttemptIdRule",
            "workspacePlacement",
            "workspaceReuseRule"
          ],
          "properties": {
            "artifactSchema": {
              "minLength": 1,
              "type": "string",
              "enum": [
                "em7plus-stage-workspace-descriptor.v1"
              ]
            },
            "chainRunIdRule": {
              "minLength": 1,
              "type": "string"
            },
            "crossStageHandoffRule": {
              "minLength": 1,
              "type": "string"
            },
            "environmentBindingHashFormula": {
              "minLength": 1,
              "type": "string"
            },
            "executionBindingHashFormula": {
              "minLength": 1,
              "type": "string"
            },
            "fenceTokenDigestFormula": {
              "minLength": 1,
              "type": "string"
            },
            "fenceTokenFields": {
              "items": {
                "minLength": 1,
                "type": "string"
              },
              "maxItems": 7,
              "minItems": 7,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "inputBindingHashFormula": {
              "minLength": 1,
              "type": "string"
            },
            "resumeRule": {
              "minLength": 1,
              "type": "string"
            },
            "schemaBindingHashFormula": {
              "minLength": 1,
              "type": "string"
            },
            "stageAttemptIdRule": {
              "minLength": 1,
              "type": "string"
            },
            "workspacePlacement": {
              "minLength": 1,
              "type": "string"
            },
            "workspaceReuseRule": {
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
                    "dropAllowed",
                    "lifecycleState",
                    "objectName"
                  ],
                  "properties": {
                    "dropAllowed": {
                      "type": "boolean"
                    },
                    "lifecycleState": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "objectName": {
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
                    "attemptEpoch",
                    "chainRunId",
                    "executionBindingHash",
                    "inputBindingHash",
                    "stage"
                  ],
                  "properties": {
                    "attemptEpoch": {
                      "type": "integer"
                    },
                    "chainRunId": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "executionBindingHash": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "inputBindingHash": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "stage": {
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
                    "dropEligibilityProof",
                    "lifecycleState",
                    "objectName",
                    "ownerRetentionDecisionRef"
                  ],
                  "properties": {
                    "dropEligibilityProof": {
                      "type": "null"
                    },
                    "lifecycleState": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "objectName": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "ownerRetentionDecisionRef": {
                      "type": "null"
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
                        "type": "boolean"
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
                "E7R1-07",
                "E7R1-08-sequencing-evidence-portion",
                "staging-lineage-lifecycle-supplement"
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
      "expectedFailure": "schema-enum-violation:$.cleanupEvidenceSchema.lifecycleStateEnum[*]",
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-ENUM",
      "mutation": "mutation executable exact: NEG-ENUM applies mutationPatch then optionally reseals digest according to recomputeDigestAfterMutation",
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
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-AUTO-DROP",
      "mutation": "mutation executable exact: NEG-AUTO-DROP applies mutationPatch then optionally reseals digest according to recomputeDigestAfterMutation",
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
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-CROSS-RESUME",
      "mutation": "mutation executable exact: NEG-CROSS-RESUME applies mutationPatch then optionally reseals digest according to recomputeDigestAfterMutation",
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
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-OWNER-ROW-OVERCLAIM",
      "mutation": "mutation executable exact: NEG-OWNER-ROW-OVERCLAIM applies mutationPatch then optionally reseals digest according to recomputeDigestAfterMutation",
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
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-WORKSPACE-AUTHORITY",
      "mutation": "mutation executable exact: NEG-WORKSPACE-AUTHORITY applies mutationPatch then optionally reseals digest according to recomputeDigestAfterMutation",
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
  "r1HoleAdjudications": [
    {
      "acceptanceTest": {
        "exactFieldRefs": [
          "contract.workspaceIdentityContract.fenceTokenFields",
          "contract.workspaceIdentityContract.resumeRule",
          "contract.stageAttemptStateMachine.validTransitionPairs"
        ],
        "missingExternalArtifacts": [
          {
            "artifactRef": "em6-ws-runtime-fence-evidence",
            "reason": "workspace/fencing/resume requires runtime EM6/WS evidence"
          }
        ],
        "oracleRefs": [
          "internal-negative:NEG-CROSS-RESUME",
          "golden-vector:GV-02-fence-token"
        ],
        "requirement": "accept workspace identity only when environment/schema-bound fence fields, resume rule, and stage transition graph validate"
      },
      "evidenceBoundary": "design-candidate-only",
      "holeId": "E7R1-07",
      "status": "DESIGN-SCHEMA-PORTION"
    },
    {
      "acceptanceTest": {
        "exactFieldRefs": [
          "contract.lineageEvidenceObjects",
          "contract.consumerMatrix"
        ],
        "missingExternalArtifacts": [
          {
            "artifactRef": "owner-sequencing-evidence-decision",
            "reason": "sequencing evidence acceptance remains owner-bound"
          },
          {
            "artifactRef": "em6-ws-lineage-artifacts",
            "reason": "actual lineage evidence artifacts are absent"
          }
        ],
        "oracleRefs": [
          "internal-negative:NEG-WORKSPACE-AUTHORITY"
        ],
        "requirement": "accept lineage design only when workspace authority is not silently cross-stage authorization"
      },
      "evidenceBoundary": "design-candidate-only",
      "holeId": "E7R1-08-sequencing-evidence-portion",
      "status": "OWNER-BOUND"
    },
    {
      "acceptanceTest": {
        "exactFieldRefs": [
          "contract.stagingLifecycle.noAutomaticDrop",
          "contract.cleanupEvidenceSchema.lifecycleStateEnum",
          "contract.dropTiming.technicalEligibilityIsNotPermission"
        ],
        "missingExternalArtifacts": [
          {
            "artifactRef": "owner-retention-privacy-decision",
            "reason": "retention/privacy drop permission is owner-bound"
          }
        ],
        "oracleRefs": [
          "internal-negative:NEG-AUTO-DROP",
          "internal-negative:NEG-OWNER-ROW-OVERCLAIM",
          "golden-vector:GV-01-lifecycle",
          "golden-vector:GV-03-cleanup-entry"
        ],
        "requirement": "accept staging lifecycle only when no automatic drop, exact lifecycle enum, and owner-permission separation validate"
      },
      "evidenceBoundary": "design-candidate-only",
      "holeId": "staging-lineage-lifecycle-supplement",
      "status": "DESIGN-SCHEMA-PORTION"
    }
  ],
  "r1HolesAddressedInDesignCandidate": [
    "E7R1-07-DESIGN-SCHEMA-PORTION",
    "E7R1-08-sequencing-evidence-portion-OWNER-BOUND",
    "staging-lineage-lifecycle-supplement-DESIGN-SCHEMA-PORTION"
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
  "rowId": "EM7P-SUP-07A",
  "schemaVersion": "em7p-sup07a-em6-staging-lineage-lifecycle.v4",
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
