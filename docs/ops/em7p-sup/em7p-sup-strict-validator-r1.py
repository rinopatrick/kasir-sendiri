#!/usr/bin/env python3
# em7plus supplemental strict validator v3. stdlib only.
import json,hashlib,re,sys
from pathlib import Path
ROOT=Path.cwd()
SUP='docs/ops/em7p-sup/'
SPEC_PATH=SUP+'em7p-canonical-json-r1-spec-2026-12.md'
FIXTURE_PATH=SUP+'em7p-sup-adversarial-fixtures-r1-2026-12.json'
REDESIGN='docs/ops/em7plus-scale-redesign-2026-12.md'
ARTIFACTS={
 'EM7P-SUP-01':SUP+'em7p-sup-01-shadow-target-architecture-r1-2026-12.md',
 'EM7P-SUP-02':SUP+'em7p-sup-02-evidence-cadence-contract-r1-2026-12.md',
 'EM7P-SUP-03':SUP+'em7p-sup-03-artifact-format-registry-r1-2026-12.md',
 'EM7P-SUP-04':SUP+'em7p-sup-04-schema-publication-strategy-r1-2026-12.md',
 'EM7P-SUP-07A':SUP+'em7p-sup-07a-em6-staging-lineage-lifecycle-r1-2026-12.md'}
SCHEMA_VERSIONS={
 'EM7P-SUP-01':'em7p-sup01-shadow-target-architecture.v4',
 'EM7P-SUP-02':'em7p-sup02-evidence-cadence-contract.v4',
 'EM7P-SUP-03':'em7p-sup03-artifact-format-registry.v4',
 'EM7P-SUP-04':'em7p-sup04-schema-publication-strategy.v4',
 'EM7P-SUP-07A':'em7p-sup07a-em6-staging-lineage-lifecycle.v4'}
BASELINES={
 'EM7P-SUP-01':'1b24309f13a57487bc641f0532aa11874a9b3b5822a3599cdc64aa0f52e80e54',
 'EM7P-SUP-02':'e71f974a1fccff9b348e7271c0c08a3af186c13d808f212c67e27295156d4907',
 'EM7P-SUP-03':'9c3a2936e2ea564cb03a0b429c4ac610172f088ee14b1a2f8ac64dc7794a8629',
 'EM7P-SUP-04':'859d31aafc7669397cea6ad958176ede99c1c89c03209e2f9190682160966d6f',
 'EM7P-SUP-07A':'ab3976b0364d3dd4dd9cd6ec4751c66b6f64160d1424b80e991a7410a7e9bc60'}
SCHEMA_LOCKS={
 'EM7P-SUP-01':'8de706468506b55f71b60ac6cd5dd23145c54d9c73e2c9c94cdb3e9355fde956',
 'EM7P-SUP-02':'7759838dd0dc125d378588b9caebceb829cc585d5c312c4711f987ce765b10d8',
 'EM7P-SUP-03':'579161f3873e202ee4ef4b1f2e7535f4bb0c35e88515ec5c9b4d65d21cd7d08d',
 'EM7P-SUP-04':'f54e23212ebcb1beed811ad6fe8f69a917ca5bb07d42ecec830e5d12582a58de',
 'EM7P-SUP-07A':'b19c5af18d45fdc150ff72497fe345c1db98ffbd44adb21210483da4187edde2'}
CONTRACT_LOCKS={
 'EM7P-SUP-01':'280d566f2b907fd54d0fff910d20fb3b5e601f4568a87f0cf6e55af079d6d835',
 'EM7P-SUP-02':'b0b341fe2edf584b25fa7633a546716ca12d77b3331122a06cee067382fda43f',
 'EM7P-SUP-03':'350a4ff7374e38a67ca664037fc05c4cd316835c9c426ccb94316f3485d11433',
 'EM7P-SUP-04':'e10a6cf07f86753382b2f96ea30b97204df1183dd4569460820525ad2898ea07',
 'EM7P-SUP-07A':'cf3c640b00c4911d8cb6ef86a5cc43b8d3fe948f086a4f527b5800fbfad74b37'}
PAYLOAD_LOCKS={
 'EM7P-SUP-01':'1c4c0032292ea2daf412aa768dda2fa60a5b27bbabc2717c5eb15d12fc33f74d',
 'EM7P-SUP-02':'963d7cbc307bb49ec43e79b38645455954d426afea34b4dd68abae4a632cb8e7',
 'EM7P-SUP-03':'2f84654aea7c9d58ae7262e8597620b443aae91ad926fc034aaf3bb4fe85e9af',
 'EM7P-SUP-04':'7aed35f89ced2ed119b7a176310c66c379a3c6ae1476b8aa0ff64bdaaaaf8ad2',
 'EM7P-SUP-07A':'adc85b3cb01c181ef51c2a7406692e00bad674da9cbb3c63d3d92670d339cacf'}
MAX_NESTING_DEPTH=256
TOP=['authorityClass','canonicalization','closureAdapter','closureDisposition','contract','designAmendment','goldenVectors','implementationAuthorization','machinePayloadDigestSha256','machineSchema','negativeExpectations','ownerDependenciesRecordedNotClosed','ownerRowsNotClosed','productionGo','r1HoleAdjudications','r1HolesAddressedInDesignCandidate','registryIntegration','rowId','schemaVersion','xgRowsNotDecided']
FENCE=chr(96)*3

def utf16_key(s): return ''.join(chr(ord(c)-0x10000+0xDC00)+chr(0xD800+(ord(c)>>10)) if ord(c)>=0x10000 else c for c in s)
def valid_scalar(x,key=False):
 if not isinstance(x,str):return False
 for c in x:
  o=ord(c)
  if 0xD800<=o<=0xDFFF:return False
  if key and o>0x7f:return False
 return True
