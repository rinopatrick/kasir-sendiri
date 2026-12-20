# DEP-TAX-01 — canonical environment/dataClass/copyRole/mutationOverlay mapping registry

Status: ROUND-2 REMEDIATED DESIGN AMENDMENT CANDIDATE — non-authoritative, docs-only, no implementation readiness, no production GO. Dependency `DEP-TAX-01`, STOP `STOP_UNRESOLVED_ENVIRONMENT_TAXONOMY_MAPPING`.

## 1. Authority boundary and canonical bytes

This is the single consolidated design candidate for this dependency in this lane. It references upstream EM6/WS-01/WS-03/WS-04 documents as authority and does not edit them. Canonical object bytes are UTF-8 JSON with object keys sorted by UTF-16 code-unit order, no insignificant whitespace, duplicate keys rejected, no trailing newline, strings byte-preserving without Unicode normalization, all integers/counts/lengths as canonical decimal strings, and JSON numeric values forbidden in these v1 artifacts, including validator transcripts. Digest means lowercase hex SHA-256 over those exact bytes. For every root object, `outputDigest` is SHA-256 over the canonical bytes of the same object with only the `outputDigest` field omitted; this exclusion is exact and avoids self-reference. Canonical empty byte-stream digest is `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`. Unknown critical field, missing required field, wrong type/enum/cardinality/order, uppercase digest, malformed decimal, inconsistent conditional nullability, unresolvable typed input ref, or evidence byte/digest mismatch is invalid fail-closed.

Strict validation is external-fixture validation: the positive object is the first `json` fence in section 4, the executable negative/evidence bundle is the second `json` fence in section 5, and the committed transcript is the third `json` fence in section 6. The validator contains no embedded positive instance and no embedded negative mutation instance; it reads those committed byte artifacts as argv files. `positiveLength` and `validationBundleLength` are canonical decimal strings, so the transcript itself obeys the numeric-free canonicalizer above.

## 2. Closed root schema exact

| field | machine rule | cardinality |
|---|---|---|
| `schema` | `const:crossdesign-environment-taxonomy-mapping.v1` | required; no omission |
| `artifactVersion` | `const:1` | required; no omission |
| `mappingId` | `token` | required; no omission |
| `canonicalEnvironment` | `enum:fixture|rehearsal|production` | required; no omission |
| `dataClass` | `enum:synthetic|production-copy|production-live` | required; no omission |
| `artifactPurpose` | `enum:contract-fixture|readiness-evidence|rehearsal-evidence|production-evidence|diagnostic` | required; no omission |
| `copyRole` | `enum:pristine|controlled-clone` | required; no omission |
| `mutationOverlay` | `enum:none|controlled-diagnostic` | required; no omission |
| `trackClass` | `nullable:enum:pure-copy-correctness-scale|controlled-churn-diagnostic` | required; no omission |
| `trackId` | `nullable:token` | required; no omission |
| `admissibilityClass` | `enum:owner-threshold-input|lower-bound-only|diagnostic-only` | required; no omission |
| `ownerLegacyEnvironment` | `nullable:enum:FIXTURE|REHEARSAL|PRODUCTION_COPY|PRODUCTION` | required; no omission |
| `outputDigest` | `hex64` | required; no omission |
| `producer` | `token` | required; no omission |
| `consumers` | `array-token` | required; no omission |
| `createdAtUtcMicros` | `decimal` | required; no omission |

Arrays typed `typed-refs` are sorted by `(schemaName,schemaVersion,objectRef,sha256,role)`, have exact keys `role/schemaName/schemaVersion/objectRef/sha256`, reject duplicate roles and duplicate exact rows, and must resolve to evidence objects in the validation bundle with byte-exact SHA-256 equality. Token/enum arrays are sorted byte-lexicographically and unique unless an artifact-specific sequence rule explicitly says otherwise. Nested object exact shapes are constrained by the semantic rules in section 3 and executable validator below.

## 3. Domain contract exact

The canonical tuple `(canonicalEnvironment,dataClass,artifactPurpose,copyRole,mutationOverlay,trackClass,admissibilityClass)` is a closed admissibility matrix, not independent enum validation. Exactly five tuple rows are legal in v1: `(fixture,synthetic,contract-fixture,pristine,none,pure-copy-correctness-scale,lower-bound-only)`; `(rehearsal,production-copy,readiness-evidence,pristine,none,pure-copy-correctness-scale,lower-bound-only)`; `(rehearsal,production-copy,rehearsal-evidence,pristine,none,pure-copy-correctness-scale,owner-threshold-input)`; `(rehearsal,production-copy,diagnostic,controlled-clone,controlled-diagnostic,controlled-churn-diagnostic,diagnostic-only)`; `(production,production-live,production-evidence,pristine,none,null,owner-threshold-input)`. Every other tuple is fail-closed. In particular fixture/synthetic rehearsal evidence is invalid, rehearsal evidence never uses production-live data, production evidence never uses rehearsal or production-copy, and promotion from rehearsal to production is never inferential.

`trackClass` and `trackId` are both null or both non-null. Measurement pairs are exact: pristine+none+pure-copy-correctness-scale, or controlled-clone+controlled-diagnostic+controlled-churn-diagnostic. Operational production evidence uses both null. Owner legacy uppercase mapping is exact when present: `FIXTURE` requires environment fixture, `REHEARSAL` requires rehearsal, `PRODUCTION` requires production, and `PRODUCTION_COPY` is not an environment; it requires exactly `(rehearsal,production-copy)`. Forbidden literals `production-copy-pure` and `controlled-write-diagnostic` remain invalid unknown enums, never aliases. WS-04 normal evidence is exactly rehearsal+production-copy+rehearsal-evidence and never production-evidence.

