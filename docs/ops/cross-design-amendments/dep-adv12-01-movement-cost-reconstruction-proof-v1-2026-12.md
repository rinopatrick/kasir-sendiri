# DEP-ADV12-01 — movement-cost-reconstruction-proof.v1 schema and digest-chain amendment

Status: ROUND-1 DESIGN AMENDMENT CANDIDATE — non-authoritative, docs-only, no implementation readiness, no production GO. Dependency `DEP-ADV12-01`, STOP `STOP_ADV12_COST_RECONSTRUCTION_INTERFACE_ABSENT`.

## 1. Authority boundary and canonical bytes

This is the single consolidated design candidate for this dependency in this lane. It references upstream EM6/WS-01/WS-03/WS-04 documents as authority and does not edit them. Canonical object bytes are UTF-8 JSON with object keys sorted by UTF-16 code-unit order, no insignificant whitespace, duplicate keys rejected, no trailing newline, strings byte-preserving without Unicode normalization, all integers/counts as canonical decimal strings, and JSON numeric values forbidden in these v1 artifacts. Digest means lowercase hex SHA-256 over those exact bytes. For every root object, `outputDigest` is SHA-256 over the canonical bytes of the same object with only the `outputDigest` field omitted; this exclusion is exact and avoids self-reference. Canonical empty byte-stream digest is `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`. Unknown critical field, missing required field, wrong type/enum/cardinality/order, uppercase digest, malformed decimal, or inconsistent conditional nullability is invalid fail-closed.

## 2. Closed root schema exact

| field | machine rule | cardinality |
|---|---|---|
| `schema` | `const:movement-cost-reconstruction-proof.v1` | required; no omission |
| `artifactVersion` | `const:1` | required; no omission |
| `proofId` | `token` | required; no omission |
| `environment` | `enum:fixture|rehearsal|production` | required; no omission |
| `algorithmVersion` | `const:moving-average-replay-bigint-halfup-v1` | required; no omission |
| `inputRefs` | `refs` | required; no omission |
| `outputDigest` | `hex64` | required; no omission |
| `producer` | `token` | required; no omission |
| `consumers` | `array-token` | required; no omission |
| `createdAtUtcMicros` | `decimal` | required; no omission |
| `movementId` | `decimal` | required; no omission |
| `itemId` | `decimal` | required; no omission |
| `orderedInputMovementIds` | `decimal-array` | required; no omission |
| `numerator` | `decimal` | required; no omission |
| `denominator` | `decimal` | required; no omission |
| `roundedUnitCostMinor` | `decimal` | required; no omission |
| `effectiveQtyUnits` | `sdecimal` | required; no omission |
| `rowsDigest` | `hex64` | required; no omission |
| `reconstructionEvidenceHash` | `hex64` | required; no omission |

Arrays typed `refs` are sorted by `(schemaName,schemaVersion,objectRef,sha256)` and duplicate exact rows are invalid. Token/enum arrays are sorted byte-lexicographically and unique. Nested object exact shapes are constrained by the semantic rules in section 3 and executable validator below.

## 3. Domain contract exact

Replay authority is WS-01 exact moving-average policy: per item, all costed rows ordered by ascending integer movement id; quantities are bigint exact units; numerator/denominator are canonical nonnegative decimal strings representing exact rational minor-per-unit; rounded output is round-half-up to integer minor `(2*numerator+denominator)//(2*denominator)`. No float/Number, SQLite REAL aggregate, or caller-invented cost participates. Eligibility remains WS-01: sale outbound negative, negative adjust, transfer pair with identical cost, and reversal of eligible system-derived movement; purchase/positive adjust/bundle_out/manual-input or blocked downstream rows are manual-owner-required. `rowsDigest` is SHA-256 over ordered movement-id decimal lines each LF-terminated; `reconstructionEvidenceHash` is canonical digest of this proof object with exactly `reconstructionEvidenceHash` and `outputDigest` omitted; no self-reference exists. WS-03 baseline consumers bind the same proof digest; no duplicate cost authority is created.

## 4. Embedded golden vector machine bytes

Canonical UTF-8 object bytes (one line; no trailing newline inside object):