def esc(s):
 out=[]
 for c in s:
  o=ord(c)
  if c=='"':out.append('\\"')
  elif c=='\\':out.append('\\\\')
  elif c=='\b':out.append('\\b')
  elif c=='\f':out.append('\\f')
  elif c=='\n':out.append('\\n')
  elif c=='\r':out.append('\\r')
  elif c=='\t':out.append('\\t')
  elif o<32:out.append('\\u%04x'%o)
  else:out.append(c)
 return ''.join(out)
def canon(x):
 if x is None:return 'null'
 if x is True:return 'true'
 if x is False:return 'false'
 if isinstance(x,int) and not isinstance(x,bool):
  if not -(2**53-1)<=x<=2**53-1:raise ValueError('integer-domain')
  return str(x)
 if isinstance(x,float):raise ValueError('float-forbidden')
 if isinstance(x,str):
  if not valid_scalar(x):raise ValueError('malformed-string')
  return '"'+esc(x)+'"'
 if isinstance(x,list):return '['+','.join(canon(v) for v in x)+']'
 if isinstance(x,dict):
  for k in x:
   if not valid_scalar(k,True):raise ValueError('key-domain')
  return '{'+','.join('"'+esc(k)+'":'+canon(x[k]) for k in sorted(x,key=utf16_key))+'}'
 raise ValueError('type-domain')
def digest_payload(o):
 q=dict(o);q.pop('machinePayloadDigestSha256',None)
 return hashlib.sha256(b'em7plus/amendment-payload/v2\0'+canon(q).encode()).hexdigest()
def digest_machine_schema(ms):
 return hashlib.sha256(b'em7plus/machine-schema-lock/v1\0'+canon(ms).encode()).hexdigest()
def digest_contract(contract):
 return hashlib.sha256(b'em7plus/contract-lock/v1\0'+canon(contract).encode()).hexdigest()
class ObjPairs:
 def __init__(self,pairs):self.pairs=pairs
class NumToken:
 def __init__(self,text,kind):self.text=text;self.kind=kind
def strict_json_bytes(b):
 if b.startswith(bytes([0xef,0xbb,0xbf])):raise ValueError('utf8-bom')
 try:s=b.decode('utf-8','strict')
 except Exception:raise ValueError('malformed-utf8')
 if not s.strip():raise ValueError('json-lexical-invalid')
 depth=0;maxdepth=0;instring=False;escaped=False
 for ch in s:
  if instring:
   if escaped:escaped=False
   elif ch=='\\':escaped=True
   elif ch=='"':instring=False
  elif ch=='"':instring=True
  elif ch in '[{':
   depth+=1;maxdepth=max(maxdepth,depth)
  elif ch in ']}':depth-=1
 if maxdepth>MAX_NESTING_DEPTH:raise ValueError('nesting-depth-out-of-domain')
 def objpairs(pairs):return ObjPairs(pairs)
 def pint(x):return NumToken(x,'int')
 def pfloat(x):return NumToken(x,'float')
 def pconst(x):return NumToken(x,'constant')
 try:o=json.loads(s,object_pairs_hook=objpairs,parse_int=pint,parse_float=pfloat,parse_constant=pconst)
 except json.JSONDecodeError as e:
  if 'Extra data' in str(e):raise ValueError('trailing-bytes')
  raise ValueError('json-lexical-invalid')
 def dupscan(x):
  if isinstance(x,ObjPairs):
   seen=set()
   for k,v in x.pairs:
    if k in seen:return True
    seen.add(k)
    if dupscan(v):return True
  elif isinstance(x,list):
   for v in x:
    if dupscan(v):return True
  return False
 if dupscan(o):raise ValueError('duplicate-key')
 def keyscan(x):
  if isinstance(x,ObjPairs):
   for k,v in x.pairs:
    if not valid_scalar(k,True):return True
    if keyscan(v):return True
  elif isinstance(x,list):
   for v in x:
    if keyscan(v):return True
  return False
 if keyscan(o):raise ValueError('key-out-of-domain')
 def malformedscan(x):
  if isinstance(x,str) and not valid_scalar(x):return True
  if isinstance(x,ObjPairs):return any(malformedscan(v) for k,v in x.pairs)
  if isinstance(x,list):return any(malformedscan(v) for v in x)
  return False
 if malformedscan(o):raise ValueError('malformed-unicode')
 def numbad(x):
  if not isinstance(x,NumToken):return False
  if x.kind!='int' or x.text=='-0':return True
  try:n=int(x.text)
  except Exception:return True
  return not -(2**53-1)<=n<=2**53-1
 def numscan(x):
  if numbad(x):return True
  if isinstance(x,ObjPairs):return any(numscan(v) for k,v in x.pairs)
  if isinstance(x,list):return any(numscan(v) for v in x)
  return False
 if numscan(o):raise ValueError('number-out-of-domain')
 def conv(x):
  if isinstance(x,ObjPairs):return {k:conv(v) for k,v in sorted(x.pairs,key=lambda kv:utf16_key(kv[0]))}
  if isinstance(x,list):return [conv(v) for v in x]
  if isinstance(x,NumToken):return int(x.text)
  return x
 return conv(o)
def normalize_order(x):
 if isinstance(x,dict):return {k:normalize_order(x[k]) for k in sorted(x,key=utf16_key)}
 if isinstance(x,list):return [normalize_order(v) for v in x]
 return x
def digest_or_reason(o):
 if not isinstance(o,dict):raise ValueError('digest-root-not-object')
 return digest_payload(o)
