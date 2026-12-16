import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
const root='C:/Users/patri/AppData/Local/Temp/vacuum-path-probe';
rmSync(root,{recursive:true,force:true}); mkdirSync(root,{recursive:true});
const db=new DatabaseSync(join(root,'source.sqlite')); db.exec('create table t(x)'); db.exec('pragma journal_mode=wal');
for (const n of [180,200,220,240,250,252,260,270]) {
  const dir=join(root,'d'+String(n).padStart(3,'0'),'x'.repeat(Math.max(0,n-90))); mkdirSync(dir,{recursive:true});
  const p=join(dir,'snapshot.sqlite');
  try { writeFileSync(p,new Uint8Array(),{flag:'wx'}); db.exec(`VACUUM INTO '${p.replaceAll("'","''")}'`); console.log(n,'actual',p.length,'pass'); }
  catch(e) { console.log(n,'actual',p.length,'fail',e.message); }
}
db.close();