Validation bundle schema exact: root keys exactly `schema`, `artifactVersion`, `bundleId`, `evidenceObjects`, `negativeFixtures`, `outputDigest`; schema `<artifact-schema>.validation-bundle.v1`; evidence rows exact keys `objectRef/canonicalBytesHex`; negative fixture rows exact keys `id/expected/objectCanonicalHex/dropEvidenceObjectRefs/evidenceObjectOverrides`, sorted by `id`. Overrides replace same-`objectRef` positive evidence only for that fixture execution; drops remove exact object refs. Fixture expected failures are executable outputs of the validator, not prose expectations.

## 4. Embedded golden vector machine bytes

Canonical UTF-8 object bytes (one line; no trailing newline inside object):

```json
{"admissibilityClass":"owner-threshold-input","artifactPurpose":"rehearsal-evidence","artifactVersion":"1","canonicalEnvironment":"rehearsal","consumers":["artifact-cas-validator","ws04-rehearsal-validator"],"copyRole":"pristine","createdAtUtcMicros":"0","dataClass":"production-copy","mappingId":"GV-TAX-001","mutationOverlay":"none","outputDigest":"aeda234ee37c6fa8b98f18d0ef300e54d468551cf90fdcf0513fac5b572e8471","ownerLegacyEnvironment":null,"producer":"ws04-taxonomy-producer","schema":"crossdesign-environment-taxonomy-mapping.v1","trackClass":"pure-copy-correctness-scale","trackId":"track-fixture-001"}
```

- canonical byte length: `611`
- canonical sha256: `a27fb1bf46e07ee4ed1ea60581ce4966a520b2a5face35bee01c7a5dff0f1ea0`
- canonical bytes hex:

```text
7b2261646d6973736962696c697479436c617373223a226f776e65722d7468726573686f6c642d696e707574222c226172746966616374507572706f7365223a2272656865617273616c2d65766964656e6365222c22617274696661637456657273696f6e223a2231222c2263616e6f6e6963616c456e7669726f6e6d656e74223a2272656865617273616c222c22636f6e73756d657273223a5b2261727469666163742d6361732d76616c696461746f72222c22777330342d72656865617273616c2d76616c696461746f72225d2c22636f7079526f6c65223a227072697374696e65222c226372656174656441745574634d6963726f73223a2230222c2264617461436c617373223a2270726f64756374696f6e2d636f7079222c226d617070696e674964223a2247562d5441582d303031222c226d75746174696f6e4f7665726c6179223a226e6f6e65222c226f7574707574446967657374223a2261656461323334656533376336666138623938663138643065663330306535346434363835353163663930666463663035313366616335623537326538343731222c226f776e65724c6567616379456e7669726f6e6d656e74223a6e756c6c2c2270726f6475636572223a22777330342d7461786f6e6f6d792d70726f6475636572222c22736368656d61223a2263726f737364657369676e2d656e7669726f6e6d656e742d7461786f6e6f6d792d6d617070696e672e7631222c22747261636b436c617373223a22707572652d636f70792d636f72726563746e6573732d7363616c65222c22747261636b4964223a22747261636b2d666978747572652d303031227d
```

## 5. External executable negative fixtures and resolution evidence

The following canonical validation bundle is executable input. Its evidence objects are the byte-resolution universe for the positive object and its negative fixtures are complete byte-exact candidate objects, not validator-internal mutations.

