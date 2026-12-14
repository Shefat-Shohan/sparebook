import type { SqlStore } from './store';
import type { SyncApi, SyncResult } from './types';

export interface SyncEngineOptions {
  store: SqlStore;
  api: SyncApi;
  /** Changes per push request. The server accepts up to 500. */
  batchSize?: number;
  /** Safety stop for one run of pull pages. */
  maxPullPages?: number;
}

/** Wait before retry number `attempt` (0, 1, 2 ...): 5 seconds growing to 5 minutes. */
export function retryDelayMs(attempt: number): number {
  return Math.min(5_000 * 2 ** attempt, 300_000);
}

/**
 * Push first, then pull, so the shop always sees the server's final version of its own changes.
 * Only one run happens at a time: callers that arrive while one is running share its result.
 */
export function createSyncEngine({ store, api, batchSize = 100, maxPullPages = 100 }: SyncEngineOptions) {
  let running: Promise<SyncResult> | null = null;

  async function run(): Promise<SyncResult> {
    let pushed = 0;
    let rejected = 0;

    for (;;) {
      const batch = await store.pending(batchSize);
      if (batch.length === 0) break;

      let results;
      try {
        results = await api.push(batch.map((e) => e.change));
      } catch (error) {
        await store.bumpAttempts(batch); // network or server trouble: keep everything, try again later
        throw error;
      }
      const settled = await store.settle(batch, results);
      pushed += settled.done;
      rejected += settled.rejected;
    }

    let pulledRows = 0;
    let cursor = await store.getCursor();
    for (let page = 0; page < maxPullPages; page++) {
      const response = await api.pull(cursor);
      pulledRows += await store.applyPull(response.changes, response.cursor);
      cursor = response.cursor;
      if (!response.has_more) break;
    }

    return { pushed, rejected, pulledRows };
  }

  return {
    sync(): Promise<SyncResult> {
      running ??= run().finally(() => {
        running = null;
      });
      return running;
    },
  };
}
