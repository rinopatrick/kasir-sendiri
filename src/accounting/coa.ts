import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from '../identity/audit.ts';
import { requireCapability } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';
import { canonicalPayloadHash } from '../lib/canonical-json.ts';
import { transacted } from '../posting.ts';
import { CONTROL_ACCOUNT_CODES } from './schema-seed.ts';
import type { AccountType, NormalBalance } from './types.ts';

export interface AccountView {
  id: number;
  code: string;
  name: string;
  type: AccountType;
  normalBalance: NormalBalance;
  parentId: number | null;
  allowManualPosting: boolean;
  isSystem: boolean;
  active: boolean;
}

export interface CreateAccountInput {
  code: string;
  name: string;
  type: AccountType;
  normalBalance: NormalBalance;
  parentId?: number;
  allowManualPosting?: boolean;
  reason: string;
}

export interface PostingRuleLineInput {
  slot: string;
  accountCode: string;
  requiredDimensions?: string[];
}

export interface CreatePostingRuleSetInput {
  sourceType: string;
  reason: string;
  lines: PostingRuleLineInput[];
}

export interface PostingRuleSetView {
  id: string;
  sourceType: string;
  version: number;
  status: 'active' | 'superseded';
}

const ACCESS_DENIED = 'access denied';
const ACCOUNT_TYPES = new Set<AccountType>(['asset', 'liability', 'equity', 'revenue', 'contra_revenue', 'expense', 'income']);

function assertAccountingCapability(db: DatabaseSync, actor: ActorContext, key: string, locationId?: number | null): void {
  if (typeof actor !== 'object' || actor === null) throw new TypeError('actor context is required');
  const access = requireCapability(db, actor, key, locationId === undefined ? {} : { locationId });
  if (!access.allowed) throw new Error(ACCESS_DENIED);
}

function assertText(value: unknown, name: string, max = 200): asserts value is string {
  if (typeof value !== 'string' || value.trim().length === 0) throw new TypeError(`${name} must be non-empty string`);
  if (value.length > max) throw new TypeError(`${name} exceeds maximum length`);
}

function assertNormalBalance(type: AccountType, normalBalance: NormalBalance): void {
  if (!ACCOUNT_TYPES.has(type)) throw new TypeError('account type invalid');
  if (normalBalance !== 'debit' && normalBalance !== 'credit') throw new TypeError('normal balance invalid');
  const debitTypes = new Set<AccountType>(['asset', 'contra_revenue', 'expense']);
  if (debitTypes.has(type) !== (normalBalance === 'debit')) throw new Error('account type and normal balance mismatch');
}

function accountFrom(row: Record<string, unknown>): AccountView {
  return {
    id: Number(row.id),
    code: String(row.code),
    name: String(row.name),
    type: row.type as AccountType,
    normalBalance: row.normal_balance as NormalBalance,
    parentId: row.parent_id === null ? null : Number(row.parent_id),
    allowManualPosting: Number(row.allow_manual_posting) === 1,
    isSystem: Number(row.is_system) === 1,
    active: Number(row.active) === 1,
  };
}

export function listAccounts(db: DatabaseSync, actor: ActorContext): AccountView[] {
  assertAccountingCapability(db, actor, 'accounting.coa.read');
  return (db.prepare('SELECT * FROM accounting_accounts ORDER BY code').all() as Array<Record<string, unknown>>).map(accountFrom);
}

export function createAccount(db: DatabaseSync, actor: ActorContext, input: CreateAccountInput): AccountView {
  assertAccountingCapability(db, actor, 'accounting.coa.manage');
  assertText(input.code, 'account code', 32);
  assertText(input.name, 'account name');
  assertText(input.reason, 'reason', 500);
  if (!/^\d{4,10}$/.test(input.code)) throw new TypeError('account code must be hierarchical numeric text');
  assertNormalBalance(input.type, input.normalBalance);
  const allowManualPosting = input.allowManualPosting === true;
  if (CONTROL_ACCOUNT_CODES.includes(input.code) && allowManualPosting) throw new Error('control account cannot allow manual posting');
  if (input.parentId !== undefined && (!Number.isSafeInteger(input.parentId) || input.parentId <= 0)) throw new TypeError('parent account id invalid');
  return transacted(db, () => {
    if (db.prepare('SELECT id FROM accounting_accounts WHERE code = ?').get(input.code)) throw new Error('account code already exists');
    if (input.parentId !== undefined && !db.prepare('SELECT id FROM accounting_accounts WHERE id = ?').get(input.parentId)) throw new Error('parent account not found');
    const result = db.prepare(`
      INSERT INTO accounting_accounts(code, name, type, normal_balance, parent_id, allow_manual_posting, is_system, created_by, updated_by)
      VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
    `).run(input.code, input.name.trim(), input.type, input.normalBalance, input.parentId ?? null, allowManualPosting ? 1 : 0, actor.userId, actor.userId);
    const row = db.prepare('SELECT * FROM accounting_accounts WHERE id = ?').get(result.lastInsertRowid) as Record<string, unknown>;
    const account = accountFrom(row);
    writeAuditEvent(db, {
      actor,
      action: 'accounting.coa.create',
      objectType: 'accounting_account',
      objectId: String(account.id),
      outcome: 'success',
      after: {
        accountId: account.id,
        accountCode: account.code,
        accountName: account.name,
        accountType: account.type,
        normalBalance: account.normalBalance,
        allowManualPosting: account.allowManualPosting,
        reason: input.reason,
      },
    });
    return account;
  });
}

