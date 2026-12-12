import type { DatabaseSync } from 'node:sqlite';

export const MIGRATION_0022 = `
CREATE INDEX items_name_idx ON items(name);
CREATE INDEX movements_item_id_idx ON movements(item_id, id);
`;

export function applyCatalogHygieneMigration(db: DatabaseSync): void {
  db.exec(MIGRATION_0022);
}
