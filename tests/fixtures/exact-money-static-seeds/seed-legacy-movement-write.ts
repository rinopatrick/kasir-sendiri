// Seeded violation fixture for the exact-money static guard. Never executed.
export const seededLegacyMovementInsert = `
  INSERT INTO movements(type,item_id,qty,to_loc,ref_id,unit_cost)
  VALUES ('adjust',?,?,?,?,?)
`;
