import { DatabaseSync } from 'node:sqlite';
import { runRestoreFileDrill } from '../src/backup/service.ts';
import { applicationVersion } from '../src/lib/app-meta.ts';
import { em0OperationalStatus, em0OwnerActor, parseEm0Args, writeEm0Report } from './em0-rehearsal-lib.ts';

const options = parseEm0Args(process.argv.slice(2), ['db','backup-id','scratch-root','report']);
const db = new DatabaseSync(options.db);
try {
  const verification = runRestoreFileDrill(db, em0OwnerActor(db), options['backup-id'], { scratchRoot: options['scratch-root'], appVersion: applicationVersion() });
  writeEm0Report(options.report, { verification, operationalStatus: em0OperationalStatus() });
  if (verification.result !== 'pass') process.exitCode = 1;
} finally { db.close(); }
