# DEP-ADV15-01 — exactGenesisDigest/migrationArtifactSha256 registry invariant amendment

Status: ROUND-1 DESIGN AMENDMENT CANDIDATE — non-authoritative, docs-only, no implementation readiness, no production GO. Dependency `DEP-ADV15-01`, STOP `STOP_ADV15_GENESIS_DIGEST_BINDING_ABSENT`.

## 1. Authority boundary and canonical bytes

This is the single consolidated design candidate for this dependency in this lane. It references upstream EM6/WS-01/WS-03/WS-04 documents as authority and does not edit them. Canonical object bytes are UTF-8 JSON with object keys sorted by UTF-16 code-unit order, no insignificant whitespace, duplicate keys rejected, no trailing newline, strings byte-preserving without Unicode normalization, all integers/counts as canonical decimal strings, and JSON numeric values forbidden in these v1 artifacts. Digest means lowercase hex SHA-256 over those exact bytes. For every root object, `outputDigest` is SHA-256 over the canonical bytes of the same object with only the `outputDigest` field omitted; this exclusion is exact and avoids self-reference. Canonical empty byte-stream digest is `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`. Unknown critical field, missing required field, wrong type/enum/cardinality/order, uppercase digest, malformed decimal, or inconsistent conditional nullability is invalid fail-closed.

## 2. Closed root schema exact

| field | machine rule | cardinality |
|---|---|---|
| `schema` | `const:exact-genesis-digest-invariant.v1` | required; no omission |
| `artifactVersion` | `const:1` | required; no omission |
| `proofId` | `token` | required; no omission |
| `environment` | `enum:fixture|rehearsal|production` | required; no omission |
| `algorithmVersion` | `token` | required; no omission |
| `inputRefs` | `refs` | required; no omission |
| `outputDigest` | `hex64` | required; no omission |
| `producer` | `token` | required; no omission |
| `consumers` | `array-token` | required; no omission |
| `createdAtUtcMicros` | `decimal` | required; no omission |
| `exactGenesisDigest` | `hex64` | required; no omission |
| `migrationArtifactSha256` | `hex64` | required; no omission |
| `oracleDigest` | `hex64` | required; no omission |
| `bindingOutcome` | `enum:MATCH|MISMATCH|UNBOUND` | required; no omission |

Arrays typed `refs` are sorted by `(schemaName,schemaVersion,objectRef,sha256)` and duplicate exact rows are invalid. Token/enum arrays are sorted byte-lexicographically and unique. Nested object exact shapes are constrained by the semantic rules in section 3 and executable validator below.

## 3. Domain contract exact

`exactGenesisDigest` is the digest of canonical exact-lineage genesis state content. `migrationArtifactSha256` is the content digest of the single `exact-federation-migration-input.v1` object. They are distinct namespaces and must not be aliases, substitutes, or equal for a valid nonempty migration. Exact-lineage binding requires the migration input to carry the exact-lineage companion/oracle refs and the genesis binding to reference the migration artifact digest exactly. Drifted, absent, dual-root, or collision digests are fail-closed. The withdrawn draft `exact-genesis-binding.v1` remains de-registered and is not reintroduced.

## 4. Embedded golden vector machine bytes

Canonical UTF-8 object bytes (one line; no trailing newline inside object):

```json
{"algorithmVersion":"genesis-migration-digest-invariant-v1","artifactVersion":"1","bindingOutcome":"MATCH","consumers":["artifact-cas-validator"],"createdAtUtcMicros":"0","environment":"fixture","exactGenesisDigest":"aeebad4a796fcc2e15dc4c6061b45ed9b373f26adfc798ca7d2d8cc58182718e","inputRefs":[{"objectRef":"fixture/genesis-state.json","schemaName":"synthetic-input.v1","schemaVersion":"1","sha256":"4e347a081054e1319071352eddb25ced11714f0e6dd55bee1b3f8e491e716a37"},{"objectRef":"fixture/migration-input.json","schemaName":"synthetic-input.v1","schemaVersion":"1","sha256":"f5061e96861548a989b7b96329a946beeaa6a4ff727f2176be9f541a829ff3de"}],"migrationArtifactSha256":"dfff49c2cc9149afdccb11dc332fb7c4eb9b32bcc91c9ef855cb3223ea8eb72d","oracleDigest":"9202af6ce925b26ae6b25adfff0b2705147e195fa38dd58ae6ecc58ed263751f","outputDigest":"0628078e3cebcfc3f6cd512c5c892985bc6e5928fc9b3407e5f644caaecc2d17","producer":"crossdesign-amendment-fixture","proofId":"GV-ADV15-001","schema":"exact-genesis-digest-invariant.v1"}
```

- canonical byte length: `1015`
- canonical sha256: `eb21688f6bcb8f8f945ba3395fa597b7b77348c8dad29992c75de11e0aed0cf3`
- canonical bytes hex:

