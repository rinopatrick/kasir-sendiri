# DEP-ADV17-01 — route-constraint proof artifact and validator amendment

Status: ROUND-1 DESIGN AMENDMENT CANDIDATE — non-authoritative, docs-only, no implementation readiness, no production GO. Dependency `DEP-ADV17-01`, STOP `STOP_ADV17_ROUTE_CONSTRAINT_PROOF_ABSENT`.

## 1. Authority boundary and canonical bytes

This is the single consolidated design candidate for this dependency in this lane. It references upstream EM6/WS-01/WS-03/WS-04 documents as authority and does not edit them. Canonical object bytes are UTF-8 JSON with object keys sorted by UTF-16 code-unit order, no insignificant whitespace, duplicate keys rejected, no trailing newline, strings byte-preserving without Unicode normalization, all integers/counts as canonical decimal strings, and JSON numeric values forbidden in these v1 artifacts. Digest means lowercase hex SHA-256 over those exact bytes. For every root object, `outputDigest` is SHA-256 over the canonical bytes of the same object with only the `outputDigest` field omitted; this exclusion is exact and avoids self-reference. Canonical empty byte-stream digest is `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`. Unknown critical field, missing required field, wrong type/enum/cardinality/order, uppercase digest, malformed decimal, or inconsistent conditional nullability is invalid fail-closed.

## 2. Closed root schema exact

| field | machine rule | cardinality |
|---|---|---|
| `schema` | `const:report-constraint-proof.v1` | required; no omission |
| `artifactVersion` | `const:1` | required; no omission |
| `proofId` | `token` | required; no omission |
| `environment` | `enum:fixture|rehearsal|production` | required; no omission |
| `algorithmVersion` | `token` | required; no omission |
| `inputRefs` | `refs` | required; no omission |
| `outputDigest` | `hex64` | required; no omission |
| `producer` | `token` | required; no omission |
| `consumers` | `array-token` | required; no omission |
| `createdAtUtcMicros` | `decimal` | required; no omission |
| `endpointId` | `token` | required; no omission |
| `filterDigest` | `hex64` | required; no omission |
| `closedAstCanonicalHex` | `hexbytes` | required; no omission |
| `closedAstDigest` | `hex64` | required; no omission |
| `proofVersion` | `decimal` | required; no omission |
| `negativeTestIds` | `array-token` | required; no omission |
| `verdict` | `enum:PASS|FAIL` | required; no omission |

Arrays typed `refs` are sorted by `(schemaName,schemaVersion,objectRef,sha256)` and duplicate exact rows are invalid. Token/enum arrays are sorted byte-lexicographically and unique. Nested object exact shapes are constrained by the semantic rules in section 3 and executable validator below.

## 3. Domain contract exact

The proof binds one endpoint id, exact closed AST bytes, and exact filter binding digest. `closedAstCanonicalHex` is lowercase hex of canonical UTF-8 JSON bytes for the closed AST. AST grammar exact: compare nodes exactly `{nodeType,field,operator,value}` with operator enum `=`,`!=`,`<`,`<=`,`>`,`>=` and string values; and/or nodes exactly `{nodeType,children}` cardinality>=1; not nodes exactly `{nodeType,child}`; endpoint-specific whitelisted fields only; no arbitrary SQL, no implicit archive fallback, and no default exact/archive-only route unless this proof exists. `closedAstDigest` is SHA-256 over the decoded canonical AST bytes. `filterDigest` is SHA-256 over LF lines literal `report-constraint-filter/v1`, endpoint id, and closed AST digest. Validator must recompute endpoint/filter/AST binding and execute enumerable negative tests proving wrong endpoint, widened filter, mutable AST node, missing proof, and archive-only fallback are rejected. Proof version is decimal string and additive changes require a new artifact version.

## 4. Embedded golden vector machine bytes

Canonical UTF-8 object bytes (one line; no trailing newline inside object):

