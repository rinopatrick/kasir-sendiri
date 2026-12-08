import { useState, type FormEvent } from 'react';
import type { CustomerTier, CustomerType, GlobalCreditPolicy } from '../../customer-api.ts';
import { CreditPolicyEditor } from './CreditPolicyEditor.tsx';
import { customerEditableNullableText, customerSearchFromRoute, type CustomerSettingsTab } from '../customer-model.ts';

function clean(form: FormData, key: string): string | undefined {
  const value = form.get(key);
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}
function nullableClean(form: FormData, key: string): string | null {
  return customerEditableNullableText(form.get(key));
}

export function TypeTierSettingsPanel(props: {
  tab: CustomerSettingsTab;
  types: CustomerType[];
  tiers: CustomerTier[];
  globalPolicy: GlobalCreditPolicy | null;
  canWrite: boolean;
  canWritePolicy: boolean;
  busy: boolean;
  onCreateType(input: Record<string, unknown>): Promise<boolean>;
  onUpdateType(typeId: string, input: Record<string, unknown>): Promise<boolean>;
  onSaveTier(input: Record<string, unknown>): Promise<boolean>;
  onSaveGlobalPolicy(input: Record<string, unknown>): Promise<boolean>;
  onSaveTierPolicy(tierId: string, input: Record<string, unknown>): Promise<boolean>;
}) {
  const [typeId, setTypeId] = useState<string | null>(null);
  const [tierCode, setTierCode] = useState<string | null>(null);
  const type = props.types.find((row) => row.id === typeId) ?? null;
  const tier = props.tiers.find((row) => row.code === tierCode) ?? null;
  function href(tab: CustomerSettingsTab): string { return `#/pelanggan?${customerSearchFromRoute({ section: 'settings', tab, filters: {}, notice: null })}`; }
  function submitType(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const input = { ...(type === null ? { key: clean(form, 'key') } : {}), name: clean(form, 'name'), description: nullableClean(form, 'description'), sortOrder: Number(clean(form, 'sortOrder') ?? '100'), active: type?.system === true ? type.active : form.get('active') === 'on', reason: clean(form, 'reason') };
    void (type ? props.onUpdateType(type.id, input) : props.onCreateType(input)).then((saved) => { if (saved) { formElement.reset(); setTypeId(null); } });
  }
  function submitTier(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    void props.onSaveTier({ code: clean(form, 'code'), name: clean(form, 'name'), description: nullableClean(form, 'description'), sortOrder: Number(clean(form, 'sortOrder') ?? '100'), active: form.get('active') === 'on' }).then((saved) => { if (saved) { formElement.reset(); setTierCode(null); } });
  }
  return <section className="customer-detail-panel" aria-labelledby="customer-settings-title">
    <div className="customer-panel-heading"><div><h1 id="customer-settings-title">Pengaturan pelanggan</h1><p>Master type dan tier customer. Seed sistem tetap terlihat tetapi tidak diperlakukan seperti data custom.</p></div><a className="button-link" href="#/pelanggan">← Daftar customer</a></div>
    <div className="customer-tabs" role="tablist" aria-label="Pengaturan customer"><a role="tab" aria-selected={props.tab === 'global'} href={href('global')}>Global</a><a role="tab" aria-selected={props.tab === 'tier'} href={href('tier')}>Tier</a><a role="tab" aria-selected={props.tab === 'tipe'} href={href('tipe')}>Tipe</a></div>
    {props.tab === 'global' && (props.globalPolicy === null
      ? <section className="customer-card"><h2>Kebijakan global</h2><p className="compact-empty">Kebijakan global belum termuat. Muat ulang bila server baru saja disegarkan.</p></section>
      : <CreditPolicyEditor level="global" title="Kebijakan kredit global" globalPolicy={props.globalPolicy} canWritePolicy={props.canWritePolicy} busy={props.busy} onSave={props.onSaveGlobalPolicy} />)}
    {props.tab === 'tier' && <section className="customer-card"><h2>Master tier</h2>
      <div className="table-scroll"><table className="dense-table small customer-table"><thead><tr><th>Kode</th><th>Nama</th><th>Status</th><th>Keterangan</th>{props.canWrite && <th>Aksi</th>}</tr></thead><tbody>{props.tiers.map((row) => <tr key={row.id}><td data-label="Kode"><strong>{row.code}</strong>{row.system && <span className="status-badge protected">Sistem</span>}{row.isDefault && <span className="status-badge neutral">Default</span>}</td><td data-label="Nama">{row.name}</td><td data-label="Status"><span className="status-badge neutral">{row.active ? 'Aktif' : 'Nonaktif'}</span></td><td data-label="Keterangan">{row.description ?? '—'}</td>{props.canWrite && <td data-label="Aksi"><button type="button" onClick={() => setTierCode(row.code)} disabled={row.system || row.isDefault}>{row.system || row.isDefault ? 'Dilindungi' : 'Edit'}</button></td>}</tr>)}</tbody></table></div>
      {props.canWrite ? <form onSubmit={submitTier} className="customer-edit-grid" key={tier?.code ?? 'new-tier'}><h3>{tier ? `Edit tier ${tier.code}` : 'Tambah tier custom'}</h3>
        <label>Kode<input name="code" required defaultValue={tier?.code ?? ''} readOnly={tier !== null} /></label><label>Nama<input name="name" required defaultValue={tier?.name ?? ''} /></label><label>Urutan<input name="sortOrder" type="number" min="0" defaultValue={tier?.sortOrder ?? 100} /></label><label className="check"><input type="checkbox" name="active" defaultChecked={tier?.active ?? true} /> Aktif</label><label className="wide">Deskripsi<textarea name="description" rows={2} defaultValue={tier?.description ?? ''} /></label><p className="form-note">Menonaktifkan tier custom tidak memindahkan customer existing; tier nonaktif tidak dapat dipilih untuk customer baru.</p><button className="primary-action" type="submit" disabled={props.busy}>Simpan tier</button>{tier && <button type="button" onClick={() => setTierCode(null)}>Batal edit</button>}
      </form> : <p className="compact-empty">Anda tidak punya izin mengubah tier.</p>}
      <section className="tier-policy-list" aria-labelledby="tier-policy-list-title"><h3 id="tier-policy-list-title">Kebijakan kredit per tier</h3>
        {props.tiers.map((row) => <details key={row.id} className="tier-policy-details"><summary>{row.name} · <span className="status-badge neutral">{row.creditPolicy?.defaultCreditEnabled ?? 'inherit'}</span></summary>
          {row.creditPolicy ? <CreditPolicyEditor level="tier" title={`Override kebijakan tier ${row.name}`} tierPolicy={row.creditPolicy} canWritePolicy={props.canWritePolicy} busy={props.busy} onSave={(patch) => props.onSaveTierPolicy(row.id, patch)} /> : <p className="compact-empty">Kebijakan tier belum termuat.</p>}
        </details>)}
      </section>
    </section>}
    {props.tab === 'tipe' && <section className="customer-card"><h2>Master tipe customer</h2>
      <div className="table-scroll"><table className="dense-table small customer-table"><thead><tr><th>Key</th><th>Nama</th><th>Status</th><th>Keterangan</th>{props.canWrite && <th>Aksi</th>}</tr></thead><tbody>{props.types.map((row) => <tr key={row.id}><td data-label="Key"><strong>{row.key}</strong>{row.system && <span className="status-badge protected">Sistem</span>}</td><td data-label="Nama">{row.name}</td><td data-label="Status"><span className="status-badge neutral">{row.active ? 'Aktif' : 'Nonaktif'}</span></td><td data-label="Keterangan">{row.description ?? '—'}</td>{props.canWrite && <td data-label="Aksi"><button type="button" onClick={() => setTypeId(row.id)}>{row.system ? 'Metadata seed' : 'Edit'}</button></td>}</tr>)}</tbody></table></div>
      {props.canWrite ? <form onSubmit={submitType} className="customer-edit-grid" key={type?.id ?? 'new-type'}><h3>{type ? `Edit tipe ${type.key}` : 'Tambah tipe custom'}</h3>
        <label>Key<input name="key" required defaultValue={type?.key ?? ''} readOnly={type !== null} pattern="[a-z][a-z0-9_\-]*" /></label><label>Nama<input name="name" required defaultValue={type?.name ?? ''} /></label><label>Urutan<input name="sortOrder" type="number" min="0" defaultValue={type?.sortOrder ?? 100} /></label><label className="check"><input type="checkbox" name="active" defaultChecked={type?.active ?? true} disabled={type?.system === true} /> Aktif</label><label className="wide">Deskripsi<textarea name="description" rows={2} defaultValue={type?.description ?? ''} /></label>{type !== null && <label className="wide">Alasan audit<input name="reason" required /></label>}<p className="form-note">Menonaktifkan tipe custom tidak mengubah customer existing; tipe nonaktif tidak dapat dipilih untuk customer baru.</p><button className="primary-action" type="submit" disabled={props.busy}>Simpan tipe</button>{type && <button type="button" onClick={() => setTypeId(null)}>Batal edit</button>}
        {type?.system && <p className="form-note">Type seed sistem tidak dapat dinonaktifkan atau diubah key-nya; hanya metadata nama/deskripsi/urutan yang dapat dikelola dengan audit.</p>}
      </form> : <p className="compact-empty">Anda tidak punya izin mengubah tipe customer.</p>}
    </section>}
  </section>;
}
