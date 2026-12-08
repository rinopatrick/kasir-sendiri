export interface OpnameLine {
  id: string; itemId: number; lineNo: number; state: string; version: number; unitSnapshot: string;
  finalObservationId: string | null; reasonCode: string | null; reviewNote: string | null;
  countedQty?: string; bookQty?: string; varianceQty?: string; currentStock?: string; unitCostMinor?: string; varianceAmountMinor?: string;
}
export interface OpnameSessionSummary { sessionId: string; documentNo: string; locationId: number; status: string; countMode: string; version: number; createdAt: string; updatedAt: string; lineCount: number; countedLineCount: number }
export interface OpnameSessionDetail extends OpnameSessionSummary { lines: OpnameLine[]; acceptedLineCount: number; excludedLineCount: number; initialMovementHighwaterId?: number; reviewPayloadHash?: string | null; totalAbsoluteVarianceMinor?: string }
export interface OpnameCapabilities { read: boolean; create: boolean; count: boolean; review: boolean; post: boolean; cancel: boolean }

const COUNT_PATTERN = /^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,6})?$/;
export function canonicalCountInput(value: string): string | null {
  const trimmed = value.trim();
  return COUNT_PATTERN.test(trimmed) ? trimmed : null;
}
export function countInputProblem(value: string, zeroConfirmed: boolean): 'missing' | 'invalid' | 'zero-confirmation-required' | null {
  if (value.trim() === '') return 'missing';
  const canonical = canonicalCountInput(value);
  if (canonical === null) return 'invalid';
  return exactQtyZero(canonical) && !zeroConfirmed ? 'zero-confirmation-required' : null;
}
export function opnameCapabilities(permissions: readonly string[]): OpnameCapabilities {
  const has = (key: string) => permissions.includes(key);
  return {
    read: has('inventory.opname.read'),
    create: has('inventory.opname.create'), count: has('inventory.opname.count'), review: has('inventory.opname.review'),
    post: has('inventory.opname.post'), cancel: has('inventory.opname.cancel'),
  };
}
export function visibleBookkeeping(line: OpnameLine, countMode: string, stockRead: boolean, costRead: boolean): { bookQty: string | null; varianceQty: string | null; unitCostMinor: string | null; varianceAmountMinor: string | null } {
  const bookVisible = stockRead;
  return {
    bookQty: bookVisible ? line.bookQty ?? null : null,
    varianceQty: bookVisible ? line.varianceQty ?? null : null,
    unitCostMinor: costRead ? line.unitCostMinor ?? null : null,
    varianceAmountMinor: costRead ? line.varianceAmountMinor ?? null : null,
  };
}
export function opnameErrorState(error: { code?: string } | null): 'unknown-network'|'conflict'|'approval-required'|'approval-invalid'|'forbidden'|'incomplete-count'|'invalid'|'generic' {
  if (error === null) return 'unknown-network';
  if (error.code === 'stale_version' || error.code === 'opname_stale_version' || error.code === 'opname_version_conflict' || error.code === 'invalid_state' || error.code === 'opname_invalid_state') return 'conflict';
  if (error.code === 'approval_required') return 'approval-required';
  if (error.code === 'approval_invalid') return 'approval-invalid';
  if (error.code === 'forbidden') return 'forbidden';
  if (error.code === 'opname_incomplete_count') return 'incomplete-count';
  if (error.code === 'opname_count_invalid' || error.code === 'opname_count_scale_invalid' || error.code === 'invalid_request') return 'invalid';
  return 'generic';
}
export function opnameErrorCopy(error: { code?: string } | null, genericCopy: () => string): string {
  const state = opnameErrorState(error);
  if (state === 'unknown-network') return 'Hasil jaringan tidak diketahui. Jangan isi ulang qty; tekan simpan ulang agar idempotency key yang sama dipakai.';
  if (state === 'conflict') return 'Versi sesi berubah. Muat ulang sesi sebelum melanjutkan.';
  if (state === 'approval-required') return 'Posting membutuhkan persetujuan. Permintaan sudah disiapkan server; buka modul Persetujuan.';
  if (state === 'approval-invalid') return `Approval tidak dapat dipakai: ${error instanceof Error ? error.message : 'status tidak valid'}. Periksa status approved/expired/rejected/cancelled dan payload exact sebelum posting ulang.`;
  if (state === 'forbidden') return 'Server menolak aksi ini karena hak akses tidak cukup.';
  if (state === 'incomplete-count') return 'Masih ada baris belum dihitung. Kosong bukan nol.';
  if (state === 'invalid') return 'Qty harus desimal canonical tanpa tanda, maksimal 6 digit pecahan.';
  return genericCopy();
}
export function countProgress(session: { lineCount: number; countedLineCount: number }): string {
  return `${session.countedLineCount}/${session.lineCount}`;
}
function exactQtyZero(value: string): boolean {
  return /^-?0(?:\.0+)?$/.test(value);
}
export function valuationTotalState(lines: readonly OpnameLine[], totalAbsoluteVarianceMinor: string | undefined): 'hidden'|'unavailable'|'available' {
  if (totalAbsoluteVarianceMinor === undefined) return 'hidden';
  const incomplete = lines.some((line) => line.varianceQty !== undefined && !exactQtyZero(line.varianceQty) && line.varianceAmountMinor === undefined);
  return incomplete ? 'unavailable' : 'available';
}
