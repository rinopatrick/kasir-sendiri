import { ApiError } from '../../types.ts';
import { rupiahExactMinor } from '../../format.ts';
import type { FraudExactKind, FraudFindingDetail, FraudFindingFilter, FraudFindingSource, FraudReviewDisposition, FraudSeverity } from '../../fraud-api.ts';

export const FRAUD_DETECTIVE_COPY = 'Temuan anti-fraud adalah sinyal detektif untuk investigasi, bukan bukti final atau keputusan bersalah.';
export const FRAUD_IMMUTABLE_COPY = 'Evidence, findings, dan review bersifat append-only: tidak dapat diedit atau dihapus dari UI ini.';

export function fraudExactValueLabel(kind: FraudExactKind | null | undefined, value: string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  if (kind === 'money_minor') return rupiahExactMinor(value);
  if (kind === 'percent') return `${value}%`;
  return value;
}

export function fraudSeverityLabel(severity: FraudSeverity | string): string {
  return severity === 'critical' ? 'kritis' : 'peringatan';
}

export function fraudCoverageLabel(coverage: string | null | undefined): string {
  if (coverage === 'complete') return 'lengkap';
  if (coverage === 'partial') return 'partial';
  return 'tidak tersedia';
}

export function fraudReviewDispositionLabel(disposition: FraudReviewDisposition | string): string {
  switch (disposition) {
    case 'acknowledged': return 'diakui';
    case 'investigating': return 'dalam investigasi';
    case 'explained': return 'terjelaskan';
    case 'escalated': return 'dieskalasi';
    default: return disposition;
  }
}

export interface FraudFindingGroupInput {
  id: number;
  ruleId: string;
  severity: FraudSeverity;
  coverage: string;
  firstObservedAt: string;
}

export interface FraudFindingGroup<T extends FraudFindingGroupInput = FraudFindingGroupInput> {
  key: string;
  day: string;
  severity: FraudSeverity;
  ruleId: string;
  items: T[];
}

function severityRank(severity: FraudSeverity): number {
  return severity === 'critical' ? 0 : 1;
}

/** Groups the already server-filtered queue by UTC day, severity, and rule without changing evidence ordering inside each group. */
export function groupFraudFindings<T extends FraudFindingGroupInput>(items: readonly T[]): Array<FraudFindingGroup<T>> {
  const groups = new Map<string, FraudFindingGroup<T>>();
  for (const item of items) {
    const day = item.firstObservedAt.slice(0, 10);
    const key = `${day}|${item.severity}|${item.ruleId}`;
    const existing = groups.get(key);
    if (existing !== undefined) {
      existing.items.push(item);
    } else {
      groups.set(key, { key, day, severity: item.severity, ruleId: item.ruleId, items: [item] });
    }
  }
  return [...groups.values()].sort((a, b) =>
    b.day.localeCompare(a.day)
    || severityRank(a.severity) - severityRank(b.severity)
    || a.ruleId.localeCompare(b.ruleId),
  );
}

export interface FraudFindingFilterDraft {
  severity: string;
  ruleId: string;
  actorUserId: string;
  locationId: string;
  deviceId: string;
  sourceType: string;
  sourceId: string;
  date: string;
}

export const emptyFraudFindingFilterDraft: FraudFindingFilterDraft = Object.freeze({
  severity: '',
  ruleId: '',
  actorUserId: '',
  locationId: '',
  deviceId: '',
  sourceType: '',
  sourceId: '',
  date: '',
});

export type FraudFindingFilterSerialization =
  | { ok: true; filter: FraudFindingFilter }
  | { ok: false; error: string };

function validIsoDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
}

/** Client input hygiene for queue filters; permission, location scoping, caps, and non-enumeration stay server-owned. */
export function serializeFraudFindingFilterDraft(draft: FraudFindingFilterDraft): FraudFindingFilterSerialization {
  const labels: Array<[keyof Omit<FraudFindingFilterDraft, 'severity' | 'locationId' | 'date'>, string]> = [
    ['ruleId', 'rule'],
    ['actorUserId', 'actor'],
    ['deviceId', 'device'],
    ['sourceType', 'tipe sumber'],
    ['sourceId', 'ID sumber'],
  ];
  const normalized: Partial<Record<keyof FraudFindingFilterDraft, string>> = {};
  for (const [key, label] of labels) {
    const value = draft[key].trim();
    if (value.length > 500) return { ok: false, error: `Filter ${label} terlalu panjang.` };
    normalized[key] = value;
  }
  const severity = draft.severity.trim();
  if (severity !== '' && severity !== 'warning' && severity !== 'critical') {
    return { ok: false, error: 'Severity harus warning atau critical.' };
  }
  const locationText = draft.locationId.trim();
  let locationId: number | undefined;
  if (locationText !== '') {
    if (!/^\d+$/u.test(locationText)) return { ok: false, error: 'Filter lokasi harus berupa ID angka positif.' };
    const parsed = Number(locationText);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) return { ok: false, error: 'Filter lokasi harus berupa ID angka positif.' };
    locationId = parsed;
  }
  const date = draft.date.trim();
  if (date !== '' && !validIsoDateOnly(date)) return { ok: false, error: 'Tanggal filter harus valid dalam format YYYY-MM-DD.' };
  const filter: FraudFindingFilter = {};
  if (severity !== '') filter.severity = severity as FraudSeverity;
  if (normalized.ruleId) filter.ruleId = normalized.ruleId;
  if (normalized.actorUserId) filter.actorUserId = normalized.actorUserId;
  if (locationId !== undefined) filter.locationId = locationId;
  if (normalized.deviceId) filter.deviceId = normalized.deviceId;
  if (normalized.sourceType) filter.sourceType = normalized.sourceType;
  if (normalized.sourceId) filter.sourceId = normalized.sourceId;
  if (date !== '') filter.date = date;
  return { ok: true, filter };
}