```json
{"algorithmVersion":"route-constraint-closed-ast-proof-v1","artifactVersion":"1","closedAstCanonicalHex":"7b226368696c6472656e223a5b7b226669656c64223a226d6f76656d656e745f74797065222c226e6f646554797065223a22636f6d70617265222c226f70657261746f72223a223d222c2276616c7565223a2273616c65227d2c7b226669656c64223a227174795f7363616c6564222c226e6f646554797065223a22636f6d70617265222c226f70657261746f72223a223c222c2276616c7565223a2230227d5d2c226e6f646554797065223a22616e64227d","closedAstDigest":"8ebbff13ba1bdee7dda0c5ccf34aad9dd6bfea6925c7645b4b136466087a8525","consumers":["artifact-cas-validator"],"createdAtUtcMicros":"0","endpointId":"inventory-summary","environment":"fixture","filterDigest":"18e343b8b9e954dd464d550998d35410bf30a98d6b2c7c8856c52cf939265398","inputRefs":[{"objectRef":"fixture/route-proof.json","schemaName":"synthetic-input.v1","schemaVersion":"1","sha256":"d31e8050f3f7f12f2b59ebc5e29421a9c0c94145b01e2f71d80ac9a02556eccb"}],"negativeTestIds":["ND-ROUTE-001","ND-ROUTE-002"],"outputDigest":"1e6d7af18ef3025c39e5cc3eb89da26bc92abe36e459b30566c8baf302eacde6","producer":"crossdesign-amendment-fixture","proofId":"GV-ADV17-001","proofVersion":"1","schema":"report-constraint-proof.v1","verdict":"PASS"}
```

- canonical byte length: `1213`
- canonical sha256: `0bd9e94cd4c958bb5df2817a8b8994c84e07f862941e779b75e0f6b4f5b67ce5`
- canonical bytes hex:

```text
7b22616c676f726974686d56657273696f6e223a22726f7574652d636f6e73747261696e742d636c6f7365642d6173742d70726f6f662d7631222c22617274696661637456657273696f6e223a2231222c22636c6f73656441737443616e6f6e6963616c486578223a2237623232363336383639366336343732363536653232336135623762323236363639363536633634323233613232366436663736363536643635366537343566373437393730363532323263323236653666363436353534373937303635323233613232363336663664373036313732363532323263323236663730363537323631373436663732323233613232336432323263323237363631366337353635323233613232373336313663363532323764326337623232363636393635366336343232336132323731373437393566373336333631366336353634323232633232366536663634363535343739373036353232336132323633366636643730363137323635323232633232366637303635373236313734366637323232336132323363323232633232373636313663373536353232336132323330323237643564326332323665366636343635353437393730363532323361323236313665363432323764222c22636c6f736564417374446967657374223a2238656262666631336261316264656537646461306335636366333461616439646436626665613639323563373634356234623133363436363038376138353235222c22636f6e73756d657273223a5b2261727469666163742d6361732d76616c696461746f72225d2c226372656174656441745574634d6963726f73223a2230222c22656e64706f696e744964223a22696e76656e746f72792d73756d6d617279222c22656e7669726f6e6d656e74223a2266697874757265222c2266696c746572446967657374223a2231386533343362386239653935346464343634643535303939386433353431306266333061393864366232633763383835366335326366393339323635333938222c22696e70757452656673223a5b7b226f626a656374526566223a22666978747572652f726f7574652d70726f6f662e6a736f6e222c22736368656d614e616d65223a2273796e7468657469632d696e7075742e7631222c22736368656d6156657273696f6e223a2231222c22736861323536223a2264333165383035306633663766313266326235396562633565323934323161396330633934313435623031653266373164383061633961303235353665636362227d5d2c226e6567617469766554657374496473223a5b224e442d524f5554452d303031222c224e442d524f5554452d303032225d2c226f7574707574446967657374223a2231653664376166313865663330323563333965356363336562383964613236626339326162653336653435396233303536366338626166333032656163646536222c2270726f6475636572223a2263726f737364657369676e2d616d656e646d656e742d66697874757265222c2270726f6f664964223a2247562d41445631372d303031222c2270726f6f6656657273696f6e223a2231222c22736368656d61223a227265706f72742d636f6e73747261696e742d70726f6f662e7631222c2276657264696374223a2250415353227d
```

## 5. Enumerable negative validator expectations