def extract_fence(blob,label):
 lines=blob.splitlines(keepends=True);op=(FENCE+label+'\n').encode();cl=(FENCE+'\n').encode()
 idx=[i for i,x in enumerate(lines) if x==op]
 if len(idx)!=1:raise ValueError('fence-count')
 st=idx[0]+1;en=None
 for j in range(st,len(lines)):
  if lines[j]==cl:en=j;break
 if en is None:raise ValueError('fence-unclosed')
 if any(x.startswith((FENCE+label).encode()) for x in lines[st:en]):raise ValueError('nested-fence')
 return b''.join(lines[st:en])

def node_spec_errors(n,path='$'):
 if not isinstance(n,dict):return ['schema-node-not-object']
 t=n.get('type');allowed={'type'}
 if t=='object':
  allowed|={'keysExactly','properties','additionalProperties'}
  if set(n)!=allowed or sorted(n.get('keysExactly',[]))!=sorted(n.get('properties',{}).keys()) or n.get('additionalProperties')!='fail-closed':return ['object-shape-malformed']
  r=[]
  for k,v in n['properties'].items():r+=node_spec_errors(v,path+'/'+k)
  return r
 if t=='array':
  allowed|={'items','minItems','maxItems','ordered','uniqueItems'}
  if set(n)!=allowed or not isinstance(n.get('minItems'),int) or n.get('maxItems')<n.get('minItems') or n.get('ordered') is not True:return ['array-shape-malformed']
  return node_spec_errors(n['items'],path+'[]')
 if t=='string':
  allowed|={'minLength','enum'}
  if not set(n)<=allowed or 'minLength' not in n or not isinstance(n.get('minLength'),int) or n['minLength']<1:return ['string-shape-malformed']
  return [] if 'enum' not in n or (isinstance(n['enum'],list) and n['enum'] and all(isinstance(v,str) for v in n['enum'])) else ['string-shape-malformed']
 if t in ('integer','boolean','null'):
  allowed|={'enum'}
  if not set(n)<=allowed:return ['primitive-shape-malformed']
  return [] if 'enum' not in n or (isinstance(n['enum'],list) and n['enum']) else ['primitive-shape-malformed']
 if t=='anyOf':
  allowed|={'anyOf'}
  if set(n)!=allowed or not isinstance(n.get('anyOf'),list) or not n['anyOf']:return ['anyof-shape-malformed']
  r=[]
  for v in n['anyOf']:r+=node_spec_errors(v,path+'/anyOf')
  return r
 return ['schema-node-type-unknown']
def shape_err(x,n):
 t=n['type']
 if t=='anyOf':return None if any(shape_err(x,q) is None for q in n['anyOf']) else 'anyOf-no-match'
 if t=='null':
  if x is not None:return 'type-null'
 elif x is None:return 'nullability-violation'
 elif t=='boolean' and not isinstance(x,bool):return 'type-boolean'
 elif t=='integer' and not (isinstance(x,int) and not isinstance(x,bool) and -(2**53-1)<=x<=2**53-1):return 'type-integer'
 elif t=='string' and not (isinstance(x,str) and valid_scalar(x) and len(x)>=n.get('minLength',1)):return 'type-string'
 if t in ('null','boolean','integer','string') and 'enum' in n:
  try:
   if canon(x) not in {canon(v) for v in n['enum']}:return 'enum-violation'
  except Exception:return 'enum-violation'
 if t in ('null','boolean','integer','string'):return None
 if t=='array':
  if not isinstance(x,list):return 'type-array'
  if len(x)<n['minItems'] or len(x)>n['maxItems']:return 'array-cardinality'
  if n.get('uniqueItems') is True:
   try:
    if len({canon(v) for v in x})!=len(x):return 'array-unique'
   except Exception:return 'array-item-canonical-invalid'
  for v in x:
   e=shape_err(v,n['items'])
   if e:return 'array-item:'+e
  return None
 if t=='object':
  if not isinstance(x,dict):return 'type-object'
  if sorted(x.keys())!=sorted(n['keysExactly']):return 'object-keys'
  for k in n['keysExactly']:
   e=shape_err(x[k],n['properties'][k])
   if e:return 'object-property/'+k+':'+e
  return None
 return 'schema-type-unknown'

def shape_err_detail(x,n,path='$'):
 t=n['type']
 if t=='anyOf':
  for q in n['anyOf']:
   if shape_err_detail(x,q,path) is None:return None
  cand=[]
  if isinstance(x,dict):cand=[q for q in n['anyOf'] if q.get('type')=='object']
  elif isinstance(x,list):cand=[q for q in n['anyOf'] if q.get('type')=='array']
  elif isinstance(x,str):cand=[q for q in n['anyOf'] if q.get('type')=='string']
  elif isinstance(x,bool):cand=[q for q in n['anyOf'] if q.get('type')=='boolean']
  elif isinstance(x,int):cand=[q for q in n['anyOf'] if q.get('type')=='integer']
  elif x is None:cand=[q for q in n['anyOf'] if q.get('type')=='null']
  if cand:
   def score(q):
    if q.get('type')=='object' and isinstance(x,dict):return len(set(x)^set(q.get('keysExactly',[])))
    return 0
   q=min(cand,key=score)
   return shape_err_detail(x,q,path) or ('anyOf-no-match',path)
  return ('type-anyOf',path)
 if t=='null':
  if x is not None:return ('type-null',path)
 elif x is None:return ('nullability-violation',path)
 elif t=='boolean' and not isinstance(x,bool):return ('type-boolean',path)
 elif t=='integer' and not (isinstance(x,int) and not isinstance(x,bool) and -(2**53-1)<=x<=2**53-1):return ('type-integer',path)
 elif t=='string' and not (isinstance(x,str) and valid_scalar(x) and len(x)>=n.get('minLength',1)):return ('type-string',path)
 if t in ('null','boolean','integer','string'):
  if 'enum' in n:
   try:
    if canon(x) not in {canon(v) for v in n['enum']}:return ('enum-violation',path)
   except Exception:return ('enum-violation',path)
  return None
 if t=='array':
  if not isinstance(x,list):return ('type-array',path)
  if len(x)<n['minItems'] or len(x)>n['maxItems']:return ('array-cardinality',path)
  if n.get('uniqueItems') is True:
   try:
    if len({canon(v) for v in x})!=len(x):return ('array-unique',path)
   except Exception:return ('array-item-canonical-invalid',path)
  for v in x:
   e=shape_err_detail(v,n['items'],path+'[*]')
   if e:return e
  return None
 if t=='object':
  if not isinstance(x,dict):return ('type-object',path)
  if sorted(x.keys())!=sorted(n['keysExactly']):return ('object-keys',path)
  for k in n['keysExactly']:
   e=shape_err_detail(x[k],n['properties'][k],path+'.'+k)
   if e:return e
  return None
 return ('schema-type-unknown',path)