```json
{"artifactVersion":"1","bundleId":"VB-TAX-001","evidenceObjects":[],"negativeFixtures":[{"dropEvidenceObjectRefs":[],"evidenceObjectOverrides":[],"expected":"TUPLE_ADMISSIBILITY_MISMATCH","id":"ND-TAX-001","objectCanonicalHex":"7b2261646d6973736962696c697479436c617373223a226f776e65722d7468726573686f6c642d696e707574222c226172746966616374507572706f7365223a2272656865617273616c2d65766964656e6365222c22617274696661637456657273696f6e223a2231222c2263616e6f6e6963616c456e7669726f6e6d656e74223a2266697874757265222c22636f6e73756d657273223a5b2261727469666163742d6361732d76616c696461746f72222c22777330342d72656865617273616c2d76616c696461746f72225d2c22636f7079526f6c65223a227072697374696e65222c226372656174656441745574634d6963726f73223a2230222c2264617461436c617373223a2273796e746865746963222c226d617070696e674964223a2247562d5441582d303031222c226d75746174696f6e4f7665726c6179223a226e6f6e65222c226f7574707574446967657374223a2264323230323762623933373133326639313737326636663931346461363137633133346565343462306663623333343830626536373764383737633535646134222c226f776e65724c6567616379456e7669726f6e6d656e74223a6e756c6c2c2270726f6475636572223a22777330342d7461786f6e6f6d792d70726f6475636572222c22736368656d61223a2263726f737364657369676e2d656e7669726f6e6d656e742d7461786f6e6f6d792d6d617070696e672e7631222c22747261636b436c617373223a22707572652d636f70792d636f72726563746e6573732d7363616c65222c22747261636b4964223a22747261636b2d666978747572652d303031227d"},{"dropEvidenceObjectRefs":[],"evidenceObjectOverrides":[],"expected":"TUPLE_ADMISSIBILITY_MISMATCH","id":"ND-TAX-002","objectCanonicalHex":"7b2261646d6973736962696c697479436c617373223a226f776e65722d7468726573686f6c642d696e707574222c226172746966616374507572706f7365223a2270726f64756374696f6e2d65766964656e6365222c22617274696661637456657273696f6e223a2231222c2263616e6f6e6963616c456e7669726f6e6d656e74223a2272656865617273616c222c22636f6e73756d657273223a5b2261727469666163742d6361732d76616c696461746f72222c22777330342d72656865617273616c2d76616c696461746f72225d2c22636f7079526f6c65223a227072697374696e65222c226372656174656441745574634d6963726f73223a2230222c2264617461436c617373223a2270726f64756374696f6e2d636f7079222c226d617070696e674964223a2247562d5441582d303031222c226d75746174696f6e4f7665726c6179223a226e6f6e65222c226f7574707574446967657374223a2262343261643734306366653866386266623239316632336434373338356138633337333465633937326136313062643237376464386665333334396461343064222c226f776e65724c6567616379456e7669726f6e6d656e74223a6e756c6c2c2270726f6475636572223a22777330342d7461786f6e6f6d792d70726f6475636572222c22736368656d61223a2263726f737364657369676e2d656e7669726f6e6d656e742d7461786f6e6f6d792d6d617070696e672e7631222c22747261636b436c617373223a22707572652d636f70792d636f72726563746e6573732d7363616c65222c22747261636b4964223a22747261636b2d666978747572652d303031227d"},{"dropEvidenceObjectRefs":[],"evidenceObjectOverrides":[],"expected":"TUPLE_ADMISSIBILITY_MISMATCH","id":"ND-TAX-003","objectCanonicalHex":"7b2261646d6973736962696c697479436c617373223a226f776e65722d7468726573686f6c642d696e707574222c226172746966616374507572706f7365223a2272656865617273616c2d65766964656e6365222c22617274696661637456657273696f6e223a2231222c2263616e6f6e6963616c456e7669726f6e6d656e74223a2270726f64756374696f6e222c22636f6e73756d657273223a5b2261727469666163742d6361732d76616c696461746f72222c22777330342d72656865617273616c2d76616c696461746f72225d2c22636f7079526f6c65223a227072697374696e65222c226372656174656441745574634d6963726f73223a2230222c2264617461436c617373223a2270726f64756374696f6e2d636f7079222c226d617070696e674964223a2247562d5441582d303031222c226d75746174696f6e4f7665726c6179223a226e6f6e65222c226f7574707574446967657374223a2263306138333338323064643164393237643064646139366135383736646437623462613232616434636437313230363430353364643431383134346237353236222c226f776e65724c6567616379456e7669726f6e6d656e74223a6e756c6c2c2270726f6475636572223a22777330342d7461786f6e6f6d792d70726f6475636572222c22736368656d61223a2263726f737364657369676e2d656e7669726f6e6d656e742d7461786f6e6f6d792d6d617070696e672e7631222c22747261636b436c617373223a22707572652d636f70792d636f72726563746e6573732d7363616c65222c22747261636b4964223a22747261636b2d666978747572652d303031227d"},{"dropEvidenceObjectRefs":[],"evidenceObjectOverrides":[],"expected":"TUPLE_ADMISSIBILITY_MISMATCH","id":"ND-TAX-004","objectCanonicalHex":"7b2261646d6973736962696c697479436c617373223a226f776e65722d7468726573686f6c642d696e707574222c226172746966616374507572706f7365223a2272656865617273616c2d65766964656e6365222c22617274696661637456657273696f6e223a2231222c2263616e6f6e6963616c456e7669726f6e6d656e74223a2272656865617273616c222c22636f6e73756d657273223a5b2261727469666163742d6361732d76616c696461746f72222c22777330342d72656865617273616c2d76616c696461746f72225d2c22636f7079526f6c65223a227072697374696e65222c226372656174656441745574634d6963726f73223a2230222c2264617461436c617373223a2270726f64756374696f6e2d6c697665222c226d617070696e674964223a2247562d5441582d303031222c226d75746174696f6e4f7665726c6179223a226e6f6e65222c226f7574707574446967657374223a2237653033396665303734336339663837383732313430376434306139623538386434356431363763356636343636663965623464313963396531623739373738222c226f776e65724c6567616379456e7669726f6e6d656e74223a6e756c6c2c2270726f6475636572223a22777330342d7461786f6e6f6d792d70726f6475636572222c22736368656d61223a2263726f737364657369676e2d656e7669726f6e6d656e742d7461786f6e6f6d792d6d617070696e672e7631222c22747261636b436c617373223a22707572652d636f70792d636f72726563746e6573732d7363616c65222c22747261636b4964223a22747261636b2d666978747572652d303031227d"},{"dropEvidenceObjectRefs":[],"evidenceObjectOverrides":[],"expected":"TUPLE_ADMISSIBILITY_MISMATCH","id":"ND-TAX-005","objectCanonicalHex":"7b2261646d6973736962696c697479436c617373223a226f776e65722d7468726573686f6c642d696e707574222c226172746966616374507572706f7365223a2272656865617273616c2d65766964656e6365222c22617274696661637456657273696f6e223a2231222c2263616e6f6e6963616c456e7669726f6e6d656e74223a2272656865617273616c222c22636f6e73756d657273223a5b2261727469666163742d6361732d76616c696461746f72222c22777330342d72656865617273616c2d76616c696461746f72225d2c22636f7079526f6c65223a22636f6e74726f6c6c65642d636c6f6e65222c226372656174656441745574634d6963726f73223a2230222c2264617461436c617373223a2270726f64756374696f6e2d636f7079222c226d617070696e674964223a2247562d5441582d303031222c226d75746174696f6e4f7665726c6179223a226e6f6e65222c226f7574707574446967657374223a2262643864383634313532633266363031613463386564353065326132656566663062626635656165343633383238333333663661663530316633306461386262222c226f776e65724c6567616379456e7669726f6e6d656e74223a6e756c6c2c2270726f6475636572223a22777330342d7461786f6e6f6d792d70726f6475636572222c22736368656d61223a2263726f737364657369676e2d656e7669726f6e6d656e742d7461786f6e6f6d792d6d617070696e672e7631222c22747261636b436c617373223a22707572652d636f70792d636f72726563746e6573732d7363616c65222c22747261636b4964223a22747261636b2d666978747572652d303031227d"},{"dropEvidenceObjectRefs":[],"evidenceObjectOverrides":[],"expected":"TRACK_PAIR_MISMATCH","id":"ND-TAX-006","objectCanonicalHex":"7b2261646d6973736962696c697479436c617373223a226f776e65722d7468726573686f6c642d696e707574222c226172746966616374507572706f7365223a2272656865617273616c2d65766964656e6365222c22617274696661637456657273696f6e223a2231222c2263616e6f6e6963616c456e7669726f6e6d656e74223a2272656865617273616c222c22636f6e73756d657273223a5b2261727469666163742d6361732d76616c696461746f72222c22777330342d72656865617273616c2d76616c696461746f72225d2c22636f7079526f6c65223a227072697374696e65222c226372656174656441745574634d6963726f73223a2230222c2264617461436c617373223a2270726f64756374696f6e2d636f7079222c226d617070696e674964223a2247562d5441582d303031222c226d75746174696f6e4f7665726c6179223a226e6f6e65222c226f7574707574446967657374223a2230363764343537613731616466613431353964636665383363363433343465626665343839613162643136616432363737363435396538616636656162383932222c226f776e65724c6567616379456e7669726f6e6d656e74223a6e756c6c2c2270726f6475636572223a22777330342d7461786f6e6f6d792d70726f6475636572222c22736368656d61223a2263726f737364657369676e2d656e7669726f6e6d656e742d7461786f6e6f6d792d6d617070696e672e7631222c22747261636b436c617373223a22707572652d636f70792d636f72726563746e6573732d7363616c65222c22747261636b4964223a6e756c6c7d"},{"dropEvidenceObjectRefs":[],"evidenceObjectOverrides":[],"expected":"OWNER_LEGACY_MAPPING_MISMATCH","id":"ND-TAX-007","objectCanonicalHex":"7b2261646d6973736962696c697479436c617373223a226f776e65722d7468726573686f6c642d696e707574222c226172746966616374507572706f7365223a2270726f64756374696f6e2d65766964656e6365222c22617274696661637456657273696f6e223a2231222c2263616e6f6e6963616c456e7669726f6e6d656e74223a2270726f64756374696f6e222c22636f6e73756d657273223a5b2261727469666163742d6361732d76616c696461746f72222c22777330342d72656865617273616c2d76616c696461746f72225d2c22636f7079526f6c65223a227072697374696e65222c226372656174656441745574634d6963726f73223a2230222c2264617461436c617373223a2270726f64756374696f6e2d6c697665222c226d617070696e674964223a2247562d5441582d303031222c226d75746174696f6e4f7665726c6179223a226e6f6e65222c226f7574707574446967657374223a2231656537393666366131646336396665336565313131336431323363353236343863616333363262633135313234313738633461653830326561363731613038222c226f776e65724c6567616379456e7669726f6e6d656e74223a2250524f44554354494f4e5f434f5059222c2270726f6475636572223a22777330342d7461786f6e6f6d792d70726f6475636572222c22736368656d61223a2263726f737364657369676e2d656e7669726f6e6d656e742d7461786f6e6f6d792d6d617070696e672e7631222c22747261636b436c617373223a6e756c6c2c22747261636b4964223a6e756c6c7d"},{"dropEvidenceObjectRefs":[],"evidenceObjectOverrides":[],"expected":"BAD_FIELD:mutationOverlay","id":"ND-TAX-008","objectCanonicalHex":"7b2261646d6973736962696c697479436c617373223a226f776e65722d7468726573686f6c642d696e707574222c226172746966616374507572706f7365223a2272656865617273616c2d65766964656e6365222c22617274696661637456657273696f6e223a2231222c2263616e6f6e6963616c456e7669726f6e6d656e74223a2272656865617273616c222c22636f6e73756d657273223a5b2261727469666163742d6361732d76616c696461746f72222c22777330342d72656865617273616c2d76616c696461746f72225d2c22636f7079526f6c65223a227072697374696e65222c226372656174656441745574634d6963726f73223a2230222c2264617461436c617373223a2270726f64756374696f6e2d636f7079222c226d617070696e674964223a2247562d5441582d303031222c226d75746174696f6e4f7665726c6179223a22636f6e74726f6c6c65642d77726974652d646961676e6f73746963222c226f7574707574446967657374223a2230393931386635346463636431663031343239353930636261633930316639346532346434306463353837346361343566323233333534666136306430303931222c226f776e65724c6567616379456e7669726f6e6d656e74223a6e756c6c2c2270726f6475636572223a22777330342d7461786f6e6f6d792d70726f6475636572222c22736368656d61223a2263726f737364657369676e2d656e7669726f6e6d656e742d7461786f6e6f6d792d6d617070696e672e7631222c22747261636b436c617373223a22707572652d636f70792d636f72726563746e6573732d7363616c65222c22747261636b4964223a22747261636b2d666978747572652d303031227d"}],"outputDigest":"5099cc6dd93f227523e5172e9901c40b3e86b13d9d5e1fc84b4afe15796c0588","schema":"crossdesign-environment-taxonomy-mapping.v1.validation-bundle.v1"}
```

