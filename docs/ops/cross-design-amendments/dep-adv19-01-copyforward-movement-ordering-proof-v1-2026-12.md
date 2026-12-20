# DEP-ADV19-01 — canonical movement ordering/ordinal family and proof amendment

Status: ROUND-1 DESIGN AMENDMENT CANDIDATE — non-authoritative, docs-only, no implementation readiness, no production GO. Dependency `DEP-ADV19-01`, STOP `STOP_ADV19_MOVEMENT_ORDERING_UNRESOLVED`.

## 1. Authority boundary and canonical bytes

This is the single consolidated design candidate for this dependency in this lane. It references upstream EM6/WS-01/WS-03/WS-04 documents as authority and does not edit them. Canonical object bytes are UTF-8 JSON with object keys sorted by UTF-16 code-unit order, no insignificant whitespace, duplicate keys rejected, no trailing newline, strings byte-preserving without Unicode normalization, all integers/counts as canonical decimal strings, and JSON numeric values forbidden in these v1 artifacts. Digest means lowercase hex SHA-256 over those exact bytes. For every root object, `outputDigest` is SHA-256 over the canonical bytes of the same object with only the `outputDigest` field omitted; this exclusion is exact and avoids self-reference. Canonical empty byte-stream digest is `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`. Unknown critical field, missing required field, wrong type/enum/cardinality/order, uppercase digest, malformed decimal, or inconsistent conditional nullability is invalid fail-closed.

## 2. Closed root schema exact

| field | machine rule | cardinality |
|---|---|---|
| `schema` | `const:copyforward-movement-ordering-proof.v1` | required; no omission |
| `artifactVersion` | `const:1` | required; no omission |
| `proofId` | `token` | required; no omission |
| `environment` | `enum:fixture|rehearsal|production` | required; no omission |
| `algorithmVersion` | `token` | required; no omission |
| `inputRefs` | `refs` | required; no omission |
| `outputDigest` | `hex64` | required; no omission |
| `producer` | `token` | required; no omission |
| `consumers` | `array-token` | required; no omission |
| `createdAtUtcMicros` | `decimal` | required; no omission |
| `orderingFamily` | `const:movement-ordinal-v1` | required; no omission |
| `firstOrdinal` | `decimal` | required; no omission |
| `lastOrdinal` | `decimal` | required; no omission |
| `rowCount` | `decimal` | required; no omission |
| `ordinals` | `decimal-array` | required; no omission |
| `orderedMovementIds` | `decimal-array` | required; no omission |
| `rowsStreamDigest` | `hex64` | required; no omission |
| `highwaterKeyDigest` | `hex64` | required; no omission |
| `dense` | `bool` | required; no omission |

Arrays typed `refs` are sorted by `(schemaName,schemaVersion,objectRef,sha256)` and duplicate exact rows are invalid. Token/enum arrays are sorted byte-lexicographically and unique. Nested object exact shapes are constrained by the semantic rules in section 3 and executable validator below.

## 3. Domain contract exact

Canonical ordering family `movement-ordinal-v1` is total and deterministic: ordinal integers are dense `1..N`, assigned by ascending source movement id after stable tie-break on canonical row digest; no timestamp or wall-clock ordering participates. `copyforward-movement-ordinal-manifest.v1` is summary only and must be paired with `copyforward-movement-ordinal-rows.v1` JSONL rows. Each rows-stream line is exactly one canonical JSON object `{"movementId":"<decimal>","ordinal":"<decimal>"}` followed by LF; rows are dense ordinal order. `rowsStreamDigest` is SHA-256 over those exact JSONL bytes. `highwaterKeyDigest` is SHA-256 over LF lines literal `movement-ordinal-highwater/v1`, ordering family, last ordinal, and last movement id. Validators reparse rows, verify density, uniqueness, ascending numeric movement order, highwater/key binding, row count equality, and digest equality. Gap, collision, duplicate movement id, missing companion rows, allocator mismatch, or summary-only reference is STOP/fail-closed.

## 4. Embedded golden vector machine bytes

Canonical UTF-8 object bytes (one line; no trailing newline inside object):

