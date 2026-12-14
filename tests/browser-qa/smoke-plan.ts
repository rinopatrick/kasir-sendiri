export type SmokeViewport = 'desktop' | 'mobile';
export type SmokeAriaRole = 'button' | 'link' | 'radio' | 'checkbox' | 'tab';

export interface SmokeClickPreparation {
  role: SmokeAriaRole;
  name: string;
  exact?: boolean;
  fillLabel?: string;
  fillValue?: string;
  thenVisibleText: string;
  transient?: boolean;
}

export interface SmokeSurfaceSpec {
  name: string;
  hash?: string;
  expectedText: string;
  visibleText: readonly string[];
  viewports: readonly SmokeViewport[];
  focusCheck?: boolean;
  prepareOnce?: boolean;
  preparations?: readonly SmokeClickPreparation[];
}

export interface SmokeCaptureSpec extends Omit<SmokeSurfaceSpec, 'viewports' | 'prepareOnce'> {
  viewport: SmokeViewport;
  preparations: readonly SmokeClickPreparation[];
}

const desktopOnly = ['desktop'] as const;
const bothViewports = ['desktop', 'mobile'] as const;

/**
 * Deterministic owner-first smoke matrix. Every visibleText entry is an
 * explicit state anchor: rows/empty states that only exist after the fixture
 * API answer has been applied, rather than a merely mounted shell. Mutating
 * preparations are limited to the temporary fixture database.
 */
