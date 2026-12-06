import { useEffect, useMemo, useRef, useState } from 'react';
import { humanizeApiError } from '../../auth.ts';
import { PERMISSION_DEFINITIONS } from '../../../identity/permission-registry.ts';
import type { PermissionEffect } from '../../types.ts';
import {
  buildPermissionPatch,
  permissionChangeError,
  permissionDiff,
  permissionEffectLabel,
  type PermissionEditorEffect,
} from './admin-model.ts';

interface PermissionMatrixEditorProps {
  title: string;
  description: string;
  baseline: Record<string, PermissionEffect>;
  assignablePermissionKeys: readonly string[];
  canEdit: boolean;
  busy: boolean;
  resetKey: string;
  onSubmit: (patch: Record<string, PermissionEffect | null>, reason: string, diff: ReturnType<typeof permissionDiff>) => Promise<void>;
}

function draftValue(value: PermissionEffect | undefined): PermissionEditorEffect {
  return value ?? 'unset';
}

/**
 * Shared tri-state permission matrix. It deliberately edits only explicit
 * allow/deny entries; the server remains responsible for registry validation,
 * anti-escalation, auth-version invalidation, and audit. The visible old→new
 * diff is the exact patch shape that will be submitted.
 */
export function PermissionMatrixEditor({
  title,
  description,
  baseline,
  assignablePermissionKeys,
  canEdit,
  busy,
  resetKey,
  onSubmit,
}: PermissionMatrixEditorProps) {
  const [draft, setDraft] = useState<Record<string, PermissionEffect>>({ ...baseline });
  const [reason, setReason] = useState('');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const noticeRef = useRef<HTMLParagraphElement | null>(null);
  const lastResetKey = useRef(resetKey);

  useEffect(() => {
    setDraft({ ...baseline });
    setReason('');
    setError(null);
    if (lastResetKey.current !== resetKey) {
      setNotice(null);
      setQuery('');
      lastResetKey.current = resetKey;
    }
  }, [baseline, resetKey]);

  useEffect(() => {
    if (notice !== null) noticeRef.current?.focus();
  }, [notice]);

  const diff = permissionDiff(baseline, draft);
  const assignable = useMemo(() => new Set(assignablePermissionKeys), [assignablePermissionKeys]);
  const definitions = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (needle === '') return PERMISSION_DEFINITIONS;
    return PERMISSION_DEFINITIONS.filter((definition) => definition.key.toLowerCase().includes(needle) || definition.description.toLowerCase().includes(needle));
  }, [query]);
  const editorBusy = busy || submitting;

  function setEffect(key: string, value: PermissionEditorEffect): void {
    setNotice(null);
    setError(null);
    setDraft((current) => {
      const next = { ...current };
      if (value === 'unset') delete next[key];
      else next[key] = value;
      return next;
    });
  }

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const validationError = permissionChangeError(diff, reason);
    if (validationError !== null) {
      setError(validationError);
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await onSubmit(buildPermissionPatch(diff), reason.trim(), diff);
      setNotice('Perubahan permission tersimpan dan teraudit oleh server.');
    } catch (err) {
      setError(humanizeApiError(err, 'Perubahan permission belum tersimpan. Periksa isian, lalu coba lagi.'));
    } finally {
      setSubmitting(false);
    }
  }

  return <section className="admin-subpanel" aria-labelledby={`${resetKey}-permission-title`}>
    <h3 id={`${resetKey}-permission-title`}>{title}</h3>
    <p className="admin-copy">{description}</p>
    <form className="admin-filter-form" onSubmit={(event) => event.preventDefault()}>
      <label>Saring permission<input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="contoh: sale atau auth" /></label>
    </form>
    <div className="permission-matrix-scroll" tabIndex={0} role="region" aria-label="Daftar permission yang dapat digulir">
      <table className="dense-table small permission-matrix">
        <thead><tr><th>Permission</th><th>Keterangan</th><th>Nilai</th></tr></thead>
        <tbody>{definitions.map((definition) => {
          const current = draftValue(draft[definition.key]);
          const before = draftValue(baseline[definition.key]);
          const mayAssign = assignable.has(definition.key);
          return <tr key={definition.key} className={current !== before ? 'permission-row-changed' : undefined}>
            <td><code>{definition.key}</code>{definition.status === 'reserved-future' ? <span className="muted"> · cadangan</span> : null}</td>
            <td>{definition.description}</td>
            <td>{canEdit ? <select
              aria-label={`Nilai ${definition.key}`}
              value={current}
              disabled={editorBusy || !mayAssign}
              title={mayAssign ? undefined : 'Anda tidak effective-allow permission ini; server anti-eskalasi akan menolak perubahannya.'}
              onChange={(event) => setEffect(definition.key, event.target.value as PermissionEditorEffect)}
            >
              <option value="unset">tidak diatur</option>
              <option value="allow">izin</option>
              <option value="deny">tolak</option>
            </select> : permissionEffectLabel(current)}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    {definitions.length === 0 && <p className="empty-state">Tidak ada permission yang cocok dengan saringan.</p>}
    {canEdit ? <form className="admin-form" onSubmit={submit}>
      <p className="field-help">Baris yang tidak Anda effective-allow dikunci sebagai petunjuk anti-eskalasi. Server tetap memeriksa ulang setiap key saat menyimpan.</p>
      {diff.length > 0 && <div className="diff-preview" aria-live="polite">
        <h4>Diff sebelum → sesudah</h4>
        <table className="dense-table small"><thead><tr><th>Permission</th><th>Sebelum</th><th>Sesudah</th></tr></thead>
          <tbody>{diff.map((entry) => <tr key={entry.key}><td><code>{entry.key}</code></td><td>{permissionEffectLabel(entry.before)}</td><td>{permissionEffectLabel(entry.after)}</td></tr>)}</tbody>
        </table>
      </div>}
      <label>Alasan perubahan permission<input value={reason} onChange={(event) => { setReason(event.target.value); setNotice(null); }} maxLength={500} required /></label>
      <button type="submit" disabled={editorBusy || diff.length === 0}>{submitting ? 'Menyimpan…' : 'Simpan diff permission'}</button>
    </form> : <p className="field-help">Matrix ini read-only untuk akun atau role yang sedang dipilih.</p>}
    {error && <p className="error-banner" role="alert">{error}</p>}
    {notice && <p ref={noticeRef} className="success-banner" role="status" tabIndex={-1}>{notice}</p>}
  </section>;
}
