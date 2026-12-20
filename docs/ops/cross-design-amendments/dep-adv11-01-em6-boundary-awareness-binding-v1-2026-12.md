# DEP-ADV11-01 — EM6 boundary-awareness owner-frozen binding amendment

Status: ROUND-1 DESIGN AMENDMENT CANDIDATE — non-authoritative, docs-only, no implementation readiness, no production GO. Dependency `DEP-ADV11-01`, STOP `STOP_ADV11_EM6_BOUNDARY_AWARENESS_ABSENT`.

## 1. Authority boundary and canonical bytes

This is the single consolidated design candidate for this dependency in this lane. It references upstream EM6/WS-01/WS-03/WS-04 documents as authority and does not edit them. Canonical object bytes are UTF-8 JSON with object keys sorted by UTF-16 code-unit order, no insignificant whitespace, duplicate keys rejected, no trailing newline, strings byte-preserving without Unicode normalization, all integers/counts as canonical decimal strings, and JSON numeric values forbidden in these v1 artifacts. Digest means lowercase hex SHA-256 over those exact bytes. For every root object, `outputDigest` is SHA-256 over the canonical bytes of the same object with only the `outputDigest` field omitted; this exclusion is exact and avoids self-reference. Canonical empty byte-stream digest is `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`. Unknown critical field, missing required field, wrong type/enum/cardinality/order, uppercase digest, malformed decimal, or inconsistent conditional nullability is invalid fail-closed.

## 2. Closed root schema exact

| field | machine rule | cardinality |
|---|---|---|
| `schema` | `const:copyforward-em6-boundary-awareness-binding.v1` | required; no omission |
| `artifactVersion` | `const:1` | required; no omission |
| `proofId` | `token` | required; no omission |
| `environment` | `enum:fixture|rehearsal|production` | required; no omission |
| `algorithmVersion` | `token` | required; no omission |
| `inputRefs` | `refs` | required; no omission |
| `outputDigest` | `hex64` | required; no omission |
| `producer` | `token` | required; no omission |
| `consumers` | `array-token` | required; no omission |
| `createdAtUtcMicros` | `decimal` | required; no omission |
| `decision` | `enum:BOUNDARY_AWARE_EM6_V2|PARTITION_AGNOSTIC_EM6_PLUS_VERIFIER` | required; no omission |
| `ownerDecisionRefPresent` | `bool` | required; no omission |
| `ownerDecisionArtifactObjectRef` | `nullable:token` | required; no omission |
| `ownerDecisionArtifactSha256` | `nullable:hex64` | required; no omission |
| `boundaryManifestDigest` | `hex64` | required; no omission |
| `em6EvidenceDigest` | `hex64` | required; no omission |
| `partitionVerifierRequired` | `bool` | required; no omission |
| `partitionVerifierDigest` | `nullable:hex64` | required; no omission |
| `claim` | `enum:BOUNDARY_AWARE|PARTITION_AGNOSTIC_VERIFIED|UNBOUND` | required; no omission |

Arrays typed `refs` are sorted by `(schemaName,schemaVersion,objectRef,sha256)` and duplicate exact rows are invalid. Token/enum arrays are sorted byte-lexicographically and unique. Nested object exact shapes are constrained by the semantic rules in section 3 and executable validator below.

## 3. Domain contract exact

Exactly two owner-selectable modes exist and no hybrid is legal. `BOUNDARY_AWARE_EM6_V2` requires EM6 itself to consume the boundary manifest and to bind its digest in EM6 evidence; downstream partition complement verification is then redundant and forbidden as a claim input. `PARTITION_AGNOSTIC_EM6_PLUS_VERIFIER` requires a valid copyforward-partition-verifier proving baseline+hot+complement effect algebra against target digests. The binding artifact is ineffective until ownerDecisionRefPresent=true; then `ownerDecisionArtifactObjectRef` and `ownerDecisionArtifactSha256` must both be present and must resolve exactly one owner decision selecting exactly one mode. When present=false both reference fields must be null and claim must be UNBOUND. Any artifact claiming boundary awareness without this binding, with both modes, or with absent required verifier is invalid.

## 4. Embedded golden vector machine bytes

Canonical UTF-8 object bytes (one line; no trailing newline inside object):