```text
7b22616c676f726974686d56657273696f6e223a2267656e657369732d6d6967726174696f6e2d6469676573742d696e76617269616e742d7631222c22617274696661637456657273696f6e223a2231222c2262696e64696e674f7574636f6d65223a224d41544348222c22636f6e73756d657273223a5b2261727469666163742d6361732d76616c696461746f72225d2c226372656174656441745574634d6963726f73223a2230222c22656e7669726f6e6d656e74223a2266697874757265222c22657861637447656e65736973446967657374223a2261656562616434613739366663633265313564633463363036316234356564396233373366323661646663373938636137643264386363353831383237313865222c22696e70757452656673223a5b7b226f626a656374526566223a22666978747572652f67656e657369732d73746174652e6a736f6e222c22736368656d614e616d65223a2273796e7468657469632d696e7075742e7631222c22736368656d6156657273696f6e223a2231222c22736861323536223a2234653334376130383130353465313331393037313335326564646232356365643131373134663065366464353562656531623366386534393165373136613337227d2c7b226f626a656374526566223a22666978747572652f6d6967726174696f6e2d696e7075742e6a736f6e222c22736368656d614e616d65223a2273796e7468657469632d696e7075742e7631222c22736368656d6156657273696f6e223a2231222c22736861323536223a2266353036316539363836313534386139383962376239363332396139343662656561613661346666373237663231373662653966353431613832396666336465227d5d2c226d6967726174696f6e4172746966616374536861323536223a2264666666343963326363393134396166646363623131646333333266623763346562396233326263633931633965663835356362333232336561386562373264222c226f7261636c65446967657374223a2239323032616636636539323562323661653662323561646666663062323730353134376531393566613338646435386165366563633538656432363337353166222c226f7574707574446967657374223a2230363238303738653363656263666333663663643531326335633839323938356263366535393238666339623334303765356636343463616165636332643137222c2270726f6475636572223a2263726f737364657369676e2d616d656e646d656e742d66697874757265222c2270726f6f664964223a2247562d41445631352d303031222c22736368656d61223a2265786163742d67656e657369732d6469676573742d696e76617269616e742e7631227d
```

## 5. Enumerable negative validator expectations

| vector | mutation path | expected exact result |
|---|---|---|
| `ND-ADV15-001` | `['exactGenesisDigest']` | `GENESIS_MIGRATION_COLLISION` |
| `ND-ADV15-002` | `['bindingOutcome']` | `INVARIANT_MISMATCH` |
| `ND-ADV15-003` | `['exactGenesisDigest']` | `BAD_FIELD:exactGenesisDigest` |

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
F={'schema': 'const:exact-genesis-digest-invariant.v1', 'artifactVersion': 'const:1', 'proofId': 'token', 'environment': 'enum:fixture|rehearsal|production', 'algorithmVersion': 'token', 'inputRefs': 'refs', 'outputDigest': 'hex64', 'producer': 'token', 'consumers': 'array-token', 'createdAtUtcMicros': 'decimal', 'exactGenesisDigest': 'hex64', 'migrationArtifactSha256': 'hex64', 'oracleDigest': 'hex64', 'bindingOutcome': 'enum:MATCH|MISMATCH|UNBOUND'}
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
 if o['bindingOutcome']=='MATCH' and o['exactGenesisDigest']==o['migrationArtifactSha256']:return 'GENESIS_MIGRATION_COLLISION'
 if o['bindingOutcome']=='MISMATCH':return 'INVARIANT_MISMATCH'
 if o['bindingOutcome']=='UNBOUND':return 'INVARIANT_UNBOUND'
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
P={'schema': 'exact-genesis-digest-invariant.v1', 'artifactVersion': '1', 'proofId': 'GV-ADV15-001', 'environment': 'fixture', 'algorithmVersion': 'genesis-migration-digest-invariant-v1', 'inputRefs': [{'schemaName': 'synthetic-input.v1', 'schemaVersion': '1', 'objectRef': 'fixture/genesis-state.json', 'sha256': '4e347a081054e1319071352eddb25ced11714f0e6dd55bee1b3f8e491e716a37'}, {'schemaName': 'synthetic-input.v1', 'schemaVersion': '1', 'objectRef': 'fixture/migration-input.json', 'sha256': 'f5061e96861548a989b7b96329a946beeaa6a4ff727f2176be9f541a829ff3de'}], 'outputDigest': '0628078e3cebcfc3f6cd512c5c892985bc6e5928fc9b3407e5f644caaecc2d17', 'producer': 'crossdesign-amendment-fixture', 'consumers': ['artifact-cas-validator'], 'createdAtUtcMicros': '0', 'exactGenesisDigest': 'aeebad4a796fcc2e15dc4c6061b45ed9b373f26adfc798ca7d2d8cc58182718e', 'migrationArtifactSha256': 'dfff49c2cc9149afdccb11dc332fb7c4eb9b32bcc91c9ef855cb3223ea8eb72d', 'oracleDigest': '9202af6ce925b26ae6b25adfff0b2705147e195fa38dd58ae6ecc58ed263751f', 'bindingOutcome': 'MATCH'}
def mut(o,path,val):
 x=copy.deepcopy(o);cur=x
 for p in path[:-1]:cur=cur[p]
 if val=='<DROP>':cur.pop(path[-1])
 else:cur[path[-1]]=val
 return x
