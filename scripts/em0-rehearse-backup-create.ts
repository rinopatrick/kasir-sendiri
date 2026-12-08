import { DatabaseSync } from 'node:sqlite';
import { createLocalBackup } from '../src/backup/service.ts';
import { applicationVersion } from '../src/lib/app-meta.ts';
import { em0OperationalStatus, em0OwnerActor, parseEm0Args, writeEm0Report } from './em0-rehearsal-lib.ts';

const options = parseEm0Args(process.argv.slice(2), ['db','backup-root','report']);
const db = new DatabaseSync(options.db);
try {
  const backup = createLocalBackup(db, em0OwnerActor(db), { backupRoot: options['backup-root'], kind:'drill', appVersion: applicationVersion() });
  writeEm0Report(options.report, { backup, operationalStatus: em0OperationalStatus() });
} finally { db.close(); }
