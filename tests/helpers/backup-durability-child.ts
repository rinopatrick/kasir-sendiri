import { DatabaseSync } from 'node:sqlite';
import { openDurableKasirDatabase } from '../../src/db/durability.ts';

const [mode, dbPath, detail] = process.argv.slice(2);

if (mode === undefined || dbPath === undefined) {
  console.error('usage: backup-durability-child <mode> <dbPath> [detail]');
  process.exit(2);
}

function fail(error: unknown): never {
  console.error(error instanceof Error ? `${error.name}: ${error.message}` : String(error));
  process.exit(1);
}

try {
  if (mode === 'hold') {
    const opened = openDurableKasirDatabase(dbPath, detail === undefined ? {} : { lockTimeoutMs: Number(detail) });
    console.log('ready');
    process.stdin.resume();
    process.stdin.on('end', () => {
      opened.close();
      process.exit(0);
    });
    setTimeout(() => {
      opened.close();
      process.exit(0);
    }, 30_000);
  } else if (mode === 'write-commit') {
    const opened = openDurableKasirDatabase(dbPath);
    try {
      opened.db.exec('CREATE TABLE IF NOT EXISTS durable_probe(id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
      opened.db.exec('BEGIN IMMEDIATE');
      try {
        const result = opened.db.prepare("INSERT INTO durable_probe(value) VALUES ('committed')").run();
        opened.db.exec('COMMIT');
        console.log(JSON.stringify({ rowId: Number(result.lastInsertRowid) }));
      } catch (error) {
        opened.db.exec('ROLLBACK');
        throw error;
      }
    } finally {
      opened.close();
    }
  } else if (mode === 'write-crash') {
    const opened = openDurableKasirDatabase(dbPath);
    opened.db.exec('CREATE TABLE IF NOT EXISTS durable_probe(id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
    opened.db.exec('BEGIN IMMEDIATE');
    opened.db.prepare("INSERT INTO durable_probe(value) VALUES ('uncommitted')").run();
    process.stdout.write('ready-to-crash\n');
    setInterval(() => undefined, 1_000);
  } else if (mode === 'hold-write-then-commit') {
    const delayMs = Number(detail ?? '150');
    const db = new DatabaseSync(dbPath);
    db.exec('PRAGMA busy_timeout = 50');
    db.exec('CREATE TABLE IF NOT EXISTS retry_probe(id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
    db.exec('BEGIN IMMEDIATE');
    process.stdout.write('write-lock-held\n');
    setTimeout(() => {
      try {
        db.prepare("INSERT INTO retry_probe(value) VALUES ('child')").run();
        db.exec('COMMIT');
        db.close();
        process.exit(0);
      } catch (error) {
        fail(error);
      }
    }, delayMs);
  } else {
    console.error(`unknown durability child mode: ${mode}`);
    process.exit(2);
  }
} catch (error) {
  fail(error);
}
