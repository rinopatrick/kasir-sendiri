# EM7P-SUP-01 — shadow-target blue-green architecture R1

Tanggal: 2026-12
Status: **design-authoritative docs-only ROUND-1; contract candidate; implementation freeze tetap tertutup; bukan owner approval; bukan independent-review READY-INTEGRATE; bukan implementation-ready; bukan production GO**

Row `EM7P-SUP-01` adalah DESIGN-AUTHORITATIVE. Block `json-machine` adalah satu-satunya machine authority untuk amendment ini; prose adalah ringkasan non-authoritative. Tidak ada addendum-supersede: redesign target diamendemen in-place dan menunjuk file ini sebagai authority tunggal untuk topologi shadow-target/blue-green.

## Closure scope

Amendment ini menutup bagian arsitektur dari `E7R1-03` dan `E7R1-20`: source tetap authoritative/read-only selama preparation; derived target adalah artifact kandidat non-authoritative sampai `SEALED-CANDIDATE`; shadow rows berada hanya di derived target SQLite file, tidak pernah di source; activation blue/green adalah operational cutover owner-gated setelah seal/evidence chain, bukan bagian write transaction migration. Direct-in-place tidak equivalent dan tidak boleh memakai evidence shadow-target.

Detail physical publication object-level adalah authority `EM7P-SUP-04`; workspace/fencing detail adalah authority `EM7P-SUP-07A`. File ini sengaja tidak menduplikasi authority tersebut.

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
    "activationGuard": {
      "appliesToTransition": [
        "SEALED-CANDIDATE",
        "ACTIVATED-BY-OWNER-CUTOVER"
      ],
      "barrierObject": "applicationOpenBarrier",
      "rule": "all key/requiredValue pairs must match exactly; absent, false, unknown, or extra substitute evidence fail-closed"
    },
    "applicationOpenBarrier": [
      {
        "key": "schema905LaneVerified",
        "requiredValue": true
      },
      {
        "key": "retirementMarker",
        "requiredValue": "retired"
      },
      {
        "key": "chainEvidenceSealed",
        "requiredValue": true
      },
      {
        "key": "backupRestoreDrill",
        "requiredValue": "pass"
      },
      {
        "key": "ownerCutoverAuthorization",
        "requiredValue": "present"
      }
    ],
    "compatibilityCommitments": [
      "immutable evidence triggers preserved",
      "no in-place source overwrite",
      "durable predecessor reports remain evidence inputs",
      "semantic snapshot and streaming digest algorithms are evidence inputs not silently redefined",
      "direct-in-place is not equivalent evidence"
    ],
    "failureRules": [
      "partial target never opens as application database",
      "cross-installation or cross-incarnation artifact binding fail-closed",
      "unknown state or transition fail-closed",
      "shadow object in source fail-closed"
    ],
    "stateEnumVersion": "em7p-sup01-topology-state-enum.v2",
    "stateMachineScope": "topology-level lifecycle with failure/quarantine/discard safety envelope; post-activation operational incident/rollback is outside this artifact and remains restore/recovery authority, not an unrepresented transition",
    "states": [
      "INPUT-BOUND",
      "DERIVED-TARGET-INIT",
      "SHADOW-BUILDING",
      "SHADOW-COMPLETE",
      "PRESEAL-VALIDATED",
      "SEALED-CANDIDATE",
      "ACTIVATED-BY-OWNER-CUTOVER",
      "FAILED-CLOSED",
      "QUARANTINED",
      "DISCARDED"
    ],
    "topology": {
      "blueGreenMeaning": "blue is current authoritative input; green is sealed derived target candidate; activation is owner-gated operational cutover outside migration write transaction",
      "derivedTargetRole": "derived non-authoritative candidate until sealed",
      "shadowRowsPlacement": "inside derived target SQLite file only; never in source file",
      "shadowTablePattern": "^em7plus_sh_(em7|em8|em10)__[a-z0-9_]+__v1$",
      "sourceAuthority": "input snapshot/file remains authoritative and read-only during preparation",
      "workspacePlacement": "per-stage sidecar outside artifact root; never authority"
    },
    "transitionClosure": "validTransitionPairs is closed total for this artifact; absent pair is invalid",
    "validTransitionPairs": [
      [
        "INPUT-BOUND",
        "DERIVED-TARGET-INIT"
      ],
      [
        "DERIVED-TARGET-INIT",
        "SHADOW-BUILDING"
      ],
      [
        "SHADOW-BUILDING",
        "SHADOW-COMPLETE"
      ],
      [
        "SHADOW-COMPLETE",
        "PRESEAL-VALIDATED"
      ],
      [
        "PRESEAL-VALIDATED",
        "SEALED-CANDIDATE"
      ],
      [
        "SEALED-CANDIDATE",
        "ACTIVATED-BY-OWNER-CUTOVER"
      ],
      [
        "INPUT-BOUND",
        "FAILED-CLOSED"
      ],
      [
        "DERIVED-TARGET-INIT",
        "FAILED-CLOSED"
      ],
      [
        "SHADOW-BUILDING",
        "FAILED-CLOSED"
      ],
      [
        "SHADOW-COMPLETE",
        "FAILED-CLOSED"
      ],
      [
        "PRESEAL-VALIDATED",
        "FAILED-CLOSED"
      ],
      [
        "SEALED-CANDIDATE",
        "QUARANTINED"
      ],
      [
        "FAILED-CLOSED",
        "QUARANTINED"
      ],
      [
        "QUARANTINED",
        "DISCARDED"
      ]
    ]
  },
  "designAmendment": {
    "amendmentArtifactPath": "docs/ops/em7p-sup/em7p-sup-01-shadow-target-architecture-r1-2026-12.md",
    "baselineRedesignGitBlobSha256": "1b24309f13a57487bc641f0532aa11874a9b3b5822a3599cdc64aa0f52e80e54",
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
      "canonicalBytes": "{\"from\":\"SHADOW-COMPLETE\",\"result\":\"valid\",\"stage\":\"EM7\",\"to\":\"PRESEAL-VALIDATED\"}",
      "id": "GV-01-state-transition",
      "sha256": "66d983fcc07114a18e529efaaad262dd465b17a4b0d86429160a0c141c3e6411",
      "value": {
        "from": "SHADOW-COMPLETE",
        "result": "valid",
        "stage": "EM7",
        "to": "PRESEAL-VALIDATED"
      }
    },
    {
      "canonicalBytes": "{\"backupRestoreDrill\":\"pass\",\"chainEvidenceSealed\":true,\"openDecision\":\"eligible-for-operational-review-only\",\"ownerCutoverAuthorization\":\"present\",\"retirementMarker\":\"retired\",\"schema905LaneVerified\":true}",
      "id": "GV-02-open-barrier",
      "sha256": "0193ff93dfe77d099c7b92c2576928616901a2808c3300de0ec8d7dcee3678c8",
      "value": {
        "backupRestoreDrill": "pass",
        "chainEvidenceSealed": true,
        "openDecision": "eligible-for-operational-review-only",
        "ownerCutoverAuthorization": "present",
        "retirementMarker": "retired",
        "schema905LaneVerified": true
      }
    }
  ],
  "implementationAuthorization": false,
  "machinePayloadDigestSha256": "c010b31a156f88ae2bb7908a0c6ad9a31dcdffff5fe30928309bfcf8a93df2e7",
  "machineSchema": {
    "contractShape": {
      "additionalProperties": "fail-closed",
      "keysExactly": [
        "activationGuard",
        "applicationOpenBarrier",
        "compatibilityCommitments",
        "failureRules",
        "stateEnumVersion",
        "stateMachineScope",
        "states",
        "topology",
        "transitionClosure",
        "validTransitionPairs"
      ],
      "properties": {
        "activationGuard": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "appliesToTransition",
            "barrierObject",
            "rule"
          ],
          "properties": {
            "appliesToTransition": {
              "items": {
                "type": "string"
              },
              "maxItems": 2,
              "minItems": 2,
              "ordered": true,
              "type": "array"
            },
            "barrierObject": {
              "type": "string"
            },
            "rule": {
              "type": "string"
            }
          },
          "requiredExactly": [
            "appliesToTransition",
            "barrierObject",
            "rule"
          ],
          "type": "object"
        },
        "applicationOpenBarrier": {
          "items": {
            "anyOf": [
              {
                "additionalProperties": "fail-closed",
                "keysExactly": [
                  "key",
                  "requiredValue"
                ],
                "properties": {
                  "key": {
                    "type": "string"
                  },
                  "requiredValue": {
                    "type": "boolean"
                  }
                },
                "requiredExactly": [
                  "key",
                  "requiredValue"
                ],
                "type": "object"
              },
              {
                "additionalProperties": "fail-closed",
                "keysExactly": [
                  "key",
                  "requiredValue"
                ],
                "properties": {
                  "key": {
                    "type": "string"
                  },
                  "requiredValue": {
                    "type": "string"
                  }
                },
                "requiredExactly": [
                  "key",
                  "requiredValue"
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
        "compatibilityCommitments": {
          "items": {
            "type": "string"
          },
          "maxItems": 5,
          "minItems": 5,
          "ordered": true,
          "type": "array"
        },
        "failureRules": {
          "items": {
            "type": "string"
          },
          "maxItems": 4,
          "minItems": 4,
          "ordered": true,
          "type": "array"
        },
        "stateEnumVersion": {
          "type": "string"
        },
        "stateMachineScope": {
          "type": "string"
        },
        "states": {
          "items": {
            "type": "string"
          },
          "maxItems": 10,
          "minItems": 10,
          "ordered": true,
          "type": "array"
        },
        "topology": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "blueGreenMeaning",
            "derivedTargetRole",
            "shadowRowsPlacement",
            "shadowTablePattern",
            "sourceAuthority",
            "workspacePlacement"
          ],
          "properties": {
            "blueGreenMeaning": {
              "type": "string"
            },
            "derivedTargetRole": {
              "type": "string"
            },
            "shadowRowsPlacement": {
              "type": "string"
            },
            "shadowTablePattern": {
              "type": "string"
            },
            "sourceAuthority": {
              "type": "string"
            },
            "workspacePlacement": {
              "type": "string"
            }
          },
          "requiredExactly": [
            "blueGreenMeaning",
            "derivedTargetRole",
            "shadowRowsPlacement",
            "shadowTablePattern",
            "sourceAuthority",
            "workspacePlacement"
          ],
          "type": "object"
        },
        "transitionClosure": {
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
          "maxItems": 14,
          "minItems": 14,
          "ordered": true,
          "type": "array"
        }
      },
      "requiredExactly": [
        "activationGuard",
        "applicationOpenBarrier",
        "compatibilityCommitments",
        "failureRules",
        "stateEnumVersion",
        "stateMachineScope",
        "states",
        "topology",
        "transitionClosure",
        "validTransitionPairs"
      ],
      "type": "object"
    },
    "enumValues": {
      "closureDisposition": [
        "CONTRACT-CANDIDATE-MACHINE-VALIDATION-PENDING"
      ],
      "failureTokens": [
        "direct-in-place-not-equivalent",
        "machine-payload-digest-mismatch",
        "partial-target-open-forbidden",
        "shadow-in-source-forbidden"
      ],
      "topologyStates": [
        "INPUT-BOUND",
        "DERIVED-TARGET-INIT",
        "SHADOW-BUILDING",
        "SHADOW-COMPLETE",
        "PRESEAL-VALIDATED",
        "SEALED-CANDIDATE",
        "ACTIVATED-BY-OWNER-CUTOVER",
        "FAILED-CLOSED",
        "QUARANTINED",
        "DISCARDED"
      ]
    },
    "enumVersions": {
      "canonicalization": "em7plus-canonical-json-r1",
      "closureDisposition": "em7p-sup-closure-disposition.v2",
      "failureTokens": "em7p-sup-failure-tokens.v2",
      "machineSchema": "em7p-sup-machine-schema.v2",
      "topologyStates": "em7p-sup01-topology-state-enum.v2"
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
      "expectedFailure": "shadow-in-source-forbidden",
      "failureTokenVersion": "em7p-sup-failure-tokens.v2",
      "id": "NEG-SHADOW-IN-SOURCE",
      "mutation": "",
      "mutationPatch": [
        {
          "op": "set",
          "path": [
            "contract",
            "topology",
            "shadowRowsPlacement"
          ],
          "value": "inside source SQLite file"
        }
      ],
      "positiveNegativeDisjointness": "positive object must pass with zero failures; after applying exactly this patch the validator must produce exactly the singleton expectedFailure and no positive interpretation",
      "recomputeDigestAfterMutation": true,
      "validatorOutcome": "invalid-exact-singleton"
    },
    {
      "expectedFailure": "partial-target-open-forbidden",
      "failureTokenVersion": "em7p-sup-failure-tokens.v2",
      "id": "NEG-PARTIAL-OPEN",
      "mutation": "",
      "mutationPatch": [
        {
          "op": "set",
          "path": [
            "contract",
            "applicationOpenBarrier",
            0,
            "requiredValue"
          ],
          "value": false
        }
      ],
      "positiveNegativeDisjointness": "positive object must pass with zero failures; after applying exactly this patch the validator must produce exactly the singleton expectedFailure and no positive interpretation",
      "recomputeDigestAfterMutation": true,
      "validatorOutcome": "invalid-exact-singleton"
    },
    {
      "expectedFailure": "direct-in-place-not-equivalent",
      "failureTokenVersion": "em7p-sup-failure-tokens.v2",
      "id": "NEG-DIRECT-EQUIVALENCE",
      "mutation": "",
      "mutationPatch": [
        {
          "old": "direct-in-place is not equivalent evidence",
          "op": "replace-value",
          "path": [
            "contract",
            "compatibilityCommitments"
          ],
          "value": "direct-in-place is equivalent evidence"
        }
      ],
      "positiveNegativeDisjointness": "positive object must pass with zero failures; after applying exactly this patch the validator must produce exactly the singleton expectedFailure and no positive interpretation",
      "recomputeDigestAfterMutation": true,
      "validatorOutcome": "invalid-exact-singleton"
    },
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
    }
  ],
  "ownerDependenciesRecordedNotClosed": [
    "EM7P-SUP-05 deployment risk",
    "EM7P-SUP-06 downtime/service window",
    "EM7P-SUP-07B privacy retention"
  ],
  "ownerRowsNotClosed": [
    "EM7P-SUP-05",
    "EM7P-SUP-06",
    "EM7P-SUP-07B"
  ],
  "productionGo": false,
  "r1HolesAddressedInDesignCandidate": [
    "E7R1-03-architecture-portion",
    "E7R1-20-architecture-portion"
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
  "rowId": "EM7P-SUP-01",
  "schemaVersion": "em7p-sup01-shadow-target-architecture.v2",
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