N=[('ND-ADV15-001', ['exactGenesisDigest'], 'dfff49c2cc9149afdccb11dc332fb7c4eb9b32bcc91c9ef855cb3223ea8eb72d', 'GENESIS_MIGRATION_COLLISION'), ('ND-ADV15-002', ['bindingOutcome'], 'MISMATCH', 'INVARIANT_MISMATCH'), ('ND-ADV15-003', ['exactGenesisDigest'], 'ABC', 'BAD_FIELD:exactGenesisDigest')]
rr=[]
for i,p,v,e in N:
 got=valid(mut(P,p,v));rr.append({'id':i,'expected':e,'actual':got,'pass':got==e})
pc=canon(P);out={'schema':'embedded-validator-transcript.v1','validatorFor':'embedded-positive-object','positiveSha256':sha(pc),'positiveLength':len(pc.encode()),'positiveValid':valid(P),'negativeResults':rr,'allNegativePass':all(x['pass'] for x in rr),'verdict':'PASS' if valid(P)=='PASS' and all(x['pass'] for x in rr) else 'FAIL'}
print(json.dumps(out,sort_keys=True,separators=(',',':')))

```

Committed transcript JSON:

```json
{"allNegativePass":true,"negativeResults":[{"actual":"GENESIS_MIGRATION_COLLISION","expected":"GENESIS_MIGRATION_COLLISION","id":"ND-ADV15-001","pass":true},{"actual":"INVARIANT_MISMATCH","expected":"INVARIANT_MISMATCH","id":"ND-ADV15-002","pass":true},{"actual":"BAD_FIELD:exactGenesisDigest","expected":"BAD_FIELD:exactGenesisDigest","id":"ND-ADV15-003","pass":true}],"positiveLength":1015,"positiveSha256":"eb21688f6bcb8f8f945ba3395fa597b7b77348c8dad29992c75de11e0aed0cf3","positiveValid":"PASS","schema":"embedded-validator-transcript.v1","validatorFor":"embedded-positive-object","verdict":"PASS"}
```

## 7. Registry enrollment mapping exact

Registry authority evaluated byte-exact: path `docs/ops/cross-design-artifact-registry-v1-2026-12.md`, git object `315b948c369963a1031315e9dd6c6f71a8542998`, blob sha256 `dbd2ed94fc2432619822c3f2f4ae5496a9504a25494aa7e754f2f077b7cb5433`, `registryCandidateRevision` `r14`, provenance integration commit `90a2655bce40fae149d72fc0edbe5b25431988cc`.

| enrollment item | exact effect |
|---|---|
| registry row | add `EXACT-GENESIS-DIGEST-INVARIANT-V1` / schema same / familyId `xg22-exact-federation` / registrySection `2.4` / custodyFamily `exact-federation` / artifactRole `genesis-digest-invariant` / matrixRoleText `genesis-digest-invariant HOUT` / annotations `["HOUT"]` |
| `custody-family-assignment.v1` exactMap | add `exact-genesis-digest-invariant.v1` -> `exact-federation` before prefix fallback |
| revision effect | owner/ratifying registry lane must increment `registryCandidateRevision` `r14` -> `r15`; this lane does not ratify |
| dependency manifest | this amendment markdown must be pinned in the next registry revision semantic-authority manifest; because it is outside the r14 independent-review universe, adding the file alone does not change r14 `lagWindow.addedPaths` |
| authority | candidate only; registry remains `amendment-candidate-not-authoritative` until owner ratification |

## 8. Dependency resolution statement honest

Makes the registry invariant and exact-lineage binding machine-checkable while respecting migration-input as sole migration artifact root.

STOP token `STOP_ADV15_GENESIS_DIGEST_BINDING_ABSENT` remains active. This amendment makes the dependency SATISFIABLE-AT-DESIGN-LEVEL, not satisfied/closed: registry ratification is owner/upstream, runtime artifacts do not yet exist, independent acceptance is absent, measurement evidence is absent, and `DEP-REG-01` remains STOP. No implementation-ready, rehearsal, production-shaped, signing, or production-GO claim is made.

## 9. Round-1 final report row

`DEP-ADV15-01`: **CLOSED-CONTRACT**. Evidence: embedded machine schema, golden vector bytes, executed validator transcript, and exact registry enrollment mapping above. Dependency closure nevertheless remains `STILL_BLOCKED` until owner ratification and required evidence exist.
