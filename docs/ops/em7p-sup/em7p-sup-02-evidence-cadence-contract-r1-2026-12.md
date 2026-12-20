# EM7P-SUP-02 — evidence cadence, orchestrator, measurement R1

Tanggal: 2026-12
Status: **design-authoritative docs-only ROUND-2; contract candidate; implementation freeze tetap tertutup; bukan owner approval; bukan independent-review READY-INTEGRATE; bukan implementation-ready; bukan production GO**

Row `EM7P-SUP-02` adalah DESIGN-AUTHORITATIVE. Block `json-machine` adalah satu-satunya machine authority untuk amendment ini; prose adalah ringkasan non-authoritative. Tidak ada addendum-supersede: redesign target diamendemen in-place dan menunjuk file ini sebagai authority tunggal untuk topik row tersebut.

## Closure scope

Amendment ini menutup schema evidence cadence dan measurement binding pada level design-authoritative, plus orchestrator CLI versioned, scale measurement plan reduced-order, dan SQLite metrics fallback. Ia tidak memilih cadence production untuk owner: `compatibility-five-slice` dan `consolidated-derived-run` sama-sama schema-defined, sedangkan pilihan production tetap owner gate.

## Normative design amendment

Cadence production memerlukan `ownerSelectionRef` sebelum implementation use. Dual-path measurement wajib dibandingkan dan tidak boleh diagregasi menjadi satu fakta pass/fail. Query-plan proxy tidak pernah boleh dipromosikan menjadi `MEASURED`; bila native maupun fallback tidak tersedia, status exact adalah `BLOCKED` atau `UNSUPPORTED-METHOD-DECLARED` dan acceptance incomplete.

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
    "cadenceVariants": [
      {
        "id": "compatibility-five-slice",
        "orderedPackages": [
          "evidence-em6",
          "evidence-em7",
          "evidence-em8",
          "evidence-em9",
          "evidence-em10"
        ],
        "preservationRule": "all five current evidence slices remain present; no quiet observation, scan, backup, restore-drill, or artifact seal may be silently removed",
        "productionUse": "eligible only if owner selects it"
      },
      {
        "id": "consolidated-derived-run",
        "orderedPackages": [
          "preparation-bundle",
          "per-stage-verification-attestations",
          "final-verification-package"
        ],
        "preservationRule": "consolidation must preserve equivalent evidentiary facts as versioned derived-run attestations; omission is invalid, not an optimization",
        "productionUse": "schema-defined owner-selection-undecided"
      },
      {
        "id": "dual-path-measurement",
        "orderedPackages": [
          "compatibility-five-slice",
          "consolidated-derived-run"
        ],
        "preservationRule": "both paths are measured and compared; this is a measurement obligation, not production authorization",
        "productionUse": "never production authorization by itself"
      }
    ],
    "evidenceCadenceSchema": {
      "artifactSchema": "em7plus-evidence-cadence.v1",
      "cardinality": "exactly one selectedVariant for a production candidate; exactly dual-path-measurement for comparative measurement; compatibility and consolidated facts are never aggregated",
      "measurementVariantEnum": [
        "dual-path-measurement"
      ],
      "ownerSelectionRefRule": "nullable in design/measurement; required before production implementation use",
      "productionSelectionState": "undecided",
      "requiredRootFields": [
        "schemaVersion",
        "cadenceId",
        "chainRunId",
        "environment",
        "installationId",
        "incarnationId",
        "branchSequence",
        "selectedVariant",
        "measurementVariant",
        "packagePlan",
        "artifactRefs",
        "ownerSelectionRef",
        "cadenceDigestSha256"
      ],
      "selectedVariantEnum": [
        "compatibility-five-slice",
        "consolidated-derived-run"
      ],
      "selectionAuthority": "owner-only"
    },
    "measurementBinding": {
      "artifactSchema": "em7plus-scale-measurement.v1",
      "classificationEnum": [
        "environmental",
        "correctness",
        "contract-violation"
      ],
      "environmentIdentityFields": [
        "os",
        "hardwareClass",
        "ramBytes",
        "freeDiskBytesPerVolume",
        "filesystem",
        "nodeVersion",
        "v8Version",
        "sqliteVersion",
        "driverVersion",
        "zlibVersion"
      ],
      "environmentalFailureRequiredFields": [
        "commandExact",
        "timeout",
        "stderrText",
        "highestCompletedScale",
        "measuredMetrics",
        "missingMeasurement",
        "classification"
      ],
      "fallbackUsedEnum": [
        "none",
        "sqlite-native-counters",
        "query-plan-proxy-plus-temp-file-accounting",
        "unsupported-declared"
      ],
      "measurementClassEnum": [
        "stage_isolated_synthetic",
        "chain_end_to_end_synthetic",
        "copyforward_shape_fixture",
        "production_copy_rehearsal",
        "negative_oracle"
      ],
      "measurementStatusEnum": [
        "MEASURED",
        "BLOCKED",
        "UNSUPPORTED-METHOD-DECLARED"
      ],
      "mixingRule": "compare-never-aggregate compatibility-five-slice and consolidated-derived-run facts",
      "proxyMayBePromotedToMeasured": false,
      "requiredRootFields": [
        "schemaVersion",
        "measurementId",
        "measurementClass",
        "cadenceVariant",
        "environment",
        "installationId",
        "incarnationId",
        "branchSequence",
        "scaleId",
        "saleDocumentCount",
        "migrationMode",
        "stage",
        "phaseMetrics",
        "artifactRefs",
        "sampling",
        "fallbackUsed",
        "measurementStatus",
        "missingMeasurements",
        "measurementDigestSha256"
      ]
    },
    "orchestratorContract": {
      "artifactRootLayout": [
        "input/",
        "workspace/",
        "archives/",
        "measurements/",
        "verification/",
        "sealed/"
      ],
      "commandPrefix": "exact-money-em7plus-chain",
      "commands": [
        {
          "mutates": "workspace and derived target prepare artifacts only",
          "name": "prepare",
          "requiredArgs": [
            "--chain-run-id",
            "--stage",
            "--input-inventory",
            "--execution-contract",
            "--artifact-root",
            "--workspace"
          ]
        },
        {
          "mutates": "derived target publication markers and stage report only",
          "name": "finalize",
          "requiredArgs": [
            "--chain-run-id",
            "--stage",
            "--workspace",
            "--validation-token"
          ]
        },
        {
          "mutates": "nothing",
          "name": "status",
          "requiredArgs": [
            "--chain-run-id",
            "--workspace"
          ]
        },
        {
          "mutates": "verification result artifact only",
          "name": "verify",
          "requiredArgs": [
            "--chain-run-id",
            "--stage",
            "--workspace",
            "--artifact-root"
          ]
        },
        {
          "mutates": "measurement artifacts only",
          "name": "measure",
          "requiredArgs": [
            "--measurement-plan",
            "--artifact-root",
            "--workspace"
          ]
        }
      ],
      "exitCodeMap": {
        "0": "success",
        "2": "validation-failed",
        "3": "artifact-binding-failed",
        "4": "workspace-or-resume-invalid",
        "5": "environmental-failure",
        "6": "owner-gate-absent",
        "7": "internal-error"
      },
      "frozenOrchestratorCompatibility": "current seven-step production orchestrator is historical/reference input only; no silent migration of its evidence shape or cadence",
      "idempotencyKeyFields": [
        "chainRunId",
        "stage",
        "attemptEpoch",
        "inputBindingHash",
        "executionBindingHash"
      ],
      "networkApi": "none-local-cli-only",
      "resultEnum": [
        "success",
        "validation-failed",
        "artifact-binding-failed",
        "workspace-or-resume-invalid",
        "environmental-failure",
        "owner-gate-absent",
        "internal-error"
      ],
      "resultRequiredFields": [
        "schemaVersion",
        "command",
        "chainRunId",
        "stage",
        "attemptEpoch",
        "result",
        "exitCode",
        "stateDigestSha256",
        "artifactRefs",
        "failureCode",
        "idempotencyKey"
      ],
      "resultSchema": "em7plus-orchestrator-result.v1",
      "surfaceVersion": "em7plus-chain-cli.v1"
    },
    "scaleMeasurementPlan": {
      "acceptanceScalesSaleDocuments": [
        100000,
        250000,
        500000,
        1000000
      ],
      "debugSmokeScaleSaleDocuments": 1000,
      "partialEvidenceRule": "environmental failure produces machine-readable partial evidence; it never becomes pass and never authorizes cherry-picking omitted cells",
      "productionCopyRehearsal": "required separately; never substituted by synthetic scale",
      "reducedOrderMatrix": [
        {
          "closureDepths": [
            0,
            1,
            2
          ],
          "modes": [
            "copyforward_archive_cutoff",
            "full_migration_fallback"
          ],
          "repetitions": 3,
          "scale": 100000,
          "stages": [
            "EM7",
            "EM8",
            "EM9",
            "EM10"
          ]
        },
        {
          "closureDepths": [
            0,
            1,
            5
          ],
          "modes": [
            "copyforward_archive_cutoff",
            "full_migration_fallback"
          ],
          "repetitions": 3,
          "scale": 250000,
          "stages": [
            "EM7",
            "EM10"
          ]
        },
        {
          "closureDepths": [
            0,
            1,
            5,
            10
          ],
          "modes": [
            "copyforward_archive_cutoff",
            "full_migration_fallback"
          ],
          "repetitions": 1,
          "scale": 500000,
          "stages": [
            "EM7",
            "EM8",
            "EM9",
            "EM10"
          ]
        },
        {
          "closureDepths": [
            0,
            1,
            5,
            10,
            64
          ],
          "modes": [
            "copyforward_archive_cutoff",
            "full_migration_fallback"
          ],
          "repetitions": 1,
          "scale": 1000000,
          "stages": [
            "EM7",
            "EM8",
            "EM9",
            "EM10"
          ]
        }
      ],
      "requiredClassesNeverSkippable": [
        "largest acceptance scale for selected risk class",
        "boundary slice at E0 plus/minus one microsecond",
        "at least one restart/resume measurement per stage",
        "at least one archive-only complement case",
        "zero-row and full-rejection adversarial cases where applicable"
      ],
      "sampling": {
        "algorithm": "deterministic-seeded-boundary-stratified",
        "seedEncoding": "decimal string in measurement artifact",
        "selectionDigestInput": [
          "scaleId",
          "migrationMode",
          "stage",
          "closureDepth",
          "seed"
        ]
      }
    },
    "sqliteMetricsFallback": {
      "acceptanceEffect": "unsupported-declared means memory/temp acceptance incomplete; proxy remains proxy and cannot be promoted to MEASURED",
      "fallbackMethod": "query-plan-proxy-plus-temp-file-accounting",
      "fallbackSelectionOrder": [
        "sqlite-native-counters",
        "query-plan-proxy-plus-temp-file-accounting",
        "unsupported-declared"
      ],
      "preferredMethod": "sqlite-native-counters plus temp-store accounting",
      "unsupportedMethod": "unsupported-declared"
    }
  },
  "designAmendment": {
    "amendmentArtifactPath": "docs/ops/em7p-sup/em7p-sup-02-evidence-cadence-contract-r1-2026-12.md",
    "baselineRedesignGitBlobSha256": "e71f974a1fccff9b348e7271c0c08a3af186c13d808f212c67e27295156d4907",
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
      "canonicalBytes": "{\"artifactSchema\":\"em7plus-scale-measurement.v1\",\"cadenceVariant\":\"dual-path-measurement\",\"measurementStatus\":\"MEASURED\",\"stage\":\"EM7\"}",
      "id": "GV-01-measurement-status",
      "sha256": "7f7477a6e075381624a00295c76fb27fa7fdf34b2e9d45080f31f28c9b880389",
      "value": {
        "artifactSchema": "em7plus-scale-measurement.v1",
        "cadenceVariant": "dual-path-measurement",
        "measurementStatus": "MEASURED",
        "stage": "EM7"
      }
    },
    {
      "canonicalBytes": "{\"command\":\"verify\",\"exitCode\":3,\"result\":\"artifact-binding-failed\"}",
      "id": "GV-02-orchestrator-exit",
      "sha256": "04116dd0ac83b4c7fdcc608e2485c17b3c0de08fff36a50db65b262441eafc5f",
      "value": {
        "command": "verify",
        "exitCode": 3,
        "result": "artifact-binding-failed"
      }
    },
    {
      "canonicalBytes": "{\"closureDepths\":[0,1,2],\"modes\":[\"copyforward_archive_cutoff\",\"full_migration_fallback\"],\"repetitions\":3,\"scale\":100000,\"stages\":[\"EM7\",\"EM8\",\"EM9\",\"EM10\"]}",
      "id": "GV-03-scale-cell",
      "sha256": "2b9bcd9e085d8ce8d6aa9a1110f7f22d3edb2b2b75fca522b55f7b6621ff4111",
      "value": {
        "closureDepths": [
          0,
          1,
          2
        ],
        "modes": [
          "copyforward_archive_cutoff",
          "full_migration_fallback"
        ],
        "repetitions": 3,
        "scale": 100000,
        "stages": [
          "EM7",
          "EM8",
          "EM9",
          "EM10"
        ]
      }
    }
  ],
  "implementationAuthorization": false,
  "machinePayloadDigestSha256": "383131f7dffbfc25436ad87bd0f00020a2e8cac70463b6ce8a71638306883003",
  "machineSchema": {
    "contractShape": {
      "additionalProperties": "fail-closed",
      "keysExactly": [
        "cadenceVariants",
        "evidenceCadenceSchema",
        "measurementBinding",
        "orchestratorContract",
        "scaleMeasurementPlan",
        "sqliteMetricsFallback"
      ],
      "properties": {
        "cadenceVariants": {
          "items": {
            "anyOf": [
              {
                "additionalProperties": "fail-closed",
                "keysExactly": [
                  "id",
                  "orderedPackages",
                  "preservationRule",
                  "productionUse"
                ],
                "properties": {
                  "id": {
                    "type": "string"
                  },
                  "orderedPackages": {
                    "items": {
                      "type": "string"
                    },
                    "maxItems": 2,
                    "minItems": 2,
                    "ordered": true,
                    "type": "array"
                  },
                  "preservationRule": {
                    "type": "string"
                  },
                  "productionUse": {
                    "type": "string"
                  }
                },
                "requiredExactly": [
                  "id",
                  "orderedPackages",
                  "preservationRule",
                  "productionUse"
                ],
                "type": "object"
              },
              {
                "additionalProperties": "fail-closed",
                "keysExactly": [
                  "id",
                  "orderedPackages",
                  "preservationRule",
                  "productionUse"
                ],
                "properties": {
                  "id": {
                    "type": "string"
                  },
                  "orderedPackages": {
                    "items": {
                      "type": "string"
                    },
                    "maxItems": 3,
                    "minItems": 3,
                    "ordered": true,
                    "type": "array"
                  },
                  "preservationRule": {
                    "type": "string"
                  },
                  "productionUse": {
                    "type": "string"
                  }
                },
                "requiredExactly": [
                  "id",
                  "orderedPackages",
                  "preservationRule",
                  "productionUse"
                ],
                "type": "object"
              },
              {
                "additionalProperties": "fail-closed",
                "keysExactly": [
                  "id",
                  "orderedPackages",
                  "preservationRule",
                  "productionUse"
                ],
                "properties": {
                  "id": {
                    "type": "string"
                  },
                  "orderedPackages": {
                    "items": {
                      "type": "string"
                    },
                    "maxItems": 5,
                    "minItems": 5,
                    "ordered": true,
                    "type": "array"
                  },
                  "preservationRule": {
                    "type": "string"
                  },
                  "productionUse": {
                    "type": "string"
                  }
                },
                "requiredExactly": [
                  "id",
                  "orderedPackages",
                  "preservationRule",
                  "productionUse"
                ],
                "type": "object"
              }
            ]
          },
          "maxItems": 3,
          "minItems": 3,
          "ordered": true,
          "type": "array"
        },
        "evidenceCadenceSchema": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "artifactSchema",
            "cardinality",
            "measurementVariantEnum",
            "ownerSelectionRefRule",
            "productionSelectionState",
            "requiredRootFields",
            "selectedVariantEnum",
            "selectionAuthority"
          ],
          "properties": {
            "artifactSchema": {
              "type": "string"
            },
            "cardinality": {
              "type": "string"
            },
            "measurementVariantEnum": {
              "items": {
                "type": "string"
              },
              "maxItems": 1,
              "minItems": 1,
              "ordered": true,
              "type": "array"
            },
            "ownerSelectionRefRule": {
              "type": "string"
            },
            "productionSelectionState": {
              "type": "string"
            },
            "requiredRootFields": {
              "items": {
                "type": "string"
              },
              "maxItems": 13,
              "minItems": 13,
              "ordered": true,
              "type": "array"
            },
            "selectedVariantEnum": {
              "items": {
                "type": "string"
              },
              "maxItems": 2,
              "minItems": 2,
              "ordered": true,
              "type": "array"
            },
            "selectionAuthority": {
              "type": "string"
            }
          },
          "requiredExactly": [
            "artifactSchema",
            "cardinality",
            "measurementVariantEnum",
            "ownerSelectionRefRule",
            "productionSelectionState",
            "requiredRootFields",
            "selectedVariantEnum",
            "selectionAuthority"
          ],
          "type": "object"
        },
        "measurementBinding": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "artifactSchema",
            "classificationEnum",
            "environmentIdentityFields",
            "environmentalFailureRequiredFields",
            "fallbackUsedEnum",
            "measurementClassEnum",
            "measurementStatusEnum",
            "mixingRule",
            "proxyMayBePromotedToMeasured",
            "requiredRootFields"
          ],
          "properties": {
            "artifactSchema": {
              "type": "string"
            },
            "classificationEnum": {
              "items": {
                "type": "string"
              },
              "maxItems": 3,
              "minItems": 3,
              "ordered": true,
              "type": "array"
            },
            "environmentIdentityFields": {
              "items": {
                "type": "string"
              },
              "maxItems": 10,
              "minItems": 10,
              "ordered": true,
              "type": "array"
            },
            "environmentalFailureRequiredFields": {
              "items": {
                "type": "string"
              },
              "maxItems": 7,
              "minItems": 7,
              "ordered": true,
              "type": "array"
            },
            "fallbackUsedEnum": {
              "items": {
                "type": "string"
              },
              "maxItems": 4,
              "minItems": 4,
              "ordered": true,
              "type": "array"
            },
            "measurementClassEnum": {
              "items": {
                "type": "string"
              },
              "maxItems": 5,
              "minItems": 5,
              "ordered": true,
              "type": "array"
            },
            "measurementStatusEnum": {
              "items": {
                "type": "string"
              },
              "maxItems": 3,
              "minItems": 3,
              "ordered": true,
              "type": "array"
            },
            "mixingRule": {
              "type": "string"
            },
            "proxyMayBePromotedToMeasured": {
              "type": "boolean"
            },
            "requiredRootFields": {
              "items": {
                "type": "string"
              },
              "maxItems": 19,
              "minItems": 19,
              "ordered": true,
              "type": "array"
            }
          },
          "requiredExactly": [
            "artifactSchema",
            "classificationEnum",
            "environmentIdentityFields",
            "environmentalFailureRequiredFields",
            "fallbackUsedEnum",
            "measurementClassEnum",
            "measurementStatusEnum",
            "mixingRule",
            "proxyMayBePromotedToMeasured",
            "requiredRootFields"
          ],
          "type": "object"
        },
        "orchestratorContract": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "artifactRootLayout",
            "commandPrefix",
            "commands",
            "exitCodeMap",
            "frozenOrchestratorCompatibility",
            "idempotencyKeyFields",
            "networkApi",
            "resultEnum",
            "resultRequiredFields",
            "resultSchema",
            "surfaceVersion"
          ],
          "properties": {
            "artifactRootLayout": {
              "items": {
                "type": "string"
              },
              "maxItems": 6,
              "minItems": 6,
              "ordered": true,
              "type": "array"
            },
            "commandPrefix": {
              "type": "string"
            },
            "commands": {
              "items": {
                "anyOf": [
                  {
                    "additionalProperties": "fail-closed",
                    "keysExactly": [
                      "mutates",
                      "name",
                      "requiredArgs"
                    ],
                    "properties": {
                      "mutates": {
                        "type": "string"
                      },
                      "name": {
                        "type": "string"
                      },
                      "requiredArgs": {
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
                      "mutates",
                      "name",
                      "requiredArgs"
                    ],
                    "type": "object"
                  },
                  {
                    "additionalProperties": "fail-closed",
                    "keysExactly": [
                      "mutates",
                      "name",
                      "requiredArgs"
                    ],
                    "properties": {
                      "mutates": {
                        "type": "string"
                      },
                      "name": {
                        "type": "string"
                      },
                      "requiredArgs": {
                        "items": {
                          "type": "string"
                        },
                        "maxItems": 3,
                        "minItems": 3,
                        "ordered": true,
                        "type": "array"
                      }
                    },
                    "requiredExactly": [
                      "mutates",
                      "name",
                      "requiredArgs"
                    ],
                    "type": "object"
                  },
                  {
                    "additionalProperties": "fail-closed",
                    "keysExactly": [
                      "mutates",
                      "name",
                      "requiredArgs"
                    ],
                    "properties": {
                      "mutates": {
                        "type": "string"
                      },
                      "name": {
                        "type": "string"
                      },
                      "requiredArgs": {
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
                      "mutates",
                      "name",
                      "requiredArgs"
                    ],
                    "type": "object"
                  },
                  {
                    "additionalProperties": "fail-closed",
                    "keysExactly": [
                      "mutates",
                      "name",
                      "requiredArgs"
                    ],
                    "properties": {
                      "mutates": {
                        "type": "string"
                      },
                      "name": {
                        "type": "string"
                      },
                      "requiredArgs": {
                        "items": {
                          "type": "string"
                        },
                        "maxItems": 6,
                        "minItems": 6,
                        "ordered": true,
                        "type": "array"
                      }
                    },
                    "requiredExactly": [
                      "mutates",
                      "name",
                      "requiredArgs"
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
            "exitCodeMap": {
              "additionalProperties": "fail-closed",
              "keysExactly": [
                "0",
                "2",
                "3",
                "4",
                "5",
                "6",
                "7"
              ],
              "properties": {
                "0": {
                  "type": "string"
                },
                "2": {
                  "type": "string"
                },
                "3": {
                  "type": "string"
                },
                "4": {
                  "type": "string"
                },
                "5": {
                  "type": "string"
                },
                "6": {
                  "type": "string"
                },
                "7": {
                  "type": "string"
                }
              },
              "requiredExactly": [
                "0",
                "2",
                "3",
                "4",
                "5",
                "6",
                "7"
              ],
              "type": "object"
            },
            "frozenOrchestratorCompatibility": {
              "type": "string"
            },
            "idempotencyKeyFields": {
              "items": {
                "type": "string"
              },
              "maxItems": 5,
              "minItems": 5,
              "ordered": true,
              "type": "array"
            },
            "networkApi": {
              "type": "string"
            },
            "resultEnum": {
              "items": {
                "type": "string"
              },
              "maxItems": 7,
              "minItems": 7,
              "ordered": true,
              "type": "array"
            },
            "resultRequiredFields": {
              "items": {
                "type": "string"
              },
              "maxItems": 11,
              "minItems": 11,
              "ordered": true,
              "type": "array"
            },
            "resultSchema": {
              "type": "string"
            },
            "surfaceVersion": {
              "type": "string"
            }
          },
          "requiredExactly": [
            "artifactRootLayout",
            "commandPrefix",
            "commands",
            "exitCodeMap",
            "frozenOrchestratorCompatibility",
            "idempotencyKeyFields",
            "networkApi",
            "resultEnum",
            "resultRequiredFields",
            "resultSchema",
            "surfaceVersion"
          ],
          "type": "object"
        },
        "scaleMeasurementPlan": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "acceptanceScalesSaleDocuments",
            "debugSmokeScaleSaleDocuments",
            "partialEvidenceRule",
            "productionCopyRehearsal",
            "reducedOrderMatrix",
            "requiredClassesNeverSkippable",
            "sampling"
          ],
          "properties": {
            "acceptanceScalesSaleDocuments": {
              "items": {
                "maximum": 9007199254740991,
                "minimum": -9007199254740991,
                "type": "integer"
              },
              "maxItems": 4,
              "minItems": 4,
              "ordered": true,
              "type": "array"
            },
            "debugSmokeScaleSaleDocuments": {
              "maximum": 9007199254740991,
              "minimum": -9007199254740991,
              "type": "integer"
            },
            "partialEvidenceRule": {
              "type": "string"
            },
            "productionCopyRehearsal": {
              "type": "string"
            },
            "reducedOrderMatrix": {
              "items": {
                "anyOf": [
                  {
                    "additionalProperties": "fail-closed",
                    "keysExactly": [
                      "closureDepths",
                      "modes",
                      "repetitions",
                      "scale",
                      "stages"
                    ],
                    "properties": {
                      "closureDepths": {
                        "items": {
                          "maximum": 9007199254740991,
                          "minimum": -9007199254740991,
                          "type": "integer"
                        },
                        "maxItems": 3,
                        "minItems": 3,
                        "ordered": true,
                        "type": "array"
                      },
                      "modes": {
                        "items": {
                          "type": "string"
                        },
                        "maxItems": 2,
                        "minItems": 2,
                        "ordered": true,
                        "type": "array"
                      },
                      "repetitions": {
                        "maximum": 9007199254740991,
                        "minimum": -9007199254740991,
                        "type": "integer"
                      },
                      "scale": {
                        "maximum": 9007199254740991,
                        "minimum": -9007199254740991,
                        "type": "integer"
                      },
                      "stages": {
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
                      "closureDepths",
                      "modes",
                      "repetitions",
                      "scale",
                      "stages"
                    ],
                    "type": "object"
                  },
                  {
                    "additionalProperties": "fail-closed",
                    "keysExactly": [
                      "closureDepths",
                      "modes",
                      "repetitions",
                      "scale",
                      "stages"
                    ],
                    "properties": {
                      "closureDepths": {
                        "items": {
                          "maximum": 9007199254740991,
                          "minimum": -9007199254740991,
                          "type": "integer"
                        },
                        "maxItems": 3,
                        "minItems": 3,
                        "ordered": true,
                        "type": "array"
                      },
                      "modes": {
                        "items": {
                          "type": "string"
                        },
                        "maxItems": 2,
                        "minItems": 2,
                        "ordered": true,
                        "type": "array"
                      },
                      "repetitions": {
                        "maximum": 9007199254740991,
                        "minimum": -9007199254740991,
                        "type": "integer"
                      },
                      "scale": {
                        "maximum": 9007199254740991,
                        "minimum": -9007199254740991,
                        "type": "integer"
                      },
                      "stages": {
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
                      "closureDepths",
                      "modes",
                      "repetitions",
                      "scale",
                      "stages"
                    ],
                    "type": "object"
                  },
                  {
                    "additionalProperties": "fail-closed",
                    "keysExactly": [
                      "closureDepths",
                      "modes",
                      "repetitions",
                      "scale",
                      "stages"
                    ],
                    "properties": {
                      "closureDepths": {
                        "items": {
                          "maximum": 9007199254740991,
                          "minimum": -9007199254740991,
                          "type": "integer"
                        },
                        "maxItems": 4,
                        "minItems": 4,
                        "ordered": true,
                        "type": "array"
                      },
                      "modes": {
                        "items": {
                          "type": "string"
                        },
                        "maxItems": 2,
                        "minItems": 2,
                        "ordered": true,
                        "type": "array"
                      },
                      "repetitions": {
                        "maximum": 9007199254740991,
                        "minimum": -9007199254740991,
                        "type": "integer"
                      },
                      "scale": {
                        "maximum": 9007199254740991,
                        "minimum": -9007199254740991,
                        "type": "integer"
                      },
                      "stages": {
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
                      "closureDepths",
                      "modes",
                      "repetitions",
                      "scale",
                      "stages"
                    ],
                    "type": "object"
                  },
                  {
                    "additionalProperties": "fail-closed",
                    "keysExactly": [
                      "closureDepths",
                      "modes",
                      "repetitions",
                      "scale",
                      "stages"
                    ],
                    "properties": {
                      "closureDepths": {
                        "items": {
                          "maximum": 9007199254740991,
                          "minimum": -9007199254740991,
                          "type": "integer"
                        },
                        "maxItems": 5,
                        "minItems": 5,
                        "ordered": true,
                        "type": "array"
                      },
                      "modes": {
                        "items": {
                          "type": "string"
                        },
                        "maxItems": 2,
                        "minItems": 2,
                        "ordered": true,
                        "type": "array"
                      },
                      "repetitions": {
                        "maximum": 9007199254740991,
                        "minimum": -9007199254740991,
                        "type": "integer"
                      },
                      "scale": {
                        "maximum": 9007199254740991,
                        "minimum": -9007199254740991,
                        "type": "integer"
                      },
                      "stages": {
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
                      "closureDepths",
                      "modes",
                      "repetitions",
                      "scale",
                      "stages"
                    ],
                    "type": "object"
                  }
                ]
              },
              "maxItems": 4,
              "minItems": 4,
              "ordered": true,
              "type": "array"
            },
            "requiredClassesNeverSkippable": {
              "items": {
                "type": "string"
              },
              "maxItems": 5,
              "minItems": 5,
              "ordered": true,
              "type": "array"
            },
            "sampling": {
              "additionalProperties": "fail-closed",
              "keysExactly": [
                "algorithm",
                "seedEncoding",
                "selectionDigestInput"
              ],
              "properties": {
                "algorithm": {
                  "type": "string"
                },
                "seedEncoding": {
                  "type": "string"
                },
                "selectionDigestInput": {
                  "items": {
                    "type": "string"
                  },
                  "maxItems": 5,
                  "minItems": 5,
                  "ordered": true,
                  "type": "array"
                }
              },
              "requiredExactly": [
                "algorithm",
                "seedEncoding",
                "selectionDigestInput"
              ],
              "type": "object"
            }
          },
          "requiredExactly": [
            "acceptanceScalesSaleDocuments",
            "debugSmokeScaleSaleDocuments",
            "partialEvidenceRule",
            "productionCopyRehearsal",
            "reducedOrderMatrix",
            "requiredClassesNeverSkippable",
            "sampling"
          ],
          "type": "object"
        },
        "sqliteMetricsFallback": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "acceptanceEffect",
            "fallbackMethod",
            "fallbackSelectionOrder",
            "preferredMethod",
            "unsupportedMethod"
          ],
          "properties": {
            "acceptanceEffect": {
              "type": "string"
            },
            "fallbackMethod": {
              "type": "string"
            },
            "fallbackSelectionOrder": {
              "items": {
                "type": "string"
              },
              "maxItems": 3,
              "minItems": 3,
              "ordered": true,
              "type": "array"
            },
            "preferredMethod": {
              "type": "string"
            },
            "unsupportedMethod": {
              "type": "string"
            }
          },
          "requiredExactly": [
            "acceptanceEffect",
            "fallbackMethod",
            "fallbackSelectionOrder",
            "preferredMethod",
            "unsupportedMethod"
          ],
          "type": "object"
        }
      },
      "requiredExactly": [
        "cadenceVariants",
        "evidenceCadenceSchema",
        "measurementBinding",
        "orchestratorContract",
        "scaleMeasurementPlan",
        "sqliteMetricsFallback"
      ],
      "type": "object"
    },
    "enumValues": {
      "closureDisposition": [
        "CONTRACT-CANDIDATE-MACHINE-VALIDATION-PENDING"
      ],
      "failureTokens": [
        "enum-violation",
        "machine-payload-digest-mismatch",
        "mixed-cadence-aggregation-forbidden",
        "owner-cadence-selection-overclaim",
        "proxy-not-measured",
        "scale-required-class-missing"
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
            "measurementBinding",
            "measurementStatusEnum",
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
      "expectedFailure": "mixed-cadence-aggregation-forbidden",
      "failureTokenVersion": "em7p-sup-failure-tokens.v2",
      "id": "NEG-MIXED-CADENCE",
      "mutation": "",
      "mutationPatch": [
        {
          "op": "set",
          "path": [
            "contract",
            "measurementBinding",
            "mixingRule"
          ],
          "value": "aggregation allowed"
        }
      ],
      "positiveNegativeDisjointness": "positive object must pass with zero failures; after applying exactly this patch the validator must produce exactly the singleton expectedFailure and no positive interpretation",
      "recomputeDigestAfterMutation": true,
      "validatorOutcome": "invalid-exact-singleton"
    },
    {
      "expectedFailure": "proxy-not-measured",
      "failureTokenVersion": "em7p-sup-failure-tokens.v2",
      "id": "NEG-PROXY-AS-MEASURED",
      "mutation": "",
      "mutationPatch": [
        {
          "op": "set",
          "path": [
            "contract",
            "measurementBinding",
            "proxyMayBePromotedToMeasured"
          ],
          "value": true
        }
      ],
      "positiveNegativeDisjointness": "positive object must pass with zero failures; after applying exactly this patch the validator must produce exactly the singleton expectedFailure and no positive interpretation",
      "recomputeDigestAfterMutation": true,
      "validatorOutcome": "invalid-exact-singleton"
    },
    {
      "expectedFailure": "scale-required-class-missing",
      "failureTokenVersion": "em7p-sup-failure-tokens.v2",
      "id": "NEG-SCALE-REQUIRED-CLASS-MISSING",
      "mutation": "",
      "mutationPatch": [
        {
          "key": "scale",
          "match": {
            "scale": 1000000
          },
          "op": "set-in-matching",
          "path": [
            "contract",
            "scaleMeasurementPlan",
            "reducedOrderMatrix"
          ],
          "value": 999999
        }
      ],
      "positiveNegativeDisjointness": "positive object must pass with zero failures; after applying exactly this patch the validator must produce exactly the singleton expectedFailure and no positive interpretation",
      "recomputeDigestAfterMutation": true,
      "validatorOutcome": "invalid-exact-singleton"
    },
    {
      "expectedFailure": "owner-cadence-selection-overclaim",
      "failureTokenVersion": "em7p-sup-failure-tokens.v2",
      "id": "NEG-OWNER-CADENCE-OVERCLAIM",
      "mutation": "",
      "mutationPatch": [
        {
          "op": "set",
          "path": [
            "contract",
            "evidenceCadenceSchema",
            "productionSelectionState"
          ],
          "value": "owner-selected"
        }
      ],
      "positiveNegativeDisjointness": "positive object must pass with zero failures; after applying exactly this patch the validator must produce exactly the singleton expectedFailure and no positive interpretation",
      "recomputeDigestAfterMutation": true,
      "validatorOutcome": "invalid-exact-singleton"
    }
  ],
  "ownerDependenciesRecordedNotClosed": [
    "owner cadence production selection remains unratified",
    "XG-05 writer-stop evidence",
    "XG-06 evidence trust/custody",
    "XG-07 numeric thresholds"
  ],
  "ownerRowsNotClosed": [
    "EM7P-SUP-05",
    "EM7P-SUP-06",
    "EM7P-SUP-07B"
  ],
  "productionGo": false,
  "r1HolesAddressedInDesignCandidate": [
    "E7R1-10-schema-portion",
    "E7R1-11",
    "E7R1-14",
    "E7R1-15"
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
  "rowId": "EM7P-SUP-02",
  "schemaVersion": "em7p-sup02-evidence-cadence.v2",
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