| vector | expected exact failure |
|---|---|
| `ND-TAX-001` | `TUPLE_ADMISSIBILITY_MISMATCH` |
| `ND-TAX-002` | `TUPLE_ADMISSIBILITY_MISMATCH` |
| `ND-TAX-003` | `TUPLE_ADMISSIBILITY_MISMATCH` |
| `ND-TAX-004` | `TUPLE_ADMISSIBILITY_MISMATCH` |
| `ND-TAX-005` | `TUPLE_ADMISSIBILITY_MISMATCH` |
| `ND-TAX-006` | `TRACK_PAIR_MISMATCH` |
| `ND-TAX-007` | `OWNER_LEGACY_MAPPING_MISMATCH` |
| `ND-TAX-008` | `BAD_FIELD:mutationOverlay` |

A validator accepting any fixture, returning a different error for the stated fixture class, treating prose as schema, or passing when required typed evidence is absent/stale is invalid.

## 6. Embedded validator and committed execution transcript

Extractor strict: from committed git blob bytes take exactly one fenced `python` block in this section, exactly three fenced `json` blocks in document order (positive object, validation bundle, committed transcript), store the Python bytes as UTF-8 LF, store the first two JSON block byte contents exactly as separate files without adding a newline, execute `python <validator> <positive.json> <bundle.json>`; exit must be `0` and stdout JSON must parse/re-canonicalize byte-equal to the committed transcript below under the numeric-free canonicalizer in section 1. Zero/multiple python blocks, wrong JSON count/order, added whitespace, or validator-embedded instances are invalid.

