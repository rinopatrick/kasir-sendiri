import type { FormEvent } from 'react';
import type { CustomerFilters, CustomerListItem, CustomerTier, CustomerType } from '../../customer-api.ts';
import { customerSearchFromRoute, customerStatusLabel } from '../customer-model.ts';

function fieldValue(form: FormData, key: string): string | undefined {
  const value = form.get(key);
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

export function CustomerList(props: {
  rows: CustomerListItem[];
  filters: CustomerFilters;
  types: CustomerType[];
  tiers: CustomerTier[];
  state: 'loading' | 'error' | 'empty' | 'data';
  error: string | null;
  notice: string | null;
  canWrite: boolean;
  busy: boolean;
  onFilters(filters: CustomerFilters): void;
  onRetry(): void;
  onCreate(input: Record<string, unknown>): void;
}) {
  function submitFilters(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    props.onFilters({
      q: fieldValue(form, 'q'), tier: fieldValue(form, 'tier'), status: fieldValue(form, 'status'),
      hold: fieldValue(form, 'hold'), credit: fieldValue(form, 'credit'), verification: fieldValue(form, 'verification'),
    } as CustomerFilters);
  }
  function submitCreate(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    props.onCreate({
      displayName: fieldValue(form, 'displayName'), typeKey: fieldValue(form, 'typeKey') ?? 'individual',
      tierCode: fieldValue(form, 'tierCode'), phone: fieldValue(form, 'phone'), email: fieldValue(form, 'email'),
      notes: fieldValue(form, 'notes'), source: 'admin',
    });
  }
  const filterKey = customerSearchFromRoute({ section: 'list', filters: props.filters, notice: null });
  const activeTypes = props.types.filter((type) => type.active);
  const activeTiers = props.tiers.filter((tier) => tier.active);
  const defaultCreateTier = activeTiers.find((tier) => tier.isDefault)?.code ?? activeTiers[0]?.code ?? '';
  return <section className="customer-list-panel" aria-labelledby="customer-list-title">
    <div className="customer-panel-heading">
      <div><h1 id="customer-list-title">Pelanggan</h1><p>Master customer, kontak, type, tier, dan status kredit.</p></div>
    </div>
    {props.notice && <p className="error-banner" role="alert">{props.notice}</p>}
    <form key={filterKey} className="customer-filter-form" onSubmit={submitFilters} aria-label="Filter customer">
      <label>Cari<input name="q" defaultValue={props.filters.q ?? ''} placeholder="nama, kode, atau telepon" /></label>
      <label>Tier<select name="tier" defaultValue={props.filters.tier ?? ''}><option value="">Semua tier</option>{props.tiers.map((tier) => <option key={tier.code} value={tier.code}>{tier.name}</option>)}</select></label>
      <label>Status<select name="status" defaultValue={props.filters.status ?? ''}><option value="">Semua status</option><option value="active">Aktif</option><option value="inactive">Nonaktif</option><option value="archived">Arsip</option><option value="merged">Merged</option></select></label>
      <label>Hold<select name="hold" defaultValue={props.filters.hold ?? ''}><option value="">Semua hold</option><option value="active">Hold aktif</option><option value="inactive">Tanpa hold</option></select></label>
      <label>Kredit<select name="credit" defaultValue={props.filters.credit ?? ''}><option value="">Semua kredit</option><option value="enabled">Kredit aktif</option><option value="disabled">Kredit nonaktif</option></select></label>
      <label>Verifikasi<select name="verification" defaultValue={props.filters.verification ?? ''}><option value="">Semua verifikasi</option><option value="verified">Terverifikasi</option><option value="unverified">Belum verifikasi</option></select></label>
      <button type="submit" className="primary-action">Terapkan</button>
      <a className="button-link" href="#/pelanggan">Reset</a>
    </form>

    {props.canWrite && <details className="customer-create-panel">
      <summary>Tambah customer</summary>
      <form onSubmit={submitCreate} className="customer-edit-grid">
        <label>Nama display<input name="displayName" required /></label>
        <label>Type<select name="typeKey" defaultValue="individual">{activeTypes.map((type) => <option key={type.key} value={type.key}>{type.name}</option>)}</select></label>
        <label>Tier<select name="tierCode" defaultValue={defaultCreateTier}>{activeTiers.map((tier) => <option key={tier.code} value={tier.code}>{tier.name}</option>)}</select></label>
        <label>Telepon<input name="phone" /></label>
        <label>Email<input name="email" type="email" /></label>
        <label className="wide">Catatan internal<textarea name="notes" rows={2} /></label>
        <button type="submit" className="primary-action" disabled={props.busy}>Simpan customer</button>
      </form>
    </details>}

    {props.state === 'loading' && <div className="customer-skeleton" role="status">Memuat daftar customer…</div>}
    {props.state === 'error' && <div className="empty-state customer-error-state"><p>{props.error}</p><button type="button" onClick={props.onRetry}>Coba lagi</button></div>}
    {props.state === 'empty' && <div className="empty-state"><p>Belum ada customer yang cocok dengan filter ini.</p>{props.canWrite ? <p>Gunakan tindakan <strong>Tambah customer</strong> di atas untuk membuat master baru.</p> : <p>Minta admin berpermission untuk menambah customer.</p>}</div>}
    {props.state === 'data' && <div className="table-scroll"><table className="dense-table customer-table">
      <thead><tr><th>Customer</th><th>Type/Tier</th><th>Kontak</th><th>Kredit</th><th>Status</th><th>Aksi</th></tr></thead>
      <tbody>{props.rows.map((customer) => {
        const search = customerSearchFromRoute({ section: 'detail', customerId: customer.id, tab: 'ringkasan', filters: props.filters, notice: null });
        return <tr key={customer.id}>
          <td data-label="Customer"><strong>{customer.displayName}</strong><br /><span>{customer.code}</span></td>
          <td data-label="Type/Tier">{customer.typeName ?? props.types.find((type) => type.key === customer.typeKey)?.name ?? customer.typeKey}<br /><span>{customer.tierName ?? props.tiers.find((tier) => tier.code === customer.tierCode)?.name ?? 'Tanpa tier'}</span></td>
          <td data-label="Kontak">{customer.phone ?? '—'}<br /><span>{customer.email ?? ''}</span></td>
          <td data-label="Kredit"><span className={customer.creditEnabled ? 'status-badge credit-on' : 'status-badge credit-off'}>{customer.creditEnabled ? 'Kredit aktif' : 'Kredit nonaktif'}</span><br /><span className={customer.holdActive ? 'status-badge hold-on' : 'status-badge hold-off'}>{customer.holdActive ? 'HOLD manual' : 'Tanpa hold'}</span></td>
          <td data-label="Status"><span className="status-badge neutral">{customer.verificationStatus === 'verified' ? 'Terverifikasi' : 'Belum verifikasi'}</span><br /><span className="status-badge neutral">{customerStatusLabel(customer.status)}</span></td>
          <td data-label="Aksi"><a href={`#/pelanggan?${search}`}>Buka detail</a></td>
        </tr>;
      })}</tbody>
    </table></div>}
  </section>;
}