def schema_failure_token(e):
 token,path=e
 if token=='nullability-violation':return 'schema-nullability-violation:'+path
 if token=='array-cardinality':return 'schema-cardinality-violation:'+path
 if token=='array-unique':return 'schema-uniqueness-violation:'+path
 if token=='enum-violation':return 'schema-enum-violation:'+path
 if token=='object-keys':return 'schema-keyset-violation:'+path
 if token.startswith('type-'):return 'schema-type-violation:'+path
 return 'schema-closure-violation:'+path

def apply_patches(o,patches):
 def parent(obj,path):
  x=obj
  for p in path[:-1]:x=x[p]
  return x,path[-1]
 def scan_replace(x,old,new):
  if isinstance(x,dict):
   for k,v in list(x.items()):
    if v==old:x[k]=new
    else:scan_replace(v,old,new)
  elif isinstance(x,list):
   for i,v in enumerate(x):
    if v==old:x[i]=new
    else:scan_replace(v,old,new)
 for p in patches:
  op=p['op']
  if op=='replace-value':scan_replace(parent(o,p['path'])[0],p['old'],p['value']);continue
  tgt,last=parent(o,p['path'])
  if op=='set':tgt[last]=p['value']
  elif op=='append':tgt[last].append(p['value'])
  elif op=='insert':tgt[last].insert(p['index'],p['value'])
  elif op=='remove-key':
   if isinstance(tgt[last],dict):tgt[last].pop(p['key'],None)
   else:tgt.pop(p.get('key',last),None)
  elif op=='remove-index':tgt[last].pop(p['index'])
  elif op=='set-in-matching':
   arr=tgt[last]
   for item in arr:
    if isinstance(item,dict) and all(item.get(k)==v for k,v in p['match'].items()):item[p['key']]=p['value']
  elif op=='reorder-keys':
   d=tgt[last];keys=p['keys']
   if set(keys)!=set(d):raise ValueError('mutation-reorder-keyset-invalid')
   if list(d.keys())==keys:raise ValueError('mutation-reorder-noop')
   vals={k:d[k] for k in keys};d.clear()
   for k in keys:d[k]=vals[k]
  elif op=='wrap-in-arrays':
   if not isinstance(p.get('count'),int) or isinstance(p.get('count'),bool) or p['count']<1:raise ValueError('mutation-wrap-count-invalid')
   x=tgt[last]
   for _ in range(p['count']):x=[x]
   tgt[last]=x
  else:raise ValueError('mutation-op-unknown')
 return o

def graph_check(states,pairs,initial,terminal):
 ss=set(states)
 if len(states)!=len(ss):return 'state-duplicate'
 if initial not in ss:return 'state-initial-invalid'
 seen=set()
 for a,b in pairs:
  if a not in ss or b not in ss:return 'state-graph-endpoint-invalid'
  if (a,b) in seen:return 'state-graph-duplicate-transition'
  seen.add((a,b))
 for t in terminal:
  if t not in ss:return 'state-terminal-invalid'
  if any(a==t for a,b in pairs):return 'state-terminal-outgoing'
 adj={s:[] for s in states}
 for a,b in pairs:adj[a].append(b)
 reach=set();stack=[initial]
 while stack:
  x=stack.pop()
  if x in reach:continue
  reach.add(x);stack+=adj.get(x,[])
 if reach!=ss:return 'state-graph-unreachable'
 return None

def schema_token(e):
 # shape_err detail uses object-property/name segments and array-item markers.
 path=[]
 for part in e.split(':'):
  for seg in part.split('/'):
   if seg.startswith('object-property-'):path.append(seg[len('object-property-'):])
   elif seg.startswith('array-item'):path.append('[*]')
 last=e.split(':')[-1]
 jp='$'+(('.'+'.'.join(path)) if path else '')
 if last=='nullability-violation':return 'schema-nullability-violation:'+jp
 if last=='array-cardinality':return 'schema-cardinality-violation:'+jp
 if last=='array-unique':return 'schema-uniqueness-violation:'+jp
 if last=='enum-violation':return 'schema-enum-violation:'+jp
 if last=='object-keys':return 'schema-keyset-violation:'+jp
 if last.startswith('type-'):return 'schema-type-violation:'+jp
 return 'schema-closure-violation:'+jp

def resolve_contract_ref(obj,ref):
 if not ref.startswith('contract.'):return False
 def rec(x,parts):
  if not parts:return True
  p=parts[0];wild=p.endswith('[*]')
  if wild:p=p[:-3]
  if not isinstance(x,dict) or p not in x:return False
  y=x[p]
  if wild:
   if not isinstance(y,list) or not y:return False
   return all(rec(z,parts[1:]) for z in y)
  return rec(y,parts[1:])
 return rec(obj["contract"],ref.split(".")[1:])

