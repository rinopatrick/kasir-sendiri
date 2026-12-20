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
    "digestAlgorithm": "em7plus-amendment-payload-digest-v1",
    "targetPath": "docs/ops/em7plus-scale-redesign-2026-12.md"
  },
  "goldenVectors": [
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
  "machinePayloadDigestSha256": "bf3c807bd5a5858f8c9f15aec7cb2c557ef0f3ff80c55696f2a0fc7304a3784f",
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
      "expectedFailure": "mixed-cadence-aggregation-forbidden",
      "id": "NEG-MIXED-CADENCE",
      "mutation": "aggregate compatibility and consolidated evidence as one fact"
    },
    {
      "expectedFailure": "proxy-not-measured",
      "id": "NEG-PROXY-AS-MEASURED",
      "mutation": "upgrade query-plan proxy result to MEASURED"
    },
    {
      "expectedFailure": "scale-required-class-missing",
      "id": "NEG-SCALE-REQUIRED-CLASS-MISSING",
      "mutation": "omit a required largest-scale or archive-complement measurement cell"
    },
    {
      "expectedFailure": "owner-cadence-selection-overclaim",
      "id": "NEG-OWNER-CADENCE-OVERCLAIM",
      "mutation": "treat consolidated cadence as production-selected without owner decision"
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
  "r1HolesClosed": [
    "E7R1-10-schema-portion",
    "E7R1-11",
    "E7R1-14",
    "E7R1-15"
  ],
  "rowId": "EM7P-SUP-02",
  "schemaVersion": "em7p-sup02-evidence-cadence.v1",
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
