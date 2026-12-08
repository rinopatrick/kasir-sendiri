import { openDurableKasirDatabase } from '../../src/db/durability.ts';

const [mode, dbPath] = process.argv.slice(2);
if (mode === undefined || dbPath === undefined) {
  console.error('usage: backup-durability-child <mode> <dbPath>');
  process.exit(2);
}

if (mode === 'hold') {
  openDurableKasirDatabase(dbPath);
  console.log('ready');
  setInterval(() => {}, 1000);
} else if (mode === 'write-commit') {
  const opened = openDurableKasirDatabase(dbPath);
  opened.db.exec('CREATE TABLE IF NOT EXISTS durability_probe(id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
  opened.db.prepare('INSERT INTO durability_probe(value) VALUES (?)').run('committed');
  const row = opened.db.prepare('SELECT id FROM durability_probe ORDER BY id DESC LIMIT 1').get() as { id: number };
  console.log(String(row.id));
  opened.close();
} else if (mode === 'write-crash') {
  const opened = openDurableKasirDatabase(dbPath);
  opened.db.exec('CREATE TABLE IF NOT EXISTS durability_probe(id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
  opened.db.exec('BEGIN IMMEDIATE');
  opened.db.prepare('INSERT INTO durability_probe(value) VALUES (?)').run('uncommitted');
  console.log('ready-to-crash');
  setInterval(() => {}, 1000);
} else {
  console.error(`unknown mode: ${mode}`);
  process.exit(2);
}
