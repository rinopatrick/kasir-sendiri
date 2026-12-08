import { useState } from 'react';
import type { CreditDimensionLevels, CreditLimitDimension, GlobalCreditPolicy } from '../../customer-api.ts';
import { formatPolicyMoneyMinor } from '../customer-policy-model.ts';

const LABELS: Record<CreditLimitDimension, { label: string; unit: string; money: boolean }> = {
  max_outstanding_amount: { label: 'Maksimum outstanding', unit: 'rupiah', money: true },
  max_open_document_count: { label: 'Maksimum dokumen terbuka', unit: 'dokumen', money: false },
  max_overdue_days: { label: 'Maksimum hari overdue', unit: 'hari', money: false },
};
const ACTIONS: Array<[string, string]> = [['allow', 'Izinkan'], ['warn', 'Peringatkan'], ['block', 'Blokir']];

function inputMoney(minor: string | null): string {
  if (minor === null) return '';
  return formatPolicyMoneyMinor(minor).replace(/^-?Rp/, '');
}

export function PolicyDimensionInput(props: {
  dimension: CreditLimitDimension;
  scope: 'global' | 'level';
  globalValue?: GlobalCreditPolicy['dimensions'][CreditLimitDimension];
  levelValue?: CreditDimensionLevels[CreditLimitDimension];
  idPrefix?: string;
  error?: string;
}) {
  const meta = LABELS[props.dimension];
  const prefix = `${props.idPrefix ?? 'policy'}-${props.dimension}`;
  const helpId = `${prefix}-help`;
  const errorId = `${prefix}-error`;
  const describedBy = `${helpId}${props.error === undefined ? '' : ` ${errorId}`}`;
  if (props.scope === 'global') {
    const row = props.globalValue!;
    const value = meta.money ? inputMoney(row.value as string | null) : row.value === null ? '' : String(row.value);
    return <tr>
      <th scope="row">{meta.label}<p className="form-note" id={helpId}>Kosong berarti tanpa limit; angka 0 tetap limit nol literal.</p></th>
      <td>
        <label className="sr-only" htmlFor={`${prefix}-value`}>Nilai {meta.label}</label>
        <input id={`${prefix}-value`} name={`${props.dimension}.value`} defaultValue={value} inputMode={meta.money ? 'decimal' : 'numeric'} placeholder={meta.money ? 'contoh 15.000.000,00' : '0'} aria-describedby={describedBy} aria-invalid={props.error !== undefined} />
        {props.error !== undefined && <p className="field-error" id={errorId}>{props.error}</p>}
      </td>
      <td><label className="sr-only" htmlFor={`${prefix}-action`}>Aksi {meta.label}</label><select id={`${prefix}-action`} name={`${props.dimension}.action`} defaultValue={row.action}>{ACTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></td>
    </tr>;
  }
  const row = props.levelValue!;
  const initial = row.limit.value === null ? '' : meta.money ? inputMoney(row.limit.value as string) : String(row.limit.value);
  return <LevelDimensionRow prefix={prefix} helpId={helpId} errorId={errorId} describedBy={describedBy} dimension={props.dimension} label={meta.label} money={meta.money} initialMode={row.limit.mode} initialValue={initial} action={row.action} error={props.error} />;
}

function LevelDimensionRow(props: {
  prefix: string;
  helpId: string;
  errorId: string;
  describedBy: string;
  dimension: CreditLimitDimension;
  label: string;
  money: boolean;
  initialMode: 'inherit' | 'unlimited' | 'value';
  initialValue: string;
  action: string;
  error?: string;
}) {
  const [mode, setMode] = useState(props.initialMode);
  const [value, setValue] = useState(props.initialValue);
  const valueEnabled = mode === 'value';
  return <tr>
    <th scope="row">{props.label}<p className="form-note" id={props.helpId}>Pilih eksplisit: ikut level di atas, tanpa limit, atau nilai sendiri.</p></th>
    <td><label className="sr-only" htmlFor={`${props.prefix}-mode`}>Mode {props.label}</label><select id={`${props.prefix}-mode`} name={`${props.dimension}.mode`} value={mode} onChange={(event) => setMode(event.target.value as typeof mode)} aria-describedby={props.helpId}><option value="inherit">Ikut tier/global</option><option value="unlimited">Tanpa limit</option><option value="value">Nilai sendiri</option></select></td>
    <td>
      <label className="sr-only" htmlFor={`${props.prefix}-value`}>Nilai {props.label}</label>
      <input id={`${props.prefix}-value`} name={`${props.dimension}.value`} value={valueEnabled ? value : ''} onChange={(event) => setValue(event.target.value)} disabled={!valueEnabled} inputMode={props.money ? 'decimal' : 'numeric'} placeholder={valueEnabled ? (props.money ? 'contoh 15.000.000,00' : '0') : 'tidak dipakai pada mode ini'} aria-describedby={props.describedBy} aria-invalid={props.error !== undefined} />
      {props.error !== undefined && <p className="field-error" id={props.errorId}>{props.error}</p>}
    </td>
    <td><label className="sr-only" htmlFor={`${props.prefix}-action`}>Aksi {props.label}</label><select id={`${props.prefix}-action`} name={`${props.dimension}.action`} defaultValue={props.action}><option value="inherit">Ikut tier/global</option>{ACTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></td>
  </tr>;
}
