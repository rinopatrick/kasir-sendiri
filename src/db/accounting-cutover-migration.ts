export const MIGRATION_0008 = `
INSERT INTO accounting_posting_rule_lines(rule_set_id, slot, account_id, required_dimensions_json)
SELECT 'rules-opening-balance-v1', 'opening.account.' || code, id,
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
WHERE code IN ('1000','1010','1020','1100','1200','1300','2000','2100','2200','3000','3900')
  AND NOT EXISTS (
    SELECT 1 FROM accounting_posting_rule_lines existing
    WHERE existing.rule_set_id = 'rules-opening-balance-v1'
      AND existing.slot = 'opening.account.' || accounting_accounts.code
  );
`;