```json
{"algorithmVersion":"moving-average-replay-bigint-halfup-v1","artifactVersion":"1","consumers":["artifact-cas-validator"],"createdAtUtcMicros":"0","denominator":"2","effectiveQtyUnits":"-1500000","environment":"fixture","inputRefs":[{"objectRef":"fixture/movement-chain.jsonl","schemaName":"synthetic-input.v1","schemaVersion":"1","sha256":"c3fb98ac457d20d179080573eb69c6d8fa4c39b1aa6d0fa4c6a693563f4b298b"},{"objectRef":"fixture/owner-corrections.json","schemaName":"synthetic-input.v1","schemaVersion":"1","sha256":"06dc79d55460878ede0c0773e2dc88fbf9c4f9085f1a1f67d5b195d92f23f11a"}],"itemId":"7","movementId":"42","numerator":"2000","orderedInputMovementIds":["1","2","42"],"outputDigest":"493f823053f0822b86475e6d116bc09500276ef1ea8284357a8f960d0e2901ab","producer":"crossdesign-amendment-fixture","proofId":"GV-ADV12-001","reconstructionEvidenceHash":"9f03e21b008217617b13e091eb517ec27a529fb26aa9d3726c64ffa793d1ade3","roundedUnitCostMinor":"1000","rowsDigest":"09a71186c7f40007505ca0a45c464457f03866b2d7c2872c601163a69fbaa14a","schema":"movement-cost-reconstruction-proof.v1"}
```

- canonical byte length: `1082`
- canonical sha256: `70d9a00a076e85cb004050068059301fa591c3de89449e9dbc50ac52f9ce6039`
- canonical bytes hex:

```text
7b22616c676f726974686d56657273696f6e223a226d6f76696e672d617665726167652d7265706c61792d626967696e742d68616c6675702d7631222c22617274696661637456657273696f6e223a2231222c22636f6e73756d657273223a5b2261727469666163742d6361732d76616c696461746f72225d2c226372656174656441745574634d6963726f73223a2230222c2264656e6f6d696e61746f72223a2232222c22656666656374697665517479556e697473223a222d31353030303030222c22656e7669726f6e6d656e74223a2266697874757265222c22696e70757452656673223a5b7b226f626a656374526566223a22666978747572652f6d6f76656d656e742d636861696e2e6a736f6e6c222c22736368656d614e616d65223a2273796e7468657469632d696e7075742e7631222c22736368656d6156657273696f6e223a2231222c22736861323536223a2263336662393861633435376432306431373930383035373365623639633664386661346333396231616136643066613463366136393335363366346232393862227d2c7b226f626a656374526566223a22666978747572652f6f776e65722d636f7272656374696f6e732e6a736f6e222c22736368656d614e616d65223a2273796e7468657469632d696e7075742e7631222c22736368656d6156657273696f6e223a2231222c22736861323536223a2230366463373964353534363038373865646530633037373365326463383866626639633466393038356631613166363764356231393564393266323366313161227d5d2c226974656d4964223a2237222c226d6f76656d656e744964223a223432222c226e756d657261746f72223a2232303030222c226f726465726564496e7075744d6f76656d656e74496473223a5b2231222c2232222c223432225d2c226f7574707574446967657374223a2234393366383233303533663038323262383634373565366431313662633039353030323736656631656138323834333537613866393630643065323930316162222c2270726f6475636572223a2263726f737364657369676e2d616d656e646d656e742d66697874757265222c2270726f6f664964223a2247562d41445631322d303031222c227265636f6e737472756374696f6e45766964656e636548617368223a2239663033653231623030383231373631376231336530393165623531376563323761353239666232366161396433373236633634666661373933643161646533222c22726f756e646564556e6974436f73744d696e6f72223a2231303030222c22726f7773446967657374223a2230396137313138366337663430303037353035636130613435633436343435376630333836366232643763323837326336303131363361363966626161313461222c22736368656d61223a226d6f76656d656e742d636f73742d7265636f6e737472756374696f6e2d70726f6f662e7631227d
```

## 5. Enumerable negative validator expectations