```python

import json,hashlib,re,sys,copy
HEX=re.compile(r'^[0-9a-f]{64}$');DEC=re.compile(r'^(0|[1-9][0-9]*)$');SDEC=re.compile(r'^-?(0|[1-9][0-9]*)$');TOK=re.compile(r'^[A-Za-z0-9][A-Za-z0-9._:/+-]*$');HEXB=re.compile(r'^[0-9a-f]*$')
def esc(s):return json.dumps(s,ensure_ascii=False,separators=(',',':'))
def canon(v):
 if v is None:return 'null'
 if v is True:return 'true'
 if v is False:return 'false'
 if isinstance(v,str):return esc(v)
 if isinstance(v,list):return '['+','.join(canon(x) for x in v)+']'
 if isinstance(v,dict):return '{'+','.join(esc(k)+':'+canon(v[k]) for k in sorted(v,key=lambda x:x.encode('utf-16-be')))+'}'
 raise TypeError('numeric forbidden')
def sha(s):return hashlib.sha256(s.encode()).hexdigest()
def shab(b):return hashlib.sha256(b).hexdigest()
def outdigest(o):
 x=copy.deepcopy(o);x.pop('outputDigest',None);return sha(canon(x))
def strict_pairs(xs):
 d={}
 for k,v in xs:
  if k in d:raise ValueError('duplicate key')
  d[k]=v
 return d
def badnum(x):raise ValueError('numeric forbidden')
def parse_canonical(raw):
 try:
  obj=json.loads(raw.decode('utf-8'),object_pairs_hook=strict_pairs,parse_int=badnum,parse_float=badnum)
  if not isinstance(obj,dict):return None,'ROOT_NOT_OBJECT'
  if canon(obj).encode()!=raw:return None,'ROOT_BYTES_NONCANONICAL'
  return obj,None
 except Exception:return None,'ROOT_BYTES_NONCANONICAL'
def parse_canonical_any(raw):
 try:
  obj=json.loads(raw.decode('utf-8'),object_pairs_hook=strict_pairs,parse_int=badnum,parse_float=badnum)
  if canon(obj).encode()!=raw:return None,'BYTES_NONCANONICAL'
  return obj,None
 except Exception:return None,'BYTES_NONCANONICAL'
def one(v,r):
 if r.startswith('const:'):return v==r[6:]
 if r=='hex64':return isinstance(v,str) and bool(HEX.fullmatch(v))
 if r=='decimal':return isinstance(v,str) and bool(DEC.fullmatch(v))
 if r=='decimal-array':return isinstance(v,list) and all(isinstance(x,str) and DEC.fullmatch(x) for x in v) and len(v)==len(set(v))
 if r=='sdecimal':return isinstance(v,str) and bool(SDEC.fullmatch(v))
 if r=='hexbytes':return isinstance(v,str) and len(v)%2==0 and bool(HEXB.fullmatch(v))
 if r=='token':return isinstance(v,str) and bool(TOK.fullmatch(v))
 if r=='bool':return isinstance(v,bool)
 if r=='object':return isinstance(v,dict)
 if r=='array-token':return isinstance(v,list) and all(isinstance(x,str) and TOK.fullmatch(x) for x in v) and len(v)==len(set(v)) and v==sorted(v)
 if r=='hex64-array':return isinstance(v,list) and all(isinstance(x,str) and HEX.fullmatch(x) for x in v) and len(v)==len(set(v))
 if r=='hex64-seq':return isinstance(v,list) and all(isinstance(x,str) and HEX.fullmatch(x) for x in v)
 if r.startswith('enum:'):return v in r[5:].split('|')
 if r.startswith('array-enum:'):
  z=r[11:].split('|');return isinstance(v,list) and all(x in z for x in v) and len(v)==len(set(v)) and v==sorted(v)
 if r.startswith('nullable:'):return v is None or one(v,r[9:])
 if r=='typed-refs':
  if not isinstance(v,list):return False
  q=[];roles=[]
  for x in v:
   if not isinstance(x,dict) or set(x)!={'role','schemaName','schemaVersion','objectRef','sha256'}:return False
   if not all(isinstance(x[k],str) and x[k] for k in ('role','schemaName','schemaVersion','objectRef')) or not HEX.fullmatch(x['sha256']):return False
   q.append((x['schemaName'],x['schemaVersion'],x['objectRef'],x['sha256'],x['role']));roles.append(x['role'])
  return len(q)==len(set(q)) and q==sorted(q) and len(roles)==len(set(roles))
 return False
def root_check(o,F):
 if not isinstance(o,dict):return 'ROOT_NOT_OBJECT'
 if set(o)-set(F):return 'UNKNOWN_FIELD:'+sorted(set(o)-set(F))[0]
 if set(F)-set(o):return 'MISSING_FIELD:'+sorted(set(F)-set(o))[0]
 for k,r in F.items():
  if not one(o[k],r):return 'BAD_FIELD:'+k
 return None
def output_check(o):
 x=dict(o);want=x.pop('outputDigest')
 if sha(canon(x))!=want:return 'OUTPUT_DIGEST_MISMATCH'
 return None
def evidence_map(evidence):
 out={}
 for e in evidence:
  if not isinstance(e,dict) or set(e)!={'objectRef','canonicalBytesHex'}:return None,'EVIDENCE_OBJECT_SHAPE_INVALID'
  if not isinstance(e['objectRef'],str) or not TOK.fullmatch(e['objectRef']):return None,'EVIDENCE_OBJECT_SHAPE_INVALID'
  if not isinstance(e['canonicalBytesHex'],str) or len(e['canonicalBytesHex'])%2 or not HEXB.fullmatch(e['canonicalBytesHex']):return None,'EVIDENCE_OBJECT_SHAPE_INVALID'
  if e['objectRef'] in out:return None,'EVIDENCE_OBJECT_DUPLICATE'
  out[e['objectRef']]=bytes.fromhex(e['canonicalBytesHex'])
 return out,None
def resolve_exact(o,evidence,spec):
 refs=o.get('inputRefs',[])
 ev,err=evidence_map(evidence)
 if err:return None,err
 roles={}
 for r in refs:
  role=r['role']
  if role not in spec:return None,'EXTRA_INPUT_REF:'+role
  if role in roles:return None,'DUPLICATE_INPUT_REF_ROLE:'+role
  want=spec[role]
  if (r['schemaName'],r['schemaVersion'])!=want:return None,'REF_SCHEMA_MISMATCH:'+role
  if r['objectRef'] not in ev:return None,'EVIDENCE_OBJECT_MISSING:'+role
  data=ev[r['objectRef']]
  if shab(data)!=r['sha256']:return None,'EVIDENCE_SHA256_MISMATCH:'+role
  roles[role]=(r,data)
 for role in spec:
  if role not in roles:return None,'REQUIRED_INPUT_REF_ABSENT:'+role
 return roles,None
def embedded_output_ok(obj):
 if not isinstance(obj,dict) or 'outputDigest' not in obj or not isinstance(obj['outputDigest'],str) or not HEX.fullmatch(obj['outputDigest']):return False
 return outdigest(obj)==obj['outputDigest']
def validate_bundle(bundle,schema_const):
 if not isinstance(bundle,dict):return 'BUNDLE_ROOT_NOT_OBJECT'
 need={'schema','artifactVersion','bundleId','evidenceObjects','negativeFixtures','outputDigest'}
 if set(bundle)!=need:return 'BUNDLE_SHAPE_INVALID'
 if bundle['schema']!=schema_const+'.validation-bundle.v1' or bundle['artifactVersion']!='1':return 'BUNDLE_SCHEMA_MISMATCH'
 if not isinstance(bundle['bundleId'],str) or not TOK.fullmatch(bundle['bundleId']):return 'BUNDLE_SHAPE_INVALID'
 if outdigest(bundle)!=bundle['outputDigest']:return 'BUNDLE_OUTPUT_DIGEST_MISMATCH'
 if not isinstance(bundle['evidenceObjects'],list):return 'BUNDLE_SHAPE_INVALID'
 ev,err=evidence_map(bundle['evidenceObjects'])
 if err:return err
 if not isinstance(bundle['negativeFixtures'],list) or not bundle['negativeFixtures']:return 'BUNDLE_SHAPE_INVALID'
 ids=[]
 for f in bundle['negativeFixtures']:
  if not isinstance(f,dict) or set(f)!={'id','expected','objectCanonicalHex','dropEvidenceObjectRefs','evidenceObjectOverrides'}:return 'NEGATIVE_FIXTURE_SHAPE_INVALID'
  if not isinstance(f['id'],str) or not TOK.fullmatch(f['id']) or not isinstance(f['expected'],str) or not TOK.fullmatch(f['expected']):return 'NEGATIVE_FIXTURE_SHAPE_INVALID'
  if not isinstance(f['objectCanonicalHex'],str) or len(f['objectCanonicalHex'])%2==1 or not HEXB.fullmatch(f['objectCanonicalHex']):return 'NEGATIVE_FIXTURE_SHAPE_INVALID'
  if not isinstance(f['dropEvidenceObjectRefs'],list) or any(not isinstance(x,str) or not TOK.fullmatch(x) for x in f['dropEvidenceObjectRefs']) or f['dropEvidenceObjectRefs']!=sorted(f['dropEvidenceObjectRefs']) or len(f['dropEvidenceObjectRefs'])!=len(set(f['dropEvidenceObjectRefs'])):return 'NEGATIVE_FIXTURE_SHAPE_INVALID'
  if not isinstance(f['evidenceObjectOverrides'],list):return 'NEGATIVE_FIXTURE_SHAPE_INVALID'
  eo,eoerr=evidence_map(f['evidenceObjectOverrides'])
  if eoerr:return 'NEGATIVE_FIXTURE_SHAPE_INVALID'
  ids.append(f['id'])
 if ids!=sorted(ids) or len(ids)!=len(set(ids)):return 'NEGATIVE_FIXTURE_ORDER_INVALID'
 return None
def effective_evidence(base,f):
 ev=copy.deepcopy(base)
 drops=set(f['dropEvidenceObjectRefs'])
 ev=[x for x in ev if x['objectRef'] not in drops]
 by={x['objectRef']:x for x in ev}
 for x in f['evidenceObjectOverrides']:by[x['objectRef']]=x
 return [by[k] for k in sorted(by)]
def run(schema_const,F,validator):
 if len(sys.argv)!=3:
  print(json.dumps({'verdict':'FAIL','error':'usage: validator positive.json bundle.json'},sort_keys=True,separators=(',',':')));sys.exit(2)
 praw=open(sys.argv[1],'rb').read();braw=open(sys.argv[2],'rb').read()
 positive,perr=parse_canonical(praw);bundle,berr=parse_canonical(braw)
 if perr:positive_valid=perr
 elif berr:positive_valid='BUNDLE_BYTES_NONCANONICAL'
 else:
  zerr=validate_bundle(bundle,schema_const)
  positive_valid=zerr if zerr else validator(positive,bundle['evidenceObjects'])
 rr=[]
 if not berr:
  for f in bundle['negativeFixtures']:
   raw=bytes.fromhex(f['objectCanonicalHex']);obj,objerr=parse_canonical(raw)
   if objerr:actual=objerr
   else:actual=validator(obj,effective_evidence(bundle['evidenceObjects'],f))
   rr.append({'id':f['id'],'expected':f['expected'],'actual':actual,'pass':actual==f['expected']})
 allneg=bool(rr) and all(x['pass'] for x in rr)
 out={'schema':'embedded-validator-transcript.v1','validatorFor':'external-positive-object-and-negative-fixtures','positiveSha256':shab(praw),'positiveLength':str(len(praw)),'validationBundleSha256':shab(braw),'validationBundleLength':str(len(braw)),'positiveValid':positive_valid,'negativeFixtureCount':str(len(rr)),'negativeResults':rr,'allNegativePass':allneg,'verdict':'PASS' if positive_valid=='PASS' and allneg else 'FAIL'}
 print(json.dumps(out,sort_keys=True,separators=(',',':')))


MATRIX={
 ('fixture','synthetic','contract-fixture','pristine','none','pure-copy-correctness-scale','lower-bound-only'),
 ('rehearsal','production-copy','readiness-evidence','pristine','none','pure-copy-correctness-scale','lower-bound-only'),
 ('rehearsal','production-copy','rehearsal-evidence','pristine','none','pure-copy-correctness-scale','owner-threshold-input'),
 ('rehearsal','production-copy','diagnostic','controlled-clone','controlled-diagnostic','controlled-churn-diagnostic','diagnostic-only'),
 ('production','production-live','production-evidence','pristine','none',None,'owner-threshold-input')}
def semantic(o,evidence):
 tc=o['trackClass'];ti=o['trackId']
 if (tc is None)!=(ti is None):return 'TRACK_PAIR_MISMATCH'
 tup=(o['canonicalEnvironment'],o['dataClass'],o['artifactPurpose'],o['copyRole'],o['mutationOverlay'],tc,o['admissibilityClass'])
 if tup not in MATRIX:return 'TUPLE_ADMISSIBILITY_MISMATCH'
 legacy=o['ownerLegacyEnvironment']
 if legacy is not None:
  if legacy=='FIXTURE' and o['canonicalEnvironment']!='fixture':return 'OWNER_LEGACY_MAPPING_MISMATCH'
  if legacy=='REHEARSAL' and o['canonicalEnvironment']!='rehearsal':return 'OWNER_LEGACY_MAPPING_MISMATCH'
  if legacy=='PRODUCTION' and o['canonicalEnvironment']!='production':return 'OWNER_LEGACY_MAPPING_MISMATCH'
  if legacy=='PRODUCTION_COPY' and (o['canonicalEnvironment'],o['dataClass'])!=('rehearsal','production-copy'):return 'OWNER_LEGACY_MAPPING_MISMATCH'
 return 'PASS'


def validator(o,evidence):
 q=root_check(o,F)
 if q:return q
 q=semantic(o,evidence)
 if q!='PASS':return q
 q=output_check(o)
 if q:return q
 return 'PASS'

F={'schema': 'const:crossdesign-environment-taxonomy-mapping.v1', 'artifactVersion': 'const:1', 'mappingId': 'token', 'canonicalEnvironment': 'enum:fixture|rehearsal|production', 'dataClass': 'enum:synthetic|production-copy|production-live', 'artifactPurpose': 'enum:contract-fixture|readiness-evidence|rehearsal-evidence|production-evidence|diagnostic', 'copyRole': 'enum:pristine|controlled-clone', 'mutationOverlay': 'enum:none|controlled-diagnostic', 'trackClass': 'nullable:enum:pure-copy-correctness-scale|controlled-churn-diagnostic', 'trackId': 'nullable:token', 'admissibilityClass': 'enum:owner-threshold-input|lower-bound-only|diagnostic-only', 'ownerLegacyEnvironment': 'nullable:enum:FIXTURE|REHEARSAL|PRODUCTION_COPY|PRODUCTION', 'outputDigest': 'hex64', 'producer': 'token', 'consumers': 'array-token', 'createdAtUtcMicros': 'decimal'}
run('crossdesign-environment-taxonomy-mapping.v1',F,validator)
```