```json
{"algorithmVersion":"em6-boundary-binding-decision-v1","artifactVersion":"1","boundaryManifestDigest":"931534c0c145d0a99631a32025f23f88c67fc6b34a608a73d0410bc04cf7bdce","claim":"BOUNDARY_AWARE","consumers":["artifact-cas-validator"],"createdAtUtcMicros":"0","decision":"BOUNDARY_AWARE_EM6_V2","em6EvidenceDigest":"21a6e2651e79097c532570ad6de4d99fd74f777dd4d9d843536a101c7825601b","environment":"fixture","inputRefs":[{"objectRef":"fixture/boundary-manifest.json","schemaName":"synthetic-input.v1","schemaVersion":"1","sha256":"2973960f4dc53b987cbb6a88c727c147abf2d6c2af8365689027eb0bc417dfbe"},{"objectRef":"fixture/partition-verifier.json","schemaName":"synthetic-input.v1","schemaVersion":"1","sha256":"471359acf3c0124430722afd4795b87ba651491eb0c3fa3c73e831572c36c6f0"}],"outputDigest":"d82422aa63479d54dfe53cebc7ed7cecd48b9874ba9d2d2a614a665ca574f2cf","ownerDecisionArtifactObjectRef":"owner-decisions/fixture-em6-boundary.json","ownerDecisionArtifactSha256":"c61dd0d50720b5cbf05f402b075321e35e01105f7d7aec57afdbab471a290361","ownerDecisionRefPresent":true,"partitionVerifierDigest":null,"partitionVerifierRequired":false,"producer":"crossdesign-amendment-fixture","proofId":"GV-ADV11-001","schema":"copyforward-em6-boundary-awareness-binding.v1"}
```

- canonical byte length: `1250`
- canonical sha256: `495b80a13a7fa07bd7e08edada6492f4f85c3eacd7a96dd2fb1c78b366fa1034`
- canonical bytes hex:

```text
7b22616c676f726974686d56657273696f6e223a22656d362d626f756e646172792d62696e64696e672d6465636973696f6e2d7631222c22617274696661637456657273696f6e223a2231222c22626f756e646172794d616e6966657374446967657374223a2239333135333463306331343564306139393633316133323032356632336638386336376663366233346136303861373364303431306263303463663762646365222c22636c61696d223a22424f554e444152595f4157415245222c22636f6e73756d657273223a5b2261727469666163742d6361732d76616c696461746f72225d2c226372656174656441745574634d6963726f73223a2230222c226465636973696f6e223a22424f554e444152595f41574152455f454d365f5632222c22656d3645766964656e6365446967657374223a2232316136653236353165373930393763353332353730616436646534643939666437346637373764643464396438343335333661313031633738323536303162222c22656e7669726f6e6d656e74223a2266697874757265222c22696e70757452656673223a5b7b226f626a656374526566223a22666978747572652f626f756e646172792d6d616e69666573742e6a736f6e222c22736368656d614e616d65223a2273796e7468657469632d696e7075742e7631222c22736368656d6156657273696f6e223a2231222c22736861323536223a2232393733393630663464633533623938376362623661383863373237633134376162663264366332616638333635363839303237656230626334313764666265227d2c7b226f626a656374526566223a22666978747572652f706172746974696f6e2d76657269666965722e6a736f6e222c22736368656d614e616d65223a2273796e7468657469632d696e7075742e7631222c22736368656d6156657273696f6e223a2231222c22736861323536223a2234373133353961636633633031323434333037323261666434373935623837626136353134393165623063336661336337336538333135373263333663366630227d5d2c226f7574707574446967657374223a2264383234323261613633343739643534646665353363656263376564376365636434386239383734626139643264326136313461363635636135373466326366222c226f776e65724465636973696f6e41727469666163744f626a656374526566223a226f776e65722d6465636973696f6e732f666978747572652d656d362d626f756e646172792e6a736f6e222c226f776e65724465636973696f6e4172746966616374536861323536223a2263363164643064353037323062356362663035663430326230373533323165333565303131303566376437616563353761666462616234373161323930333631222c226f776e65724465636973696f6e52656650726573656e74223a747275652c22706172746974696f6e5665726966696572446967657374223a6e756c6c2c22706172746974696f6e56657269666965725265717569726564223a66616c73652c2270726f6475636572223a2263726f737364657369676e2d616d656e646d656e742d66697874757265222c2270726f6f664964223a2247562d41445631312d303031222c22736368656d61223a22636f7079666f72776172642d656d362d626f756e646172792d61776172656e6573732d62696e64696e672e7631227d
```

## 5. Enumerable negative validator expectations

