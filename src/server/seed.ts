import type { DatabaseSync } from 'node:sqlite';
import { isExactMoneyAuthorityActive } from '../db/exact-money-em9-cutover.ts';
import { isExactMoneyEm10RetirementComplete } from '../db/exact-money-em10-retirement.ts';

export function ensureDevSeed(db: DatabaseSync): void {
  db.exec(`
    INSERT OR IGNORE INTO locations(id, name, code) VALUES
      (1, 'utama', 'UTM'), (2, 'cabang', 'CBG'), (3, 'gudang', 'GDG');
    INSERT OR IGNORE INTO banks(id, name, kind) VALUES (1, 'Sinarmas', 'bank');
  `);
  if (isExactMoneyEm10RetirementComplete(db)) {
    db.exec(`
      INSERT OR IGNORE INTO items(id, sku, name, price_minor, barcode, unit) VALUES
        (1, 'SP-59', 'rautan kenko besar SP-59', 1200000, 'SP-59', 'pcs'),
        (2, 'BUKU-38', 'buku tulis 38 lembar', 550000, 'BUKU-38', 'pcs');
    `);
    return;
  }
  if (isExactMoneyAuthorityActive(db)) {
    db.exec(`
      INSERT OR IGNORE INTO items(id, sku, name, price, price_minor, barcode, unit) VALUES
        (1, 'SP-59', 'rautan kenko besar SP-59', 12000, 1200000, 'SP-59', 'pcs'),
        (2, 'BUKU-38', 'buku tulis 38 lembar', 5500, 550000, 'BUKU-38', 'pcs');
    `);
    return;
  }
  db.exec(`
    INSERT OR IGNORE INTO items(id, sku, name, price, barcode, unit) VALUES
      (1, 'SP-59', 'rautan kenko besar SP-59', 12000, 'SP-59', 'pcs'),
      (2, 'BUKU-38', 'buku tulis 38 lembar', 5500, 'BUKU-38', 'pcs');
  `);
}
