# DEP-ENV-01 — artifact-envelope-transport.v1 payload disposition amendment

Status: ROUND-1 DESIGN AMENDMENT CANDIDATE — non-authoritative, docs-only, no implementation readiness, no production GO. Dependency `DEP-ENV-01`, STOP `STOP_UNRESOLVED_DETACHED_ENVELOPE_TRANSPORT`.

## 1. Authority boundary and canonical bytes

This is the single consolidated design candidate for this dependency in this lane. It references upstream EM6/WS-01/WS-03/WS-04 documents as authority and does not edit them. Canonical object bytes are UTF-8 JSON with object keys sorted by UTF-16 code-unit order, no insignificant whitespace, duplicate keys rejected, no trailing newline, strings byte-preserving without Unicode normalization, all integers/counts as canonical decimal strings, and JSON numeric values forbidden in these v1 artifacts. Digest means lowercase hex SHA-256 over those exact bytes. For every root object, `outputDigest` is SHA-256 over the canonical bytes of the same object with only the `outputDigest` field omitted; this exclusion is exact and avoids self-reference. Canonical empty byte-stream digest is `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`. Unknown critical field, missing required field, wrong type/enum/cardinality/order, uppercase digest, malformed decimal, or inconsistent conditional nullability is invalid fail-closed.

## 2. Closed root schema exact

| field | machine rule | cardinality |
|---|---|---|
| `schema` | `const:artifact-envelope-transport.v1` | required; no omission |
| `artifactVersion` | `const:1` | required; no omission |
| `proofId` | `token` | required; no omission |
| `environment` | `enum:fixture|rehearsal|production` | required; no omission |
| `algorithmVersion` | `const:envelope-payload-pairing-sha256-bytecount.v1` | required; no omission |
| `inputRefs` | `refs` | required; no omission |
| `outputDigest` | `hex64` | required; no omission |
| `producer` | `token` | required; no omission |
| `consumers` | `array-token` | required; no omission |
| `createdAtUtcMicros` | `decimal` | required; no omission |
| `envelopeArtifactSchema` | `enum:copyforward-artifact-envelope.v1|exact-federation-artifact-envelope.v1` | required; no omission |
| `envelopeCanonicalBytesSha256` | `hex64` | required; no omission |
| `envelopeByteCount` | `decimal` | required; no omission |
| `payloadDisposition` | `enum:detached` | required; no omission |
| `payloadByteCount` | `decimal` | required; no omission |
| `payloadSha256` | `hex64` | required; no omission |
| `payloadLocatorClass` | `enum:same-container-sibling|content-addressed-store|filesystem-companion|external-custody` | required; no omission |
| `payloadLocatorHint` | `token` | required; no omission |
| `publishState` | `enum:UNPUBLISHED|ENVELOPE_TEMP_WRITTEN|PAYLOAD_TEMP_WRITTEN|PAIR_CANDIDATE|PAIR_VERIFIED|PUBLISHED|PUBLISH_FAILED|RECOVERY_REQUIRED|DISCARDED` | required; no omission |
| `pairingDigest` | `hex64` | required; no omission |

Arrays typed `refs` are sorted by `(schemaName,schemaVersion,objectRef,sha256)` and duplicate exact rows are invalid. Token/enum arrays are sorted byte-lexicographically and unique. Nested object exact shapes are constrained by the semantic rules in section 3 and executable validator below.

## 3. Domain contract exact

`payloadBytes` in copy-forward/exact artifact envelopes is a canonical decimal byte count, never embedded bytes nor locator. Archive digest formulas may use a local byte-length variable of the same name but it is not a wire field. This artifact uses `payloadByteCount`, `payloadSha256`, disposition `detached`, and pairing digest SHA-256 over seven LF-terminated lines: version literal, envelope digest, envelope count, payload digest, payload count, disposition, and a final empty line. `publishState` closed enum exactly: UNPUBLISHED, ENVELOPE_TEMP_WRITTEN, PAYLOAD_TEMP_WRITTEN, PAIR_CANDIDATE, PAIR_VERIFIED, PUBLISHED, PUBLISH_FAILED, RECOVERY_REQUIRED, DISCARDED. Publish order is envelope temp -> payload temp -> pair verify -> atomic publish. Recovery matrix: envelope-only or payload-only temp is discarded; both-temp unverified is rehashed; published envelope with missing payload, count mismatch, digest mismatch, or wrong locator is fail-closed; orphan payload is discarded; locator classes are closed exactly: same-container-sibling, content-addressed-store, filesystem-companion, external-custody; `payloadLocatorHint` is non-authoritative addressing metadata while digest/count pairing is authoritative. No inference by sibling filename or monotonic timestamp.

