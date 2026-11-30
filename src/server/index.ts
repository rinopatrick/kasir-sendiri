import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../db/schema.ts';
import { ensureDevSeed } from './seed.ts';
import { createServer } from './http.ts';

const db = new DatabaseSync(process.env.KASIR_DB ?? 'artifacts/kasir-sendiri.db');
applyMigrations(db);
ensureDevSeed(db);
const port = Number(process.env.PORT ?? 4174);
createServer(db).listen(port, () => console.log(`KasirSendiri API listening on http://127.0.0.1:${port}`));
