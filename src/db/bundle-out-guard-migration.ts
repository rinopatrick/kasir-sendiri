export const MIGRATION_0009 = `
CREATE TRIGGER movements_bundle_out_transformation_required
BEFORE INSERT ON movements
WHEN NEW.type = 'bundle_out'
BEGIN
  SELECT RAISE(ABORT, 'bundle_out requires complete transformation evidence');
END;
`;