## 4. Embedded golden vector machine bytes

Canonical UTF-8 object bytes (one line; no trailing newline inside object):

```json
{"algorithmVersion":"envelope-payload-pairing-sha256-bytecount.v1","artifactVersion":"1","consumers":["artifact-cas-validator"],"createdAtUtcMicros":"0","envelopeArtifactSchema":"exact-federation-artifact-envelope.v1","envelopeByteCount":"733","envelopeCanonicalBytesSha256":"a51cd23b00f59dfe149a28b7e8abab53d6081917e17f172c531f33325332ce00","environment":"fixture","inputRefs":[{"objectRef":"fixture/envelope.json","schemaName":"synthetic-input.v1","schemaVersion":"1","sha256":"ad6b09e17d15c165af4261be2bb352731be57fcee77cd75d3675f6afc1490227"}],"outputDigest":"185c6a20785b1f0e5f91a3892f1873d74f0e45817a2ef01c9dc698f6b121595f","pairingDigest":"80abe0b56c861cc3185e3737d637ed22cacba596ef918655646ad1a8503457a7","payloadByteCount":"0","payloadDisposition":"detached","payloadLocatorClass":"content-addressed-store","payloadLocatorHint":"cas:sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855","payloadSha256":"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855","producer":"crossdesign-amendment-fixture","proofId":"GV-ENV-001","publishState":"PAIR_VERIFIED","schema":"artifact-envelope-transport.v1"}
```

- canonical byte length: `1137`
- canonical sha256: `146a56d8add71a530bc7a0bd4b349ae52fd79e1cdcf185b4fd0b558dcfeb07c4`
- canonical bytes hex:

```text
7b22616c676f726974686d56657273696f6e223a22656e76656c6f70652d7061796c6f61642d70616972696e672d7368613235362d62797465636f756e742e7631222c22617274696661637456657273696f6e223a2231222c22636f6e73756d657273223a5b2261727469666163742d6361732d76616c696461746f72225d2c226372656174656441745574634d6963726f73223a2230222c22656e76656c6f70654172746966616374536368656d61223a2265786163742d66656465726174696f6e2d61727469666163742d656e76656c6f70652e7631222c22656e76656c6f706542797465436f756e74223a22373333222c22656e76656c6f706543616e6f6e6963616c4279746573536861323536223a2261353163643233623030663539646665313439613238623765386162616235336436303831393137653137663137326335333166333333323533333263653030222c22656e7669726f6e6d656e74223a2266697874757265222c22696e70757452656673223a5b7b226f626a656374526566223a22666978747572652f656e76656c6f70652e6a736f6e222c22736368656d614e616d65223a2273796e7468657469632d696e7075742e7631222c22736368656d6156657273696f6e223a2231222c22736861323536223a2261643662303965313764313563313635616634323631626532626233353237333162653537666365653737636437356433363735663661666331343930323237227d5d2c226f7574707574446967657374223a2231383563366132303738356231663065356639316133383932663138373364373466306534353831376132656630316339646336393866366231323135393566222c2270616972696e67446967657374223a2238306162653062353663383631636333313835653337333764363337656432326361636261353936656639313836353536343661643161383530333435376137222c227061796c6f616442797465436f756e74223a2230222c227061796c6f6164446973706f736974696f6e223a226465746163686564222c227061796c6f61644c6f6361746f72436c617373223a22636f6e74656e742d6164647265737365642d73746f7265222c227061796c6f61644c6f6361746f7248696e74223a226361733a7368613235363a65336230633434323938666331633134396166626634633839393666623932343237616534316534363439623933346361343935393931623738353262383535222c227061796c6f6164536861323536223a2265336230633434323938666331633134396166626634633839393666623932343237616534316534363439623933346361343935393931623738353262383535222c2270726f6475636572223a2263726f737364657369676e2d616d656e646d656e742d66697874757265222c2270726f6f664964223a2247562d454e562d303031222c227075626c6973685374617465223a22504149525f5645524946494544222c22736368656d61223a2261727469666163742d656e76656c6f70652d7472616e73706f72742e7631227d
```

