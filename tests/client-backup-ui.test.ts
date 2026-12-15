import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { visibleModuleHrefs } from '../src/client/auth.ts';


function meWithPermissions(permissions: string[]): import('../src/client/types.ts').AuthMe {
  return {
    userId: 'u-owner', username: 'owner', displayName: 'Owner', mustChangePassword: false,
    roles: ['owner'], permissions, deviceId: 'd', deviceType: 'backoffice', locationId: null,
    locationScopeMode: 'all', locationScopeIds: [], isRemote: false, csrfToken: 'csrf',
  };
}

function source(path: string): string {
  return readFileSync(new URL(`../src/client/${path}`, import.meta.url), 'utf8');
}

test('backup manual readiness blocks the action until signing-key dependency state is known and explains fail-closed posture', async () => {
  const { backupManualBlockerMessage, backupManualReadiness } = await import('../src/client/screens/admin/backup-model.ts');
  assert.equal(backupManualReadiness(undefined), 'pending');
  assert.equal(backupManualReadiness({}), 'pending');
  assert.equal(backupManualReadiness({ manualBackupBlocker: null }), 'ready');
  assert.equal(backupManualReadiness({ manualBackupBlocker: 'backup_signing_key_unavailable' }), 'blocked');

  const message = backupManualBlockerMessage('backup_signing_key_unavailable');
  assert.match(message ?? '', /kunci penandatanganan backup produksi belum dikonfigurasi/i);
  assert.match(message ?? '', /fail-closed/);
  assert.match(message ?? '', /provisioning key custody/i);
  assert.doesNotMatch(message ?? '', /input belum valid/i);
  assert.equal(backupManualBlockerMessage(null), null);
});

test('protected v2 backups explain that plaintext local copies are retired', async () => {
  const { backupPlaintextCopyBlockerMessage } = await import('../src/client/screens/admin/backup-model.ts');
  assert.equal(backupPlaintextCopyBlockerMessage(1), null);
  assert.equal(backupPlaintextCopyBlockerMessage(null), null);
  const message = backupPlaintextCopyBlockerMessage(2);
  assert.match(message ?? '', /plaintext/i);
  assert.match(message ?? '', /protected v2/i);
  assert.match(message ?? '', /terenkripsi/i);
  assert.match(message ?? '', /bertanda tangan/i);
  assert.match(message ?? '', /belum diaktifkan/i);
});

test('backup client API uses exact local-only operator routes and CSRF for mutations', async () => {
  const { createBackup, listBackups, runBackupDrill, verifyBackupSnapshot } = await import('../src/client/backup-api.ts');
  const calls: Array<{ path: string; init?: RequestInit }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (path: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ path: String(path), init });
    return { ok: true, status: 200, json: async () => ({ backups: [], backup: null, verification: null }) } as Response;
  }) as typeof fetch;
  try {
    await listBackups();
    await createBackup('csrf-token');
    await verifyBackupSnapshot('backup-1', 'csrf-token');
    await runBackupDrill('backup-1', 'csrf-token');
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.deepEqual(calls.map((call) => [call.init?.method ?? 'GET', call.path]), [
    ['GET', '/api/backups'],
    ['POST', '/api/backups'],
    ['POST', '/api/backups/backup-1/verify'],
    ['POST', '/api/backups/backup-1/drill'],
  ]);
  for (const mutation of calls.slice(1)) {
    assert.equal((mutation.init?.headers as Record<string, string>)['x-csrf-token'], 'csrf-token');
    assert.equal(mutation.init?.body, '{}');
  }
});

test('drill outcome honors the backend status contract and surfaces the exact failure reason', async () => {
  const { backupVerificationOutcomeMessage, backupVerificationOutcomeTone } = await import('../src/client/screens/admin/backup-model.ts');
  const passingDrill = { backupId: 'backup-1', drillRunId: 'drill-1', status: 'pass' as const, failureReason: null };
  assert.equal(
    backupVerificationOutcomeMessage(passingDrill),
    'Uji restore file non-produksi lulus. Tidak ada data produksi yang diganti.',
  );
  assert.equal(backupVerificationOutcomeTone(passingDrill), 'success');

  const reason = 'encrypted payload hash, byte size, or protection metadata mismatch';
  const failingDrill = { backupId: 'backup-1', drillRunId: 'drill-2', status: 'fail' as const, failureReason: reason };
  assert.equal(
    backupVerificationOutcomeMessage(failingDrill),
    `Uji restore file non-produksi gagal. Alasan: ${reason}. Tidak ada data produksi yang diganti.`,
  );
  assert.equal(backupVerificationOutcomeTone(failingDrill), 'error');
});