| vector | mutation path | expected exact result |
|---|---|---|
| `ND-ADV12-001` | `['orderedInputMovementIds']` | `INPUT_ORDER_INVALID` |
| `ND-ADV12-002` | `['roundedUnitCostMinor']` | `HALFUP_ROUNDING_MISMATCH` |
| `ND-ADV12-003` | `['rowsDigest']` | `ROWS_DIGEST_MISMATCH` |
| `ND-ADV12-004` | `['movementId']` | `BAD_FIELD:movementId` |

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
F={'schema': 'const:movement-cost-reconstruction-proof.v1', 'artifactVersion': 'const:1', 'proofId': 'token', 'environment': 'enum:fixture|rehearsal|production', 'algorithmVersion': 'const:moving-average-replay-bigint-halfup-v1', 'inputRefs': 'refs', 'outputDigest': 'hex64', 'producer': 'token', 'consumers': 'array-token', 'createdAtUtcMicros': 'decimal', 'movementId': 'decimal', 'itemId': 'decimal', 'orderedInputMovementIds': 'decimal-array', 'numerator': 'decimal', 'denominator': 'decimal', 'roundedUnitCostMinor': 'decimal', 'effectiveQtyUnits': 'sdecimal', 'rowsDigest': 'hex64', 'reconstructionEvidenceHash': 'hex64'}
def one(v,r):
 if r.startswith('const:'):return v==r[6:]
 if r=='hex64':return isinstance(v,str) and bool(HEX.fullmatch(v))
 if r=='decimal':return isinstance(v,str) and bool(DEC.fullmatch(v))
 if r=='decimal-array':return isinstance(v,list) and all(isinstance(x,str) and DEC.fullmatch(x) for x in v) and len(v)==len(set(v))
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
 if o['orderedInputMovementIds']!=sorted(o['orderedInputMovementIds'],key=lambda x:(len(x),x)):return 'INPUT_ORDER_INVALID'
 if int(o['denominator'])<=0:return 'DENOMINATION_NONPOSITIVE'
 q=(int(o['numerator'])*2+int(o['denominator']))//(2*int(o['denominator']))
 if str(q)!=o['roundedUnitCostMinor']:return 'HALFUP_ROUNDING_MISMATCH'
 canon_rows='\n'.join(o['orderedInputMovementIds'])+'\n'
 if sha(canon_rows)!=o['rowsDigest']:return 'ROWS_DIGEST_MISMATCH'
 x={k:v for k,v in o.items() if k not in ('reconstructionEvidenceHash','outputDigest')}
 if sha(canon(x))!=o['reconstructionEvidenceHash']:return 'RECONSTRUCTION_HASH_MISMATCH'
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
P={'schema': 'movement-cost-reconstruction-proof.v1', 'artifactVersion': '1', 'proofId': 'GV-ADV12-001', 'environment': 'fixture', 'algorithmVersion': 'moving-average-replay-bigint-halfup-v1', 'inputRefs': [{'schemaName': 'synthetic-input.v1', 'schemaVersion': '1', 'objectRef': 'fixture/movement-chain.jsonl', 'sha256': 'c3fb98ac457d20d179080573eb69c6d8fa4c39b1aa6d0fa4c6a693563f4b298b'}, {'schemaName': 'synthetic-input.v1', 'schemaVersion': '1', 'objectRef': 'fixture/owner-corrections.json', 'sha256': '06dc79d55460878ede0c0773e2dc88fbf9c4f9085f1a1f67d5b195d92f23f11a'}], 'outputDigest': '493f823053f0822b86475e6d116bc09500276ef1ea8284357a8f960d0e2901ab', 'producer': 'crossdesign-amendment-fixture', 'consumers': ['artifact-cas-validator'], 'createdAtUtcMicros': '0', 'movementId': '42', 'itemId': '7', 'orderedInputMovementIds': ['1', '2', '42'], 'numerator': '2000', 'denominator': '2', 'roundedUnitCostMinor': '1000', 'effectiveQtyUnits': '-1500000', 'rowsDigest': '09a71186c7f40007505ca0a45c464457f03866b2d7c2872c601163a69fbaa14a', 'reconstructionEvidenceHash': '9f03e21b008217617b13e091eb517ec27a529fb26aa9d3726c64ffa793d1ade3'}
def mut(o,path,val):
 x=copy.deepcopy(o);cur=x
 for p in path[:-1]:cur=cur[p]
 if val=='<DROP>':cur.pop(path[-1])
 else:cur[path[-1]]=val
 return x