export const smokeSurfaceSpecs: readonly SmokeSurfaceSpec[] = [
  {
    name: 'kasir',
    expectedText: 'Scan item pertama',
    visibleText: ['Scan item pertama untuk mulai transaksi.', 'Pembayaran'],
    viewports: bothViewports,
    focusCheck: true,
  },
  {
    name: 'stok',
    hash: '#/stok',
    expectedText: 'Kartu Stok',
    visibleText: ['Stok', 'Kartu Stok', 'SP-59', 'buku tulis 38 lembar', 'Klik angka stok untuk membuka kartu stok.'],
    viewports: bothViewports,
  },
  {
    name: 'opname',
    hash: '#/opname',
    expectedText: 'Stock Opname',
    visibleText: ['Stock Opname', 'Qty exact scale-6; kosong bukan nol.', 'Belum ada sesi opname.', 'Sesi baru'],
    viewports: bothViewports,
    focusCheck: true,
  },
  {
    name: 'opname-count',
    hash: '#/opname',
    expectedText: 'Stock Opname',
    visibleText: ['Hitung', 'Setujui review', 'Buku', 'Variance', 'in_review', 'Alasan review', 'Catatan/alasan review', 'Recount', 'Terima', 'Exclude', 'Rp49.504,95'],
    viewports: bothViewports,
    prepareOnce: true,
    preparations: [
      { role: 'button', name: 'Sesi baru', thenVisibleText: 'Buat draft', transient: true },
      { role: 'button', name: 'Buat draft', exact: true, thenVisibleText: 'Aktifkan', transient: true },
      { role: 'button', name: 'Aktifkan', exact: true, thenVisibleText: 'Kirim review', transient: true },
      { role: 'button', name: '', fillLabel: 'Qty hitung BUKU-38', fillValue: '1', thenVisibleText: 'Hitung', transient: true },
      { role: 'button', name: 'Simpan hitungan BUKU-38', thenVisibleText: 'terkirim 1', transient: true },
      { role: 'button', name: '', fillLabel: 'Qty hitung SP-59', fillValue: '0', thenVisibleText: 'Hitung', transient: true },
      { role: 'checkbox', name: 'Konfirmasi nol SP-59', thenVisibleText: 'Hitung', transient: true },
      { role: 'button', name: 'Simpan hitungan SP-59', thenVisibleText: 'terkirim 0', transient: true },
      { role: 'button', name: 'Kirim review', exact: true, thenVisibleText: 'Setujui review' },
    ],
  },
  {
    name: 'opname-approval-handoff',
    hash: '#/opname',
    expectedText: 'Stock Opname',
    visibleText: ['Approval posting opname', 'Hash review', 'Total variance', 'Permintaan approval belum dapat dikonfirmasi server', 'approved', 'Posting'],
    viewports: bothViewports,
    prepareOnce: true,
    preparations: [
      { role: 'button', name: 'Exclude BUKU-38', thenVisibleText: 'excluded', transient: true },
      { role: 'button', name: 'Terima SP-59', thenVisibleText: 'accepted', transient: true },
      { role: 'button', name: 'Setujui review', exact: true, thenVisibleText: 'Posting', transient: true },
      { role: 'button', name: '', fillLabel: 'Alasan posting atau pembatalan', fillValue: 'Posting opname QA', thenVisibleText: 'Hitung', transient: true },
      { role: 'button', name: 'Posting', exact: true, thenVisibleText: 'Permintaan approval belum dapat dikonfirmasi server' },
    ],
  },
  {
    name: 'transfer',
    hash: '#/transfer',
    expectedText: 'Transfer',
    visibleText: ['Transfer', 'Catat Transfer', 'Belum ada transfer. Catat transfer pertama.'],
    viewports: bothViewports,
  },
  {
    name: 'piutang',
    hash: '#/piutang',
    expectedText: 'Piutang',
    visibleText: ['Piutang', 'Dokumen dalam bucket', 'QA Piutang Sen', 'H-7', 'Rp5.000,06', 'open', 'Konfigurasi pengingat', 'Recipient notifikasi'],
    viewports: bothViewports,
  },
  {
    name: 'fraud',
    hash: '#/fraud',
    expectedText: 'Fraud',
    visibleText: ['Fraud', 'Kesehatan scan', 'healthy', 'complete', 'Temuan fraud', 'browserqa.reviewable_finding', 'browserqa.oldest_page_finding', 'af04.sensitive_change', 'critical', 'auth.user.create', 'Jalankan scan manual', 'Hanya belum direview', 'Seluruh temuan fraud dalam filter ini sudah terjangkau.', 'Disposition review', 'Disposition reviewed tersimpan', 'reviewed'],
    viewports: bothViewports,
    focusCheck: true,
    prepareOnce: true,
    preparations: [
      { role: 'button', name: 'Muat 100 temuan berikutnya', thenVisibleText: 'browserqa.oldest_page_finding' },
      { role: 'button', name: 'Buka detail temuan fraud', thenVisibleText: 'Disposition review' },
      { role: 'button', name: '', fillLabel: 'Alasan review', fillValue: 'Browser QA menandai finding sebagai reviewed', thenVisibleText: 'Disposition review', transient: true },
      { role: 'button', name: 'Simpan disposition', thenVisibleText: 'Disposition reviewed tersimpan' },
    ],
  },
  {
    name: 'retur-kasir-empty',
    hash: '#/retur',
    expectedText: 'Retur Penjualan',
    visibleText: ['Retur Penjualan', 'Masukkan atau scan nomor struk untuk memulai retur.', 'tidak ada edit atau hapus riwayat retur'],
    viewports: bothViewports,
    focusCheck: true,
  },
  {
    name: 'retur-admin-empty',
    hash: '#/admin/retur',
    expectedText: 'Retur & klaim refund',
    visibleText: ['Retur & klaim refund', 'Tidak ada retur pada filter ini.', 'Pilih retur untuk melihat chain dan reversal status.', 'tidak ada edit atau hapus retur'],
    viewports: bothViewports,
    focusCheck: true,
  },
  {
    name: 'pengguna',
    hash: '#/admin/users',
    expectedText: 'Pengguna',
    visibleText: ['Pengguna', 'Daftar pengguna', 'qaowner', 'QA Owner', 'Detail qaowner', 'Override permission user', 'Effective access user'],
    viewports: bothViewports,
    focusCheck: true,
    preparations: [{ role: 'button', name: 'Kelola pengguna qaowner', thenVisibleText: 'Detail qaowner' }],
  },
  {
    name: 'peran',
    hash: '#/admin/roles',
    expectedText: 'Peran',
    visibleText: ['Peran', 'Daftar role', 'owner', 'admin', 'cashier', 'Detail owner', 'Matrix permission owner', 'Role sistem owner adalah power anchor'],
    viewports: bothViewports,
    preparations: [{ role: 'button', name: 'Lihat matrix role owner', thenVisibleText: 'Detail owner' }],
  },
  {
    name: 'kebijakan',
    hash: '#/admin/policies',
    expectedText: 'Kebijakan',
    visibleText: ['Kebijakan', 'Daftar kebijakan', 'Belum ada kebijakan.', 'Pilih kebijakan untuk melihat detail dan preview efektif.'],
    viewports: bothViewports,
  },
  {
    name: 'perangkat',
    hash: '#/admin/devices',
    expectedText: 'Perangkat',
    visibleText: ['Perangkat', 'Daftar perangkat', 'QA browser backoffice', 'perangkat ini', 'Detail QA browser backoffice', 'Pencabutan perangkat'],
    viewports: bothViewports,
    focusCheck: true,
  },
  {
    name: 'persetujuan',
    hash: '#/approvals',
    expectedText: 'Persetujuan',
    visibleText: ['Persetujuan', 'Antrean approval', 'Tidak ada approval menunggu dalam scope keputusan akun ini.', 'Pilih approval untuk melihat payload dan keputusan.'],
    viewports: bothViewports,
  },
  {
    name: 'audit',
    hash: '#/audit',
    expectedText: 'Audit',
    visibleText: ['Audit', 'Filter audit', 'Event audit', 'auth.bootstrap.owner_created', 'Event audit #', 'Before redacted', 'After redacted'],
    viewports: bothViewports,
    focusCheck: true,
    preparations: [
      { role: 'button', name: '', fillLabel: 'Action exact', fillValue: 'auth.bootstrap.owner_created', thenVisibleText: 'Filter audit', transient: true },
      { role: 'button', name: 'Terapkan filter', thenVisibleText: 'auth.bootstrap.owner_created' },
    ],
  },
  {
    name: 'akuntansi',
    hash: '#/akuntansi',
    expectedText: 'Laporan akuntansi',
    visibleText: ['Laporan akuntansi', 'Daftar jurnal', 'Pengecualian selisih kas', 'sale /', 'asli', 'Pengecualian selisih kas', 'Rp0,00'],
    viewports: bothViewports,
    focusCheck: true,
    preparations: [{ role: 'button', name: 'Terapkan filter', thenVisibleText: 'sale /' }],
  },
  {
    name: 'backup-empty',
    hash: '#/admin/backup',
    expectedText: 'Restore produksi belum aktif',
    visibleText: ['Backup', 'Restore produksi belum aktif', 'Belum ada backup manual'],
    viewports: bothViewports,
  },
  {
    name: 'pelanggan',
    hash: '#/pelanggan',
    expectedText: 'Pelanggan',
    visibleText: ['Pelanggan', 'QA Customer Browser', 'QA Koperasi', 'Buka detail'],
    viewports: bothViewports,
    focusCheck: true,
  },
  {
    name: 'bukti',
    hash: '#/admin/attachments',
    expectedText: 'Bukti pembayaran',
    visibleText: ['Bukti pembayaran', 'Antrean review', 'Tidak ada bukti menunggu review pada scope lokasi ini.', 'Bukti belum terlampir', 'Kredit/Piutang', 'Rp5.000,06'],
    viewports: bothViewports,
    focusCheck: true,
  },
  {
    name: 'backup-inventory',
    hash: '#/admin/backup',
    expectedText: 'Restore produksi belum aktif',
    visibleText: ['Backup', 'Restore produksi belum aktif', 'Verifikasi snapshot', 'Uji restore file non-produksi', 'Buat salinan lokal'],
    viewports: bothViewports,
    prepareOnce: true,
    preparations: [{ role: 'button', name: 'Buat backup manual', exact: true, thenVisibleText: 'Buat salinan lokal' }],
  },
];

