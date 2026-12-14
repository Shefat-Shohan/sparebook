import { ApiError } from './http';

export interface ShopSummary {
  id: string;
  name: string;
  kind: string;
  role: string;
}

export interface Me {
  user: { id: number; phone_e164: string };
  businesses: ShopSummary[];
}

export interface AuthApi {
  requestOtp(phoneE164: string): Promise<void>;
  /** Returns the device token. */
  verifyOtp(phoneE164: string, code: string, deviceName: string): Promise<string>;
  me(token: string): Promise<Me>;
  createBusiness(token: string, input: { name: string; kind?: 'retail' | 'wholesale' | 'repair'; district?: string }): Promise<ShopSummary>;
  logout(token: string): Promise<void>;
  /** The phones signed in to this person's account. */
  listDevices(token: string): Promise<Device[]>;
  /** Signs another phone out for good. It must enter a new code to come back. */
  revokeDevice(token: string, id: number): Promise<void>;
}

export interface Device {
  id: number;
  name: string;
  lastUsedAt: string | null;
  createdAt: string | null;
  /** True for the phone asking. */
  current: boolean;
}

/** The login endpoints. They need no business header, unlike the sync endpoints. */
export function createAuthApi(baseUrl: string, fetchImpl: typeof fetch = fetch): AuthApi {
  async function call<T>(path: string, init: RequestInit & { token?: string }): Promise<T> {
    const { token, ...rest } = init;
    const response = await fetchImpl(`${baseUrl}/api/v1${path}`, {
      ...rest,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) throw new ApiError(response.status, body);
    return body as T;
  }

  const post = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) });

  return {
    async requestOtp(phone) {
      await call('/auth/otp', post({ phone }));
    },
    async verifyOtp(phone, code, deviceName) {
      const body = await call<{ token: string }>('/auth/otp/verify', post({ phone, code, device_name: deviceName }));
      return body.token;
    },
    me: (token) => call<Me>('/me', { method: 'GET', token }),
    createBusiness: (token, input) => call<ShopSummary>('/businesses', { ...post(input), token }),
    async logout(token) {
      await call('/auth/logout', { method: 'POST', token });
    },
    async listDevices(token) {
      const body = await call<{ devices: { id: number; name: string; last_used_at: string | null; created_at: string | null; current: boolean }[] }>(
        '/devices',
        { method: 'GET', token },
      );
      return body.devices.map((d) => ({ id: d.id, name: d.name, lastUsedAt: d.last_used_at, createdAt: d.created_at, current: d.current }));
    },
    async revokeDevice(token, id) {
      await call(`/devices/${id}`, { method: 'DELETE', token });
    },
  };
}

export type LoginFailure = 'invalid_phone' | 'too_many_requests' | 'wrong_code' | 'network' | 'unknown';

/** Turns an API failure into a code the screen can show in Bangla. */
export function loginFailure(error: unknown): LoginFailure {
  if (!(error instanceof ApiError)) return 'network';
  if (error.status === 429) return 'too_many_requests';
  const message = (error.body as { message?: string } | null)?.message;
  const errors = (error.body as { errors?: Record<string, string[]> } | null)?.errors;
  if (error.status === 422 && (errors?.phone || message === 'invalid_phone')) return 'invalid_phone';
  if (error.status === 422) return 'wrong_code';
  return 'unknown';
}