def acceptance_error(obj):
 negs={x['id'] for x in obj.get('negativeExpectations',[])}
 goldens={x['id'] for x in obj.get('goldenVectors',[])}
 for a in obj.get('r1HoleAdjudications',[]):
  at=a.get('acceptanceTest',{})
  refs=at.get('exactFieldRefs',[])
  if any(r in ('contract','canonicalization','machineSchema') or not resolve_contract_ref(obj,r) for r in refs):return 'r1-acceptance-ref-invalid'
  for r in at.get('oracleRefs',[]):
   if r.startswith('internal-negative:'):
    if r.split(':',1)[1] not in negs:return 'r1-acceptance-oracle-invalid'
   elif r.startswith('golden-vector:'):
    if r.split(':',1)[1] not in goldens:return 'r1-acceptance-oracle-invalid'
   else:return 'r1-acceptance-oracle-invalid'
  if a.get('status') in ('MEASUREMENT-BOUND','OWNER-BOUND') and not at.get('missingExternalArtifacts'):return 'r1-acceptance-external-boundary-missing'
  if len(refs)<1 or len(at.get('oracleRefs',[]))<1:return 'r1-acceptance-cardinality-invalid'
 return None

def core_errors(row,obj,blobsha):
 if sorted(obj.keys())!=sorted(TOP):return ['schema-closure-violation']
 if obj.get('rowId')!=row or obj.get('schemaVersion')!=SCHEMA_VERSIONS[row]:return ['artifact-identity-mismatch']
 if obj.get('implementationAuthorization') is not False or obj.get('productionGo') is not False or obj.get('ownerRowsNotClosed')!=['EM7P-SUP-05','EM7P-SUP-06','EM7P-SUP-07B']:return ['authorization-boundary-violation']
 if obj.get('closureDisposition')!='PARTIAL-DESIGN-CANDIDATE-CLOSURE-EVIDENCE-INCOMPLETE':return ['closure-vocabulary-overclaim']
 def scan_forbidden(x):
  if isinstance(x,str) and (x.startswith('CLOSED-CONTRACT') or x.startswith('CLOSED-DESIGN') or x=='r1HolesClosed'):return True
  if isinstance(x,dict):return any(k=='r1HolesClosed' or scan_forbidden(v) for k,v in x.items())
  if isinstance(x,list):return any(scan_forbidden(v) for v in x)
  return False
 if scan_forbidden(obj):return ['closure-vocabulary-overclaim']
 if obj.get('machinePayloadDigestSha256')!=digest_payload(obj):return ['machine-payload-digest-mismatch']
 ms=obj.get('machineSchema',{})
 try:schemaLock=digest_machine_schema(ms)
 except Exception:return ['machine-schema-lock-violation']
 if schemaLock!=SCHEMA_LOCKS[row]:return ['machine-schema-lock-violation']
 if ms.get('schemaVersion')!='em7p-sup-machine-schema.v4' or ms.get('root')!=TOP or ms.get('unknownFields')!='fail-closed':return ['machine-schema-invalid']
 for nm in ('contractShape','envelopeShapes'):
  if nm not in ms:return ['machine-schema-invalid']
 if node_spec_errors(ms['contractShape']) or any(node_spec_errors(v) for v in ms.get('envelopeShapes',{}).values()):return ['machine-schema-invalid']
 e0=shape_err_detail(obj['contract'],ms['contractShape'])
 if e0:return [schema_failure_token(e0)]
 for k,n in ms.get('envelopeShapes',{}).items():
  if k not in obj:return ['schema-keyset-violation:$']
  ex=shape_err_detail(obj[k],n,'$.'+k)
  if ex:return [schema_failure_token(ex)]
 da=obj['designAmendment']
 if da.get('baselineRedesignGitBlobSha256')!=BASELINES[row] or da.get('baselineBlobContentDigestRule')!='sha256-over-git-blob-content-bytes':return ['baseline-digest-mismatch']
 ae=acceptance_error(obj)
 if ae:return [ae]
 c=obj['canonicalization']
 need={'profile':'em7plus-canonical-json-r1','specificationArtifactRef':'docs/ops/em7p-sup/em7p-canonical-json-r1-spec-2026-12.md','digestAlgorithm':'em7plus-amendment-payload-digest-v2','digestDomainSeparator':'em7plus/amendment-payload/v2\\0','digestOutput':'lowercase-hex-sha256-64-chars','duplicateKeys':'reject-first-error','numberDomain':'integer-only-json-safe-range','stringEncoding':'utf8-literal-nonascii-minimal-control-escapes','trailingBytes':'none','rootDigestExclusion':'machinePayloadDigestSha256-root-only'}
 for k,v in need.items():
  if c.get(k)!=v:return ['canonicalization-contract-violation']
 for gv in obj['goldenVectors']:
  try:can=canon(gv['value']).encode()
  except Exception:return ['canonical-vector-invalid']
  if can!=gv['canonicalBytes'].encode() or hashlib.sha256(can).hexdigest()!=gv['sha256']:return ['golden-vector-mismatch']
 rs=obj['contract'].get('registryEnrollment')
 if rs and rs.get('registryAmendmentDraft',{}).get('amendmentSchema')!='em7plus-registry-amendment-draft.v1':return ['registry-amendment-invalid']
 if row=='EM7P-SUP-01':
  sm=obj['contract']['stateMachine'];pairs=[(x['from'],x['to']) for x in sm['transitions']]
  e=graph_check(sm['states'],pairs,sm['initialState'],sm['terminalStates'])
  if e:return [e]
  act=[x for x in sm['transitions'] if x['to']=='ACTIVATED-BY-OWNER-CUTOVER']
  if len(act)!=1 or 'owner-operational-cutover-authorized' not in act[0]['guard']:return ['activation-guard-invalid']
  pre=['INPUT-BOUND','DERIVED-TARGET-INIT','SHADOW-BUILDING','SHADOW-COMPLETE','PRESEAL-VALIDATED','SEALED-CANDIDATE']
  if any(not any(a==s and b=='QUARANTINED' for a,b in pairs) for s in pre):return ['state-graph-quarantine-coverage-missing']
  failurepre=['INPUT-BOUND','DERIVED-TARGET-INIT','SHADOW-BUILDING','SHADOW-COMPLETE','PRESEAL-VALIDATED']
  if any(not any(a==s0 and b=='FAILED-CLOSED' for a,b in pairs) for s0 in failurepre):return ['state-graph-failure-coverage-missing']
  guardvals={x['guard'] for x in sm['transitions']}
  allowedguards={'input-binding-sealed','workspace-fence-acquired','shadow-copy-complete','preseal-validation-pass','evidence-manifest-sealed','owner-operational-cutover-authorized plus applicationOpenBarrier exact','validation-or-execution-failure','integrity-or-evidence-doubt','operator-controlled-containment','operator-approved-discard'}
  if guardvals!=allowedguards:return ['state-guard-enum-violation']
  if obj['contract']['topology']['shadowRowsPlacement']!='inside derived target SQLite file only; never in source file':return ['shadow-in-source-forbidden']
  if len(obj['contract']['applicationOpenBarrier'])!=5 or any(not x.get('requiredValue') for x in obj['contract']['applicationOpenBarrier']):return ['partial-target-open-forbidden']
  if 'direct-in-place is equivalent evidence' in obj['contract']['compatibilityCommitments'] or 'direct-in-place is not equivalent evidence' not in obj['contract']['compatibilityCommitments']:return ['direct-in-place-not-equivalent']
 if row=='EM7P-SUP-07A':
  sm=obj['contract']['stageAttemptStateMachine'];pairs=[tuple(x) for x in sm['validTransitionPairs']]
  e=graph_check(sm['states'],pairs,sm['initialState'],sm['terminalStates'])
  if e:return [e]
  if sm['terminalStates']!=['DISCARDED']:return ['state-terminal-semantics-invalid']
  f=obj['contract']['workspaceIdentityContract']['fenceTokenFields']
  if 'environmentBindingHash' not in f or 'schemaBindingHash' not in f:return ['fence-binding-incomplete']
  if obj['contract']['cleanupEvidenceSchema']['lifecycleStateEnum']!=['REQUIRED-INPUT','REBUILD-CONSUMED','VERIFICATION-PRESERVED','CONSUMER-PRESERVED','EXPORT-BOUND','ELIGIBLE-FOR-DROP','DROPPED','QUARANTINED']:return ['enum-violation']
  if obj['contract']['stagingLifecycle']['noAutomaticDrop'] is not True:return ['automatic-staging-drop-forbidden']
  if 'requires new attemptEpoch' not in obj['contract']['workspaceIdentityContract']['resumeRule']:return ['resume-binding-mismatch']
  if obj['contract']['dropTiming']['technicalEligibilityIsNotPermission'] is not True:return ['owner-retention-overclaim']
  if 'never implicitly authorizes' not in obj['contract']['workspaceIdentityContract']['crossStageHandoffRule']:return ['workspace-not-cross-stage-authority']
 if row=='EM7P-SUP-02':
  oc=obj['contract']['orchestratorContract'];cmds={x['name'] for x in oc['commands']}
  if cmds!={'prepare','finalize','status','verify','measure'}:return ['orchestrator-command-invalid']
  exactresults=['success','validation-failed','artifact-binding-failed','workspace-or-resume-invalid','environmental-failure','owner-gate-absent','internal-error']
  exactmap={'0':'success','2':'validation-failed','3':'artifact-binding-failed','4':'workspace-or-resume-invalid','5':'environmental-failure','6':'owner-gate-absent','7':'internal-error'}
  if oc['resultEnum']!=exactresults or oc['exitCodeMap']!=exactmap:return ['orchestrator-result-enum-violation']
  if set(oc['resultEnum'])!=set(oc['exitCodeMap'].values()):return ['orchestrator-result-exit-mismatch']
  if len(oc['resultRequiredFields'])!=len(set(oc['resultRequiredFields'])):return ['orchestrator-field-duplicate']
  mb=obj['contract']['measurementBinding']
  if mb['measurementStatusEnum']!=['MEASURED','BLOCKED','UNSUPPORTED-METHOD-DECLARED']:return ['enum-violation']
  if mb['mixingRule']!='compare-never-aggregate compatibility-five-slice and consolidated-derived-run facts':return ['mixed-cadence-aggregation-forbidden']
  if mb['proxyMayBePromotedToMeasured'] is not False:return ['proxy-not-measured']
  if 1000000 not in [x['scale'] for x in obj['contract']['scaleMeasurementPlan']['reducedOrderMatrix']]:return ['scale-required-class-missing']
  if obj['contract']['evidenceCadenceSchema']['productionSelectionState']!='undecided':return ['owner-cadence-selection-overclaim']
 if row=='EM7P-SUP-03':
  rows=obj['contract']['artifactRows']
  if len(rows)!=16 or len({x['artifactSchema'] for x in rows})!=16:return ['artifact-matrix-invalid']
  for x in rows:
   if x.get('custodyFamily')!='em6-em10':return ['custody-family-invalid']
  if any(x.get('normalizationState')!='deferred-out-of-scope' for x in rows):return ['enum-violation']
  re3=obj['contract']['registryEnrollment'];ad=obj['contract']['archiveDigestEquations']
  if re3['enrollmentState']!='ENROLLMENT-MODEL-EXACT-DRAFT-NOT-ENROLLED':return ['unverified-registry-enrollment-claim']
  if 'never absent/null' not in ad['emptyArchiveDigest']:return ['empty-digest-not-absent']
  inv=next((x for x in obj['contract']['boundaryInvariantMatrix'] if x['id']=='INV-REFERENCE-COPY'),None)
  if inv is None or 'economicEffect=0' not in inv['equation'] or 'ledgerAuthority=false' not in inv['equation']:return ['reference-copy-economic-effect']
  if 'never substitutes' not in ad['compressedVsLogicalRule']:return ['compressed-logical-digest-confusion']
 if row=='EM7P-SUP-04':
  stages={'EM6','EM7','EM8','EM9-DDL','EM9-ACTIVATE','EM10-DDL','EM10-RETIRE'}
  if any(x.get('stage') not in stages for x in obj['contract']['schemaVersionMap']):return ['schema-stage-reference-invalid']
  sia=obj['contract']['schemaInventoryArtifact']
  if sia['objectKindEnum']!=['table','index','trigger','view']:return ['enum-violation']
  if 'never a substitute' not in sia['completenessRule']:return ['unregistered-schema-object']
  if 'forbidden' not in obj['contract']['publicationPlan']['publicationTransactionBudgetRule']:return ['linear-index-build-in-publication']
  if 'contract violation' not in obj['contract']['exactStockDecision']['exactConsumerRule']:return ['compatibility-real-not-exact-authority']
  if 'fail-closed' not in obj['contract']['runtimeWriterInventory']['classificationRule']:return ['unknown-writer-fail-closed']
 try:contractLock=digest_contract(obj['contract'])
 except Exception:return ['contract-lock-violation']
 if contractLock!=CONTRACT_LOCKS[row]:return ['contract-lock-violation']
 if digest_payload(obj)!=PAYLOAD_LOCKS[row]:return ['payload-lock-violation']
 return []