export function setAccountActive(db: DatabaseSync, actor: ActorContext, accountId: number, active: boolean, reason: string): AccountView {
  assertAccountingCapability(db, actor, 'accounting.coa.manage');
  if (!Number.isSafeInteger(accountId) || accountId <= 0) throw new TypeError('account id must be a positive integer');
  if (typeof active !== 'boolean') throw new TypeError('active must be boolean');
  assertText(reason, 'reason', 500);
  return transacted(db, () => {
    const row = db.prepare('SELECT * FROM accounting_accounts WHERE id = ?').get(accountId) as Record<string, unknown> | undefined;
    if (!row) throw new Error('account not found');
    const before = accountFrom(row);
    if (!active && Number(row.is_system) === 1) {
      const used = db.prepare(`
        SELECT 1 AS found FROM accounting_posting_rule_lines l
        JOIN accounting_posting_rule_sets rs ON rs.id = l.rule_set_id
        WHERE l.account_id = ? AND rs.status = 'active' LIMIT 1
      `).get(accountId);
      if (used) throw new Error('system account used by active posting rule cannot be deactivated');
    }
    if (before.active !== active) {
      db.prepare("UPDATE accounting_accounts SET active = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), updated_by = ? WHERE id = ?")
        .run(active ? 1 : 0, actor.userId, accountId);
    }
    const after = accountFrom(db.prepare('SELECT * FROM accounting_accounts WHERE id = ?').get(accountId) as Record<string, unknown>);
    writeAuditEvent(db, {
      actor,
      action: 'accounting.coa.set_active',
      objectType: 'accounting_account',
      objectId: String(accountId),
      outcome: 'success',
      before: { accountId: before.id, accountCode: before.code, active: before.active },
      after: { accountId: after.id, accountCode: after.code, active: after.active, reason },
    });
    return after;
  });
}

function normalizedRuleLines(lines: PostingRuleLineInput[]): Array<Record<string, unknown>> {
  if (!Array.isArray(lines) || lines.length === 0) throw new TypeError('posting rule lines required');
  const seen = new Set<string>();
  return lines.map((line) => {
    assertText(line.slot, 'posting rule slot');
    assertText(line.accountCode, 'posting rule account code');
    if (seen.has(line.slot)) throw new Error('duplicate posting rule slot');
    seen.add(line.slot);
    const dimensions = line.requiredDimensions ?? [];
    if (!Array.isArray(dimensions) || dimensions.some((dimension) => typeof dimension !== 'string' || dimension.length === 0)) {
      throw new TypeError('required dimensions invalid');
    }
    return { slot: line.slot, accountCode: line.accountCode, requiredDimensions: [...new Set(dimensions)].sort() };
  });
}

export function createPostingRuleSet(db: DatabaseSync, actor: ActorContext, input: CreatePostingRuleSetInput): PostingRuleSetView {
  assertAccountingCapability(db, actor, 'accounting.coa.manage');
  assertText(input.sourceType, 'source type');
  assertText(input.reason, 'reason', 500);
  const lines = normalizedRuleLines(input.lines);
  return transacted(db, () => {
    const active = db.prepare("SELECT * FROM accounting_posting_rule_sets WHERE source_type = ? AND status = 'active'").get(input.sourceType) as Record<string, unknown> | undefined;
    const version = active === undefined ? 1 : Number(active.version) + 1;
    const id = `rules-${input.sourceType}-v${version}-${randomUUID()}`;
    const accountIds = new Map<string, number>();
    for (const line of lines) {
      const account = db.prepare('SELECT id, active FROM accounting_accounts WHERE code = ?').get(line.accountCode as string) as { id: number; active: number } | undefined;
      if (!account) throw new Error('missing account mapping');
      if (Number(account.active) !== 1) throw new Error('inactive account');
      accountIds.set(line.accountCode as string, account.id);
    }
    const canonicalHash = canonicalPayloadHash({ sourceType: input.sourceType, version, lines });
    if (active) {
      db.prepare("UPDATE accounting_posting_rule_sets SET status = 'superseded' WHERE id = ?").run(String(active.id));
    }
    db.prepare(`
      INSERT INTO accounting_posting_rule_sets(id, source_type, version, status, canonical_hash, reason, created_by)
      VALUES (?, ?, ?, 'active', ?, ?, ?)
    `).run(id, input.sourceType, version, canonicalHash, input.reason, actor.userId);
    const insertLine = db.prepare('INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json) VALUES (?, ?, ?, ?)');
    for (const line of lines) {
      insertLine.run(id, String(line.slot), accountIds.get(String(line.accountCode))!, JSON.stringify(line.requiredDimensions));
    }
    writeAuditEvent(db, {
      actor,
      action: 'accounting.posting_rule_set.create',
      objectType: 'accounting_posting_rule_set',
      objectId: id,
      outcome: 'success',
      before: active === undefined ? null : { ruleSetId: String(active.id), version: Number(active.version), status: String(active.status) },
      after: { ruleSetId: id, sourceType: input.sourceType, version, lineCount: lines.length, reason: input.reason },
    });
    return { id, sourceType: input.sourceType, version, status: 'active' };
  });
}

export function activePostingRuleSet(db: DatabaseSync, sourceType: string): PostingRuleSetView {
  assertText(sourceType, 'source type');
  const row = db.prepare("SELECT id, source_type, version, status FROM accounting_posting_rule_sets WHERE source_type = ? AND status = 'active'")
    .get(sourceType) as Record<string, unknown> | undefined;
  if (!row) throw new Error('missing posting rule set');
  return { id: String(row.id), sourceType: String(row.source_type), version: Number(row.version), status: 'active' };
}
