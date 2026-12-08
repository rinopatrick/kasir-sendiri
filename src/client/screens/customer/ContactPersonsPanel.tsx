import { useState, type FormEvent } from 'react';
import type { CustomerAdminSummary } from '../../customer-api.ts';
import { customerEditableNullableText } from '../customer-model.ts';

function clean(form: FormData, key: string): string | undefined {
  const value = form.get(key);
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}
function nullableClean(form: FormData, key: string): string | null {
  return customerEditableNullableText(form.get(key));
}

export function ContactPersonsPanel(props: {
  summary: CustomerAdminSummary;
  canWrite: boolean;
  busy: boolean;
  onSave(input: Record<string, unknown>): Promise<boolean>;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const contact = props.summary.contacts.find((row) => row.id === editing) ?? null;
  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    void props.onSave({
      ...(contact ? { id: contact.id } : {}),
      name: clean(form, 'name'), roleTitle: nullableClean(form, 'roleTitle'), phone: nullableClean(form, 'phone'), email: nullableClean(form, 'email'),
      notes: nullableClean(form, 'notes'), isPrimary: form.get('isPrimary') === 'on', active: form.get('active') === 'on',
    }).then((saved) => { if (saved) { formElement.reset(); setEditing(null); } });
  }
  return <section className="customer-card" aria-labelledby="contacts-title">
    <h2 id="contacts-title">Kontak person</h2>
    {props.summary.contacts.length === 0 && <p className="compact-empty">Belum ada kontak person.</p>}
    {props.summary.contacts.length > 0 && <div className="table-scroll"><table className="dense-table small customer-table"><thead><tr><th>Nama</th><th>Peran</th><th>Kontak</th><th>Status</th>{props.canWrite && <th>Aksi</th>}</tr></thead><tbody>
      {props.summary.contacts.map((row) => <tr key={row.id}>
        <td data-label="Nama"><strong>{row.name}</strong>{row.isPrimary && <span className="status-badge neutral">Kontak utama</span>}</td>
        <td data-label="Peran">{row.roleTitle ?? '—'}</td>
        <td data-label="Kontak">{row.phone ?? '—'}<br />{row.email ?? ''}</td>
        <td data-label="Status"><span className="status-badge neutral">{row.active ? 'Aktif' : 'Nonaktif'}</span></td>
        {props.canWrite && <td data-label="Aksi"><button type="button" onClick={() => setEditing(row.id)}>Edit</button></td>}
      </tr>)}
    </tbody></table></div>}
    {props.canWrite && <form onSubmit={submit} className="customer-edit-grid" key={contact?.id ?? 'new-contact'}>
      <h3>{contact ? `Edit kontak: ${contact.name}` : 'Tambah kontak'}</h3>
      <label>Nama<input name="name" required defaultValue={contact?.name ?? ''} /></label>
      <label>Peran<input name="roleTitle" defaultValue={contact?.roleTitle ?? ''} /></label>
      <label>Telepon<input name="phone" defaultValue={contact?.phone ?? ''} /></label>
      <label>Email<input name="email" type="email" defaultValue={contact?.email ?? ''} /></label>
      <label className="wide">Catatan internal<textarea name="notes" rows={2} defaultValue={contact?.notes ?? ''} /></label>
      <label className="check"><input type="checkbox" name="isPrimary" defaultChecked={contact?.isPrimary ?? false} /> Kontak utama</label>
      <label className="check"><input type="checkbox" name="active" defaultChecked={contact?.active ?? true} /> Aktif</label>
      <div className="admin-button-row"><button type="submit" className="primary-action" disabled={props.busy}>{contact ? 'Simpan kontak' : 'Tambah kontak'}</button>{contact && <button type="button" onClick={() => setEditing(null)}>Batal edit</button>}</div>
    </form>}
    {!props.canWrite && <p className="compact-empty">Anda dapat membaca kontak, tetapi tidak punya izin mengubahnya.</p>}
  </section>;
}
