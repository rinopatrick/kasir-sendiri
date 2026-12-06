import type { AccountType, NormalBalance } from './types.ts';

export interface SeedAccountDefinition {
  code: string;
  name: string;
  type: AccountType;
  normalBalance: NormalBalance;
  allowManualPosting: boolean;
}

export const SEED_ACCOUNTS: readonly SeedAccountDefinition[] = Object.freeze([
  { code: '1000', name: 'Kas di Laci / Cash on Hand', type: 'asset', normalBalance: 'debit', allowManualPosting: false },
  { code: '1010', name: 'Bank Settlement', type: 'asset', normalBalance: 'debit', allowManualPosting: false },
  { code: '1020', name: 'Clearing Channel Settlement', type: 'asset', normalBalance: 'debit', allowManualPosting: false },
  { code: '1030', name: 'Kas dalam Perjalanan / Cash in Transit', type: 'asset', normalBalance: 'debit', allowManualPosting: false },
  { code: '1100', name: 'Piutang Usaha / Accounts Receivable', type: 'asset', normalBalance: 'debit', allowManualPosting: false },
  { code: '1200', name: 'Persediaan Barang Dagang', type: 'asset', normalBalance: 'debit', allowManualPosting: false },
  { code: '1300', name: 'Uang Muka Pemasok / Supplier Deposit', type: 'asset', normalBalance: 'debit', allowManualPosting: false },
  { code: '2000', name: 'Utang Usaha / Accounts Payable', type: 'liability', normalBalance: 'credit', allowManualPosting: false },
  { code: '2100', name: 'PPN Keluaran', type: 'liability', normalBalance: 'credit', allowManualPosting: false },
  { code: '2200', name: 'Deposit Pelanggan', type: 'liability', normalBalance: 'credit', allowManualPosting: false },
  { code: '3000', name: 'Modal / Owner Equity', type: 'equity', normalBalance: 'credit', allowManualPosting: true },
  { code: '3900', name: 'Opening Balance Equity', type: 'equity', normalBalance: 'credit', allowManualPosting: false },
  { code: '4000', name: 'Penjualan', type: 'revenue', normalBalance: 'credit', allowManualPosting: false },
  { code: '4100', name: 'Diskon Penjualan', type: 'contra_revenue', normalBalance: 'debit', allowManualPosting: false },
  { code: '5000', name: 'Harga Pokok Penjualan / COGS', type: 'expense', normalBalance: 'debit', allowManualPosting: false },
  { code: '5100', name: 'Penyesuaian Persediaan Gain/Loss', type: 'expense', normalBalance: 'debit', allowManualPosting: false },
  { code: '5200', name: 'Biaya Kanal Pembayaran', type: 'expense', normalBalance: 'debit', allowManualPosting: false },
  { code: '5300', name: 'Selisih Kas Short/Over', type: 'expense', normalBalance: 'debit', allowManualPosting: false },
]);

export const CONTROL_ACCOUNT_CODES = Object.freeze(['1100', '1200', '1300', '2000', '2200']);
