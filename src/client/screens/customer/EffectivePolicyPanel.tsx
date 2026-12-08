import { formatPolicyMoneyMinor, policyActionLabel } from '../customer-policy-model.ts';

type Source = 'global' | 'tier' | 'customer';
type Lineage<T> = { kind: 'unlimited' | 'value'; value: T | null; source: Source; sourceId: string };
type ActionLineage = { value: 'allow' | 'warn' | 'block'; source: Source; sourceId: string };
type Effective = {
  creditEnabled?: boolean;
  defaultDueDays?: { value: number; source: Source; sourceId: string };
  dimensions?: Record<string, { limit: Lineage<string | number>; action: ActionLineage }>;
  manualHold?: { effective?: boolean; reason?: string | null };
};

const DIMENSION_LABELS: Record<string, string> = {
  max_outstanding_amount: 'Maksimum outstanding',
  max_open_document_count: 'Maksimum dokumen terbuka',
  max_overdue_days: 'Maksimum hari overdue',
};
function sourceLabel(source: string): string {
  if (source === 'customer') return 'customer';
  if (source === 'tier') return 'tier';
  return 'global';
}
function limitText(dimension: string, limit: Lineage<string | number>): string {
  if (limit.kind === 'unlimited') return 'Tanpa limit';
  if (dimension === 'max_outstanding_amount') return formatPolicyMoneyMinor(String(limit.value));
  return `${limit.value ?? 0}`;
}

export function EffectivePolicyPanel(props: { effectivePolicy: unknown }) {
  const policy = (typeof props.effectivePolicy === 'object' && props.effectivePolicy !== null ? props.effectivePolicy : {}) as Effective;
  const dimensions = Object.entries(policy.dimensions ?? {});
  return <section className="customer-card effective-policy-panel" aria-labelledby="effective-policy-title">
    <h2 id="effective-policy-title">Kebijakan efektif dan lineage</h2>
    <dl className="customer-facts">
      <div><dt>Kredit efektif</dt><dd>{policy.creditEnabled ? 'Aktif' : 'Nonaktif'}</dd></div>
      <div><dt>Default tempo</dt><dd>{policy.defaultDueDays ? `${policy.defaultDueDays.value} hari` : '—'}<br /><span className="status-badge neutral">sumber {sourceLabel(policy.defaultDueDays?.source ?? 'global')}</span></dd></div>
      <div><dt>Hold efektif</dt><dd>{policy.manualHold?.effective ? 'HOLD aktif' : 'Tidak ada hold'}</dd></div>
    </dl>
    <div className="table-scroll"><table className="dense-table small customer-table policy-lineage-table"><thead><tr><th>Dimensi</th><th>Limit efektif</th><th>Sumber limit</th><th>Aksi</th><th>Sumber aksi</th></tr></thead><tbody>
      {dimensions.map(([dimension, row]) => <tr key={dimension}>
        <td data-label="Dimensi">{DIMENSION_LABELS[dimension] ?? dimension}</td>
        <td data-label="Limit efektif"><strong>{limitText(dimension, row.limit)}</strong></td>
        <td data-label="Sumber limit"><span className="status-badge neutral">{sourceLabel(row.limit.source)}</span></td>
        <td data-label="Aksi">{policyActionLabel(row.action.value)}</td>
        <td data-label="Sumber aksi"><span className="status-badge neutral">{sourceLabel(row.action.source)}</span></td>
      </tr>)}
    </tbody></table></div>
    <p className="form-note">Lineage dibaca dari response server. “Tanpa limit” bukan nol; nol literal tetap ditampilkan sebagai angka/nominal nol.</p>
  </section>;
}