| vector | mutation path | expected exact result |
|---|---|---|
| `ND-ADV11-001` | `['partitionVerifierDigest']` | `HYBRID_BOUNDARY_MODE` |
| `ND-ADV11-002` | `['decision']` | `PARTITION_VERIFIER_ABSENT` |
| `ND-ADV11-003` | `['claim']` | `CLAIM_DECISION_MISMATCH` |
| `ND-ADV11-004` | `['ownerDecisionArtifactSha256']` | `OWNER_DECISION_REF_MISMATCH` |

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
F={'schema': 'const:copyforward-em6-boundary-awareness-binding.v1', 'artifactVersion': 'const:1', 'proofId': 'token', 'environment': 'enum:fixture|rehearsal|production', 'algorithmVersion': 'token', 'inputRefs': 'refs', 'outputDigest': 'hex64', 'producer': 'token', 'consumers': 'array-token', 'createdAtUtcMicros': 'decimal', 'decision': 'enum:BOUNDARY_AWARE_EM6_V2|PARTITION_AGNOSTIC_EM6_PLUS_VERIFIER', 'ownerDecisionRefPresent': 'bool', 'ownerDecisionArtifactObjectRef': 'nullable:token', 'ownerDecisionArtifactSha256': 'nullable:hex64', 'boundaryManifestDigest': 'hex64', 'em6EvidenceDigest': 'hex64', 'partitionVerifierRequired': 'bool', 'partitionVerifierDigest': 'nullable:hex64', 'claim': 'enum:BOUNDARY_AWARE|PARTITION_AGNOSTIC_VERIFIED|UNBOUND'}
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
 if o['ownerDecisionRefPresent']!=(o['ownerDecisionArtifactObjectRef'] is not None and o['ownerDecisionArtifactSha256'] is not None):return 'OWNER_DECISION_REF_MISMATCH'
 if not o['ownerDecisionRefPresent'] and o['claim']!='UNBOUND':return 'OWNER_DECISION_ABSENT'
 if o['decision']=='BOUNDARY_AWARE_EM6_V2':
  if o['partitionVerifierRequired'] or o['partitionVerifierDigest'] is not None:return 'HYBRID_BOUNDARY_MODE'
  if o['claim']!='BOUNDARY_AWARE':return 'CLAIM_DECISION_MISMATCH'
 else:
  if not o['partitionVerifierRequired'] or o['partitionVerifierDigest'] is None:return 'PARTITION_VERIFIER_ABSENT'
  if o['claim']!='PARTITION_AGNOSTIC_VERIFIED':return 'CLAIM_DECISION_MISMATCH'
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
P={'schema': 'copyforward-em6-boundary-awareness-binding.v1', 'artifactVersion': '1', 'proofId': 'GV-ADV11-001', 'environment': 'fixture', 'algorithmVersion': 'em6-boundary-binding-decision-v1', 'inputRefs': [{'schemaName': 'synthetic-input.v1', 'schemaVersion': '1', 'objectRef': 'fixture/boundary-manifest.json', 'sha256': '2973960f4dc53b987cbb6a88c727c147abf2d6c2af8365689027eb0bc417dfbe'}, {'schemaName': 'synthetic-input.v1', 'schemaVersion': '1', 'objectRef': 'fixture/partition-verifier.json', 'sha256': '471359acf3c0124430722afd4795b87ba651491eb0c3fa3c73e831572c36c6f0'}], 'outputDigest': 'd82422aa63479d54dfe53cebc7ed7cecd48b9874ba9d2d2a614a665ca574f2cf', 'producer': 'crossdesign-amendment-fixture', 'consumers': ['artifact-cas-validator'], 'createdAtUtcMicros': '0', 'decision': 'BOUNDARY_AWARE_EM6_V2', 'ownerDecisionRefPresent': True, 'ownerDecisionArtifactObjectRef': 'owner-decisions/fixture-em6-boundary.json', 'ownerDecisionArtifactSha256': 'c61dd0d50720b5cbf05f402b075321e35e01105f7d7aec57afdbab471a290361', 'boundaryManifestDigest': '931534c0c145d0a99631a32025f23f88c67fc6b34a608a73d0410bc04cf7bdce', 'em6EvidenceDigest': '21a6e2651e79097c532570ad6de4d99fd74f777dd4d9d843536a101c7825601b', 'partitionVerifierRequired': False, 'partitionVerifierDigest': None, 'claim': 'BOUNDARY_AWARE'}
def mut(o,path,val):
 x=copy.deepcopy(o);cur=x
 for p in path[:-1]:cur=cur[p]
 if val=='<DROP>':cur.pop(path[-1])
 else:cur[path[-1]]=val
 return x
