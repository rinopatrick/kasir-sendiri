import { DatabaseSync } from 'node:sqlite';
import { writeExactMoneySemanticSnapshot } from './exact-money-semantic-snapshot-lib.ts';
import { parseEm0Args } from './em0-rehearsal-lib.ts';

const options = parseEm0Args(process.argv.slice(2), ['db','report']);
const db = new DatabaseSync(options.db);
try {
  writeExactMoneySemanticSnapshot(db, options.report);
} finally { db.close(); }
