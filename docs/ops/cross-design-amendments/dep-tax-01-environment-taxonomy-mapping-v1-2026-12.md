# DEP-TAX-01 — canonical environment/dataClass/copyRole/mutationOverlay mapping registry

Status: ROUND-1 DESIGN AMENDMENT CANDIDATE — non-authoritative, docs-only, no implementation readiness, no production GO. Dependency `DEP-TAX-01`, STOP `STOP_UNRESOLVED_ENVIRONMENT_TAXONOMY_MAPPING`.

## 1. Authority boundary and canonical bytes

This is the single consolidated design candidate for this dependency in this lane. It references upstream EM6/WS-01/WS-03/WS-04 documents as authority and does not edit them. Canonical object bytes are UTF-8 JSON with object keys sorted by UTF-16 code-unit order, no insignificant whitespace, duplicate keys rejected, no trailing newline, strings byte-preserving without Unicode normalization, all integers/counts as canonical decimal strings, and JSON numeric values forbidden in these v1 artifacts. Digest means lowercase hex SHA-256 over those exact bytes. For every root object, `outputDigest` is SHA-256 over the canonical bytes of the same object with only the `outputDigest` field omitted; this exclusion is exact and avoids self-reference. Canonical empty byte-stream digest is `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`. Unknown critical field, missing required field, wrong type/enum/cardinality/order, uppercase digest, malformed decimal, or inconsistent conditional nullability is invalid fail-closed.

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

Arrays typed `refs` are sorted by `(schemaName,schemaVersion,objectRef,sha256)` and duplicate exact rows are invalid. Token/enum arrays are sorted byte-lexicographically and unique. Nested object exact shapes are constrained by the semantic rules in section 3 and executable validator below.

## 3. Domain contract exact

Canonical artifact fields are lowercase `environment=fixture|rehearsal|production`, `dataClass=synthetic|production-copy|production-live`, `artifactPurpose=contract-fixture|readiness-evidence|rehearsal-evidence|production-evidence|diagnostic`, `copyRole=pristine|controlled-clone`, `mutationOverlay=none|controlled-diagnostic`, nullable paired `trackClass`/`trackId`, and `admissibilityClass=owner-threshold-input|lower-bound-only|diagnostic-only`. Legal measurement pairs exactly: pristine+none+pure-copy-correctness-scale; controlled-clone+controlled-diagnostic+controlled-churn-diagnostic. Operational non-measurement scope uses `trackClass=null` and `trackId=null` together. Owner legacy uppercase `FIXTURE/REHEARSAL/PRODUCTION` map to lowercase canonical environment; `PRODUCTION_COPY` is not an environment and may only translate to tuple `(rehearsal,production-copy)` in owner-closure context. Forbidden literals `production-copy-pure` and `controlled-write-diagnostic` are invalid unknown enums, never aliases. WS-04 normal evidence is rehearsal+production-copy+rehearsal-evidence and never production-evidence.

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

## 5. Enumerable negative validator expectations

| vector | mutation path | expected exact result |
|---|---|---|
| `ND-TAX-001` | `['canonicalEnvironment']` | `BAD_FIELD:canonicalEnvironment` |
| `ND-TAX-002` | `['copyRole']` | `COPYROLE_OVERLAY_MISMATCH` |
| `ND-TAX-003` | `['trackId']` | `TRACK_NULLABILITY_MISMATCH` |
| `ND-TAX-004` | `['artifactPurpose']` | `REHEARSAL_AS_PRODUCTION` |
| `ND-TAX-005` | `['ownerLegacyEnvironment']` | `OWNER_LEGACY_MAPPING_MISMATCH` |

A validator accepting any mutant, returning a different error for the stated mutant class, or treating prose as schema is invalid.

## 6. Embedded validator and committed execution transcript

Extractor strict: take exactly one fenced `python` block in this section from git blob bytes, store as UTF-8 LF, execute `python <file>`; exit must be `0` and stdout JSON must parse/re-canonicalize byte-equal to the committed transcript below. Zero or multiple python blocks are invalid.

