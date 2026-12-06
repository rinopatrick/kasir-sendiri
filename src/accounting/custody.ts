import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { writeAuditEvent } from '../identity/audit.ts';
import { requireCapability } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';
import { canonicalPayloadHash } from '../lib/canonical-json.ts';
import { transacted } from '../posting.ts';
import { postBusinessDocument } from './journal-service.ts';
import { buildSettlementJournalLines } from './posting-rules.ts';
import type { ChannelCustody } from './types.ts';

export interface ChannelCustodyMapping {
  id: string;
  channelCode: string;
  custody: ChannelCustody;
  bankId: number | null;
}

export interface UpsertChannelCustodyInput {
  channelCode: string;
  custody: ChannelCustody;
  bankId?: number;
  reason: string;
}

export interface SettlementEvidenceInput {
  evidenceRef: string;
  channelCode: string;
  bankId: number;
  locationId?: number;
  grossMinor: bigint;
  feeMinor: bigint;
  netMinor: bigint;
  settledAt: string;
  source: 'manual_evidence' | 'bank_mutation' | 'provider_export';
  idempotencyKey: string;
}

const ACCESS_DENIED = 'access denied';
const CUSTODIES = new Set<ChannelCustody>(['cash_drawer', 'bank_direct', 'provider_custody']);
const SOURCES = new Set(['manual_evidence', 'bank_mutation', 'provider_export']);

function assertCapability(db: DatabaseSync, actor: ActorContext, key: string, locationId?: number | null): void {
  if (typeof actor !== 'object' || actor === null) throw new TypeError('actor context is required');
  const access = requireCapability(db, actor, key, locationId === undefined ? {} : { locationId });
  if (!access.allowed) throw new Error(ACCESS_DENIED);
}

function assertText(value: unknown, name: string, max = 200): asserts value is string {
  if (typeof value !== 'string' || value.trim().length === 0) throw new TypeError(`${name} must be non-empty string`);
  if (value.length > max) throw new TypeError(`${name} exceeds maximum length`);
}

function assertPositiveId(value: unknown, name: string): asserts value is number {
  if (!Number.isSafeInteger(value) || (value as number) <= 0) throw new TypeError(`${name} must be positive integer`);
}

function assertMinor(value: unknown, name: string, allowZero = false): asserts value is bigint {
  if (typeof value !== 'bigint') throw new TypeError(`${name} must be bigint minor units`);
  if (value < 0n || (!allowZero && value === 0n)) throw new TypeError(`${name} must be ${allowZero ? 'non-negative' : 'positive'}`);
}

function activeBank(db: DatabaseSync, bankId: number): void {
  if (!db.prepare('SELECT id FROM banks WHERE id = ? AND active = 1').get(bankId)) throw new Error('settlement bank not found or inactive');
}

function mappingFrom(row: Record<string, unknown>): ChannelCustodyMapping {
  return {
    id: String(row.id),
    channelCode: String(row.channel_code),
    custody: row.custody as ChannelCustody,
    bankId: row.bank_id === null ? null : Number(row.bank_id),
  };
}

function auditMapping(mapping: ChannelCustodyMapping): Record<string, unknown> {
  return {
    custodyId: mapping.id,
    paymentChannel: mapping.channelCode,
    custody: mapping.custody,
    bankId: mapping.bankId,
  };
}

export function getChannelCustody(db: DatabaseSync, channelCode: string): ChannelCustodyMapping {
  assertText(channelCode, 'channel code');
  const row = db.prepare('SELECT * FROM accounting_channel_custody_versions WHERE channel_code = ? AND active = 1')
    .get(channelCode) as Record<string, unknown> | undefined;
  if (!row) throw new Error('active channel custody mapping missing');
  return mappingFrom(row);
}

export function upsertChannelCustody(db: DatabaseSync, actor: ActorContext, input: UpsertChannelCustodyInput): ChannelCustodyMapping {
  assertCapability(db, actor, 'accounting.coa.manage');
  assertText(input.channelCode, 'channel code');
  assertText(input.reason, 'reason', 500);
  if (!CUSTODIES.has(input.custody)) throw new TypeError('custody invalid');
  if (input.bankId !== undefined) assertPositiveId(input.bankId, 'bankId');
  if (input.custody === 'bank_direct' && input.bankId === undefined) throw new Error('bank direct custody requires settlement bank');
  if (input.custody === 'cash_drawer' && input.bankId !== undefined) throw new Error('cash drawer custody cannot reference settlement bank');
  return transacted(db, () => {
    const channel = db.prepare('SELECT code FROM payment_channels WHERE code = ? AND active = 1').get(input.channelCode);
    if (!channel) throw new Error('payment channel not found or inactive');
    if (input.bankId !== undefined) activeBank(db, input.bankId);
    const beforeRow = db.prepare('SELECT * FROM accounting_channel_custody_versions WHERE channel_code = ? AND active = 1')
      .get(input.channelCode) as Record<string, unknown> | undefined;
    const before = beforeRow === undefined ? null : mappingFrom(beforeRow);
    if (beforeRow) db.prepare('UPDATE accounting_channel_custody_versions SET active = 0 WHERE id = ?').run(String(beforeRow.id));
    const id = `custody-${input.channelCode}-${randomUUID()}`;
    db.prepare(`
      INSERT INTO accounting_channel_custody_versions(id, channel_code, custody, bank_id, active, reason, created_by)
      VALUES (?, ?, ?, ?, 1, ?, ?)
    `).run(id, input.channelCode, input.custody, input.bankId ?? null, input.reason, actor.userId);
    const after = mappingFrom(db.prepare('SELECT * FROM accounting_channel_custody_versions WHERE id = ?').get(id) as Record<string, unknown>);
    writeAuditEvent(db, {
      actor,
      action: 'accounting.custody.upsert',
      objectType: 'accounting_channel_custody',
      objectId: id,
      outcome: 'success',
      before: before === null ? null : auditMapping(before),
      after: { ...auditMapping(after), reason: input.reason },
    });
    return after;
  });
}

