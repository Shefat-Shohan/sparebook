export const SCHEMA_VERSION = 2;

/** The phone's copy of the shop's data, plus the outbox of changes waiting to reach the server. */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, code TEXT, unit TEXT,
  cost INTEGER NOT NULL DEFAULT 0, price INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 0, deleted INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS parties (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, phone_e164 TEXT, kind TEXT,
  balance INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL DEFAULT 0, deleted INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY, type TEXT NOT NULL, series TEXT NOT NULL, number INTEGER NOT NULL,
  party_id TEXT, doc_date TEXT NOT NULL, subtotal INTEGER NOT NULL DEFAULT 0, discount INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL, paid INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'posted',
  revision INTEGER NOT NULL DEFAULT 1, version INTEGER NOT NULL DEFAULT 0,
  account TEXT, to_account TEXT, category TEXT, note TEXT
);
CREATE INDEX IF NOT EXISTS documents_party ON documents (party_id, doc_date);
CREATE TABLE IF NOT EXISTS document_lines (
  id TEXT PRIMARY KEY, document_id TEXT NOT NULL, item_id TEXT NOT NULL, qty_milli INTEGER NOT NULL,
  rate INTEGER NOT NULL, discount INTEGER NOT NULL DEFAULT 0, amount INTEGER NOT NULL,
  unit_cost INTEGER NOT NULL, version INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS lines_document ON document_lines (document_id);
CREATE TABLE IF NOT EXISTS payment_allocations (
  id TEXT PRIMARY KEY, payment_id TEXT NOT NULL, bill_id TEXT NOT NULL, amount INTEGER NOT NULL,
  version INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS allocations_bill ON payment_allocations (bill_id);
CREATE INDEX IF NOT EXISTS allocations_payment ON payment_allocations (payment_id);
CREATE TABLE IF NOT EXISTS item_stock (
  item_id TEXT PRIMARY KEY, qty_milli INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS outbox (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, change TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
  error_code TEXT, error_fields TEXT, attempts INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

export interface TableSpec {
  table: string;
  key: string;
  /** Columns copied from the server row, in order. */
  columns: string[];
  /** The server marks removed rows with deleted_at; the phone keeps a deleted flag. */
  soft?: boolean;
}

/** Server tables the phone pulls, keyed by the name the pull endpoint uses. */
export const PULL_TABLES: Record<string, TableSpec> = {
  items: { table: 'items', key: 'id', columns: ['id', 'name', 'code', 'unit', 'cost', 'price', 'version'], soft: true },
  parties: { table: 'parties', key: 'id', columns: ['id', 'name', 'phone_e164', 'kind', 'balance', 'version'], soft: true },
  documents: {
    table: 'documents', key: 'id',
    columns: ['id', 'type', 'series', 'number', 'party_id', 'doc_date', 'subtotal', 'discount', 'total', 'paid', 'status', 'revision', 'version', 'account', 'to_account', 'category', 'note'],
  },
  document_lines: {
    table: 'document_lines', key: 'id',
    columns: ['id', 'document_id', 'item_id', 'qty_milli', 'rate', 'discount', 'amount', 'unit_cost', 'version'],
  },
  item_stock: { table: 'item_stock', key: 'item_id', columns: ['item_id', 'qty_milli', 'version'] },
  payment_allocations: { table: 'payment_allocations', key: 'id', columns: ['id', 'payment_id', 'bill_id', 'amount', 'version'] },
};

/**
 * Columns added after a device first created its database. CREATE TABLE IF NOT EXISTS leaves an existing
 * table alone, so each of these is added when missing. Old rows get NULL, which means cash or none.
 */
export const ADDED_COLUMNS: { table: string; column: string; type: string }[] = [
  { table: 'documents', column: 'account', type: 'TEXT' },
  { table: 'documents', column: 'to_account', type: 'TEXT' },
  { table: 'documents', column: 'category', type: 'TEXT' },
  { table: 'documents', column: 'note', type: 'TEXT' },
];
