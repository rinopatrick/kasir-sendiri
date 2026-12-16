import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
const root='C:/Temp/vac-thr'; rmSync(root,{recursive:true,force:true}); mkdirSync(root,{recursive:true});
const db=new DatabaseSync(join(root,'s.sqlite')); db.exec('create table t(x)'); db.exec('pragma journal_mode=wal');
for (const target of [245,248,249,250,251,252,253,255]) {
  const file='snapshot.sqlite'; const dir=join(root,'d'+target,'x'.repeat(Math.max(0,target-root.length-8-file.length-2))); mkdirSync(dir,{recursive:true});
  const p=join(dir,file);
  try { writeFileSync(p,new Uint8Array(),{flag:'wx'}); db.exec(`VACUUM INTO '${p}'`); console.log('target',target,'actual',p.length,'pass'); }
  catch(e) { console.log('target',target,'actual',p.length,'fail',e.message); }
}
db.close();