function canonicalEvidenceInput(input: SettlementEvidenceInput, locationId: number): Record<string, unknown> {
  return {
    evidenceRef: input.evidenceRef,
    channelCode: input.channelCode,
    bankId: input.bankId,
    locationId,
    grossMinor: input.grossMinor.toString(10),
    feeMinor: input.feeMinor.toString(10),
    netMinor: input.netMinor.toString(10),
    settledAt: input.settledAt,
    source: input.source,
  };
}

export function postSettlementEvidence(db: DatabaseSync, actor: ActorContext, input: SettlementEvidenceInput): { evidenceId: string; journalId: string } {
  assertText(input.evidenceRef, 'evidence reference');
  assertText(input.channelCode, 'channel code');
  assertPositiveId(input.bankId, 'bankId');
  assertMinor(input.grossMinor, 'settlement gross');
  assertMinor(input.feeMinor, 'settlement fee', true);
  assertMinor(input.netMinor, 'settlement net');
  assertText(input.settledAt, 'settled at');
  if (!Number.isFinite(Date.parse(input.settledAt))) throw new TypeError('settled at invalid');
  if (!SOURCES.has(input.source)) throw new TypeError('settlement evidence source invalid');
  assertText(input.idempotencyKey, 'idempotency key');
  if (input.grossMinor !== input.netMinor + input.feeMinor) throw new Error('settlement gross must equal net plus fee');
  const locationId = input.locationId ?? actor.locationId;
  assertPositiveId(locationId, 'locationId');
  assertCapability(db, actor, 'accounting.settlement.import', locationId);

  const payloadHash = canonicalPayloadHash(canonicalEvidenceInput(input, locationId));
  const existing = db.prepare('SELECT * FROM accounting_settlement_evidence WHERE idempotency_key = ?').get(input.idempotencyKey) as Record<string, unknown> | undefined;
  if (existing) {
    if (String(existing.payload_hash) !== payloadHash) throw new Error('idempotency key conflict');
    return { evidenceId: String(existing.id), journalId: String(existing.journal_id) };
  }
  if (db.prepare('SELECT id FROM accounting_settlement_evidence WHERE evidence_ref = ?').get(input.evidenceRef)) {
    throw new Error('evidence reference already exists');
  }

  return transacted(db, () => {
    if (!db.prepare('SELECT code FROM payment_channels WHERE code = ? AND active = 1').get(input.channelCode)) throw new Error('payment channel not found or inactive');
    if (!db.prepare('SELECT id FROM locations WHERE id = ?').get(locationId)) throw new Error('location not found');
    activeBank(db, input.bankId);
    const custody = getChannelCustody(db, input.channelCode);
    if (custody.custody !== 'provider_custody') throw new Error('settlement evidence requires provider custody channel');

    let evidenceId = '';
    const journal = postBusinessDocument(db, {
      sourceType: 'settlement',
      sourceId: `settlement:${input.evidenceRef}`,
      sourceEventVersion: 1,
      documentDate: new Date().toISOString().slice(0, 10),
      idempotencyKey: input.idempotencyKey,
      actor,
      payload: canonicalEvidenceInput(input, locationId),
      lines: buildSettlementJournalLines({
        grossMinor: input.grossMinor,
        feeMinor: input.feeMinor,
        netMinor: input.netMinor,
        channelCode: input.channelCode,
        bankId: input.bankId,
        locationId,
        settlementReference: input.evidenceRef,
      }),
      reason: 'valid settlement evidence',
      memo: `settlement evidence ${input.evidenceRef}`,
      businessWrite: (journalId) => {
        evidenceId = `sev_${randomUUID()}`;
        db.prepare(`
          INSERT INTO accounting_settlement_evidence(
            id, evidence_ref, channel_code, bank_id, gross_minor, fee_minor, net_minor,
            settled_at, source, payload_hash, journal_id, actor_user_id, idempotency_key
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          evidenceId, input.evidenceRef, input.channelCode, input.bankId,
          input.grossMinor, input.feeMinor, input.netMinor,
          input.settledAt, input.source, payloadHash, journalId, actor.userId, input.idempotencyKey,
        );
        writeAuditEvent(db, {
          actor,
          action: 'accounting.settlement_evidence.posted',
          objectType: 'accounting_settlement_evidence',
          objectId: evidenceId,
          outcome: 'success',
          after: {
            evidenceId,
            evidenceRef: input.evidenceRef,
            paymentChannel: input.channelCode,
            bankId: input.bankId,
            locationId,
            grossMinor: input.grossMinor.toString(10),
            feeMinor: input.feeMinor.toString(10),
            netMinor: input.netMinor.toString(10),
            settledAt: input.settledAt,
            source: input.source,
            journalId,
          },
        });
      },
    });
    return { evidenceId, journalId: journal.journalId };
  });
}
