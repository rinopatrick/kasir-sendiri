# EM7P-SUP-02 — evidence cadence, orchestrator, measurement R1

Tanggal: 2026-12
Status: **design-authoritative docs-only ROUND-2; contract candidate; implementation freeze tetap tertutup; bukan owner approval; bukan independent-review READY-INTEGRATE; bukan implementation-ready; bukan production GO**

Row `EM7P-SUP-02` adalah DESIGN-AUTHORITATIVE. Block `json-machine` adalah satu-satunya machine authority untuk amendment ini; prose adalah ringkasan non-authoritative. Tidak ada addendum-supersede: redesign target diamendemen in-place dan menunjuk file ini sebagai authority tunggal untuk topik row tersebut.

## Closure scope

Amendment ini menutup schema evidence cadence dan measurement binding pada level design-authoritative, plus orchestrator CLI versioned, scale measurement plan reduced-order, dan SQLite metrics fallback. Ia tidak memilih cadence production untuk owner: `compatibility-five-slice` dan `consolidated-derived-run` sama-sama schema-defined, sedangkan pilihan production tetap owner gate.

## Normative design amendment

Cadence production memerlukan `ownerSelectionRef` sebelum implementation use. Dual-path measurement wajib dibandingkan dan tidak boleh diagregasi menjadi satu fakta pass/fail. Query-plan proxy tidak pernah boleh dipromosikan menjadi `MEASURED`; bila native maupun fallback tidak tersedia, status exact adalah `BLOCKED` atau `UNSUPPORTED-METHOD-DECLARED` dan acceptance incomplete.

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
    "baselineBlobContentDigestRule": "sha256-over-git-blob-content-bytes",
    "baselineRedesignGitBlobSha256": "e71f974a1fccff9b348e7271c0c08a3af186c13d808f212c67e27295156d4907",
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
  "machinePayloadDigestSha256": "963d7cbc307bb49ec43e79b38645455954d426afea34b4dd68abae4a632cb8e7",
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
                    "minLength": 1,
                    "type": "string"
                  },
                  "orderedPackages": {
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
                  "preservationRule": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "productionUse": {
                    "minLength": 1,
                    "type": "string"
                  }
                },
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
                    "minLength": 1,
                    "type": "string"
                  },
                  "orderedPackages": {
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
                  "preservationRule": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "productionUse": {
                    "minLength": 1,
                    "type": "string"
                  }
                },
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
                    "minLength": 1,
                    "type": "string"
                  },
                  "orderedPackages": {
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
                  "preservationRule": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "productionUse": {
                    "minLength": 1,
                    "type": "string"
                  }
                },
                "type": "object"
              }
            ],
            "type": "anyOf"
          },
          "maxItems": 3,
          "minItems": 3,
          "ordered": true,
          "type": "array",
          "uniqueItems": true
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
              "minLength": 1,
              "type": "string",
              "enum": [
                "em7plus-evidence-cadence.v1"
              ]
            },
            "cardinality": {
              "minLength": 1,
              "type": "string"
            },
            "measurementVariantEnum": {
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
            "ownerSelectionRefRule": {
              "minLength": 1,
              "type": "string"
            },
            "productionSelectionState": {
              "minLength": 1,
              "type": "string",
              "enum": [
                "undecided"
              ]
            },
            "requiredRootFields": {
              "items": {
                "minLength": 1,
                "type": "string"
              },
              "maxItems": 13,
              "minItems": 13,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "selectedVariantEnum": {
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
            "selectionAuthority": {
              "minLength": 1,
              "type": "string"
            }
          },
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
              "minLength": 1,
              "type": "string",
              "enum": [
                "em7plus-scale-measurement.v1"
              ]
            },
            "classificationEnum": {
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
            "environmentIdentityFields": {
              "items": {
                "minLength": 1,
                "type": "string"
              },
              "maxItems": 10,
              "minItems": 10,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "environmentalFailureRequiredFields": {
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
            "fallbackUsedEnum": {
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
            "measurementClassEnum": {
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
            "measurementStatusEnum": {
              "items": {
                "minLength": 1,
                "type": "string",
                "enum": [
                  "MEASURED",
                  "BLOCKED",
                  "UNSUPPORTED-METHOD-DECLARED"
                ]
              },
              "maxItems": 3,
              "minItems": 3,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "mixingRule": {
              "minLength": 1,
              "type": "string"
            },
            "proxyMayBePromotedToMeasured": {
              "type": "boolean"
            },
            "requiredRootFields": {
              "items": {
                "minLength": 1,
                "type": "string"
              },
              "maxItems": 19,
              "minItems": 19,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            }
          },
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
                "minLength": 1,
                "type": "string"
              },
              "maxItems": 6,
              "minItems": 6,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "commandPrefix": {
              "minLength": 1,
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
                        "minLength": 1,
                        "type": "string"
                      },
                      "name": {
                        "minLength": 1,
                        "type": "string"
                      },
                      "requiredArgs": {
                        "items": {
                          "minLength": 1,
                          "type": "string"
                        },
                        "maxItems": 6,
                        "minItems": 6,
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
                      "mutates",
                      "name",
                      "requiredArgs"
                    ],
                    "properties": {
                      "mutates": {
                        "minLength": 1,
                        "type": "string"
                      },
                      "name": {
                        "minLength": 1,
                        "type": "string"
                      },
                      "requiredArgs": {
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
                      "mutates",
                      "name",
                      "requiredArgs"
                    ],
                    "properties": {
                      "mutates": {
                        "minLength": 1,
                        "type": "string"
                      },
                      "name": {
                        "minLength": 1,
                        "type": "string"
                      },
                      "requiredArgs": {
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
                      "mutates",
                      "name",
                      "requiredArgs"
                    ],
                    "properties": {
                      "mutates": {
                        "minLength": 1,
                        "type": "string"
                      },
                      "name": {
                        "minLength": 1,
                        "type": "string"
                      },
                      "requiredArgs": {
                        "items": {
                          "minLength": 1,
                          "type": "string"
                        },
                        "maxItems": 3,
                        "minItems": 3,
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
                  "minLength": 1,
                  "type": "string"
                },
                "2": {
                  "minLength": 1,
                  "type": "string"
                },
                "3": {
                  "minLength": 1,
                  "type": "string"
                },
                "4": {
                  "minLength": 1,
                  "type": "string"
                },
                "5": {
                  "minLength": 1,
                  "type": "string"
                },
                "6": {
                  "minLength": 1,
                  "type": "string"
                },
                "7": {
                  "minLength": 1,
                  "type": "string"
                }
              },
              "type": "object"
            },
            "frozenOrchestratorCompatibility": {
              "minLength": 1,
              "type": "string"
            },
            "idempotencyKeyFields": {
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
            "networkApi": {
              "minLength": 1,
              "type": "string"
            },
            "resultEnum": {
              "items": {
                "minLength": 1,
                "type": "string",
                "enum": [
                  "success",
                  "validation-failed",
                  "artifact-binding-failed",
                  "workspace-or-resume-invalid",
                  "environmental-failure",
                  "owner-gate-absent",
                  "internal-error"
                ]
              },
              "maxItems": 7,
              "minItems": 7,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "resultRequiredFields": {
              "items": {
                "minLength": 1,
                "type": "string"
              },
              "maxItems": 11,
              "minItems": 11,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "resultSchema": {
              "minLength": 1,
              "type": "string"
            },
            "surfaceVersion": {
              "minLength": 1,
              "type": "string"
            }
          },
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
                "type": "integer"
              },
              "maxItems": 4,
              "minItems": 4,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "debugSmokeScaleSaleDocuments": {
              "type": "integer"
            },
            "partialEvidenceRule": {
              "minLength": 1,
              "type": "string"
            },
            "productionCopyRehearsal": {
              "minLength": 1,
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
                          "type": "integer"
                        },
                        "maxItems": 3,
                        "minItems": 3,
                        "ordered": true,
                        "type": "array",
                        "uniqueItems": true
                      },
                      "modes": {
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
                      "repetitions": {
                        "type": "integer"
                      },
                      "scale": {
                        "type": "integer"
                      },
                      "stages": {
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
                      "closureDepths",
                      "modes",
                      "repetitions",
                      "scale",
                      "stages"
                    ],
                    "properties": {
                      "closureDepths": {
                        "items": {
                          "type": "integer"
                        },
                        "maxItems": 3,
                        "minItems": 3,
                        "ordered": true,
                        "type": "array",
                        "uniqueItems": true
                      },
                      "modes": {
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
                      "repetitions": {
                        "type": "integer"
                      },
                      "scale": {
                        "type": "integer"
                      },
                      "stages": {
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
                      "closureDepths",
                      "modes",
                      "repetitions",
                      "scale",
                      "stages"
                    ],
                    "properties": {
                      "closureDepths": {
                        "items": {
                          "type": "integer"
                        },
                        "maxItems": 4,
                        "minItems": 4,
                        "ordered": true,
                        "type": "array",
                        "uniqueItems": true
                      },
                      "modes": {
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
                      "repetitions": {
                        "type": "integer"
                      },
                      "scale": {
                        "type": "integer"
                      },
                      "stages": {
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
                      "closureDepths",
                      "modes",
                      "repetitions",
                      "scale",
                      "stages"
                    ],
                    "properties": {
                      "closureDepths": {
                        "items": {
                          "type": "integer"
                        },
                        "maxItems": 5,
                        "minItems": 5,
                        "ordered": true,
                        "type": "array",
                        "uniqueItems": true
                      },
                      "modes": {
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
                      "repetitions": {
                        "type": "integer"
                      },
                      "scale": {
                        "type": "integer"
                      },
                      "stages": {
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
            "requiredClassesNeverSkippable": {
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
            "sampling": {
              "additionalProperties": "fail-closed",
              "keysExactly": [
                "algorithm",
                "seedEncoding",
                "selectionDigestInput"
              ],
              "properties": {
                "algorithm": {
                  "minLength": 1,
                  "type": "string"
                },
                "seedEncoding": {
                  "minLength": 1,
                  "type": "string"
                },
                "selectionDigestInput": {
                  "items": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "maxItems": 5,
                  "minItems": 5,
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
              "minLength": 1,
              "type": "string"
            },
            "fallbackMethod": {
              "minLength": 1,
              "type": "string"
            },
            "fallbackSelectionOrder": {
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
            "preferredMethod": {
              "minLength": 1,
              "type": "string"
            },
            "unsupportedMethod": {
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
                    "artifactSchema",
                    "cadenceVariant",
                    "measurementStatus",
                    "stage"
                  ],
                  "properties": {
                    "artifactSchema": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "cadenceVariant": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "measurementStatus": {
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
                    "command",
                    "exitCode",
                    "result"
                  ],
                  "properties": {
                    "command": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "exitCode": {
                      "type": "integer"
                    },
                    "result": {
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
                    "closureDepths",
                    "modes",
                    "repetitions",
                    "scale",
                    "stages"
                  ],
                  "properties": {
                    "closureDepths": {
                      "items": {
                        "type": "integer"
                      },
                      "maxItems": 3,
                      "minItems": 3,
                      "ordered": true,
                      "type": "array",
                      "uniqueItems": true
                    },
                    "modes": {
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
                    "repetitions": {
                      "type": "integer"
                    },
                    "scale": {
                      "type": "integer"
                    },
                    "stages": {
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
                          "scale"
                        ],
                        "properties": {
                          "scale": {
                            "type": "integer"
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
                        "maxItems": 3,
                        "minItems": 3,
                        "ordered": true,
                        "type": "array",
                        "uniqueItems": true
                      },
                      "value": {
                        "type": "integer"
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
                "E7R1-10-schema-portion",
                "E7R1-11",
                "E7R1-14",
                "E7R1-15"
              ]
            },
            "status": {
              "minLength": 1,
              "type": "string",
              "enum": [
                "OWNER-BOUND",
                "DESIGN-SCHEMA-PORTION",
                "MEASUREMENT-BOUND"
              ]
            }
          },
          "type": "object"
        },
        "maxItems": 4,
        "minItems": 4,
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
      "expectedFailure": "schema-enum-violation:$.measurementBinding.measurementStatusEnum[*]",
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-ENUM",
      "mutation": "mutation executable exact: NEG-ENUM applies mutationPatch then optionally reseals digest according to recomputeDigestAfterMutation",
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
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-MIXED-CADENCE",
      "mutation": "mutation executable exact: NEG-MIXED-CADENCE applies mutationPatch then optionally reseals digest according to recomputeDigestAfterMutation",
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
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-PROXY-AS-MEASURED",
      "mutation": "mutation executable exact: NEG-PROXY-AS-MEASURED applies mutationPatch then optionally reseals digest according to recomputeDigestAfterMutation",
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
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-SCALE-REQUIRED-CLASS-MISSING",
      "mutation": "mutation executable exact: NEG-SCALE-REQUIRED-CLASS-MISSING applies mutationPatch then optionally reseals digest according to recomputeDigestAfterMutation",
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
      "expectedFailure": "schema-enum-violation:$.evidenceCadenceSchema.productionSelectionState",
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-OWNER-CADENCE-OVERCLAIM",
      "mutation": "mutation executable exact: NEG-OWNER-CADENCE-OVERCLAIM applies mutationPatch then optionally reseals digest according to recomputeDigestAfterMutation",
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
  "r1HoleAdjudications": [
    {
      "acceptanceTest": {
        "exactFieldRefs": [
          "contract.evidenceCadenceSchema.productionSelectionState",
          "contract.cadenceVariants[*].id"
        ],
        "missingExternalArtifacts": [
          {
            "artifactRef": "owner-production-cadence-selection",
            "reason": "production cadence selection is owner-bound and absent"
          }
        ],
        "oracleRefs": [
          "internal-negative:NEG-OWNER-CADENCE-OVERCLAIM",
          "golden-vector:GV-01-measurement-status"
        ],
        "requirement": "accept cadence schema only while production selection remains undecided and variants are machine enumerable"
      },
      "evidenceBoundary": "design-candidate-only",
      "holeId": "E7R1-10-schema-portion",
      "status": "OWNER-BOUND"
    },
    {
      "acceptanceTest": {
        "exactFieldRefs": [
          "contract.orchestratorContract.commands[*].name",
          "contract.orchestratorContract.resultEnum",
          "contract.orchestratorContract.exitCodeMap",
          "contract.orchestratorContract.resultRequiredFields"
        ],
        "missingExternalArtifacts": [
          {
            "artifactRef": "runtime-orchestrator-implementation-evidence",
            "reason": "orchestrator commands/results have no implementation runtime evidence yet"
          }
        ],
        "oracleRefs": [
          "internal-negative:NEG-ENUM",
          "golden-vector:GV-02-orchestrator-exit"
        ],
        "requirement": "accept orchestrator design schema only if command names, exact result vocabulary, exit map, and result root fields validate"
      },
      "evidenceBoundary": "design-candidate-only",
      "holeId": "E7R1-11",
      "status": "DESIGN-SCHEMA-PORTION"
    },
    {
      "acceptanceTest": {
        "exactFieldRefs": [
          "contract.scaleMeasurementPlan.reducedOrderMatrix[*].scale",
          "contract.scaleMeasurementPlan.requiredClassesNeverSkippable",
          "contract.scaleMeasurementPlan.sampling"
        ],
        "missingExternalArtifacts": [
          {
            "artifactRef": "actual-scale-measurement-artifacts",
            "reason": "matrix is design ordering only until measured artifacts exist"
          }
        ],
        "oracleRefs": [
          "internal-negative:NEG-SCALE-REQUIRED-CLASS-MISSING",
          "golden-vector:GV-03-scale-cell"
        ],
        "requirement": "accept scale matrix only when required classes and reduced-order matrix validate exactly"
      },
      "evidenceBoundary": "design-candidate-only",
      "holeId": "E7R1-14",
      "status": "DESIGN-SCHEMA-PORTION"
    },
    {
      "acceptanceTest": {
        "exactFieldRefs": [
          "contract.measurementBinding.measurementStatusEnum",
          "contract.measurementBinding.mixingRule",
          "contract.measurementBinding.proxyMayBePromotedToMeasured",
          "contract.sqliteMetricsFallback"
        ],
        "missingExternalArtifacts": [
          {
            "artifactRef": "production-copy-measurement-artifact",
            "reason": "measurement environment fallback is measurement-bound and no production-copy measurement artifact exists"
          }
        ],
        "oracleRefs": [
          "internal-negative:NEG-MIXED-CADENCE",
          "internal-negative:NEG-PROXY-AS-MEASURED",
          "golden-vector:GV-01-measurement-status"
        ],
        "requirement": "accept fallback contract only when measured/blocked/unsupported posture, no-proxy promotion, and no mixing rule validate"
      },
      "evidenceBoundary": "design-candidate-only",
      "holeId": "E7R1-15",
      "status": "MEASUREMENT-BOUND"
    }
  ],
  "r1HolesAddressedInDesignCandidate": [
    "E7R1-10-schema-portion-OWNER-BOUND",
    "E7R1-11-DESIGN-SCHEMA-PORTION",
    "E7R1-14-DESIGN-SCHEMA-PORTION",
    "E7R1-15-MEASUREMENT-BOUND"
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
  "rowId": "EM7P-SUP-02",
  "schemaVersion": "em7p-sup02-evidence-cadence-contract.v4",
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
