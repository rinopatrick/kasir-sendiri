export interface CustomerRouteFilters {
  q?: string;
  tier?: string;
  status?: 'active' | 'inactive' | 'archived' | 'merged';
  hold?: 'active' | 'inactive';
  credit?: 'enabled' | 'disabled';
  verification?: 'unverified' | 'verified';
}

export type CustomerRoute =
  | { section: 'list'; filters: CustomerRouteFilters; notice: string | null }
  | { section: 'detail'; customerId: string; tab: CustomerDetailTab; filters: CustomerRouteFilters; notice: string | null }
  | { section: 'settings'; tab: CustomerSettingsTab; filters: CustomerRouteFilters; notice: string | null }
  | { section: 'duplicates'; filters: CustomerRouteFilters; notice: string | null };

export type CustomerDetailTab = 'ringkasan' | 'kontak' | 'kredit' | 'hold' | 'evaluasi' | 'audit';
export type CustomerSettingsTab = 'global' | 'tier' | 'tipe';

const detailTabs = new Set(['ringkasan', 'kontak', 'kredit', 'hold', 'evaluasi', 'audit']);
const settingsTabs = new Set(['global', 'tier', 'tipe']);
const statuses = new Set(['active', 'inactive', 'archived', 'merged']);
const binary = new Set(['active', 'inactive']);
const credits = new Set(['enabled', 'disabled']);
const verifications = new Set(['unverified', 'verified']);

function failClosed(notice: string): CustomerRoute {
  return { section: 'list', filters: {}, notice };
}

export function customerRouteFromSearch(search: string): CustomerRoute {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const filters: CustomerRouteFilters = {};
  for (const key of ['status', 'hold', 'credit', 'verification'] as const) {
    const value = params.get(key);
    if (value !== null && value !== '') {
      const valid = key === 'status' ? statuses.has(value) : key === 'credit' ? credits.has(value) : key === 'verification' ? verifications.has(value) : binary.has(value);
      if (!valid) return failClosed(`Filter ${key} pada tautan tidak dikenal; daftar customer dibuka dengan filter aman.`);
      filters[key] = value as never;
    }
  }
  for (const key of ['q', 'tier'] as const) {
    const value = params.get(key);
    if (value !== null && value.trim() !== '') filters[key] = value.trim();
  }

  const section = params.get('section');
  if (section !== null) {
    if (section === 'duplikat') return { section: 'duplicates', filters, notice: null };
    if (section === 'pengaturan') {
      const tab = params.get('tab') ?? 'global';
      if (!settingsTabs.has(tab)) return failClosed('Tab pengaturan pada tautan tidak dikenal; daftar customer dibuka.');
      return { section: 'settings', tab: tab as CustomerSettingsTab, filters, notice: null };
    }
    return failClosed('Section customer pada tautan tidak dikenal; daftar customer dibuka.');
  }

  const focus = params.get('focus');
  if (focus !== null) {
    if (focus.trim() === '') return failClosed('Tautan detail customer tidak lengkap; daftar customer dibuka.');
    const tab = params.get('tab') ?? 'ringkasan';
    if (!detailTabs.has(tab)) return failClosed('Tab detail customer pada tautan tidak dikenal; daftar customer dibuka.');
    return { section: 'detail', customerId: focus, tab: tab as CustomerDetailTab, filters, notice: null };
  }
  return { section: 'list', filters, notice: null };
}

export function customerSearchFromRoute(route: CustomerRoute): string {
  const params = new URLSearchParams();
  const filters = route.filters;
  for (const key of ['q', 'tier', 'status', 'hold', 'credit', 'verification'] as const) {
    const value = filters[key];
    if (value !== undefined && value !== '') params.set(key, value);
  }
  if (route.section === 'detail') {
    params.set('focus', route.customerId);
    params.set('tab', route.tab);
  } else if (route.section === 'settings') {
    params.set('section', 'pengaturan');
    params.set('tab', route.tab);
  } else if (route.section === 'duplicates') {
    params.set('section', 'duplikat');
  }
  return params.toString();
}

export function customerCapabilities(me: { permissions: readonly string[] }): {
  canRead: boolean;
  canWrite: boolean;
} {
  return {
    canRead: me.permissions.includes('customer.read'),
    canWrite: me.permissions.includes('customer.write'),
  };
}

export function customerListViewState(input: { loading: boolean; error: string | null; rows: readonly unknown[] }): 'loading' | 'error' | 'empty' | 'data' {
  if (input.loading) return 'loading';
  if (input.error !== null) return 'error';
  return input.rows.length === 0 ? 'empty' : 'data';
}


export function customerStatusLabel(status: string): string {
  if (status === 'active') return 'Aktif';
  if (status === 'inactive') return 'Nonaktif';
  if (status === 'archived') return 'Arsip';
  if (status === 'merged') return 'Merged';
  return status;
}

export function customerDuplicateReasonLabel(reason: string): string {
  if (reason === 'similar_name') return 'Nama mirip';
  if (reason === 'same_phone') return 'Telepon sama';
  return reason;
}

export function customerEditableNullableText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}
