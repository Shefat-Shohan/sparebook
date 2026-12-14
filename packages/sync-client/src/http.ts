import type { Change, PullResponse, PushResult, SyncApi } from './types';

export class ApiError extends Error {
  constructor(public readonly status: number, public readonly body: unknown) {
    super(`API error ${status}`);
  }
}

export interface HttpApiOptions {
  /** For example https://api.example.com (no trailing slash). */
  baseUrl: string;
  token: string;
  businessId: string;
  fetchImpl?: typeof fetch;
}

export function createHttpApi({ baseUrl, token, businessId, fetchImpl = fetch }: HttpApiOptions): SyncApi {
  const headers = {
    Authorization: `Bearer ${token}`,
    'X-Business-Id': businessId,
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };

  async function call<T>(path: string, init: RequestInit): Promise<T> {
    const response = await fetchImpl(`${baseUrl}/api/v1${path}`, { ...init, headers });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) throw new ApiError(response.status, body);
    return body as T;
  }

  return {
    async push(changes: Change[]): Promise<PushResult[]> {
      const body = await call<{ results: PushResult[] }>('/sync/push', { method: 'POST', body: JSON.stringify({ changes }) });
      return body.results;
    },
    pull(cursor: number): Promise<PullResponse> {
      return call<PullResponse>(`/sync/pull?cursor=${cursor}`, { method: 'GET' });
    },
  };
}
