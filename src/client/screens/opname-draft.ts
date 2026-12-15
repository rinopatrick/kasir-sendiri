import type { KeyValueStorage } from './kasir-draft.ts';
import type { OpnameSessionDetail } from './opname-model.ts';

export interface OpnameCountDraftScope {
  userId: string;
  deviceId: string;
  locationId: number;
  sessionId: string;
}

export interface OpnameCountLineDraft {
  qty: string;
  note: string;
  zeroConfirmed: boolean;
  key: string;
  sessionVersion: number;
  lineVersion: number;
  serverCountedQty: string | null;
  savedAt: string;
}

export interface StoredOpnameCountDraft {
  version: 1;
  scope: OpnameCountDraftScope;
  lines: Record<string, OpnameCountLineDraft>;
}

export interface RestoredOpnameCountDraft {
  lines: Record<string, OpnameCountLineDraft>;
  restoredLineCount: number;
  droppedStaleLineCount: number;
  savedAt: string | null;
}

const STORAGE_PREFIX = 'kasir-sendiri.opname-count-draft.v1';
const MAX_KEY_LENGTH = 100;
const MAX_QTY_LENGTH = 64;
const MAX_NOTE_LENGTH = 500;

function validScope(scope: OpnameCountDraftScope): boolean {
  return scope.userId.trim() !== ''
    && scope.deviceId.trim() !== ''
    && scope.sessionId.trim() !== ''
    && scope.sessionId.length <= MAX_KEY_LENGTH
    && Number.isInteger(scope.locationId)
    && scope.locationId > 0;
}

export function opnameCountDraftStorageKey(scope: OpnameCountDraftScope): string {
  if (!validScope(scope)) throw new Error('opname count draft scope invalid');
  return `${STORAGE_PREFIX}:${encodeURIComponent(scope.userId)}:${encodeURIComponent(scope.deviceId)}:${scope.locationId}:${encodeURIComponent(scope.sessionId)}`;
}

function validLineDraft(value: unknown): value is OpnameCountLineDraft {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const draft = value as Partial<OpnameCountLineDraft>;
  return typeof draft.qty === 'string'
    && draft.qty.length <= MAX_QTY_LENGTH
    && typeof draft.note === 'string'
    && draft.note.length <= MAX_NOTE_LENGTH
    && typeof draft.zeroConfirmed === 'boolean'
    && typeof draft.key === 'string'
    && draft.key.length > 0
    && draft.key.length <= MAX_KEY_LENGTH
    && Number.isInteger(draft.sessionVersion)
    && (draft.sessionVersion ?? 0) > 0
    && Number.isInteger(draft.lineVersion)
    && (draft.lineVersion ?? 0) > 0
    && (draft.serverCountedQty === null || (typeof draft.serverCountedQty === 'string' && draft.serverCountedQty.length <= MAX_QTY_LENGTH))
    && typeof draft.savedAt === 'string'
    && Number.isFinite(Date.parse(draft.savedAt));
}

function validLines(value: unknown): value is Record<string, OpnameCountLineDraft> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  return Object.entries(value).every(([lineId, draft]) => lineId.length > 0 && lineId.length <= MAX_KEY_LENGTH && validLineDraft(draft));
}

function sameScope(left: OpnameCountDraftScope, right: OpnameCountDraftScope): boolean {
  return left.userId === right.userId
    && left.deviceId === right.deviceId
    && left.locationId === right.locationId
    && left.sessionId === right.sessionId;
}

export function opnameCountDraftHasContent(draft: Pick<OpnameCountLineDraft, 'qty' | 'note' | 'zeroConfirmed'>): boolean {
  return draft.qty.trim() !== '' || draft.note.trim() !== '' || draft.zeroConfirmed;
}

export function writeOpnameCountDraft(storage: KeyValueStorage, scope: OpnameCountDraftScope, lines: Record<string, OpnameCountLineDraft>): void {
  if (!validScope(scope) || !validLines(lines)) throw new Error('opname count draft payload invalid');
  const stored: StoredOpnameCountDraft = {
    version: 1,
    scope: { ...scope },
    lines: Object.fromEntries(Object.entries(lines).map(([lineId, draft]) => [lineId, { ...draft }])),
  };
  storage.setItem(opnameCountDraftStorageKey(scope), JSON.stringify(stored));
}

export function readOpnameCountDraft(storage: KeyValueStorage, scope: OpnameCountDraftScope): StoredOpnameCountDraft | null {
  if (!validScope(scope)) return null;
  const key = opnameCountDraftStorageKey(scope);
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
  const candidate = parsed as Partial<StoredOpnameCountDraft>;
  if (candidate.version !== 1
    || typeof candidate.scope !== 'object'
    || candidate.scope === null
    || !validScope(candidate.scope)
    || !sameScope(candidate.scope, scope)
    || !validLines(candidate.lines)) {
    storage.removeItem(key);
    return null;
  }
  return candidate as StoredOpnameCountDraft;
}

export function clearOpnameCountDraft(storage: KeyValueStorage, scope: OpnameCountDraftScope): void {
  if (!validScope(scope)) return;
  storage.removeItem(opnameCountDraftStorageKey(scope));
}

export function removeOpnameCountLineDraft(storage: KeyValueStorage, scope: OpnameCountDraftScope, lineId: string): void {
  const stored = readOpnameCountDraft(storage, scope);
  if (stored === null) return;
  const lines = { ...stored.lines };
  delete lines[lineId];
  if (Object.keys(lines).length === 0) clearOpnameCountDraft(storage, scope);
  else writeOpnameCountDraft(storage, scope, lines);
}

export function restoreOpnameCountDraft(storage: KeyValueStorage, scope: OpnameCountDraftScope, detail: OpnameSessionDetail): RestoredOpnameCountDraft | null {
  const stored = readOpnameCountDraft(storage, scope);
  if (stored === null) return null;
  const detailLines = new Map(detail.lines.map((line) => [line.id, line]));
  const lines: Record<string, OpnameCountLineDraft> = {};
  let restoredLineCount = 0;
  let droppedStaleLineCount = 0;
  let savedAt: string | null = null;
  for (const [lineId, draft] of Object.entries(stored.lines)) {
    const serverLine = detailLines.get(lineId);
    const fresh = detail.status === 'counting'
      && serverLine !== undefined
      && serverLine.state !== 'posted'
      && detail.version === draft.sessionVersion
      && serverLine.version === draft.lineVersion
      && (serverLine.countedQty ?? null) === draft.serverCountedQty;
    if (!fresh) {
      droppedStaleLineCount += 1;
      continue;
    }
    lines[lineId] = { ...draft };
    restoredLineCount += 1;
    if (savedAt === null || draft.savedAt > savedAt) savedAt = draft.savedAt;
  }
  return { lines, restoredLineCount, droppedStaleLineCount, savedAt };
}
