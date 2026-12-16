import { readdirSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runProtectedRestoreDrill } from '../../src/backup/restore-drill.ts';
import { setupProtectedFixture } from './fixture.mjs';

const root = process.env.NEGATIVE_ENOSPC_ROOT;
if (!root) throw new Error('NEGATIVE_ENOSPC_ROOT is required');
const fixture = setupProtectedFixture(root);
const drill = runProtectedRestoreDrill(fixture.db, fixture.owner, fixture.backup.id, {
  scratchRoot: join(root, 'scratch'),
  appVersion: '0.1.0-negative-audit',
  catalogPath: fixture.catalogPath,
  signer: fixture.signer,
  ownerRecoveryPrivateKeyPem: fixture.keys.recovery.privateKey,
  runNegativeTamperCase: false,
});
const drillRows = fixture.db.prepare('SELECT status,error,evidence_json FROM backup_restore_drill_runs WHERE backup_id=?').all(fixture.backup.id);
const scratchRoot = join(root, 'scratch');
writeFileSync(join(root, 'enospc-result.json'), JSON.stringify({
  status: drill.status,
  failureReason: drill.failureReason,
  encryptionProved: drill.encryptionProved,
  scratchRestoreResult: drill.scratchRestoreResult,
  productionActivationAttempted: drill.productionActivationAttempted,
  productionDataTouched: drill.productionDataTouched,
  drillRows: drillRows.map((row) => ({ status: row.status, error: row.error, evidence: JSON.parse(row.evidence_json) })),
  scratchRootExists: existsSync(scratchRoot),
  scratchEntries: existsSync(scratchRoot) ? readdirSync(scratchRoot) : [],
}));