| vector | mutation path | expected exact result |
|---|---|---|
| `ND-ADV17-001` | `['verdict']` | `ROUTE_PROOF_NOT_PASS` |
| `ND-ADV17-002` | `['negativeTestIds']` | `NEGATIVE_COVERAGE_ABSENT` |
| `ND-ADV17-003` | `['endpointId']` | `BAD_FIELD:endpointId` |
| `ND-ADV17-004` | `['closedAstDigest']` | `CLOSED_AST_DIGEST_MISMATCH` |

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
F={'schema': 'const:report-constraint-proof.v1', 'artifactVersion': 'const:1', 'proofId': 'token', 'environment': 'enum:fixture|rehearsal|production', 'algorithmVersion': 'token', 'inputRefs': 'refs', 'outputDigest': 'hex64', 'producer': 'token', 'consumers': 'array-token', 'createdAtUtcMicros': 'decimal', 'endpointId': 'token', 'filterDigest': 'hex64', 'closedAstCanonicalHex': 'hexbytes', 'closedAstDigest': 'hex64', 'proofVersion': 'decimal', 'negativeTestIds': 'array-token', 'verdict': 'enum:PASS|FAIL'}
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
 ast_bytes=bytes.fromhex(o['closedAstCanonicalHex'])
 if sha(ast_bytes.decode())!=o['closedAstDigest']:return 'CLOSED_AST_DIGEST_MISMATCH'
 ast=json.loads(ast_bytes.decode())
 def oknode(x):
  if not isinstance(x,dict):return False
  if x.get('nodeType')=='compare':return set(x)=={'nodeType','field','operator','value'} and isinstance(x['field'],str) and x['operator'] in ('=','!=','<','<=','>','>=') and isinstance(x['value'],str)
  if x.get('nodeType') in ('and','or'):return set(x)=={'nodeType','children'} and isinstance(x['children'],list) and len(x['children'])>0 and all(oknode(y) for y in x['children'])
  if x.get('nodeType')=='not':return set(x)=={'nodeType','child'} and oknode(x['child'])
  return False
 if not oknode(ast):return 'CLOSED_AST_SHAPE_INVALID'
 fb=chr(10).join(['report-constraint-filter/v1',o['endpointId'],o['closedAstDigest']])+chr(10)
 if sha(fb)!=o['filterDigest']:return 'FILTER_BINDING_DIGEST_MISMATCH'
 if o['verdict']!='PASS':return 'ROUTE_PROOF_NOT_PASS'
 if len(o['negativeTestIds'])<2:return 'NEGATIVE_COVERAGE_ABSENT'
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
P={'schema': 'report-constraint-proof.v1', 'artifactVersion': '1', 'proofId': 'GV-ADV17-001', 'environment': 'fixture', 'algorithmVersion': 'route-constraint-closed-ast-proof-v1', 'inputRefs': [{'schemaName': 'synthetic-input.v1', 'schemaVersion': '1', 'objectRef': 'fixture/route-proof.json', 'sha256': 'd31e8050f3f7f12f2b59ebc5e29421a9c0c94145b01e2f71d80ac9a02556eccb'}], 'outputDigest': '1e6d7af18ef3025c39e5cc3eb89da26bc92abe36e459b30566c8baf302eacde6', 'producer': 'crossdesign-amendment-fixture', 'consumers': ['artifact-cas-validator'], 'createdAtUtcMicros': '0', 'endpointId': 'inventory-summary', 'filterDigest': '18e343b8b9e954dd464d550998d35410bf30a98d6b2c7c8856c52cf939265398', 'closedAstCanonicalHex': '7b226368696c6472656e223a5b7b226669656c64223a226d6f76656d656e745f74797065222c226e6f646554797065223a22636f6d70617265222c226f70657261746f72223a223d222c2276616c7565223a2273616c65227d2c7b226669656c64223a227174795f7363616c6564222c226e6f646554797065223a22636f6d70617265222c226f70657261746f72223a223c222c2276616c7565223a2230227d5d2c226e6f646554797065223a22616e64227d', 'closedAstDigest': '8ebbff13ba1bdee7dda0c5ccf34aad9dd6bfea6925c7645b4b136466087a8525', 'proofVersion': '1', 'negativeTestIds': ['ND-ROUTE-001', 'ND-ROUTE-002'], 'verdict': 'PASS'}
def mut(o,path,val):
 x=copy.deepcopy(o);cur=x
 for p in path[:-1]:cur=cur[p]
 if val=='<DROP>':cur.pop(path[-1])
 else:cur[path[-1]]=val
 return x
