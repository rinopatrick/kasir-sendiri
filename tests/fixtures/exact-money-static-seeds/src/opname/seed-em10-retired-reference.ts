export function seededRetiredSql(db: { prepare(sql: string): unknown }): void {
  db.prepare('SELECT qty, unit_cost FROM movements WHERE item_id = ?');
  db.prepare('SELECT amount FROM payment_allocations WHERE sale_ref = ?');
  db.prepare('INSERT INTO cash_sessions(location_id, cashier_id, opening_float) VALUES (?, ?, ?)');
  db.prepare('SELECT item_id FROM movement_stock WHERE item_id = ?');
  db.prepare('SELECT qty_scaled AS qty FROM movements WHERE item_id = ?');
  db.prepare('SELECT item_id FROM movement_stock_exact WHERE item_id = ?');
}