Committed transcript JSON:

```json
{"allNegativePass":true,"negativeFixtureCount":"8","negativeResults":[{"actual":"TUPLE_ADMISSIBILITY_MISMATCH","expected":"TUPLE_ADMISSIBILITY_MISMATCH","id":"ND-TAX-001","pass":true},{"actual":"TUPLE_ADMISSIBILITY_MISMATCH","expected":"TUPLE_ADMISSIBILITY_MISMATCH","id":"ND-TAX-002","pass":true},{"actual":"TUPLE_ADMISSIBILITY_MISMATCH","expected":"TUPLE_ADMISSIBILITY_MISMATCH","id":"ND-TAX-003","pass":true},{"actual":"TUPLE_ADMISSIBILITY_MISMATCH","expected":"TUPLE_ADMISSIBILITY_MISMATCH","id":"ND-TAX-004","pass":true},{"actual":"TUPLE_ADMISSIBILITY_MISMATCH","expected":"TUPLE_ADMISSIBILITY_MISMATCH","id":"ND-TAX-005","pass":true},{"actual":"TRACK_PAIR_MISMATCH","expected":"TRACK_PAIR_MISMATCH","id":"ND-TAX-006","pass":true},{"actual":"OWNER_LEGACY_MAPPING_MISMATCH","expected":"OWNER_LEGACY_MAPPING_MISMATCH","id":"ND-TAX-007","pass":true},{"actual":"BAD_FIELD:mutationOverlay","expected":"BAD_FIELD:mutationOverlay","id":"ND-TAX-008","pass":true}],"positiveLength":"611","positiveSha256":"a27fb1bf46e07ee4ed1ea60581ce4966a520b2a5face35bee01c7a5dff0f1ea0","positiveValid":"PASS","schema":"embedded-validator-transcript.v1","validationBundleLength":"11126","validationBundleSha256":"1849d11f74e6f000d0dbb5c89bb55c8fbe61063f28f67b2e3742d0f9a1b7574c","validatorFor":"external-positive-object-and-negative-fixtures","verdict":"PASS"}
```