/** Reads exact supported deep-link/filter keys and ignores unknown query state rather than inventing another contract. */
export function fraudFilterDraftFromSearch(search: string): FraudFindingFilterDraft {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  return {
    severity: params.get('severity') ?? '',
    ruleId: params.get('ruleId') ?? '',
    actorUserId: params.get('actorUserId') ?? '',
    locationId: params.get('locationId') ?? '',
    deviceId: params.get('deviceId') ?? '',
    sourceType: params.get('sourceType') ?? '',
    sourceId: params.get('sourceId') ?? '',
    date: params.get('date') ?? '',
  };
}

export interface FraudDigestCoverageInput {
  completeness: 'complete' | 'incomplete';
  coverage: 'complete' | 'partial' | 'unavailable';
  totals: { findings: number; warning: number; critical: number };
}

export function digestCoverageCopy(digest: FraudDigestCoverageInput): string {
  if (digest.completeness === 'complete' && digest.coverage === 'complete') {
    return 'Cakupan scan lengkap untuk hari digest ini.';
  }
  if (digest.coverage === 'partial') {
    return 'Cakupan digest partial/belum lengkap; jumlah temuan bukan bukti nol dan tidak boleh dibaca sebagai kondisi bersih.';
  }
  return 'Cakupan digest belum lengkap atau tidak tersedia; jumlah temuan bukan bukti nol dan tidak boleh dibaca sebagai kondisi bersih.';
}

export function digestZeroStateCopy(digest: FraudDigestCoverageInput): string | null {
  if (digest.totals.findings !== 0) return null;
  if (digest.completeness !== 'complete' || digest.coverage !== 'complete') return null;
  return 'Cakupan scan lengkap; tidak ada temuan pada hari digest ini.';
}

export interface FraudSourceViewModel {
  sourceType: string;
  sourceId: string;
  sourceGeneration: string;
  sourceRole: string;
  state: 'allowed' | 'redacted' | 'unavailable';
  explanation: string | null;
  href: string | null;
  linkLabel: string | null;
}

function sourceIsCostEvidence(source: FraudFindingSource): boolean {
  const text = `${source.sourceType} ${source.sourceRole} ${source.redactionReason ?? ''}`.toLowerCase();
  return text.includes('cost') || text.includes('hpp') || text.includes('margin') || source.sourceType === 'inventory_movement';
}

function sourcePermissionLink(source: FraudFindingSource, capabilities: { canReadAudit: boolean; canReadApprovals: boolean }): { href: string | null; label: string | null } {
  if (source.access !== undefined && source.access !== 'allowed') return { href: null, label: null };
  if (source.href !== undefined) return { href: source.href, label: `Buka sumber ${source.sourceType} ${source.sourceId}` };
  if (source.sourceType === 'approval' && capabilities.canReadApprovals) {
    return { href: `#/approvals?focus=${encodeURIComponent(source.sourceId)}`, label: `Buka approval ${source.sourceId}` };
  }
  if ((source.sourceType === 'audit_event' || source.sourceType === 'audit') && capabilities.canReadAudit) {
    return { href: `#/audit?objectType=${encodeURIComponent('audit_event')}&objectId=${encodeURIComponent(source.sourceId)}`, label: `Buka event audit ${source.sourceId}` };
  }
  return { href: null, label: null };
}

export interface FraudFindingDetailViewModel {
  observedLabel: string;
  thresholdLabel: string;
  coverageLabel: string;
  severityLabel: string;
  policyVersionLabel: string;
  detectiveCopy: string;
  immutabilityCopy: string;
  costEvidenceState: 'visible' | 'redacted' | 'not-applicable';
  auditAccessState: 'visible' | 'unavailable' | 'empty';
  sources: FraudSourceViewModel[];
  latestReviewId: number | null;
}

