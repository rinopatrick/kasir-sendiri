import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { requireCapability } from '../identity/authorization.ts';
import type { ActorContext } from '../identity/types.ts';
import { canonicalPayloadHash } from '../lib/canonical-json.ts';
import { postBusinessDocument } from './journal-service.ts';
import { buildSettlementJournalLines } from './posting-rules.ts';

export interface SettlementEvidenceInput {
  evidenceRef: string;
  channelCode: string;
  bankId: number;
  locationId: number;
  grossMinor: bigint;
  feeMinor: bigint;
  netMinor: bigint;
  settledAt: string;
  source: 'manual_evidence' | 'bank_mutation' | 'provider_export';
  idempotencyKey: string;
  actor: ActorContext;
}

function assertText(value: unknown, name: string, max = 200): asserts value is string {
  if (typeof value !== 'string' || value.trim().length === 0) throw new TypeError(`${name} must be non-empty string`);
  if (value.length > max) throw new TypeError(`${name} exceeds maximum length`);
}

function assertPositiveId(value: unknown, name: string): asserts value is number {
  if (!Number.isSafeInteger(value) || (value as number) <= 0) throw new TypeError(`${name} must be a positive integer`);
}

function assertMinor(value: unknown, name: string): asserts value is bigint {
  if (typeof value !== 'bigint' || value < 0n) throw new TypeError(`${name} must be non-negative bigint minor units`);
}

export function postSettlementEvidence(db: DatabaseSync, input: SettlementEvidenceInput) {
  assertText(input.evidenceRef, 'evidence reference');
  assertText(input.channelCode, 'channel code');
  assertPositiveId(input.bankId, 'bankId');
  assertPositiveId(input.locationId, 'locationId');
  assertMinor(input.grossMinor, 'grossMinor');
  assertMinor(input.feeMinor, 'feeMinor');
  assertMinor(input.netMinor, 'netMinor');
  assertText(input.settledAt, 'settled at');
  assertText(input.idempotencyKey, 'idempotency key');
  if (!['manual_evidence', 'bank_mutation', 'provider_export'].includes(input.source)) throw new TypeError('settlement source invalid');
  if (!Number.isFinite(Date.parse(input.settledAt))) throw new TypeError('settled at invalid');
  if (input.grossMinor !== input.netMinor + input.feeMinor) throw new Error('settlement amounts unbalanced');
  const access = requireCapability(db, input.actor, 'accounting.settlement.import', { locationId: input.locationId });
  if (!access.allowed) throw new Error('access denied');
  const channel = db.prepare('SELECT active FROM payment_channels WHERE code = ?').get(input.channelCode) as { active: number } | undefined;
  if (channel === undefined || Number(channel.active) !== 1) throw new Error('payment channel not found or inactive');
  const bank = db.prepare('SELECT active FROM banks WHERE id = ?').get(input.bankId) as { active: number } | undefined;
  if (bank === undefined || Number(bank.active) !== 1) throw new Error('settlement bank not found or inactive');
  const duplicateRef = db.prepare('SELECT id, idempotency_key FROM accounting_settlement_evidence WHERE evidence_ref = ?').get(input.evidenceRef) as { id: string; idempotency_key: string } | undefined;
  if (duplicateRef !== undefined && duplicateRef.idempotency_key !== input.idempotencyKey) throw new Error('settlement evidence reference already exists');

  const evidenceId = `sev_${randomUUID()}`;
  const payload = {
    evidenceRef: input.evidenceRef,
    channelCode: input.channelCode,
    bankId: input.bankId,
    locationId: input.locationId,
    grossMinor: input.grossMinor.toString(10),
    feeMinor: input.feeMinor.toString(10),
    netMinor: input.netMinor.toString(10),
    settledAt: input.settledAt,
    source: input.source,
  };
  const journal = postBusinessDocument(db, {
    sourceType: 'settlement',
    sourceId: input.evidenceRef,
    sourceEventVersion: 1,
    documentDate: new Date().toISOString().slice(0, 10),
    idempotencyKey: input.idempotencyKey,
    actor: input.actor,
    payload,
    memo: `Settlement evidence ${input.evidenceRef}`,
    lines: buildSettlementJournalLines({
      grossMinor: input.grossMinor,
      feeMinor: input.feeMinor,
      netMinor: input.netMinor,
      channelCode: input.channelCode,
      bankId: input.bankId,
      locationId: input.locationId,
      settlementReference: input.evidenceRef,
    }),
    businessWrite: () => {
      db.prepare(`
        INSERT INTO accounting_settlement_evidence(
          id, evidence_ref, channel_code, bank_id, gross_minor, fee_minor, net_minor,
          settled_at, source, payload_hash, journal_id, actor_user_id, idempotency_key
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT id FROM accounting_journal_entries WHERE source_type = 'settlement' AND source_id = ? AND source_event_version = 1), ?, ?)
      `).run(
        evidenceId,
        input.evidenceRef,
        input.channelCode,
        input.bankId,
        input.grossMinor,
        input.feeMinor,
        input.netMinor,
        input.settledAt,
        input.source,
        canonicalPayloadHash(payload),
        input.evidenceRef,
        input.actor.userId,
        input.idempotencyKey,
      );
    },
  });
  const evidence = db.prepare('SELECT id, evidence_ref, journal_id FROM accounting_settlement_evidence WHERE idempotency_key = ?').get(input.idempotencyKey) as { id: string; evidence_ref: string; journal_id: string | null };
  return {
    evidenceId: evidence.id,
    evidenceRef: evidence.evidence_ref,
    journalId: evidence.journal_id ?? journal.journalId,
    journalNo: journal.journalNo,
    totalDebitMinor: journal.totalDebitMinor.toString(10),
    totalCreditMinor: journal.totalCreditMinor.toString(10),
    replay: journal.replay,
  };
}