## 7. Registry enrollment mapping exact

Registry authority evaluated byte-exact: path `docs/ops/cross-design-artifact-registry-v1-2026-12.md`, git object `315b948c369963a1031315e9dd6c6f71a8542998`, blob sha256 `dbd2ed94fc2432619822c3f2f4ae5496a9504a25494aa7e754f2f077b7cb5433`, `registryCandidateRevision` `r14`, provenance integration commit `90a2655bce40fae149d72fc0edbe5b25431988cc`.

| enrollment item | exact effect |
|---|---|
| registry row | add `CROSSDESIGN-ENVIRONMENT-TAXONOMY-MAPPING-V1` / schema `crossdesign-environment-taxonomy-mapping.v1` / familyId `artifact-cas-retention` / registrySection `2.5` / custodyFamily `artifact-cas` / artifactRole `environment-taxonomy-mapping` / matrixRoleText `environment-taxonomy-mapping HOUT` / annotations `["HOUT"]` |
| `custody-family-assignment.v1` exactMap | add `crossdesign-environment-taxonomy-mapping.v1` -> `artifact-cas` before prefix fallback |
| revision effect | owner/ratifying registry lane must increment `registryCandidateRevision` `r14` -> `r15`; this lane does not ratify |
| dependency manifest | this amendment markdown must be pinned in the next registry revision semantic-authority manifest; because it is outside the r14 independent-review universe, adding the file alone does not change r14 `lagWindow.addedPaths` |
| authority | candidate only; registry remains `amendment-candidate-not-authoritative` until owner ratification |

## 8. Dependency resolution statement honest

Closes the WS-04 B2 enum collision by a canonical mapping registry, a total tuple admissibility matrix, and exact translation/rejection semantics.

STOP token `STOP_UNRESOLVED_ENVIRONMENT_TAXONOMY_MAPPING` remains active. This amendment makes the dependency SATISFIABLE-AT-DESIGN-LEVEL, not satisfied/closed: registry ratification is owner/upstream, runtime artifacts do not yet exist, independent acceptance is absent, measurement evidence is absent, and `DEP-REG-01` remains STOP. No implementation-ready, rehearsal, production-shaped, signing, or production-GO claim is made.

## 9. Round-2 final report row

`DEP-TAX-01`: **CLOSED-CONTRACT**. Evidence: embedded machine schema, byte-exact positive object, external executable negative fixture bundle, executed validator transcript, and exact registry enrollment mapping above. Dependency closure nevertheless remains `STILL_BLOCKED` until owner ratification and required evidence exist.