```json
{"algorithmVersion":"movement-ordinal-dense-ordering-v1","artifactVersion":"1","consumers":["artifact-cas-validator"],"createdAtUtcMicros":"0","dense":true,"environment":"fixture","firstOrdinal":"1","highwaterKeyDigest":"0032665b4d68d51ef37c67432a8356e6edab8391432c2f927918cbdff8782675","inputRefs":[{"objectRef":"fixture/ordinal-manifest.json","schemaName":"synthetic-input.v1","schemaVersion":"1","sha256":"c07e716faffe9c32c9290523a8dc9249ca61025c7c6a7a389c98f4bcba1a4663"},{"objectRef":"fixture/ordinal-rows.jsonl","schemaName":"synthetic-input.v1","schemaVersion":"1","sha256":"ac9fbd2388308d867a267c7f0fce3f074933aaeefec0a4cf4fc3e90edcfe6ac4"}],"lastOrdinal":"3","orderedMovementIds":["10","20","30"],"orderingFamily":"movement-ordinal-v1","ordinals":["1","2","3"],"outputDigest":"43d87ac2a3b3408098772becac5fc53a35c6182b5497ecc1ff0043d0e9c9c349","producer":"crossdesign-amendment-fixture","proofId":"GV-ADV19-001","rowCount":"3","rowsStreamDigest":"61c4e5039389b08c2b0bf44c484845820a91174a0afa765bacf2edb9dc61a48b","schema":"copyforward-movement-ordering-proof.v1"}
```

- canonical byte length: `1071`
- canonical sha256: `1ac4c9d3f40732edeb72f0a905a46fecb83f2bb553ef2f50edf1ba78bdd24696`
- canonical bytes hex:

```text
7b22616c676f726974686d56657273696f6e223a226d6f76656d656e742d6f7264696e616c2d64656e73652d6f72646572696e672d7631222c22617274696661637456657273696f6e223a2231222c22636f6e73756d657273223a5b2261727469666163742d6361732d76616c696461746f72225d2c226372656174656441745574634d6963726f73223a2230222c2264656e7365223a747275652c22656e7669726f6e6d656e74223a2266697874757265222c2266697273744f7264696e616c223a2231222c226869676877617465724b6579446967657374223a2230303332363635623464363864353165663337633637343332613833353665366564616238333931343332633266393237393138636264666638373832363735222c22696e70757452656673223a5b7b226f626a656374526566223a22666978747572652f6f7264696e616c2d6d616e69666573742e6a736f6e222c22736368656d614e616d65223a2273796e7468657469632d696e7075742e7631222c22736368656d6156657273696f6e223a2231222c22736861323536223a2263303765373136666166666539633332633932393035323361386463393234396361363130323563376336613761333839633938663462636261316134363633227d2c7b226f626a656374526566223a22666978747572652f6f7264696e616c2d726f77732e6a736f6e6c222c22736368656d614e616d65223a2273796e7468657469632d696e7075742e7631222c22736368656d6156657273696f6e223a2231222c22736861323536223a2261633966626432333838333038643836376132363763376630666365336630373439333361616565666563306134636634666333653930656463666536616334227d5d2c226c6173744f7264696e616c223a2233222c226f7264657265644d6f76656d656e74496473223a5b223130222c223230222c223330225d2c226f72646572696e6746616d696c79223a226d6f76656d656e742d6f7264696e616c2d7631222c226f7264696e616c73223a5b2231222c2232222c2233225d2c226f7574707574446967657374223a2234336438376163326133623334303830393837373262656361633566633533613335633631383262353439376563633166663030343364306539633963333439222c2270726f6475636572223a2263726f737364657369676e2d616d656e646d656e742d66697874757265222c2270726f6f664964223a2247562d41445631392d303031222c22726f77436f756e74223a2233222c22726f777353747265616d446967657374223a2236316334653530333933383962303863326230626634346334383438343538323061393131373461306166613736356261636632656462396463363161343862222c22736368656d61223a22636f7079666f72776172642d6d6f76656d656e742d6f72646572696e672d70726f6f662e7631227d
```

## 5. Enumerable negative validator expectations

