export const MIGRATION_0012 = `
UPDATE accounting_posting_rule_sets
SET status = 'superseded'
WHERE id = 'rules-opening-balance-v1' AND status = 'active';

INSERT INTO accounting_posting_rule_sets(id, source_type, version, status, canonical_hash, reason, created_by) VALUES
  ('rules-opening-balance-v2', 'opening_balance', 2, 'active', 'seed-opening-balance-v2-neraca-only', 'Restrict opening balance postings to balance sheet accounts', 'system');

INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-opening-balance-v2', 'opening.offset', id, '[]' FROM accounting_accounts WHERE code = '3900';

INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-opening-balance-v2', 'opening.account.' || code, id,
  CASE code
    WHEN '1000' THEN '["locationId"]'
    WHEN '1010' THEN '["bankId"]'
    WHEN '1020' THEN '["paymentChannelCode","bankId"]'
    WHEN '1100' THEN '["counterpartyType","counterpartyId","originLocationId"]'
    WHEN '1200' THEN '["itemId","locationId"]'
    WHEN '1300' THEN '["counterpartyType","counterpartyId","locationId"]'
    WHEN '2000' THEN '["counterpartyType","counterpartyId","originLocationId"]'
    ELSE '[]'
  END
FROM accounting_accounts
WHERE code IN ('1000','1010','1020','1100','1200','1300','2000','2100','2200','3000','3900');
`;
