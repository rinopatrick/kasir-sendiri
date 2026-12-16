import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runProtectedRestoreDrill } from '../../src/backup/restore-drill.ts';
import { setupProtectedFixture } from './fixture.mjs';

const root = process.env.NEGATIVE_INTERRUPT_ROOT;
if (!root) throw new Error('NEGATIVE_INTERRUPT_ROOT is required');
const paddingBytes = Number(process.env.NEGATIVE_PADDING_BYTES ?? 64 * 1024 * 1024);
const fixture = setupProtectedFixture(root, { paddingBytes });
writeFileSync(join(root, 'ready.json'), JSON.stringify({
  backupId: fixture.backup.id,
  plaintextBytes: fixture.protection.plaintext_bytes,
  plaintextSha256: fixture.protection.plaintext_sha256,
  scratchRoot: join(root, 'scratch'),
  sourceDbPath: fixture.sourceDbPath,
}));
const drill = runProtectedRestoreDrill(fixture.db, fixture.owner, fixture.backup.id, {
  scratchRoot: join(root, 'scratch'),
  appVersion: '0.1.0-negative-audit',
  catalogPath: fixture.catalogPath,
  signer: fixture.signer,
  ownerRecoveryPrivateKeyPem: fixture.keys.recovery.privateKey,
  runNegativeTamperCase: false,
});
writeFileSync(join(root, 'completed.json'), JSON.stringify({ status: drill.status, failureReason: drill.failureReason }));