```python
import json,hashlib,re,copy
HEX=re.compile(r'^[0-9a-f]{64}$');DEC=re.compile(r'^(0|[1-9][0-9]*)$');SDEC=re.compile(r'^-?(0|[1-9][0-9]*)$');TOK=re.compile(r'^[A-Za-z0-9][A-Za-z0-9._:/+-]*$')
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
F={'schema': 'const:crossdesign-environment-taxonomy-mapping.v1', 'artifactVersion': 'const:1', 'mappingId': 'token', 'canonicalEnvironment': 'enum:fixture|rehearsal|production', 'dataClass': 'enum:synthetic|production-copy|production-live', 'artifactPurpose': 'enum:contract-fixture|readiness-evidence|rehearsal-evidence|production-evidence|diagnostic', 'copyRole': 'enum:pristine|controlled-clone', 'mutationOverlay': 'enum:none|controlled-diagnostic', 'trackClass': 'nullable:enum:pure-copy-correctness-scale|controlled-churn-diagnostic', 'trackId': 'nullable:token', 'admissibilityClass': 'enum:owner-threshold-input|lower-bound-only|diagnostic-only', 'ownerLegacyEnvironment': 'nullable:enum:FIXTURE|REHEARSAL|PRODUCTION_COPY|PRODUCTION', 'outputDigest': 'hex64', 'producer': 'token', 'consumers': 'array-token', 'createdAtUtcMicros': 'decimal'}
def one(v,r):
 if r.startswith('const:'):return v==r[6:]
 if r=='hex64':return isinstance(v,str) and bool(HEX.fullmatch(v))
 if r=='decimal':return isinstance(v,str) and bool(DEC.fullmatch(v))
 if r=='decimal-array':return isinstance(v,list) and all(isinstance(x,str) and DEC.fullmatch(x) for x in v) and len(v)==len(set(v))
 if r=='hex64-array':return isinstance(v,list) and all(isinstance(x,str) and HEX.fullmatch(x) for x in v) and len(v)==len(set(v))
 if r=='hexbytes':return isinstance(v,str) and len(v)%2==0 and bool(re.fullmatch(r'[0-9a-f]*',v))
 if r=='sdecimal':return isinstance(v,str) and bool(SDEC.fullmatch(v))
 if r=='token':return isinstance(v,str) and bool(TOK.fullmatch(v))
 if r=='bool':return isinstance(v,bool)
 if r=='object':return isinstance(v,dict)
 if r=='array-token':return isinstance(v,list) and all(isinstance(x,str) and TOK.fullmatch(x) for x in v) and len(v)==len(set(v)) and v==sorted(v)
 if r.startswith('enum:'):return v in r[5:].split('|')
 if r.startswith('array-enum:'):
  z=r[11:].split('|');return isinstance(v,list) and all(x in z for x in v) and len(v)==len(set(v)) and v==sorted(v)
 if r.startswith('nullable:'):return v is None or one(v,r[9:])
 if r=='refs':
  if not isinstance(v,list):return False
  q=[]
  for x in v:
   if not isinstance(x,dict) or set(x)!={'schemaName','schemaVersion','objectRef','sha256'}:return False
   if not all(isinstance(x[k],str) and x[k] for k in ('schemaName','schemaVersion','objectRef')) or not HEX.fullmatch(x['sha256']):return False
   q.append((x['schemaName'],x['schemaVersion'],x['objectRef'],x['sha256']))
  return len(q)==len(set(q)) and q==sorted(q)
 return False
def semantic(o):
 if (o['trackClass'] is None)!=(o['trackId'] is None):return 'TRACK_NULLABILITY_MISMATCH'
 if o['copyRole']=='pristine' and o['mutationOverlay']!='none':return 'COPYROLE_OVERLAY_MISMATCH'
 if o['copyRole']=='controlled-clone' and o['mutationOverlay']!='controlled-diagnostic':return 'COPYROLE_OVERLAY_MISMATCH'
 if o['copyRole']=='controlled-clone' and o['dataClass']!='production-copy':return 'CONTROLLED_CLONE_NOT_PRODUCTION_COPY'
 if o['trackClass'] is not None:
  if o['copyRole']=='pristine' and o['trackClass']!='pure-copy-correctness-scale':return 'PRISTINE_TRACK_MISMATCH'
  if o['copyRole']=='controlled-clone' and o['trackClass']!='controlled-churn-diagnostic':return 'CONTROLLED_TRACK_MISMATCH'
 if o['canonicalEnvironment']=='rehearsal' and o['artifactPurpose']=='production-evidence':return 'REHEARSAL_AS_PRODUCTION'
 le=o['ownerLegacyEnvironment']
 if le is not None:
  if le=='FIXTURE' and o['canonicalEnvironment']!='fixture':return 'OWNER_LEGACY_MAPPING_MISMATCH'
  if le=='REHEARSAL' and o['canonicalEnvironment']!='rehearsal':return 'OWNER_LEGACY_MAPPING_MISMATCH'
  if le=='PRODUCTION' and o['canonicalEnvironment']!='production':return 'OWNER_LEGACY_MAPPING_MISMATCH'
  if le=='PRODUCTION_COPY' and not (o['canonicalEnvironment']=='rehearsal' and o['dataClass']=='production-copy'):return 'OWNER_LEGACY_MAPPING_MISMATCH'
 return 'PASS'

def valid(o):
 if not isinstance(o,dict):return 'ROOT_NOT_OBJECT'
 if set(o)-set(F):return 'UNKNOWN_FIELD:'+sorted(set(o)-set(F))[0]
 if set(F)-set(o):return 'MISSING_FIELD:'+sorted(set(F)-set(o))[0]
 for k,r in F.items():
  if not one(o[k],r):return 'BAD_FIELD:'+k
 q=semantic(o)
 if q!='PASS':return q
 if 'outputDigest' in o:
  x=dict(o);want=x.pop('outputDigest')
  if sha(canon(x))!=want:return 'OUTPUT_DIGEST_MISMATCH'
 return 'PASS'
P={'schema': 'crossdesign-environment-taxonomy-mapping.v1', 'artifactVersion': '1', 'mappingId': 'GV-TAX-001', 'canonicalEnvironment': 'rehearsal', 'dataClass': 'production-copy', 'artifactPurpose': 'rehearsal-evidence', 'copyRole': 'pristine', 'mutationOverlay': 'none', 'trackClass': 'pure-copy-correctness-scale', 'trackId': 'track-fixture-001', 'admissibilityClass': 'owner-threshold-input', 'ownerLegacyEnvironment': None, 'producer': 'ws04-taxonomy-producer', 'consumers': ['artifact-cas-validator', 'ws04-rehearsal-validator'], 'createdAtUtcMicros': '0', 'outputDigest': 'aeda234ee37c6fa8b98f18d0ef300e54d468551cf90fdcf0513fac5b572e8471'}
def mut(o,path,val):
 x=copy.deepcopy(o);cur=x
 for p in path[:-1]:cur=cur[p]
 if val=='<DROP>':cur.pop(path[-1])
 else:cur[path[-1]]=val
 return x
N=[('ND-TAX-001', ['canonicalEnvironment'], 'REHEARSAL', 'BAD_FIELD:canonicalEnvironment'), ('ND-TAX-002', ['copyRole'], 'controlled-clone', 'COPYROLE_OVERLAY_MISMATCH'), ('ND-TAX-003', ['trackId'], None, 'TRACK_NULLABILITY_MISMATCH'), ('ND-TAX-004', ['artifactPurpose'], 'production-evidence', 'REHEARSAL_AS_PRODUCTION'), ('ND-TAX-005', ['ownerLegacyEnvironment'], 'PRODUCTION', 'OWNER_LEGACY_MAPPING_MISMATCH')]
rr=[]
for i,p,v,e in N:
 got=valid(mut(P,p,v));rr.append({'id':i,'expected':e,'actual':got,'pass':got==e})
pc=canon(P);out={'schema':'embedded-validator-transcript.v1','validatorFor':'embedded-positive-object','positiveSha256':sha(pc),'positiveLength':len(pc.encode()),'positiveValid':valid(P),'negativeResults':rr,'allNegativePass':all(x['pass'] for x in rr),'verdict':'PASS' if valid(P)=='PASS' and all(x['pass'] for x in rr) else 'FAIL'}
print(json.dumps(out,sort_keys=True,separators=(',',':')))

```

