import type { KeyValueStorage } from './kasir-draft.ts';
import type { FollowupDraft } from './piutang-model.ts';

export interface PiutangFollowupDraftScope {
  userId: string;
  deviceId: string;
  locationId: number;
}

export interface PiutangFollowupDraftSnapshot extends FollowupDraft {
  savedAt: string;
}

export interface StoredPiutangFollowupDraft extends PiutangFollowupDraftSnapshot {
  version: 1;
  scope: PiutangFollowupDraftScope;
}

const STORAGE_PREFIX = 'kasir-sendiri.piutang-followup-draft.v1';
const MAX_NOTE_LENGTH = 1000;
const outcomes = new Set<FollowupDraft['outcome']>(['contacted', 'promise_to_pay', 'invoice_requested', 'dispute', 'no_response', 'other']);

function validScope(scope: PiutangFollowupDraftScope): boolean {
  return scope.userId.trim() !== ''
    && scope.deviceId.trim() !== ''
    && Number.isInteger(scope.locationId)
    && scope.locationId > 0;
}

export function piutangFollowupDraftStorageKey(scope: PiutangFollowupDraftScope): string {
  if (!validScope(scope)) throw new Error('piutang follow-up draft scope invalid');
  return `${STORAGE_PREFIX}:${encodeURIComponent(scope.userId)}:${encodeURIComponent(scope.deviceId)}:${scope.locationId}`;
}

function validSnapshot(value: unknown): value is PiutangFollowupDraftSnapshot {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const draft = value as Partial<PiutangFollowupDraftSnapshot>;
  return typeof draft.invoiceId === 'string'
    && draft.invoiceId.length <= 100
    && typeof draft.outcome === 'string'
    && outcomes.has(draft.outcome)
    && typeof draft.promiseDate === 'string'
    && draft.promiseDate.length <= 20
    && typeof draft.note === 'string'
    && draft.note.length <= MAX_NOTE_LENGTH
    && typeof draft.savedAt === 'string'
    && Number.isFinite(Date.parse(draft.savedAt));
}

function sameScope(left: PiutangFollowupDraftScope, right: PiutangFollowupDraftScope): boolean {
  return left.userId === right.userId && left.deviceId === right.deviceId && left.locationId === right.locationId;
}

export function piutangFollowupDraftHasContent(draft: Pick<FollowupDraft, 'invoiceId' | 'outcome' | 'promiseDate' | 'note'>): boolean {
  return draft.invoiceId.trim() !== '' || draft.promiseDate.trim() !== '' || draft.note.trim() !== '';
}

export function writePiutangFollowupDraft(storage: KeyValueStorage, scope: PiutangFollowupDraftScope, snapshot: PiutangFollowupDraftSnapshot): void {
  if (!validScope(scope) || !validSnapshot(snapshot)) throw new Error('piutang follow-up draft payload invalid');
  const stored: StoredPiutangFollowupDraft = { version: 1, scope: { ...scope }, ...snapshot };
  storage.setItem(piutangFollowupDraftStorageKey(scope), JSON.stringify(stored));
}

export function readPiutangFollowupDraft(storage: KeyValueStorage, scope: PiutangFollowupDraftScope): StoredPiutangFollowupDraft | null {
  if (!validScope(scope)) return null;
  const key = piutangFollowupDraftStorageKey(scope);
  const raw = storage.getItem(key);
  if (raw === null) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(raw) as unknown; } catch {
    storage.removeItem(key);
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    storage.removeItem(key);
    return null;
  }
  const candidate = parsed as Partial<StoredPiutangFollowupDraft>;
  if (candidate.version !== 1
    || typeof candidate.scope !== 'object'
    || candidate.scope === null
    || !validScope(candidate.scope)
    || !sameScope(candidate.scope, scope)
    || !validSnapshot(candidate)) {
    storage.removeItem(key);
    return null;
  }
  return candidate as StoredPiutangFollowupDraft;
}

export function clearPiutangFollowupDraft(storage: KeyValueStorage, scope: PiutangFollowupDraftScope): void {
  if (!validScope(scope)) return;
  storage.removeItem(piutangFollowupDraftStorageKey(scope));
}