export function validateSmokeSurfaceSpecs(specs: readonly SmokeSurfaceSpec[]): string[] {
  const errors: string[] = [];
  const names = new Set<string>();
  const viewportPairs = new Set<string>();
  for (const spec of specs) {
    if (spec.name.trim() === '') errors.push('surface name must be non-empty');
    if (names.has(spec.name)) errors.push(`${spec.name}: duplicate surface name`);
    names.add(spec.name);
    if (spec.hash !== undefined && !spec.hash.startsWith('#/')) errors.push(`${spec.name}: hash must be a client hash route`);
    if (spec.expectedText.trim() === '') errors.push(`${spec.name}: expectedText must be non-empty`);
    if (spec.visibleText.length === 0) errors.push(`${spec.name}: visibleText must be non-empty`);
    for (const text of spec.visibleText) {
      if (text.trim() === '') errors.push(`${spec.name}: visibleText entries must be non-empty`);
    }
    if (spec.viewports.length === 0) errors.push(`${spec.name}: at least one viewport is required`);
    for (const viewport of spec.viewports) {
      const pair = `${spec.name}:${viewport}`;
      if (viewportPairs.has(pair)) errors.push(`${spec.name}: duplicate ${viewport} viewport`);
      viewportPairs.add(pair);
    }
    for (const preparation of spec.preparations ?? []) {
      if (preparation.fillLabel === undefined && preparation.name.trim() === '') errors.push(`${spec.name}: preparation name must be non-empty`);
      if (preparation.thenVisibleText.trim() === '') errors.push(`${spec.name}: preparation thenVisibleText must be non-empty`);
      if (preparation.transient !== true && !spec.visibleText.includes(preparation.thenVisibleText)) {
        errors.push(`${spec.name}: preparation thenVisibleText must also appear in visibleText (${preparation.thenVisibleText})`);
      }
    }
  }
  return errors;
}

export function expandSmokeCaptures(specs: readonly SmokeSurfaceSpec[]): SmokeCaptureSpec[] {
  return specs.flatMap((spec) => spec.viewports.map((viewport, viewportIndex) => {
    const preparations = spec.prepareOnce
      ? (viewportIndex === 0 ? spec.preparations ?? [] : [])
      : spec.preparations ?? [];
    const { viewports: _viewports, prepareOnce: _prepareOnce, ...capture } = spec;
    return { ...capture, viewport, preparations };
  }));
}
