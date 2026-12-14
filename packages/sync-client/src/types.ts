export type SqlValue = string | number | null;

/** The only database surface the sync code needs. Adapters: expo-sqlite on the phone, node:sqlite in tests. */
export interface SqlDb {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlValue[]): Promise<void>;
  all<T = Record<string, SqlValue>>(sql: string, params?: SqlValue[]): Promise<T[]>;
  /** Runs fn in one transaction on this connection; rolls back if fn throws. */
  transaction<T>(fn: () => Promise<T>): Promise<T>;
}

/** A change in the shape the push endpoint takes. */
export interface Change {
  table: 'items' | 'parties' | 'sale' | 'payment_in' | 'purchase' | 'payment_out' | 'stock_adjust' | 'reverse' | 'expense' | 'transfer' | 'money_adjust';
  data: Record<string, unknown> & { id: string };
}

export interface OutboxEntry {
  seq: number;
  change: Change;
  attempts: number;
}

export interface PushResult {
  id: string;
  table: string;
  status: 'applied' | 'already_applied' | 'rejected';
  code?: string;
  fields?: Record<string, string[]>;
}

export interface PullResponse {
  cursor: number;
  has_more: boolean;
  changes: Record<string, Record<string, unknown>[]>;
}

export interface SyncApi {
  push(changes: Change[]): Promise<PushResult[]>;
  pull(cursor: number): Promise<PullResponse>;
}

export interface SyncResult {
  pushed: number;
  rejected: number;
  pulledRows: number;
}

export interface SyncStatus {
  pending: number;
  failed: number;
}