def mutate_validate(row,base,patch):
 o=json.loads(json.dumps(base));apply_patches(o,patch)
 # external adversarial fixtures emulate resealing with the lane digest function unless explicitly disabled
 return core_errors(row,o,hashlib.sha256(b'').hexdigest())

def mutated_parse(base,patch):
 o=json.loads(json.dumps(base))
 try:apply_patches(o,patch)
 except ValueError:return None,'fixture-mutation-invalid'
 raw=json.dumps(o,ensure_ascii=False,separators=(',',':')).encode('utf8')
 try:return strict_json_bytes(raw),None
 except ValueError as e:return None,str(e)
def execute_fixture(row,base,fx):
 o,parseFailure=mutated_parse(base,fx['mutationPatch'])
 if parseFailure:return [parseFailure]
 if fx.get('recomputeDigestAfterMutation',True):o['machinePayloadDigestSha256']=digest_payload(o)
 return core_errors(row,o,'fixture')

def main():
 vectorResults=[];specFail=[]
 try:
  specblob=(ROOT/SPEC_PATH).read_bytes();spec=strict_json_bytes(extract_fence(specblob,'json-canonicalization-vectors'))
  for v in spec['positiveVectors']:
   try:
    parsed=strict_json_bytes(v['inputBytes'].encode())
    ok=('object' not in v or parsed==v['object']) and canon(parsed).encode()==v['canonicalBytes'].encode() and digest_or_reason(parsed)==v['payloadDigestSha256']
   except Exception:ok=False
   vectorResults.append({'id':v['id'],'expected':'accept','pass':ok})
  for v in spec['negativeVectors']:
   try:
    parsed=strict_json_bytes(v['inputBytes'].encode())
    try:digest_or_reason(parsed);reason=None
    except ValueError as de:reason=str(de)
   except ValueError as pe:reason=str(pe)
   vectorResults.append({'id':v['id'],'expected':'reject','pass':reason==v['rejectReason'],'observedReason':reason})
  for v in spec['blobDigestVectors']:
   vectorResults.append({'id':v['id'],'expected':'accept','pass':hashlib.sha256(v['contentBytes'].encode()).hexdigest()==v['sha256']})
  for v in spec.get('negativeBlobDigestVectors',[]):
   vectorResults.append({'id':v['id'],'expected':'reject','pass':hashlib.sha256(v['contentBytes'].encode()).hexdigest()!=v['incorrectSha256']})
 except Exception as e:specFail.append('canonical-spec-invalid')
 fixtures=[];fixtureLoadFailures=[]
 try:fixtures=strict_json_bytes((ROOT/FIXTURE_PATH).read_bytes())['fixtures']
 except Exception:fixtureLoadFailures.append('fixture-catalog-invalid')
 artifactResults=[];internal=[];external=[]
 bases={}
 for row,path in ARTIFACTS.items():
  failures=[];obj=None;blob=b''
  try:
   blob=(ROOT/path).read_bytes();obj=strict_json_bytes(extract_fence(blob,'json-contract'))
   failures=core_errors(row,obj,hashlib.sha256(blob).hexdigest())
  except ValueError as e:
   msg=str(e)
   failures=['machine-extraction-invalid' if 'fence' in msg else msg]
  except Exception:failures=['artifact-read-failed']
  bases[row]=obj
  artifactResults.append({'artifactId':row,'blobSha256':hashlib.sha256(blob).hexdigest() if blob else None,'failures':failures,'path':path,'pass':not failures})
  if obj:
   for neg in obj.get('negativeExpectations',[]):
    mo,parseFailure=mutated_parse(obj,neg['mutationPatch'])
    if parseFailure:obs=[parseFailure]
    else:
     if neg.get('recomputeDigestAfterMutation',True):mo['machinePayloadDigestSha256']=digest_payload(mo)
     obs=core_errors(row,mo,'negative')
    ok=obs==[neg['expectedFailure']]
    internal.append({'artifactId':row,'id':neg['id'],'expectedFailure':neg['expectedFailure'],'observedFailures':obs,'pass':ok})
 for fx in fixtures:
  row=fx['artifactId'];obs=['fixture-base-unavailable'] if not bases.get(row) else execute_fixture(row,bases[row],fx)
  expectedOutcome=fx.get('expectedOutcome','fail-closed')
  ok=obs==[] if expectedOutcome=='pass' else obs==[fx['expectedFailure']]
  entry={'artifactId':row,'id':fx['id'],'observedFailures':obs,'pass':ok}
  if expectedOutcome=='pass':entry['expectedOutcome']='pass'
  else:entry['expectedFailure']=fx['expectedFailure']
  external.append(entry)
 rb=(ROOT/REDESIGN).read_bytes();rtfull=rb.decode('utf8');rt=rtfull.split('## 16. Unified strict validator sweep',1)[0]
 sweep={
  'activeLegacyLowercaseStateCount':sum(len(re.findall(r'\b(?:input-bound|derived-target-init|shadow-building|shadow-complete|preseal-validated|sealed-candidate|activated)\b',line)) for line in rt.splitlines() if 'WITHDRAWN' not in line),
  'activationTransactionCount':len(re.findall(r'\b[Aa]ctivation transaction\b',rt)),
  'directInPlaceEquivalenceCount':len(re.findall(r'direct-in-place is equivalent evidence',rt)),
  'closedContractTokenCount':len(re.findall(r'CLOSED-CONTRACT',rt)),
  'r1HolesClosedCount':rt.count('r1HolesClosed'),
  'requiredDisjointTermsPresent':all(x in rt for x in ['migration-final-commit-transaction','em9-control-activation-transaction','owner-operational-cutover']),
  'ownerChoiceArchitectureCount':len(re.findall(r'owner choice[^\n]{0,160}(?:blue-green|direct-in-place|architecture)',rt,re.I))}
 sweepPass=sweep['activeLegacyLowercaseStateCount']==0 and sweep['activationTransactionCount']==0 and sweep['directInPlaceEquivalenceCount']==0 and sweep['closedContractTokenCount']==0 and sweep['r1HolesClosedCount']==0 and sweep['requiredDisjointTermsPresent'] and sweep['ownerChoiceArchitectureCount']==0
 positivePass=sum(1 for x in artifactResults if x['pass']);internalPass=sum(1 for x in internal if x['pass']);externalPass=sum(1 for x in external if x['pass']);vectorPass=sum(1 for x in vectorResults if x['pass'])
 subjectRows=sorted(({'artifactRef':x['path'],'artifactDigestSha256':x['blobSha256'],'schemaVersion':SCHEMA_VERSIONS[x['artifactId']]} for x in artifactResults),key=lambda x:x['artifactRef'])
 subjectDigest=hashlib.sha256(b'em7plus/validation-subject/v2\0'+canon(subjectRows).encode()).hexdigest()
 result={
  'schema':'em7plus-validation-transcript.v6',
  'validatorVersion':'em7p-sup-strict-validator.v6',
  'canonicalizationVectorResults':{'entries':vectorResults,'passed':vectorPass,'total':len(vectorResults),'specFailures':specFail},
  'artifactResults':artifactResults,
  'internalNegativeResults':{'entries':internal,'passed':internalPass,'total':len(internal)},
  'externalFixtureResults':{'entries':external,'passed':externalPass,'total':len(external),'fixtureLoadFailures':fixtureLoadFailures},
  'artifactRefs':[{'artifactRef':x['path'],'artifactDigestSha256':x['blobSha256'],'schemaVersion':SCHEMA_VERSIONS[x['artifactId']]} for x in artifactResults],
 'decisionBinding':{'schemaVersion':'xg-decision-binding-v1','registrySnapshotRef':None,'registrySnapshotDigestSha256':None,'bindings':[]},
 'independentTechnicalVerdict':'absent-not-claimed','subjectDigestSha256':subjectDigest,
 'validatorSha256':hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
 'redesignSweep':dict(sweep,passes=sweepPass),
  'summary':{'artifactsPassed':positivePass,'artifactsTotal':len(ARTIFACTS),'internalNegativesPassed':internalPass,'internalNegativesTotal':len(internal),'externalFixturesPassed':externalPass,'externalFixturesTotal':len(external),'canonicalVectorsPassed':vectorPass,'canonicalVectorsTotal':len(vectorResults),'machineClosureStatus':'MACHINE-VALIDATED-INTERNAL-ONLY' if positivePass==len(ARTIFACTS) and internalPass==len(internal) and externalPass==len(external) and vectorPass==len(vectorResults) and sweepPass and not specFail and not fixtureLoadFailures else 'MACHINE-VALIDATION-FAILED','implementationAuthorization':False,'productionGo':False,'ownerRowsUnresolved':['EM7P-SUP-05','EM7P-SUP-06','EM7P-SUP-07B']}}
 out=json.dumps(result,ensure_ascii=False,sort_keys=True,separators=(',',':'))
 sys.stdout.buffer.write(out.encode('utf8')+b'\n')
 sys.exit(0 if result['summary']['machineClosureStatus']=='MACHINE-VALIDATED-INTERNAL-ONLY' else 1)
if __name__=='__main__':main()
