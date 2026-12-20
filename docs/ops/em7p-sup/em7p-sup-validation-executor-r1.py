#!/usr/bin/env python3
# EM7P-SUP validation executor. stdlib only; executes validator bytes and checks transcript byte equality.
import hashlib,json,subprocess,sys,tempfile
from pathlib import Path

ROOT=Path.cwd()
VALIDATOR='docs/ops/em7p-sup/em7p-sup-strict-validator-r1.py'
SPEC='docs/ops/em7p-sup/em7p-canonical-json-r1-spec-2026-12.md'
FIXTURES='docs/ops/em7p-sup/em7p-sup-adversarial-fixtures-r1-2026-12.json'
REDESIGN='docs/ops/em7plus-scale-redesign-2026-12.md'
ARTIFACTS=[
 'docs/ops/em7p-sup/em7p-sup-01-shadow-target-architecture-r1-2026-12.md',
 'docs/ops/em7p-sup/em7p-sup-02-evidence-cadence-contract-r1-2026-12.md',
 'docs/ops/em7p-sup/em7p-sup-03-artifact-format-registry-r1-2026-12.md',
 'docs/ops/em7p-sup/em7p-sup-04-schema-publication-strategy-r1-2026-12.md',
 'docs/ops/em7p-sup/em7p-sup-07a-em6-staging-lineage-lifecycle-r1-2026-12.md']
INPUTS=[VALIDATOR,SPEC,FIXTURES,REDESIGN]+ARTIFACTS
FENCE=chr(96)*3

def transcript_bytes(redesign):
 lines=redesign.splitlines(keepends=True)
 op=(FENCE+'json-em7p-sup-validation-transcript\n').encode();cl=(FENCE+'\n').encode()
 idx=[i for i,x in enumerate(lines) if x==op]
 if len(idx)!=1:raise ValueError('transcript-fence-count')
 st=idx[0]+1;en=None
 for i in range(st,len(lines)):
  if lines[i]==cl:en=i;break
 if en is None:raise ValueError('transcript-fence-unclosed')
 out=b''.join(lines[st:en])
 if not out.endswith(b'\n') or out.endswith(b'\n\n'):raise ValueError('transcript-terminal-lf-invalid')
 return out

def run_in_cwd(cwd):
 return subprocess.run([sys.executable,VALIDATOR],cwd=cwd,stdout=subprocess.PIPE,stderr=subprocess.PIPE)

def verdict(mode,commit,proc,redesign,validator):
 tb=transcript_bytes(redesign)
 eq=proc.stdout==tb
 return {'byteExactTranscript':eq,'commit':commit,'evaluatedBytesSource':'git-blob' if mode=='committed' else 'working-tree','exitCode':proc.returncode,'mode':mode,'pass':proc.returncode==0 and not proc.stderr and eq,'stderrBytes':len(proc.stderr),'stderrSha256':hashlib.sha256(proc.stderr).hexdigest(),'stdoutBytes':len(proc.stdout),'stdoutSha256':hashlib.sha256(proc.stdout).hexdigest(),'transcriptBytes':len(tb),'transcriptSha256':hashlib.sha256(tb).hexdigest(),'validatorBytes':len(validator),'validatorSha256':hashlib.sha256(validator).hexdigest()}

def working():
 rb=(ROOT/REDESIGN).read_bytes();vb=(ROOT/VALIDATOR).read_bytes();p=run_in_cwd(ROOT)
 return verdict('working',None,p,rb,vb)

def committed(commit):
 def show(path):
  p=subprocess.run(['git','show',commit+':'+path],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
  if p.returncode:raise RuntimeError('git-show-failed:'+path+':'+p.stderr.decode('utf8','replace'))
  return p.stdout
 blobs={p:show(p) for p in INPUTS}
 with tempfile.TemporaryDirectory(prefix='em7p-committed-') as td:
  base=Path(td)
  for path,data in blobs.items():
   q=base/path;q.parent.mkdir(parents=True,exist_ok=True);q.write_bytes(data)
  p=run_in_cwd(base)
  return verdict('committed',commit,p,blobs[REDESIGN],blobs[VALIDATOR])

def negative():
 rb=(ROOT/REDESIGN).read_bytes();tb=transcript_bytes(rb);base=run_in_cwd(ROOT)
 cases=[
  {'expected':'reject','id':'NEGREP-EXTRA-TERMINAL-LF','pass':base.stdout!=tb+b'\n'},
  {'expected':'reject','id':'NEGREP-MISSING-TERMINAL-LF','pass':base.stdout!=tb[:-1]}]
 with tempfile.TemporaryDirectory(prefix='em7p-negative-') as td:
  root=Path(td)
  for path in INPUTS:
   q=root/path;q.parent.mkdir(parents=True,exist_ok=True);q.write_bytes((ROOT/path).read_bytes())
  mutated=(ROOT/VALIDATOR).read_bytes()+b'\n'
  (root/VALIDATOR).write_bytes(mutated)
  mp=run_in_cwd(root)
  cases.append({'expected':'reject','id':'NEGREP-VALIDATOR-BYTE-MUTATION','mutatedValidatorSha256':hashlib.sha256(mutated).hexdigest(),'pass':mp.returncode==0 and not mp.stderr and mp.stdout!=tb})
 return {'baselineExitCode':base.returncode,'baselineStderrBytes':len(base.stderr),'cases':cases,'mode':'negative-reproduction','pass':base.returncode==0 and not base.stderr and all(x['pass'] for x in cases)}

def main():
 mode=sys.argv[1] if len(sys.argv)>1 else 'working'
 commit=sys.argv[2] if len(sys.argv)>2 else 'HEAD'
 try:r=working() if mode=='working' else committed(commit) if mode=='committed' else negative() if mode=='negative' else {'pass':False,'error':'mode-unknown'}
 except Exception as e:
  print(json.dumps({'error':str(e),'mode':mode,'pass':False},sort_keys=True,separators=(',',':')))
  return 2
 print(json.dumps(r,sort_keys=True,separators=(',',':')))
 return 0 if r['pass'] else 1
if __name__=='__main__':sys.exit(main())
