# EM7P-SUP-01 — shadow-target blue-green architecture R1

Tanggal: 2026-12
Status: **design-authoritative docs-only ROUND-1; contract candidate; implementation freeze tetap tertutup; bukan owner approval; bukan independent-review READY-INTEGRATE; bukan implementation-ready; bukan production GO**

Row `EM7P-SUP-01` adalah DESIGN-AUTHORITATIVE. Block `json-machine` adalah satu-satunya machine authority untuk amendment ini; prose adalah ringkasan non-authoritative. Tidak ada addendum-supersede: redesign target diamendemen in-place dan menunjuk file ini sebagai authority tunggal untuk topologi shadow-target/blue-green.

## Closure scope

Amendment ini menutup bagian arsitektur dari `E7R1-03` dan `E7R1-20`: source tetap authoritative/read-only selama preparation; derived target adalah artifact kandidat non-authoritative sampai `SEALED-CANDIDATE`; shadow rows berada hanya di derived target SQLite file, tidak pernah di source; activation blue/green adalah operational cutover owner-gated setelah seal/evidence chain, bukan bagian write transaction migration. Direct-in-place tidak equivalent dan tidak boleh memakai evidence shadow-target.

Detail physical publication object-level adalah authority `EM7P-SUP-04`; workspace/fencing detail adalah authority `EM7P-SUP-07A`. File ini sengaja tidak menduplikasi authority tersebut.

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
    "stateMachine": {
      "closureStateSemantics": "FAILED-CLOSED and QUARANTINED are nonterminal containment states with explicit operator-controlled transitions; only terminalStates have no outgoing transitions",
      "initialState": "INPUT-BOUND",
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
      "terminalStates": [
        "ACTIVATED-BY-OWNER-CUTOVER",
        "DISCARDED"
      ],
      "transitionClosure": "validTransitionPairs is closed total for this artifact; absent pair is invalid",
      "transitions": [
        {
          "evidenceRequirement": "transition evidence artifact exact for guard class",
          "from": "INPUT-BOUND",
          "guard": "input-binding-sealed",
          "to": "DERIVED-TARGET-INIT"
        },
        {
          "evidenceRequirement": "transition evidence artifact exact for guard class",
          "from": "DERIVED-TARGET-INIT",
          "guard": "workspace-fence-acquired",
          "to": "SHADOW-BUILDING"
        },
        {
          "evidenceRequirement": "transition evidence artifact exact for guard class",
          "from": "SHADOW-BUILDING",
          "guard": "shadow-copy-complete",
          "to": "SHADOW-COMPLETE"
        },
        {
          "evidenceRequirement": "transition evidence artifact exact for guard class",
          "from": "SHADOW-COMPLETE",
          "guard": "preseal-validation-pass",
          "to": "PRESEAL-VALIDATED"
        },
        {
          "evidenceRequirement": "transition evidence artifact exact for guard class",
          "from": "PRESEAL-VALIDATED",
          "guard": "evidence-manifest-sealed",
          "to": "SEALED-CANDIDATE"
        },
        {
          "evidenceRequirement": "transition evidence artifact exact for guard class",
          "from": "SEALED-CANDIDATE",
          "guard": "owner-operational-cutover-authorized plus applicationOpenBarrier exact",
          "to": "ACTIVATED-BY-OWNER-CUTOVER"
        },
        {
          "evidenceRequirement": "failure evidence exact",
          "from": "INPUT-BOUND",
          "guard": "validation-or-execution-failure",
          "to": "FAILED-CLOSED"
        },
        {
          "evidenceRequirement": "failure evidence exact",
          "from": "DERIVED-TARGET-INIT",
          "guard": "validation-or-execution-failure",
          "to": "FAILED-CLOSED"
        },
        {
          "evidenceRequirement": "failure evidence exact",
          "from": "SHADOW-BUILDING",
          "guard": "validation-or-execution-failure",
          "to": "FAILED-CLOSED"
        },
        {
          "evidenceRequirement": "failure evidence exact",
          "from": "SHADOW-COMPLETE",
          "guard": "validation-or-execution-failure",
          "to": "FAILED-CLOSED"
        },
        {
          "evidenceRequirement": "failure evidence exact",
          "from": "PRESEAL-VALIDATED",
          "guard": "validation-or-execution-failure",
          "to": "FAILED-CLOSED"
        },
        {
          "evidenceRequirement": "quarantine evidence exact",
          "from": "INPUT-BOUND",
          "guard": "integrity-or-evidence-doubt",
          "to": "QUARANTINED"
        },
        {
          "evidenceRequirement": "quarantine evidence exact",
          "from": "DERIVED-TARGET-INIT",
          "guard": "integrity-or-evidence-doubt",
          "to": "QUARANTINED"
        },
        {
          "evidenceRequirement": "quarantine evidence exact",
          "from": "SHADOW-BUILDING",
          "guard": "integrity-or-evidence-doubt",
          "to": "QUARANTINED"
        },
        {
          "evidenceRequirement": "quarantine evidence exact",
          "from": "SHADOW-COMPLETE",
          "guard": "integrity-or-evidence-doubt",
          "to": "QUARANTINED"
        },
        {
          "evidenceRequirement": "quarantine evidence exact",
          "from": "PRESEAL-VALIDATED",
          "guard": "integrity-or-evidence-doubt",
          "to": "QUARANTINED"
        },
        {
          "evidenceRequirement": "quarantine evidence exact",
          "from": "SEALED-CANDIDATE",
          "guard": "integrity-or-evidence-doubt",
          "to": "QUARANTINED"
        },
        {
          "evidenceRequirement": "containment evidence exact",
          "from": "FAILED-CLOSED",
          "guard": "operator-controlled-containment",
          "to": "QUARANTINED"
        },
        {
          "evidenceRequirement": "discard evidence exact",
          "from": "QUARANTINED",
          "guard": "operator-approved-discard",
          "to": "DISCARDED"
        }
      ]
    },
    "topology": {
      "blueGreenMeaning": "blue is current authoritative input; green is sealed derived target candidate; activation is owner-gated operational cutover outside migration write transaction",
      "derivedTargetRole": "derived non-authoritative candidate until sealed",
      "shadowRowsPlacement": "inside derived target SQLite file only; never in source file",
      "shadowTablePattern": "^em7plus_sh_(em7|em8|em10)__[a-z0-9_]+__v1$",
      "sourceAuthority": "input snapshot/file remains authoritative and read-only during preparation",
      "workspacePlacement": "per-stage sidecar outside artifact root; never authority"
    }
  },
  "designAmendment": {
    "amendmentArtifactPath": "docs/ops/em7p-sup/em7p-sup-01-shadow-target-architecture-r1-2026-12.md",
    "baselineBlobContentDigestRule": "sha256-over-git-blob-content-bytes",
    "baselineRedesignGitBlobSha256": "1b24309f13a57487bc641f0532aa11874a9b3b5822a3599cdc64aa0f52e80e54",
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
  "machinePayloadDigestSha256": "1c4c0032292ea2daf412aa768dda2fa60a5b27bbabc2717c5eb15d12fc33f74d",
  "machineSchema": {
    "contractShape": {
      "additionalProperties": "fail-closed",
      "keysExactly": [
        "activationGuard",
        "applicationOpenBarrier",
        "compatibilityCommitments",
        "failureRules",
        "stateMachine",
        "topology"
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
                "minLength": 1,
                "type": "string"
              },
              "maxItems": 2,
              "minItems": 2,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "barrierObject": {
              "minLength": 1,
              "type": "string"
            },
            "rule": {
              "minLength": 1,
              "type": "string"
            }
          },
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
                    "minLength": 1,
                    "type": "string"
                  },
                  "requiredValue": {
                    "type": "boolean"
                  }
                },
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
                    "minLength": 1,
                    "type": "string"
                  },
                  "requiredValue": {
                    "minLength": 1,
                    "type": "string"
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
        "compatibilityCommitments": {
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
        "failureRules": {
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
        "stateMachine": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "closureStateSemantics",
            "initialState",
            "stateEnumVersion",
            "stateMachineScope",
            "states",
            "terminalStates",
            "transitionClosure",
            "transitions"
          ],
          "properties": {
            "closureStateSemantics": {
              "minLength": 1,
              "type": "string"
            },
            "initialState": {
              "minLength": 1,
              "type": "string",
              "enum": [
                "INPUT-BOUND"
              ]
            },
            "stateEnumVersion": {
              "minLength": 1,
              "type": "string"
            },
            "stateMachineScope": {
              "minLength": 1,
              "type": "string"
            },
            "states": {
              "items": {
                "minLength": 1,
                "type": "string",
                "enum": [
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
              "maxItems": 10,
              "minItems": 10,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "terminalStates": {
              "items": {
                "minLength": 1,
                "type": "string",
                "enum": [
                  "ACTIVATED-BY-OWNER-CUTOVER",
                  "DISCARDED"
                ]
              },
              "maxItems": 2,
              "minItems": 2,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "transitionClosure": {
              "minLength": 1,
              "type": "string"
            },
            "transitions": {
              "items": {
                "additionalProperties": "fail-closed",
                "keysExactly": [
                  "evidenceRequirement",
                  "from",
                  "guard",
                  "to"
                ],
                "properties": {
                  "evidenceRequirement": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "from": {
                    "minLength": 1,
                    "type": "string",
                    "enum": [
                      "INPUT-BOUND",
                      "DERIVED-TARGET-INIT",
                      "SHADOW-BUILDING",
                      "SHADOW-COMPLETE",
                      "PRESEAL-VALIDATED",
                      "SEALED-CANDIDATE",
                      "FAILED-CLOSED",
                      "QUARANTINED"
                    ]
                  },
                  "guard": {
                    "minLength": 1,
                    "type": "string",
                    "enum": [
                      "input-binding-sealed",
                      "workspace-fence-acquired",
                      "shadow-copy-complete",
                      "preseal-validation-pass",
                      "evidence-manifest-sealed",
                      "owner-operational-cutover-authorized plus applicationOpenBarrier exact",
                      "validation-or-execution-failure",
                      "integrity-or-evidence-doubt",
                      "operator-controlled-containment",
                      "operator-approved-discard"
                    ]
                  },
                  "to": {
                    "minLength": 1,
                    "type": "string",
                    "enum": [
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
                  }
                },
                "type": "object"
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
              "minLength": 1,
              "type": "string"
            },
            "derivedTargetRole": {
              "minLength": 1,
              "type": "string"
            },
            "shadowRowsPlacement": {
              "minLength": 1,
              "type": "string"
            },
            "shadowTablePattern": {
              "minLength": 1,
              "type": "string"
            },
            "sourceAuthority": {
              "minLength": 1,
              "type": "string"
            },
            "workspacePlacement": {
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
                    "from",
                    "result",
                    "stage",
                    "to"
                  ],
                  "properties": {
                    "from": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "result": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "stage": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "to": {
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
                    "backupRestoreDrill",
                    "chainEvidenceSealed",
                    "openDecision",
                    "ownerCutoverAuthorization",
                    "retirementMarker",
                    "schema905LaneVerified"
                  ],
                  "properties": {
                    "backupRestoreDrill": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "chainEvidenceSealed": {
                      "type": "boolean"
                    },
                    "openDecision": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "ownerCutoverAuthorization": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "retirementMarker": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "schema905LaneVerified": {
                      "type": "boolean"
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
        "maxItems": 3,
        "minItems": 3,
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
                      "old",
                      "op",
                      "path",
                      "value"
                    ],
                    "properties": {
                      "old": {
                        "minLength": 1,
                        "type": "string"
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
                "E7R1-03-architecture-portion",
                "E7R1-20-architecture-portion"
              ]
            },
            "status": {
              "minLength": 1,
              "type": "string",
              "enum": [
                "DIRECTION-CLOSED-MECHANICS-PARTIAL"
              ]
            }
          },
          "type": "object"
        },
        "maxItems": 2,
        "minItems": 2,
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
      "expectedFailure": "shadow-in-source-forbidden",
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-SHADOW-IN-SOURCE",
      "mutation": "mutation executable exact: NEG-SHADOW-IN-SOURCE applies mutationPatch then optionally reseals digest according to recomputeDigestAfterMutation",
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
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-PARTIAL-OPEN",
      "mutation": "mutation executable exact: NEG-PARTIAL-OPEN applies mutationPatch then optionally reseals digest according to recomputeDigestAfterMutation",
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
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-DIRECT-EQUIVALENCE",
      "mutation": "mutation executable exact: NEG-DIRECT-EQUIVALENCE applies mutationPatch then optionally reseals digest according to recomputeDigestAfterMutation",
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
  "r1HoleAdjudications": [
    {
      "acceptanceTest": {
        "exactFieldRefs": [
          "contract.topology.shadowRowsPlacement",
          "contract.stateMachine.states",
          "contract.stateMachine.transitions[*].guard",
          "contract.activationGuard",
          "contract.applicationOpenBarrier[*].requiredValue"
        ],
        "missingExternalArtifacts": [
          {
            "artifactRef": "runtime-implementation-evidence",
            "reason": "shadow topology and open-barrier behavior are design-only until implementation/runtime evidence exists"
          },
          {
            "artifactRef": "owner-operational-cutover-decision",
            "reason": "activation remains owner-bound"
          }
        ],
        "oracleRefs": [
          "internal-negative:NEG-SHADOW-IN-SOURCE",
          "internal-negative:NEG-PARTIAL-OPEN",
          "golden-vector:GV-01-state-transition",
          "golden-vector:GV-02-open-barrier"
        ],
        "requirement": "accept shadow architecture only if exact topology, state machine, activation guard, and open-barrier fields validate against their hole-specific negative/golden oracles"
      },
      "evidenceBoundary": "design-candidate-only",
      "holeId": "E7R1-03-architecture-portion",
      "status": "DIRECTION-CLOSED-MECHANICS-PARTIAL"
    },
    {
      "acceptanceTest": {
        "exactFieldRefs": [
          "contract.compatibilityCommitments",
          "contract.topology.derivedTargetRole",
          "contract.failureRules"
        ],
        "missingExternalArtifacts": [
          {
            "artifactRef": "independent-compatibility-review",
            "reason": "direct-in-place non-equivalence requires independent review and runtime differential evidence"
          }
        ],
        "oracleRefs": [
          "internal-negative:NEG-DIRECT-EQUIVALENCE",
          "internal-negative:NEG-SHADOW-IN-SOURCE"
        ],
        "requirement": "accept compatibility direction only when direct-in-place non-equivalence and target-only publication fields are machine-valid"
      },
      "evidenceBoundary": "design-candidate-only",
      "holeId": "E7R1-20-architecture-portion",
      "status": "DIRECTION-CLOSED-MECHANICS-PARTIAL"
    }
  ],
  "r1HolesAddressedInDesignCandidate": [
    "E7R1-03-architecture-portion-DIRECTION-CLOSED-MECHANICS-PARTIAL",
    "E7R1-20-architecture-portion-DIRECTION-CLOSED-MECHANICS-PARTIAL"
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
  "rowId": "EM7P-SUP-01",
  "schemaVersion": "em7p-sup01-shadow-target-architecture.v4",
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