N=[('ND-ADV12-001', ['orderedInputMovementIds'], ['2', '1', '42'], 'INPUT_ORDER_INVALID'), ('ND-ADV12-002', ['roundedUnitCostMinor'], '999', 'HALFUP_ROUNDING_MISMATCH'), ('ND-ADV12-003', ['rowsDigest'], '2f05d4b689d270cafb02285f35f44866f7dc8a2d368a3f9d1124373eeab31fb1', 'ROWS_DIGEST_MISMATCH'), ('ND-ADV12-004', ['movementId'], '04', 'BAD_FIELD:movementId')]
rr=[]
for i,p,v,e in N:
 got=valid(mut(P,p,v));rr.append({'id':i,'expected':e,'actual':got,'pass':got==e})
pc=canon(P);out={'schema':'embedded-validator-transcript.v1','validatorFor':'embedded-positive-object','positiveSha256':sha(pc),'positiveLength':len(pc.encode()),'positiveValid':valid(P),'negativeResults':rr,'allNegativePass':all(x['pass'] for x in rr),'verdict':'PASS' if valid(P)=='PASS' and all(x['pass'] for x in rr) else 'FAIL'}
print(json.dumps(out,sort_keys=True,separators=(',',':')))

```

Committed transcript JSON:

```json
{"allNegativePass":true,"negativeResults":[{"actual":"INPUT_ORDER_INVALID","expected":"INPUT_ORDER_INVALID","id":"ND-ADV12-001","pass":true},{"actual":"HALFUP_ROUNDING_MISMATCH","expected":"HALFUP_ROUNDING_MISMATCH","id":"ND-ADV12-002","pass":true},{"actual":"ROWS_DIGEST_MISMATCH","expected":"ROWS_DIGEST_MISMATCH","id":"ND-ADV12-003","pass":true},{"actual":"BAD_FIELD:movementId","expected":"BAD_FIELD:movementId","id":"ND-ADV12-004","pass":true}],"positiveLength":1082,"positiveSha256":"70d9a00a076e85cb004050068059301fa591c3de89449e9dbc50ac52f9ce6039","positiveValid":"PASS","schema":"embedded-validator-transcript.v1","validatorFor":"embedded-positive-object","verdict":"PASS"}
```

## 7. Registry enrollment mapping exact

Registry authority evaluated byte-exact: path `docs/ops/cross-design-artifact-registry-v1-2026-12.md`, git object `315b948c369963a1031315e9dd6c6f71a8542998`, blob sha256 `dbd2ed94fc2432619822c3f2f4ae5496a9504a25494aa7e754f2f077b7cb5433`, `registryCandidateRevision` `r14`, provenance integration commit `90a2655bce40fae149d72fc0edbe5b25431988cc`.

| enrollment item | exact effect |
|---|---|
| registry row | use existing row `MOVEMENT-COST-RECONSTRUCTION-PROOF-V1` unchanged: schema `movement-cost-reconstruction-proof.v1`, familyId `ws01-owner-correction-wire`, custodyFamily `ws01-owner-correction`, artifactRole `cost-reconstruction-proof`; amendment supplies missing schema/digest contract only |
| revision effect | owner/ratifying registry lane must increment `registryCandidateRevision` `r14` -> `r15`; this lane does not ratify |
| dependency manifest | this amendment markdown must be pinned in the next registry revision semantic-authority manifest; because it is outside the r14 independent-review universe, adding the file alone does not change r14 `lagWindow.addedPaths` |
| authority | candidate only; registry remains `amendment-candidate-not-authoritative` until owner ratification |

## 8. Dependency resolution statement honest

Supplies the missing proof schema, exact integer rounding algorithm, digest chain, and WS-01/WS-03 interface binding while preserving the canonical artifact spelling.

STOP token `STOP_ADV12_COST_RECONSTRUCTION_INTERFACE_ABSENT` remains active. This amendment makes the dependency SATISFIABLE-AT-DESIGN-LEVEL, not satisfied/closed: registry ratification is owner/upstream, runtime artifacts do not yet exist, independent acceptance is absent, measurement evidence is absent, and `DEP-REG-01` remains STOP. No implementation-ready, rehearsal, production-shaped, signing, or production-GO claim is made.

## 9. Round-1 final report row

`DEP-ADV12-01`: **CLOSED-CONTRACT**. Evidence: embedded machine schema, golden vector bytes, executed validator transcript, and exact registry enrollment mapping above. Dependency closure nevertheless remains `STILL_BLOCKED` until owner ratification and required evidence exist.
