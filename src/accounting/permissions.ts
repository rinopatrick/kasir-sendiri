export const ACCOUNTING_PERMISSIONS = Object.freeze({
  coaRead: 'accounting.coa.read',
  coaManage: 'accounting.coa.manage',
  journalRead: 'accounting.journal.read',
  journalReverse: 'accounting.journal.reverse',
  journalCorrect: 'accounting.journal.correct',
  companyRead: 'accounting.company.read',
  reconciliationRead: 'accounting.reconciliation.read',
  reconciliationDecide: 'accounting.reconciliation.decide',
  cutoverRead: 'accounting.cutover.read',
  cutoverPost: 'accounting.cutover.post',
  settlementImport: 'accounting.settlement.import',
} as const);