| vector | mutation path | expected exact result |
|---|---|---|
| `ND-ADV19-001` | `['lastOrdinal']` | `ORDINAL_DENSITY_MISMATCH` |
| `ND-ADV19-002` | `['dense']` | `ORDINAL_DENSITY_MISMATCH` |
| `ND-ADV19-003` | `['firstOrdinal']` | `ORDINAL_ORIGIN_INVALID` |
| `ND-ADV19-004` | `['orderedMovementIds']` | `MOVEMENT_ORDER_INVALID` |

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
F={'schema': 'const:copyforward-movement-ordering-proof.v1', 'artifactVersion': 'const:1', 'proofId': 'token', 'environment': 'enum:fixture|rehearsal|production', 'algorithmVersion': 'token', 'inputRefs': 'refs', 'outputDigest': 'hex64', 'producer': 'token', 'consumers': 'array-token', 'createdAtUtcMicros': 'decimal', 'orderingFamily': 'const:movement-ordinal-v1', 'firstOrdinal': 'decimal', 'lastOrdinal': 'decimal', 'rowCount': 'decimal', 'ordinals': 'decimal-array', 'orderedMovementIds': 'decimal-array', 'rowsStreamDigest': 'hex64', 'highwaterKeyDigest': 'hex64', 'dense': 'bool'}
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
 n=int(o['rowCount'])
 if o['firstOrdinal']!='1':return 'ORDINAL_ORIGIN_INVALID'
 if int(o['lastOrdinal'])!=n or not o['dense']:return 'ORDINAL_DENSITY_MISMATCH'
 if not (len(o['ordinals'])==len(o['orderedMovementIds'])==n):return 'ORDINAL_CARDINALITY_MISMATCH'
 if o['ordinals']!=[str(i) for i in range(1,n+1)]:return 'ORDINAL_DENSITY_MISMATCH'
 if o['orderedMovementIds']!=sorted(o['orderedMovementIds'],key=lambda x:(len(x),x)):return 'MOVEMENT_ORDER_INVALID'
 lines=[canon({'movementId':m,'ordinal':q}) for q,m in zip(o['ordinals'],o['orderedMovementIds'])]
 if sha(chr(10).join(lines)+chr(10))!=o['rowsStreamDigest']:return 'ROWS_STREAM_DIGEST_MISMATCH'
 hw=chr(10).join(['movement-ordinal-highwater/v1',o['orderingFamily'],o['lastOrdinal'],o['orderedMovementIds'][-1]])+chr(10)
 if sha(hw)!=o['highwaterKeyDigest']:return 'HIGHWATER_KEY_DIGEST_MISMATCH'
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
P={'schema': 'copyforward-movement-ordering-proof.v1', 'artifactVersion': '1', 'proofId': 'GV-ADV19-001', 'environment': 'fixture', 'algorithmVersion': 'movement-ordinal-dense-ordering-v1', 'inputRefs': [{'schemaName': 'synthetic-input.v1', 'schemaVersion': '1', 'objectRef': 'fixture/ordinal-manifest.json', 'sha256': 'c07e716faffe9c32c9290523a8dc9249ca61025c7c6a7a389c98f4bcba1a4663'}, {'schemaName': 'synthetic-input.v1', 'schemaVersion': '1', 'objectRef': 'fixture/ordinal-rows.jsonl', 'sha256': 'ac9fbd2388308d867a267c7f0fce3f074933aaeefec0a4cf4fc3e90edcfe6ac4'}], 'outputDigest': '43d87ac2a3b3408098772becac5fc53a35c6182b5497ecc1ff0043d0e9c9c349', 'producer': 'crossdesign-amendment-fixture', 'consumers': ['artifact-cas-validator'], 'createdAtUtcMicros': '0', 'orderingFamily': 'movement-ordinal-v1', 'firstOrdinal': '1', 'lastOrdinal': '3', 'rowCount': '3', 'ordinals': ['1', '2', '3'], 'orderedMovementIds': ['10', '20', '30'], 'rowsStreamDigest': '61c4e5039389b08c2b0bf44c484845820a91174a0afa765bacf2edb9dc61a48b', 'highwaterKeyDigest': '0032665b4d68d51ef37c67432a8356e6edab8391432c2f927918cbdff8782675', 'dense': True}
def mut(o,path,val):
 x=copy.deepcopy(o);cur=x
 for p in path[:-1]:cur=cur[p]
 if val=='<DROP>':cur.pop(path[-1])
 else:cur[path[-1]]=val
 return x
