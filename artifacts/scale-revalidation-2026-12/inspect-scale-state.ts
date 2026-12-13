import { DatabaseSync } from 'node:sqlite';
const db=new DatabaseSync(process.argv[2]!);
for(const table of ['movements','items']){console.log(table,db.prepare(`PRAGMA table_info(${table})`).all().map(r=>`${r.name}:${r.type}`).join(','))}
console.log('movement indexes',db.prepare(`select name,sql from sqlite_master where type='index' and tbl_name='movements'`).all().map(r=>`${r.name}: ${r.sql}`).join('\n'));
db.close();