N=[('ND-ADV11-001', ['partitionVerifierDigest'], '2d711642b726b04401627ca9fbac32f5c8530fb1903cc4db02258717921a4881', 'HYBRID_BOUNDARY_MODE'), ('ND-ADV11-002', ['decision'], 'PARTITION_AGNOSTIC_EM6_PLUS_VERIFIER', 'PARTITION_VERIFIER_ABSENT'), ('ND-ADV11-003', ['claim'], 'UNBOUND', 'CLAIM_DECISION_MISMATCH'), ('ND-ADV11-004', ['ownerDecisionArtifactSha256'], None, 'OWNER_DECISION_REF_MISMATCH')]
rr=[]
for i,p,v,e in N:
 got=valid(mut(P,p,v));rr.append({'id':i,'expected':e,'actual':got,'pass':got==e})
pc=canon(P);out={'schema':'embedded-validator-transcript.v1','validatorFor':'embedded-positive-object','positiveSha256':sha(pc),'positiveLength':len(pc.encode()),'positiveValid':valid(P),'negativeResults':rr,'allNegativePass':all(x['pass'] for x in rr),'verdict':'PASS' if valid(P)=='PASS' and all(x['pass'] for x in rr) else 'FAIL'}
print(json.dumps(out,sort_keys=True,separators=(',',':')))

```

Committed transcript JSON:

```json
{"allNegativePass":true,"negativeResults":[{"actual":"HYBRID_BOUNDARY_MODE","expected":"HYBRID_BOUNDARY_MODE","id":"ND-ADV11-001","pass":true},{"actual":"PARTITION_VERIFIER_ABSENT","expected":"PARTITION_VERIFIER_ABSENT","id":"ND-ADV11-002","pass":true},{"actual":"CLAIM_DECISION_MISMATCH","expected":"CLAIM_DECISION_MISMATCH","id":"ND-ADV11-003","pass":true},{"actual":"OWNER_DECISION_REF_MISMATCH","expected":"OWNER_DECISION_REF_MISMATCH","id":"ND-ADV11-004","pass":true}],"positiveLength":1250,"positiveSha256":"495b80a13a7fa07bd7e08edada6492f4f85c3eacd7a96dd2fb1c78b366fa1034","positiveValid":"PASS","schema":"embedded-validator-transcript.v1","validatorFor":"embedded-positive-object","verdict":"PASS"}
```

## 7. Registry enrollment mapping exact

Registry authority evaluated byte-exact: path `docs/ops/cross-design-artifact-registry-v1-2026-12.md`, git object `315b948c369963a1031315e9dd6c6f71a8542998`, blob sha256 `dbd2ed94fc2432619822c3f2f4ae5496a9504a25494aa7e754f2f077b7cb5433`, `registryCandidateRevision` `r14`, provenance integration commit `90a2655bce40fae149d72fc0edbe5b25431988cc`.

| enrollment item | exact effect |
|---|---|
| registry row | add `COPYFORWARD-EM6-BOUNDARY-AWARENESS-BINDING-V1` / schema same / familyId `pre-existing-r4-cross-design-rows` / registrySection `2.3` / custodyFamily `copyforward` / artifactRole `em6-boundary-awareness-binding` / matrixRoleText `em6-boundary-awareness-binding HOUT` / annotations `["HOUT","conditional"]` |
| revision effect | owner/ratifying registry lane must increment `registryCandidateRevision` `r14` -> `r15`; this lane does not ratify |
| dependency manifest | this amendment markdown must be pinned in the next registry revision semantic-authority manifest; because it is outside the r14 independent-review universe, adding the file alone does not change r14 `lagWindow.addedPaths` |
| authority | candidate only; registry remains `amendment-candidate-not-authoritative` until owner ratification |

## 8. Dependency resolution statement honest

Provides a machine-exact owner-freezable binding contract, but the owner mode decision is intentionally not made here.

STOP token `STOP_ADV11_EM6_BOUNDARY_AWARENESS_ABSENT` remains active. This amendment makes the dependency SATISFIABLE-AT-DESIGN-LEVEL, not satisfied/closed: registry ratification is owner/upstream, runtime artifacts do not yet exist, independent acceptance is absent, measurement evidence is absent, and `DEP-REG-01` remains STOP. No implementation-ready, rehearsal, production-shaped, signing, or production-GO claim is made.

## 9. Round-1 final report row

`DEP-ADV11-01`: **PARTIAL**. Evidence: embedded machine schema, golden vector bytes, executed validator transcript, and exact registry enrollment mapping above. Dependency closure nevertheless remains `STILL_BLOCKED` until owner ratification and required evidence exist.