export function fraudFindingDetailViewModel(
  detail: FraudFindingDetail,
  capabilities: { canReadCost: boolean; canReadAudit: boolean; canReadApprovals: boolean },
): FraudFindingDetailViewModel {
  const sources = detail.sources.map((source) => {
    const state = source.access ?? 'allowed';
    const link = sourcePermissionLink(source, capabilities);
    return {
      sourceType: source.sourceType,
      sourceId: source.sourceId,
      sourceGeneration: source.sourceGeneration,
      sourceRole: source.sourceRole,
      state,
      explanation: state === 'allowed'
        ? null
        : source.redactionReason ?? 'Sumber tidak tersedia untuk hak akses akun ini; keberadaan detail sumber sengaja tidak dibuka.',
      href: state === 'allowed' ? link.href : null,
      linkLabel: state === 'allowed' ? link.label : null,
    };
  });
  const costSources = detail.sources.filter(sourceIsCostEvidence);
  const costEvidenceState = costSources.length === 0
    ? 'not-applicable'
    : !capabilities.canReadCost || costSources.some((source) => source.access === 'redacted' || /cost|hpp/i.test(source.redactionReason ?? ''))
      ? 'redacted'
      : 'visible';
  const latestReview = detail.reviews.length === 0 ? null : detail.reviews[detail.reviews.length - 1];
  return {
    observedLabel: fraudExactValueLabel(detail.observedKind, detail.observedValue),
    thresholdLabel: fraudExactValueLabel(detail.thresholdKind, detail.thresholdValue),
    coverageLabel: fraudCoverageLabel(detail.coverage),
    severityLabel: fraudSeverityLabel(detail.severity),
    policyVersionLabel: detail.policyVersion === null || detail.policyVersion === undefined ? 'tidak tersedia' : `v${detail.policyVersion}`,
    detectiveCopy: FRAUD_DETECTIVE_COPY,
    immutabilityCopy: FRAUD_IMMUTABLE_COPY,
    costEvidenceState,
    auditAccessState: capabilities.canReadAudit ? ((detail.auditTimeline?.length ?? 0) === 0 ? 'empty' : 'visible') : 'unavailable',
    sources,
    latestReviewId: latestReview?.id ?? null,
  };
}

export type FraudReviewSubmission =
  | { ok: true; body: { disposition: FraudReviewDisposition; reason: string; expectedPreviousReviewId: number | null } }
  | { ok: false; error: string };

const REVIEW_DISPOSITIONS: readonly FraudReviewDisposition[] = ['acknowledged', 'investigating', 'explained', 'escalated'];

export function fraudReviewSubmission(input: { disposition: string; reason: string; expectedPreviousReviewId: number | null }): FraudReviewSubmission {
  if (!REVIEW_DISPOSITIONS.includes(input.disposition as FraudReviewDisposition)) {
    return { ok: false, error: 'Pilih disposisi review yang valid.' };
  }
  const reason = input.reason.trim();
  if (reason.length === 0) return { ok: false, error: 'Alasan review wajib diisi.' };
  if (reason.length > 500) return { ok: false, error: 'Alasan review maksimal 500 karakter.' };
  return {
    ok: true,
    body: {
      disposition: input.disposition as FraudReviewDisposition,
      reason,
      expectedPreviousReviewId: input.expectedPreviousReviewId,
    },
  };
}

export function fraudReviewErrorCopy(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 409 || error.code === 'conflict') {
      return 'Reviewer lain sudah menyimpan review terbaru. Muat ulang detail; alasan draft Anda tetap tersimpan di layar.';
    }
    if (error.status === 403 || error.code === 'forbidden') {
      return 'Server menolak review karena hak akses atau konteks remote akun tidak cukup. Draft alasan tidak dihapus.';
    }
    if (error.status === 422 || error.code === 'validation' || error.code === 'invalid_request') {
      return `Server menolak validasi review: ${error.message}. Perbaiki alasan/disposisi; draft tidak dihapus.`;
    }
  }
  return 'Review belum tersimpan. Coba lagi; draft alasan tidak dihapus.';
}

export type FraudPolicyActivationSubmission = { ok: true; ownerDecisionRef: string } | { ok: false; error: string };

export function fraudPolicyActivationSubmission(ownerDecisionRef: string): FraudPolicyActivationSubmission {
  const trimmed = ownerDecisionRef.trim();
  if (trimmed.length === 0) return { ok: false, error: 'Referensi keputusan owner wajib diisi.' };
  if (trimmed.length > 500) return { ok: false, error: 'Referensi keputusan owner maksimal 500 karakter.' };
  return { ok: true, ownerDecisionRef: trimmed };
}

export function fraudPolicyErrorCopy(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403 || error.code === 'forbidden') {
      return 'Server menolak perubahan policy karena hak akses, konteks remote, atau validasi owner tidak cukup.';
    }
    if (error.status === 422 || error.code === 'validation' || error.code === 'invalid_request') {
      return `Server menolak validasi policy: ${error.message}`;
    }
  }
  return 'Perubahan policy belum tersimpan. Coba lagi atau muat ulang versi policy.';
}

export function fraudHealthCopy(state: string | null | undefined): string {
  if (state === 'healthy') return 'Scanner sehat.';
  if (state === 'stale') return 'Scanner stale: hasil terakhir kedaluwarsa; jangan tafsirkan antrean sebagai kondisi bersih.';
  if (state === 'failed') return 'Scan terakhir gagal; lihat error health dan jangan tafsirkan antrean sebagai kondisi bersih.';
  return 'Scanner belum pernah berjalan; antrean belum dapat dianggap lengkap.';
}