test('backup copy destination validation accepts only non-empty explicit local absolute paths', async () => {
  const { backupCopyDestinationError } = await import('../src/client/screens/admin/backup-model.ts');
  assert.equal(backupCopyDestinationError(''), 'Folder tujuan salinan wajib diisi.');
  assert.equal(backupCopyDestinationError('   '), 'Folder tujuan salinan wajib diisi.');
  assert.equal(backupCopyDestinationError('relative/folder'), 'Folder tujuan harus path absolut lokal.');
  assert.equal(backupCopyDestinationError('//server/share'), 'Path jaringan tidak didukung; backup tetap lokal.');
  assert.equal(backupCopyDestinationError('\\server\share'), 'Path jaringan tidak didukung; backup tetap lokal.');
  assert.equal(backupCopyDestinationError('/tmp/backup-copy'), null);
  assert.equal(backupCopyDestinationError('C:\\backup-copy'), null);
});

test('backup module is permission gated and exposes no production restore navigation', () => {
  assert.ok(visibleModuleHrefs(meWithPermissions(['backup.read'])).includes('#/admin/backup'));
  assert.ok(!visibleModuleHrefs(meWithPermissions([])).includes('#/admin/backup'));
  const authSource = source('auth.ts');
  assert.match(authSource, /#\/admin\/backup/);
  assert.doesNotMatch(authSource, /restore produksi|production restore/i);
  const appSource = source('App.tsx');
  assert.match(appSource, /BackupScreen/);
  assert.match(appSource, /activeRoute === '#\/admin\/backup'/);
});

test('backup screen declares fail-closed warning states actions and accessible result feedback', () => {
  const screen = source('screens/admin/BackupScreen.tsx');
  assert.match(screen, /Restore produksi belum aktif/);
  assert.match(screen, /Memuat inventaris backup/);
  assert.match(screen, /Belum ada backup manual/);
  assert.match(screen, /role="alert"/);
  assert.match(screen, /role="status"/);
  for (const label of ['Buat backup manual', 'Verifikasi snapshot', 'Buat salinan lokal', 'Verifikasi salinan', 'Uji restore file non-produksi']) {
    assert.ok(screen.includes(label), label);
  }
  assert.doesNotMatch(screen, /productionRestoreActive:\s*true|restore produksi sekarang|Aktifkan restore/i);
});

test('backup screen disables manual creation until readiness is known and explains signing-key blockage upfront', () => {
  const screen = source('screens/admin/BackupScreen.tsx');
  assert.match(screen, /backupManualReadiness/);
  assert.match(screen, /backupManualBlockerMessage/);
  assert.match(screen, /manualBackupReadiness !== 'ready'/);
  assert.match(screen, /aria-describedby/);
  assert.match(screen, /id="backup-manual-blocker"/);
});

test('backup screen disables plaintext copy controls for protected v2 backups with an upfront explanation', () => {
  const screen = source('screens/admin/BackupScreen.tsx');
  assert.match(screen, /manifestFormatVersion/);
  assert.match(screen, /backupPlaintextCopyBlockerMessage/);
  assert.match(screen, /plaintextCopyBlocker !== null/);
  assert.match(screen, /backup-copy-blocker-/);
  assert.match(screen, /paket protected v2 yang terenkripsi dan bertanda tangan/);
  assert.doesNotMatch(screen, /Semua byte tetap plaintext SQLite/);
});

test('backup stylesheet follows dense admin system and responsive wrapping without decorative slop', () => {
  const css = readFileSync(new URL('../src/client/styles.css', import.meta.url), 'utf8');
  for (const selector of ['.backup-warning', '.backup-actions', '.backup-copy-list', '.backup-metadata', '.backup-copy-form input:disabled']) assert.ok(css.includes(selector), selector);
  assert.match(css, /@media\s*\(max-width:\s*760px\)[\s\S]*\.backup-actions/);
  assert.doesNotMatch(css, /\.backup-[^{]+\{[^}]*(linear-gradient|box-shadow|border-radius:\s*(?:1[6-9]|[2-9][0-9])px)/);
});