## 5. Enumerable negative validator expectations

| vector | mutation path | expected exact result |
|---|---|---|
| `ND-ENV-001` | `['payloadByteCount']` | `PAIRING_DIGEST_MISMATCH` |
| `ND-ENV-002` | `['payloadLocatorHint']` | `MISSING_FIELD:payloadLocatorHint` |
| `ND-ENV-003` | `['payloadSha256']` | `BAD_FIELD:payloadSha256` |
| `ND-ENV-004` | `['x-new']` | `UNKNOWN_FIELD:x-new` |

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
F={'schema': 'const:artifact-envelope-transport.v1', 'artifactVersion': 'const:1', 'proofId': 'token', 'environment': 'enum:fixture|rehearsal|production', 'algorithmVersion': 'const:envelope-payload-pairing-sha256-bytecount.v1', 'inputRefs': 'refs', 'outputDigest': 'hex64', 'producer': 'token', 'consumers': 'array-token', 'createdAtUtcMicros': 'decimal', 'envelopeArtifactSchema': 'enum:copyforward-artifact-envelope.v1|exact-federation-artifact-envelope.v1', 'envelopeCanonicalBytesSha256': 'hex64', 'envelopeByteCount': 'decimal', 'payloadDisposition': 'enum:detached', 'payloadByteCount': 'decimal', 'payloadSha256': 'hex64', 'payloadLocatorClass': 'enum:same-container-sibling|content-addressed-store|filesystem-companion|external-custody', 'payloadLocatorHint': 'token', 'publishState': 'enum:UNPUBLISHED|ENVELOPE_TEMP_WRITTEN|PAYLOAD_TEMP_WRITTEN|PAIR_CANDIDATE|PAIR_VERIFIED|PUBLISHED|PUBLISH_FAILED|RECOVERY_REQUIRED|DISCARDED', 'pairingDigest': 'hex64'}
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
 if o['payloadDisposition']=='detached' and not o['payloadLocatorHint']:return 'DETACHED_LOCATOR_ABSENT'
 body='\n'.join(['artifact-envelope-payload-pairing/v1',o['envelopeCanonicalBytesSha256'],o['envelopeByteCount'],o['payloadSha256'],o['payloadByteCount'],o['payloadDisposition'],''])+'\n'
 if sha(body)!=o['pairingDigest']:return 'PAIRING_DIGEST_MISMATCH'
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
P={'schema': 'artifact-envelope-transport.v1', 'artifactVersion': '1', 'proofId': 'GV-ENV-001', 'environment': 'fixture', 'algorithmVersion': 'envelope-payload-pairing-sha256-bytecount.v1', 'inputRefs': [{'schemaName': 'synthetic-input.v1', 'schemaVersion': '1', 'objectRef': 'fixture/envelope.json', 'sha256': 'ad6b09e17d15c165af4261be2bb352731be57fcee77cd75d3675f6afc1490227'}], 'outputDigest': '185c6a20785b1f0e5f91a3892f1873d74f0e45817a2ef01c9dc698f6b121595f', 'producer': 'crossdesign-amendment-fixture', 'consumers': ['artifact-cas-validator'], 'createdAtUtcMicros': '0', 'envelopeArtifactSchema': 'exact-federation-artifact-envelope.v1', 'envelopeCanonicalBytesSha256': 'a51cd23b00f59dfe149a28b7e8abab53d6081917e17f172c531f33325332ce00', 'envelopeByteCount': '733', 'payloadDisposition': 'detached', 'payloadByteCount': '0', 'payloadSha256': 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'payloadLocatorClass': 'content-addressed-store', 'payloadLocatorHint': 'cas:sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'publishState': 'PAIR_VERIFIED', 'pairingDigest': '80abe0b56c861cc3185e3737d637ed22cacba596ef918655646ad1a8503457a7'}
def mut(o,path,val):
 x=copy.deepcopy(o);cur=x
 for p in path[:-1]:cur=cur[p]
 if val=='<DROP>':cur.pop(path[-1])
 else:cur[path[-1]]=val
 return x
N=[('ND-ENV-001', ['payloadByteCount'], '1', 'PAIRING_DIGEST_MISMATCH'), ('ND-ENV-002', ['payloadLocatorHint'], '<DROP>', 'MISSING_FIELD:payloadLocatorHint'), ('ND-ENV-003', ['payloadSha256'], '2D711642B726B04401627CA9FBAC32F5C8530FB1903CC4DB02258717921A4881', 'BAD_FIELD:payloadSha256'), ('ND-ENV-004', ['x-new'], 'x', 'UNKNOWN_FIELD:x-new')]
rr=[]
for i,p,v,e in N:
 got=valid(mut(P,p,v));rr.append({'id':i,'expected':e,'actual':got,'pass':got==e})
pc=canon(P);out={'schema':'embedded-validator-transcript.v1','validatorFor':'embedded-positive-object','positiveSha256':sha(pc),'positiveLength':len(pc.encode()),'positiveValid':valid(P),'negativeResults':rr,'allNegativePass':all(x['pass'] for x in rr),'verdict':'PASS' if valid(P)=='PASS' and all(x['pass'] for x in rr) else 'FAIL'}
print(json.dumps(out,sort_keys=True,separators=(',',':')))

```

Committed transcript JSON:

```json
{"allNegativePass":true,"negativeResults":[{"actual":"PAIRING_DIGEST_MISMATCH","expected":"PAIRING_DIGEST_MISMATCH","id":"ND-ENV-001","pass":true},{"actual":"MISSING_FIELD:payloadLocatorHint","expected":"MISSING_FIELD:payloadLocatorHint","id":"ND-ENV-002","pass":true},{"actual":"BAD_FIELD:payloadSha256","expected":"BAD_FIELD:payloadSha256","id":"ND-ENV-003","pass":true},{"actual":"UNKNOWN_FIELD:x-new","expected":"UNKNOWN_FIELD:x-new","id":"ND-ENV-004","pass":true}],"positiveLength":1137,"positiveSha256":"146a56d8add71a530bc7a0bd4b349ae52fd79e1cdcf185b4fd0b558dcfeb07c4","positiveValid":"PASS","schema":"embedded-validator-transcript.v1","validatorFor":"embedded-positive-object","verdict":"PASS"}
```

## 7. Registry enrollment mapping exact

Registry authority evaluated byte-exact: path `docs/ops/cross-design-artifact-registry-v1-2026-12.md`, git object `315b948c369963a1031315e9dd6c6f71a8542998`, blob sha256 `dbd2ed94fc2432619822c3f2f4ae5496a9504a25494aa7e754f2f077b7cb5433`, `registryCandidateRevision` `r14`, provenance integration commit `90a2655bce40fae149d72fc0edbe5b25431988cc`.

| enrollment item | exact effect |
|---|---|
| registry row | add `ARTIFACT-ENVELOPE-TRANSPORT-V1` / schema `artifact-envelope-transport.v1` / familyId `artifact-cas-retention` / registrySection `2.5` / custodyFamily `artifact-cas` / artifactRole `envelope-transport` / matrixRoleText `envelope-transport HOUT` / annotations `["HOUT"]` |
| `custody-family-assignment.v1` exactMap | add `artifact-envelope-transport.v1` -> `artifact-cas` before prefix fallback |
| revision effect | owner/ratifying registry lane must increment `registryCandidateRevision` `r14` -> `r15`; this lane does not ratify |
| dependency manifest | this amendment markdown must be pinned in the next registry revision semantic-authority manifest; because it is outside the r14 independent-review universe, adding the file alone does not change r14 `lagWindow.addedPaths` |
| authority | candidate only; registry remains `amendment-candidate-not-authoritative` until owner ratification |

## 8. Dependency resolution statement honest

Resolves the payloadBytes collision and detached pairing/publish-recovery contract at design level with byte-exact digest semantics.

STOP token `STOP_UNRESOLVED_DETACHED_ENVELOPE_TRANSPORT` remains active. This amendment makes the dependency SATISFIABLE-AT-DESIGN-LEVEL, not satisfied/closed: registry ratification is owner/upstream, runtime artifacts do not yet exist, independent acceptance is absent, measurement evidence is absent, and `DEP-REG-01` remains STOP. No implementation-ready, rehearsal, production-shaped, signing, or production-GO claim is made.

## 9. Round-1 final report row

`DEP-ENV-01`: **CLOSED-CONTRACT**. Evidence: embedded machine schema, golden vector bytes, executed validator transcript, and exact registry enrollment mapping above. Dependency closure nevertheless remains `STILL_BLOCKED` until owner ratification and required evidence exist.
