export interface ReversalChainShape {
  reversalOf: string | null;
  correctionOf: string | null;
}

export function formatMinorString(value: string): string {
  if (!/^-?\d+$/u.test(value)) return '—';
  const negative = value.startsWith('-');
  const digits = (negative ? value.slice(1) : value).replace(/^0+(?=\d)/u, '');
  const padded = digits.padStart(3, '0');
  const integer = padded.slice(0, -2);
  const fraction = padded.slice(-2);
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/gu, '.');
  return `${negative ? '-' : ''}Rp${grouped},${fraction}`;
}

export function journalReversalChainLabel(journal: ReversalChainShape): string {
  if (journal.reversalOf !== null) return `reversal dari ${journal.reversalOf}`;
  if (journal.correctionOf !== null) return `koreksi dari ${journal.correctionOf}`;
  return 'jurnal asli';
}

export type DrawerDecisionSubmission =
  | { ok: true; body: { cashSessionId: number; decision: 'accept_short' | 'accept_over' | 'no_variance'; reason: string; idempotencyKey: string; approval?: { approvalId: string; code: string } } }
  | { ok: false; error: string };

/** Input hygiene only; decision authorization, sign validation, approval consumption, and audit remain server-owned. */
export function drawerVarianceDecisionSubmission(input: {
  cashSessionId: number;
  varianceMinor: string;
  decision: string;
  reason: string;
  approvalCode: string;
  approvalId?: string;
  idempotencyKey: string;
}): DrawerDecisionSubmission {
  if (!/^-?\d+$/u.test(input.varianceMinor)) return { ok: false, error: 'Selisih kas tidak valid.' };
  if (input.decision !== 'accept_short' && input.decision !== 'accept_over' && input.decision !== 'no_variance') {
    return { ok: false, error: 'Pilih keputusan selisih kas.' };
  }
  const negative = input.varianceMinor.startsWith('-') && input.varianceMinor !== '-0';
  const positive = /^[1-9]/u.test(input.varianceMinor);
  if ((input.decision === 'accept_short' && !negative) || (input.decision === 'accept_over' && !positive)) {
    return { ok: false, error: 'Keputusan tidak cocok dengan tanda selisih kas.' };
  }
  const reason = input.reason.trim();
  if (reason.length === 0) return { ok: false, error: 'Alasan keputusan wajib diisi.' };
  const approvalCode = input.approvalCode.trim();
  if (approvalCode.length > 0 && !/^[A-Za-z0-9-]{6,80}$/u.test(approvalCode)) {
    return { ok: false, error: 'Format kode approval tidak valid.' };
  }
  const result: { cashSessionId: number; decision: 'accept_short' | 'accept_over' | 'no_variance'; reason: string; idempotencyKey: string; approval?: { approvalId: string; code: string } } = {
    cashSessionId: input.cashSessionId,
    decision: input.decision,
    reason,
    idempotencyKey: input.idempotencyKey,
  };
  if (approvalCode.length > 0) {
    const approvalId = input.approvalId?.trim() ?? '';
    if (approvalId.length === 0) return { ok: false, error: 'Approval ID wajib diisi bersama kode approval.' };
    result.approval = { approvalId, code: approvalCode };
  }
  return { ok: true, body: result };
}

export function accountingPermissionError(error: { status?: number; message?: string }): string {
  if (error.status === 401) return 'Sesi tidak valid. Silakan masuk kembali.';
  if (error.status === 403) return 'Akun ini tidak punya izin membaca accounting. Minta owner/admin memeriksa hak akses.';
  return 'Gagal memuat data accounting.';
}

export function drawerDecisionLabel(decision: string): string {
  if (decision === 'accept_short') return 'terima kekurangan kas';
  if (decision === 'accept_over') return 'terima kelebihan kas';
  return 'tidak ada selisih';
}
