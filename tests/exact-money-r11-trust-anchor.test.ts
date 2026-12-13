import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { runExactMoneyEm6Migration } from '../src/db/exact-money-em6-migration.ts';
import { SCHEMA_VERSION } from '../src/db/schema.ts';
import { buildExactMoneyPreMigrationFixture } from './helpers/exact-money-pre-migration-fixture.ts';
import { seedEm7CanonicalExecutionEvidence } from './helpers/exact-money-em7-execution-evidence.ts';

function userVersion(db: DatabaseSync): number {
  return Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
}

function rewriteArtifact(path: string, mutate: (artifact: Record<string, unknown>) => void): void {
  const artifact = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  mutate(artifact);
  writeFileSync(path, `${JSON.stringify(artifact, null, 2)}\n`, 'utf8');
}

function bodyOf(artifact: Record<string, unknown>): Record<string, unknown> {
  return artifact.body as Record<string, unknown>;
}

function refreshArtifactHashes(seeded: ReturnType<typeof seedEm6Canonical>): void {
  for (const reference of Object.values(seeded.evidence.artifacts)) {
    (reference as { sha256: string }).sha256 = createHash('sha256').update(readFileSync(reference.path)).digest('hex');
  }
}

function seedEm6Canonical(db: DatabaseSync) {
  return seedEm7CanonicalExecutionEvidence(
    db,
    [],
    'r11-em6-install',
    'em0-owner',
    'node-test',
    `r11-em6-backup-${randomUUID()}`,
    Math.floor(Math.random() * 1_000_000) + 1000,
    SCHEMA_VERSION,
  );
}

test('EM-6 accepts a genuine canonical artifact chain before destructive DDL', () => {
  const db = new DatabaseSync(':memory:');
  const seeded = seedEm6Canonical((buildExactMoneyPreMigrationFixture(db), db));
  try {
    const report = runExactMoneyEm6Migration(db, { actor: 'em0-owner', process: 'node-test', preconditions: seeded.evidence });
    assert.equal(report.status, 'pass');
    assert.equal(userVersion(db), 901);
  } finally {
    seeded.cleanup();
    db.close();
  }
});


function addActiveOwner(db: DatabaseSync, userId: string): void {
  const role = db.prepare("SELECT id FROM auth_roles WHERE key='owner'").get() as { id: string };
  db.prepare(`INSERT INTO auth_users(id,username,display_name,status,password_verifier,location_scope_mode,auth_version)
    VALUES (?,?,?,'active','fixture-verifier','all',1)`).run(userId, userId, `${userId} fixture owner`);
  db.prepare('INSERT INTO auth_user_roles(user_id,role_id,assigned_by) VALUES (?,?,?)').run(userId, role.id, 'em0-owner');
}

test('EM-6 accepts downtime approval by a distinct active owner', () => {
  const db = new DatabaseSync(':memory:');
  buildExactMoneyPreMigrationFixture(db);
  const seeded = seedEm6Canonical(db);
  try {
    addActiveOwner(db, 'approving-owner');
    rewriteArtifact(seeded.evidence.artifacts.maintenanceWindowAttestation.path, (artifact) => { bodyOf(artifact).approvedBy = 'approving-owner'; });
    rewriteArtifact(seeded.evidence.artifacts.ownerDowntimeAcceptance.path, (artifact) => { bodyOf(artifact).acceptedBy = 'approving-owner'; });
    refreshArtifactHashes(seeded);
    const report = runExactMoneyEm6Migration(db, { actor: 'em0-owner', process: 'node-test', preconditions: seeded.evidence });
    assert.equal(report.status, 'pass');
    assert.equal(userVersion(db), 901);
  } finally {
    seeded.cleanup();
    db.close();
  }
});

const em6SemanticTampers = [
  ['reverse SQL rollback flipped true', (seeded: ReturnType<typeof seedEm6Canonical>) => {
    rewriteArtifact(seeded.evidence.artifacts.continuityProcedure.path, (artifact) => { bodyOf(artifact).reverseSqlRollback = true; });
  }],
  ['owner acceptance negated and rebound to non-owner', (seeded: ReturnType<typeof seedEm6Canonical>) => {
    rewriteArtifact(seeded.evidence.artifacts.ownerDowntimeAcceptance.path, (artifact) => {
      bodyOf(artifact).ownerAccepted = false;
      bodyOf(artifact).acceptedBy = 'not-an-owner';
    });
  }],
  ['acceptance identity rebound to non-owner while affirmative', (seeded: ReturnType<typeof seedEm6Canonical>) => {
    rewriteArtifact(seeded.evidence.artifacts.ownerDowntimeAcceptance.path, (artifact) => {
      bodyOf(artifact).ownerAccepted = true;
      bodyOf(artifact).acceptedBy = 'not-an-owner';
    });
  }],
  ['writer quiet observation negated', (seeded: ReturnType<typeof seedEm6Canonical>) => {
    rewriteArtifact(seeded.evidence.artifacts.stoppedProcessList.path, (artifact) => {
      bodyOf(artifact).idleObservationSeconds = 0;
      bodyOf(artifact).remainingWriterCount = 99;
    });
  }],
  ['single-writer rehearsal negated', (seeded: ReturnType<typeof seedEm6Canonical>) => {
    rewriteArtifact(seeded.evidence.artifacts.serialIntegrationLock.path, (artifact) => { bodyOf(artifact).singleWriter = false; });
  }],
] as const;

for (const [label, tamper] of em6SemanticTampers) {
  test(`EM-6 round-11 semantic tamper fails closed before DDL: ${label}`, () => {
    const db = new DatabaseSync(':memory:');
    buildExactMoneyPreMigrationFixture(db);
    const seeded = seedEm6Canonical(db);
    try {
      tamper(seeded);
      refreshArtifactHashes(seeded);
      assert.throws(
        () => runExactMoneyEm6Migration(db, { actor: 'em0-owner', process: 'node-test', preconditions: seeded.evidence }),
        /precondition evidence failed|artifact .*hash|owner|writer|rollback|singleWriter/i,
      );
      assert.equal(userVersion(db), SCHEMA_VERSION);
      assert.equal(db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name='exact_money_migration_reports'").get(), undefined);
    } finally {
      seeded.cleanup();
      db.close();
    }
  });
}