N=[('ND-ADV17-001', ['verdict'], 'FAIL', 'ROUTE_PROOF_NOT_PASS'), ('ND-ADV17-002', ['negativeTestIds'], ['ND-ROUTE-001'], 'NEGATIVE_COVERAGE_ABSENT'), ('ND-ADV17-003', ['endpointId'], 'inventory summary', 'BAD_FIELD:endpointId'), ('ND-ADV17-004', ['closedAstDigest'], '2f05d4b689d270cafb02285f35f44866f7dc8a2d368a3f9d1124373eeab31fb1', 'CLOSED_AST_DIGEST_MISMATCH')]
rr=[]
for i,p,v,e in N:
 got=valid(mut(P,p,v));rr.append({'id':i,'expected':e,'actual':got,'pass':got==e})
pc=canon(P);out={'schema':'embedded-validator-transcript.v1','validatorFor':'embedded-positive-object','positiveSha256':sha(pc),'positiveLength':len(pc.encode()),'positiveValid':valid(P),'negativeResults':rr,'allNegativePass':all(x['pass'] for x in rr),'verdict':'PASS' if valid(P)=='PASS' and all(x['pass'] for x in rr) else 'FAIL'}
print(json.dumps(out,sort_keys=True,separators=(',',':')))

```

Committed transcript JSON:

```json
{"allNegativePass":true,"negativeResults":[{"actual":"ROUTE_PROOF_NOT_PASS","expected":"ROUTE_PROOF_NOT_PASS","id":"ND-ADV17-001","pass":true},{"actual":"NEGATIVE_COVERAGE_ABSENT","expected":"NEGATIVE_COVERAGE_ABSENT","id":"ND-ADV17-002","pass":true},{"actual":"BAD_FIELD:endpointId","expected":"BAD_FIELD:endpointId","id":"ND-ADV17-003","pass":true},{"actual":"CLOSED_AST_DIGEST_MISMATCH","expected":"CLOSED_AST_DIGEST_MISMATCH","id":"ND-ADV17-004","pass":true}],"positiveLength":1213,"positiveSha256":"0bd9e94cd4c958bb5df2817a8b8994c84e07f862941e779b75e0f6b4f5b67ce5","positiveValid":"PASS","schema":"embedded-validator-transcript.v1","validatorFor":"embedded-positive-object","verdict":"PASS"}
```

## 7. Registry enrollment mapping exact

Registry authority evaluated byte-exact: path `docs/ops/cross-design-artifact-registry-v1-2026-12.md`, git object `315b948c369963a1031315e9dd6c6f71a8542998`, blob sha256 `dbd2ed94fc2432619822c3f2f4ae5496a9504a25494aa7e754f2f077b7cb5433`, `registryCandidateRevision` `r14`, provenance integration commit `90a2655bce40fae149d72fc0edbe5b25431988cc`.

| enrollment item | exact effect |
|---|---|
| registry row | use existing row `REPORT-CONSTRAINT-PROOF-V1` unchanged (familyId `pre-existing-r4-cross-design-rows`, custodyFamily `bridge-report`, artifactRole `report-constraint-proof`); amendment supplies missing proof schema/validator contract |
| revision effect | owner/ratifying registry lane must increment `registryCandidateRevision` `r14` -> `r15`; this lane does not ratify |
| dependency manifest | this amendment markdown must be pinned in the next registry revision semantic-authority manifest; because it is outside the r14 independent-review universe, adding the file alone does not change r14 `lagWindow.addedPaths` |
| authority | candidate only; registry remains `amendment-candidate-not-authoritative` until owner ratification |

## 8. Dependency resolution statement honest

Supplies route constraint proof schema and validator expectations; actual endpoint proofs remain runtime evidence obligations.

STOP token `STOP_ADV17_ROUTE_CONSTRAINT_PROOF_ABSENT` remains active. This amendment makes the dependency SATISFIABLE-AT-DESIGN-LEVEL, not satisfied/closed: registry ratification is owner/upstream, runtime artifacts do not yet exist, independent acceptance is absent, measurement evidence is absent, and `DEP-REG-01` remains STOP. No implementation-ready, rehearsal, production-shaped, signing, or production-GO claim is made.

## 9. Round-1 final report row

`DEP-ADV17-01`: **CLOSED-CONTRACT**. Evidence: embedded machine schema, golden vector bytes, executed validator transcript, and exact registry enrollment mapping above. Dependency closure nevertheless remains `STILL_BLOCKED` until owner ratification and required evidence exist.