N=[('ND-ADV19-001', ['lastOrdinal'], '2', 'ORDINAL_DENSITY_MISMATCH'), ('ND-ADV19-002', ['dense'], False, 'ORDINAL_DENSITY_MISMATCH'), ('ND-ADV19-003', ['firstOrdinal'], '0', 'ORDINAL_ORIGIN_INVALID'), ('ND-ADV19-004', ['orderedMovementIds'], ['10', '30', '20'], 'MOVEMENT_ORDER_INVALID')]
rr=[]
for i,p,v,e in N:
 got=valid(mut(P,p,v));rr.append({'id':i,'expected':e,'actual':got,'pass':got==e})
pc=canon(P);out={'schema':'embedded-validator-transcript.v1','validatorFor':'embedded-positive-object','positiveSha256':sha(pc),'positiveLength':len(pc.encode()),'positiveValid':valid(P),'negativeResults':rr,'allNegativePass':all(x['pass'] for x in rr),'verdict':'PASS' if valid(P)=='PASS' and all(x['pass'] for x in rr) else 'FAIL'}
print(json.dumps(out,sort_keys=True,separators=(',',':')))

```

Committed transcript JSON:

```json
{"allNegativePass":true,"negativeResults":[{"actual":"ORDINAL_DENSITY_MISMATCH","expected":"ORDINAL_DENSITY_MISMATCH","id":"ND-ADV19-001","pass":true},{"actual":"ORDINAL_DENSITY_MISMATCH","expected":"ORDINAL_DENSITY_MISMATCH","id":"ND-ADV19-002","pass":true},{"actual":"ORDINAL_ORIGIN_INVALID","expected":"ORDINAL_ORIGIN_INVALID","id":"ND-ADV19-003","pass":true},{"actual":"MOVEMENT_ORDER_INVALID","expected":"MOVEMENT_ORDER_INVALID","id":"ND-ADV19-004","pass":true}],"positiveLength":1071,"positiveSha256":"1ac4c9d3f40732edeb72f0a905a46fecb83f2bb553ef2f50edf1ba78bdd24696","positiveValid":"PASS","schema":"embedded-validator-transcript.v1","validatorFor":"embedded-positive-object","verdict":"PASS"}
```

## 7. Registry enrollment mapping exact

Registry authority evaluated byte-exact: path `docs/ops/cross-design-artifact-registry-v1-2026-12.md`, git object `315b948c369963a1031315e9dd6c6f71a8542998`, blob sha256 `dbd2ed94fc2432619822c3f2f4ae5496a9504a25494aa7e754f2f077b7cb5433`, `registryCandidateRevision` `r14`, provenance integration commit `90a2655bce40fae149d72fc0edbe5b25431988cc`.

| enrollment item | exact effect |
|---|---|
| registry row | use existing rows `COPYFORWARD-MOVEMENT-ORDERING-PROOF-V1`, `COPYFORWARD-MOVEMENT-ORDINAL-MANIFEST-V1`, and `COPYFORWARD-MOVEMENT-ORDINAL-ROWS-V1` unchanged; amendment supplies the missing canonical ordering/proof contract consistently with those rows |
| revision effect | owner/ratifying registry lane must increment `registryCandidateRevision` `r14` -> `r15`; this lane does not ratify |
| dependency manifest | this amendment markdown must be pinned in the next registry revision semantic-authority manifest; because it is outside the r14 independent-review universe, adding the file alone does not change r14 `lagWindow.addedPaths` |
| authority | candidate only; registry remains `amendment-candidate-not-authoritative` until owner ratification |

## 8. Dependency resolution statement honest

Defines canonical movement ordering and dense ordinal proof artifacts while preserving existing registry candidate rows byte-consistently.

STOP token `STOP_ADV19_MOVEMENT_ORDERING_UNRESOLVED` remains active. This amendment makes the dependency SATISFIABLE-AT-DESIGN-LEVEL, not satisfied/closed: registry ratification is owner/upstream, runtime artifacts do not yet exist, independent acceptance is absent, measurement evidence is absent, and `DEP-REG-01` remains STOP. No implementation-ready, rehearsal, production-shaped, signing, or production-GO claim is made.

## 9. Round-1 final report row

`DEP-ADV19-01`: **CLOSED-CONTRACT**. Evidence: embedded machine schema, golden vector bytes, executed validator transcript, and exact registry enrollment mapping above. Dependency closure nevertheless remains `STILL_BLOCKED` until owner ratification and required evidence exist.
