export const MIGRATION_0016 = `
ALTER TABLE movements ADD COLUMN qty_scaled INTEGER CHECK (qty_scaled IS NULL OR qty_scaled <> 0);
ALTER TABLE movements ADD COLUMN unit_cost_minor INTEGER CHECK (unit_cost_minor IS NULL OR unit_cost_minor >= 0);

CREATE VIEW movement_stock_exact AS
SELECT item_id, location_id, SUM(qty_scaled) AS qty_scaled
FROM (
  SELECT item_id, from_loc AS location_id, qty_scaled FROM movements WHERE qty_scaled IS NOT NULL AND qty_scaled < 0
  UNION ALL
  SELECT item_id, to_loc AS location_id, qty_scaled FROM movements WHERE qty_scaled IS NOT NULL AND qty_scaled > 0
) AS exact_movement_deltas
GROUP BY item_id, location_id;

CREATE TABLE stock_opname_sessions (
  id TEXT PRIMARY KEY,
  document_no TEXT NOT NULL UNIQUE,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  status TEXT NOT NULL CHECK (status IN ('draft','counting','in_review','approved','posted','cancelled')),
  count_mode TEXT NOT NULL CHECK (count_mode IN ('blind','visible')),
  version INTEGER NOT NULL CHECK (version >= 1),
  initial_movement_highwater_id INTEGER NOT NULL CHECK (initial_movement_highwater_id >= 0),
  review_payload_hash TEXT,
  approved_by_user_id TEXT,
  approved_at TEXT,
  posted_at TEXT,
  posting_idempotency_key TEXT UNIQUE,
  cancelled_at TEXT,
  cancelled_by_user_id TEXT,
  cancel_reason TEXT,
  created_by_user_id TEXT NOT NULL,
  created_by_device_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX stock_opname_one_active_per_location
  ON stock_opname_sessions(location_id)
  WHERE status IN ('draft','counting','in_review','approved');
CREATE INDEX stock_opname_sessions_status_idx ON stock_opname_sessions(status, location_id, created_at);
CREATE TRIGGER stock_opname_sessions_immutable_fields_no_update BEFORE UPDATE ON stock_opname_sessions
WHEN OLD.id <> NEW.id
  OR OLD.document_no <> NEW.document_no
  OR OLD.location_id <> NEW.location_id
  OR OLD.count_mode <> NEW.count_mode
  OR OLD.initial_movement_highwater_id <> NEW.initial_movement_highwater_id
  OR OLD.created_by_user_id <> NEW.created_by_user_id
  OR OLD.created_by_device_id <> NEW.created_by_device_id
  OR OLD.created_at <> NEW.created_at
BEGIN
  SELECT RAISE(ABORT, 'stock opname session immutable fields cannot be edited');
END;
CREATE TRIGGER stock_opname_sessions_no_delete BEFORE DELETE ON stock_opname_sessions BEGIN
  SELECT RAISE(ABORT, 'stock opname sessions immutable: cancel or post instead');
END;

CREATE TABLE stock_opname_lines (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES stock_opname_sessions(id),
  item_id INTEGER NOT NULL REFERENCES items(id),
  line_no INTEGER NOT NULL CHECK (line_no > 0),
  state TEXT NOT NULL CHECK (state IN ('pending','counted','recount_requested','accepted','excluded','posted')),
  version INTEGER NOT NULL CHECK (version >= 1),
  unit_snapshot TEXT NOT NULL,
  final_observation_id TEXT,
  final_variance_qty_scaled INTEGER,
  final_unit_cost_minor INTEGER CHECK (final_unit_cost_minor IS NULL OR final_unit_cost_minor >= 0),
  final_variance_amount_minor INTEGER CHECK (final_variance_amount_minor IS NULL OR final_variance_amount_minor >= 0),
  reason_code TEXT CHECK (reason_code IN ('rusak','hilang','expired','koreksi_admin','selisih_opname','selisih_transfer','lainnya')),
  review_note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (session_id, item_id),
  UNIQUE (session_id, line_no)
);
CREATE INDEX stock_opname_lines_item_idx ON stock_opname_lines(item_id, session_id);
CREATE TRIGGER stock_opname_lines_immutable_fields_no_update BEFORE UPDATE ON stock_opname_lines
WHEN OLD.id <> NEW.id
  OR OLD.session_id <> NEW.session_id
  OR OLD.item_id <> NEW.item_id
  OR OLD.line_no <> NEW.line_no
  OR OLD.unit_snapshot <> NEW.unit_snapshot
  OR OLD.created_at <> NEW.created_at
BEGIN
  SELECT RAISE(ABORT, 'stock opname line immutable fields cannot be edited');
END;
CREATE TRIGGER stock_opname_lines_no_delete BEFORE DELETE ON stock_opname_lines BEGIN
  SELECT RAISE(ABORT, 'stock opname lines immutable: exclude or reverse instead');
END;

CREATE TABLE stock_opname_count_observations (
  id TEXT PRIMARY KEY,
  line_id TEXT NOT NULL REFERENCES stock_opname_lines(id),
  attempt_no INTEGER NOT NULL CHECK (attempt_no > 0),
  counted_qty_scaled INTEGER NOT NULL CHECK (counted_qty_scaled >= 0),
  book_qty_scaled INTEGER NOT NULL,
  movement_highwater_id INTEGER NOT NULL CHECK (movement_highwater_id >= 0),
  valuation_unit_cost_minor INTEGER CHECK (valuation_unit_cost_minor IS NULL OR valuation_unit_cost_minor >= 0),
  valuation_state TEXT NOT NULL CHECK (valuation_state IN ('valued','unavailable')),
  actor_user_id TEXT NOT NULL,
  actor_device_id TEXT NOT NULL,
  actor_session_id TEXT NOT NULL,
  counted_at TEXT NOT NULL,
  note TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  payload_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (line_id, attempt_no),
  CHECK ((valuation_state = 'valued' AND valuation_unit_cost_minor IS NOT NULL) OR (valuation_state = 'unavailable' AND valuation_unit_cost_minor IS NULL))
);
CREATE INDEX stock_opname_count_obs_line_idx ON stock_opname_count_observations(line_id, attempt_no);
CREATE TRIGGER stock_opname_count_observations_no_update BEFORE UPDATE ON stock_opname_count_observations BEGIN
  SELECT RAISE(ABORT, 'count observations immutable: submit a recount instead');
END;
CREATE TRIGGER stock_opname_count_observations_no_delete BEFORE DELETE ON stock_opname_count_observations BEGIN
  SELECT RAISE(ABORT, 'count observations immutable: submit a recount instead');
END;

CREATE TABLE stock_opname_interim_movements (
  line_id TEXT NOT NULL REFERENCES stock_opname_lines(id),
  movement_id INTEGER NOT NULL REFERENCES movements(id),
  detection_phase TEXT NOT NULL CHECK (detection_phase IN ('review','posting')),
  detected_at TEXT NOT NULL,
  PRIMARY KEY (line_id, movement_id, detection_phase)
);
CREATE TRIGGER stock_opname_interim_movements_no_update BEFORE UPDATE ON stock_opname_interim_movements BEGIN
  SELECT RAISE(ABORT, 'interim movement evidence immutable');
END;
CREATE TRIGGER stock_opname_interim_movements_no_delete BEFORE DELETE ON stock_opname_interim_movements BEGIN
  SELECT RAISE(ABORT, 'interim movement evidence immutable');
END;

CREATE TABLE inventory_adjustments (
  id TEXT PRIMARY KEY,
  document_no TEXT NOT NULL UNIQUE,
  source_kind TEXT NOT NULL CHECK (source_kind IN ('manual','stock_opname')),
  opname_line_id TEXT REFERENCES stock_opname_lines(id),
  item_id INTEGER NOT NULL REFERENCES items(id),
  location_id INTEGER NOT NULL REFERENCES locations(id),
  qty_scaled INTEGER NOT NULL CHECK (qty_scaled <> 0),
  unit_cost_minor INTEGER NOT NULL CHECK (unit_cost_minor >= 0),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  reason_code TEXT NOT NULL CHECK (reason_code IN ('rusak','hilang','expired','koreksi_admin','selisih_opname','selisih_transfer','lainnya')),
  note TEXT NOT NULL,
  movement_id INTEGER NOT NULL UNIQUE REFERENCES movements(id),
  journal_id TEXT REFERENCES accounting_journal_entries(id),
  journal_state TEXT NOT NULL CHECK (journal_state IN ('posted','not_required_zero_value')),
  approval_id TEXT REFERENCES approvals(id),
  actor_user_id TEXT NOT NULL,
  actor_device_id TEXT NOT NULL,
  actor_session_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  payload_hash TEXT NOT NULL,
  CHECK ((source_kind = 'stock_opname' AND opname_line_id IS NOT NULL) OR (source_kind = 'manual' AND opname_line_id IS NULL)),
  CHECK ((journal_state = 'posted' AND journal_id IS NOT NULL) OR (journal_state = 'not_required_zero_value' AND journal_id IS NULL AND amount_minor = 0))
);
CREATE INDEX inventory_adjustments_item_loc_idx ON inventory_adjustments(item_id, location_id, created_at);
CREATE INDEX inventory_adjustments_reason_idx ON inventory_adjustments(reason_code, location_id, created_at);
CREATE INDEX inventory_adjustments_actor_idx ON inventory_adjustments(actor_user_id, created_at);
CREATE TRIGGER inventory_adjustments_no_update BEFORE UPDATE ON inventory_adjustments BEGIN
  SELECT RAISE(ABORT, 'inventory adjustments immutable: reverse instead');
END;
CREATE TRIGGER inventory_adjustments_no_delete BEFORE DELETE ON inventory_adjustments BEGIN
  SELECT RAISE(ABORT, 'inventory adjustments immutable: reverse instead');
END;

CREATE TABLE inventory_adjustment_reversals (
  id TEXT PRIMARY KEY,
  adjustment_id TEXT NOT NULL REFERENCES inventory_adjustments(id),
  reversal_movement_id INTEGER NOT NULL UNIQUE REFERENCES movements(id),
  journal_id TEXT REFERENCES accounting_journal_entries(id),
  journal_state TEXT NOT NULL CHECK (journal_state IN ('posted','not_required_zero_value')),
  reason_code TEXT NOT NULL CHECK (reason_code IN ('rusak','hilang','expired','koreksi_admin','selisih_opname','selisih_transfer','lainnya')),
  note TEXT NOT NULL,
  approval_id TEXT REFERENCES approvals(id),
  actor_user_id TEXT NOT NULL,
  actor_device_id TEXT NOT NULL,
  actor_session_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  payload_hash TEXT NOT NULL,
  CHECK ((journal_state = 'posted' AND journal_id IS NOT NULL) OR (journal_state = 'not_required_zero_value' AND journal_id IS NULL))
);
CREATE UNIQUE INDEX inventory_adjustment_reversals_one_per_adjustment_idx ON inventory_adjustment_reversals(adjustment_id);
CREATE INDEX inventory_adjustment_reversals_adj_idx ON inventory_adjustment_reversals(adjustment_id, created_at);
CREATE TRIGGER inventory_adjustment_reversals_no_update BEFORE UPDATE ON inventory_adjustment_reversals BEGIN
  SELECT RAISE(ABORT, 'adjustment reversal evidence immutable');
END;
CREATE TRIGGER inventory_adjustment_reversals_no_delete BEFORE DELETE ON inventory_adjustment_reversals BEGIN
  SELECT RAISE(ABORT, 'adjustment reversal evidence immutable');
END;

CREATE TABLE inventory_document_sequences (
  document_kind TEXT NOT NULL CHECK (document_kind IN ('OPN','ADJ')),
  location_id INTEGER NOT NULL REFERENCES locations(id),
  period TEXT NOT NULL,
  next_seq INTEGER NOT NULL CHECK (next_seq > 0),
  PRIMARY KEY (document_kind, location_id, period)
);
CREATE TRIGGER inventory_document_sequences_no_delete BEFORE DELETE ON inventory_document_sequences BEGIN
  SELECT RAISE(ABORT, 'inventory document sequences cannot be deleted');
END;
`;
