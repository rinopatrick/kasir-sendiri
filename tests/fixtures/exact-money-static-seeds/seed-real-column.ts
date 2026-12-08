// Seeded violation fixture for the exact-money static guard. Never executed.
export const seededMigrationSql = `
  CREATE TABLE seeded_evil_prices(
    id TEXT PRIMARY KEY,
    unit_price REAL NOT NULL,
    quantity_scaled REAL
  );
`;

export const negativeControlSql = `
  CREATE TABLE seeded_sensor_readings(
    id TEXT PRIMARY KEY,
    temperature REAL
  );
`;
