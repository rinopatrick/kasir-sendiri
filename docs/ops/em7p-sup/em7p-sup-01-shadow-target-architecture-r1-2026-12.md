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
    "applicationOpenBarrier": [
      "schema905 shape lane-verified",
      "retirement marker retired",
      "chain evidence manifest sealed",
      "final protected backup restore drill pass",
      "owner operational cutover authorization present"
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
    "states": [
      "INPUT-BOUND",
      "DERIVED-TARGET-INIT",
      "SHADOW-BUILDING",
      "SHADOW-COMPLETE",
      "PRESEAL-VALIDATED",
      "SEALED-CANDIDATE",
      "ACTIVATED-BY-OWNER-CUTOVER",
      "FAILED-CLOSED",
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
        "SHADOW-BUILDING",
        "FAILED-CLOSED"
      ],
      [
        "PRESEAL-VALIDATED",
        "FAILED-CLOSED"
      ],
      [
        "FAILED-CLOSED",
        "DISCARDED"
      ]
    ]
  },
  "designAmendment": {
    "amendmentArtifactPath": "docs/ops/em7p-sup/em7p-sup-01-shadow-target-architecture-r1-2026-12.md",
    "baselineRedesignGitBlobSha256": "1b24309f13a57487bc641f0532aa11874a9b3b5822a3599cdc64aa0f52e80e54",
    "digestAlgorithm": "em7plus-amendment-payload-digest-v1",
    "targetPath": "docs/ops/em7plus-scale-redesign-2026-12.md"
  },
  "goldenVectors": [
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
  "machinePayloadDigestSha256": "343296f2968e8bb99012e1a349b760906403a51915648f26d872102d7986ce3f",
  "negativeExpectations": [
    {
      "expectedFailure": "shadow-in-source-forbidden",
      "id": "NEG-SHADOW-IN-SOURCE",
      "mutation": "place shadow rows in source file"
    },
    {
      "expectedFailure": "partial-target-open-forbidden",
      "id": "NEG-PARTIAL-OPEN",
      "mutation": "open target before SEALED-CANDIDATE"
    },
    {
      "expectedFailure": "direct-in-place-not-equivalent",
      "id": "NEG-DIRECT-EQUIVALENCE",
      "mutation": "claim direct-in-place equivalent evidence"
    },
    {
      "expectedFailure": "machine-payload-digest-mismatch",
      "id": "NEG-DIGEST",
      "mutation": "change payload bytes without recomputing digest"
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
  "r1HolesClosed": [
    "E7R1-03-architecture-portion",
    "E7R1-20-architecture-portion"
  ],
  "rowId": "EM7P-SUP-01",
  "schemaVersion": "em7p-sup01-shadow-target-architecture.v1",
  "xgRowsNotDecided": "XG-01..XG-28"
}
```

## Canonicalization dan golden evidence

Golden-vector bytes adalah tepat isi satu baris `canonicalBytes`; tidak ada LF dalam payload. Digest machine payload adalah SHA-256 atas canonical JSON object dengan field `machinePayloadDigestSha256` absent. Central strict executor/transcript untuk semua artifact EM7P-SUP berada pada consistency sweep terkonsolidasi di redesign doc; validator duplikatif sengaja tidak dibuat per file agar tidak drift.

## Dependencies yang sengaja tidak ditutup

EM7P-SUP-05/06/07B tetap OWNER rows; XG-01..XG-28 tetap undecided. Artefak ini tidak membuka freeze, tidak memberi implementation dispatch, dan tidak memberi production authorization.

## Verdict row

`CLOSED-CONTRACT-CANDIDATE-NOT-IMPLEMENTATION-AUTHORIZATION`.