Committed transcript JSON:

```json
{"allNegativePass":true,"negativeResults":[{"actual":"BAD_FIELD:canonicalEnvironment","expected":"BAD_FIELD:canonicalEnvironment","id":"ND-TAX-001","pass":true},{"actual":"COPYROLE_OVERLAY_MISMATCH","expected":"COPYROLE_OVERLAY_MISMATCH","id":"ND-TAX-002","pass":true},{"actual":"TRACK_NULLABILITY_MISMATCH","expected":"TRACK_NULLABILITY_MISMATCH","id":"ND-TAX-003","pass":true},{"actual":"REHEARSAL_AS_PRODUCTION","expected":"REHEARSAL_AS_PRODUCTION","id":"ND-TAX-004","pass":true},{"actual":"OWNER_LEGACY_MAPPING_MISMATCH","expected":"OWNER_LEGACY_MAPPING_MISMATCH","id":"ND-TAX-005","pass":true}],"positiveLength":611,"positiveSha256":"a27fb1bf46e07ee4ed1ea60581ce4966a520b2a5face35bee01c7a5dff0f1ea0","positiveValid":"PASS","schema":"embedded-validator-transcript.v1","validatorFor":"embedded-positive-object","verdict":"PASS"}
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

Closes the WS-04 B2 enum collision by a canonical mapping registry and exact translation/rejection matrix.

STOP token `STOP_UNRESOLVED_ENVIRONMENT_TAXONOMY_MAPPING` remains active. This amendment makes the dependency SATISFIABLE-AT-DESIGN-LEVEL, not satisfied/closed: registry ratification is owner/upstream, runtime artifacts do not yet exist, independent acceptance is absent, measurement evidence is absent, and `DEP-REG-01` remains STOP. No implementation-ready, rehearsal, production-shaped, signing, or production-GO claim is made.

## 9. Round-1 final report row

`DEP-TAX-01`: **CLOSED-CONTRACT**. Evidence: embedded machine schema, golden vector bytes, executed validator transcript, and exact registry enrollment mapping above. Dependency closure nevertheless remains `STILL_BLOCKED` until owner ratification and required evidence exist.
