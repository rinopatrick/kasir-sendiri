import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../src/db/schema.ts';

function runScannerProcess(dbPath: string): Promise<{ code: number | null; stdout: string; stderr: string }> {
  const schemaUrl = pathToFileURL(join(process.cwd(), 'src/db/schema.ts')).href;
  const policyUrl = pathToFileURL(join(process.cwd(), 'src/fraud/policy.ts')).href;
  const scannerUrl = pathToFileURL(join(process.cwd(), 'src/fraud/scanner.ts')).href;
  const script = `
    import { DatabaseSync } from 'node:sqlite';
    import { defaultFraudPolicyInput, validateFraudPolicyRules } from ${JSON.stringify(policyUrl)};
    import { runFraudScan } from ${JSON.stringify(scannerUrl)};
    const db = new DatabaseSync(process.argv[1]);
    db.exec('PRAGMA busy_timeout = 1000');
    const policy = validateFraudPolicyRules(defaultFraudPolicyInput(), { validLocationIds: [1] });
    try {
      const result = runFraudScan(db, { triggerType: 'manual', policy });
      console.log(JSON.stringify({ ok: true, inserted: result.insertedFindings, duplicates: result.duplicateFindings }));
      db.close();
    } catch (error) {
      console.log(JSON.stringify({ ok: false, message: error instanceof Error ? error.message : String(error) }));
      db.close();
    }
  `;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script, dbPath], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += String(chunk); });
    child.stderr.on('data', (chunk) => { stderr += String(chunk); });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

test('two real scanner processes dedupe the same exact finding into one committed alert', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kasir-fraud-concurrency-'));
  const dbPath = join(dir, 'fixture.sqlite');
  try {
    const db = new DatabaseSync(dbPath);
    applyMigrations(db);
    db.exec(`
      INSERT INTO locations(id, name, code) VALUES (1, 'utama', 'UTM');
      INSERT INTO cash_sessions(id, location_id, cashier_id, opening_float, device_id, open_idempotency_key)
        VALUES (1, 1, 'kasir', 100000, 'dev-1', 'open-1');
      UPDATE cash_sessions SET closed_at = '2026-01-01T10:00:00.000Z', expected_cash = 100000, counted_cash = 50000,
        difference = -50000, closed_by = 'kasir', close_idempotency_key = 'close-1' WHERE id = 1;
    `);
    db.close();

    const [first, second] = await Promise.all([runScannerProcess(dbPath), runScannerProcess(dbPath)]);
    assert.equal(first.code, 0, first.stderr);
    assert.equal(second.code, 0, second.stderr);
    const outcomes = [JSON.parse(first.stdout.trim()), JSON.parse(second.stdout.trim())] as Array<{ ok: boolean; inserted?: number; duplicates?: number; message?: string }>;
    assert.ok(outcomes.every((outcome) => outcome.ok), JSON.stringify(outcomes));

    const verifyDb = new DatabaseSync(dbPath);
    try {
      const findingCount = verifyDb.prepare('SELECT COUNT(*) AS count FROM fraud_findings');
      findingCount.setReadBigInts(true);
      const sourceCount = verifyDb.prepare('SELECT COUNT(*) AS count FROM fraud_finding_sources');
      sourceCount.setReadBigInts(true);
      const checkpointRead = verifyDb.prepare('SELECT COUNT(*) AS count, MAX(last_successful_scan_run_id) AS latest FROM fraud_checkpoints');
      checkpointRead.setReadBigInts(true);
      assert.equal((findingCount.get() as { count: bigint }).count, 1n);
      assert.equal((sourceCount.get() as { count: bigint }).count, 1n);
      const checkpoints = checkpointRead.get() as { count: bigint; latest: bigint | null };
      assert.equal(checkpoints.count, 1n);
      assert.ok(checkpoints.latest !== null);
    } finally {
      verifyDb.close();
    }
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    } catch {
      // Windows may release SQLite file handles shortly after the child process exit event.
    }
  }
});
