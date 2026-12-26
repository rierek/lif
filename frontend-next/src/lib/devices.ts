import { apiUrl } from '@/lib/paths';

// The device list and the pairing code of lif-serve (internal/commands/serve_devices.go). Lazy code only.

export type Device = {
  id: string;
  name: string;
  /** Signed in with the access token. */
  manager: boolean;
  /** The device that asks. */
  current: boolean;
  connected: boolean;
  pairedAt: string;
  lastUsed: string;
};

export type DeviceList = {
  /** `open`: a server without a token; it has no devices. */
  access: 'token' | 'open';
  canManage: boolean;
  /** The devices outlive the server process. */
  persistent: boolean;
  devices: Device[];
};

/** `expiresIn`: the seconds the code still works, by the server's clock. */
type PairingCode = { code: string; url: string; expiresIn: number };
type PairingState = { state: 'waiting' | 'locked' | 'expired' | 'none' } | { state: 'used'; device: { id: string; name: string } };

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const answer = await fetch(apiUrl(path), { cache: 'no-store', ...init });
  if (!answer.ok) throw new Error(`lif-serve: ${answer.status}`);
  return (answer.status === 204 ? undefined : await answer.json()) as T;
}

export const listDevices = () => call<DeviceList>('api/devices');
/** A device that is gone already counts as removed: the list that follows shows it. */
export async function removeDevice(id: string): Promise<void> {
  const answer = await fetch(apiUrl(`api/devices/${encodeURIComponent(id)}`), { method: 'DELETE' });
  if (!answer.ok && answer.status !== 404) throw new Error(`lif-serve: ${answer.status}`);
}
export const createCode = () => call<PairingCode>('api/pairing-code', { method: 'POST' });
export const codeState = () => call<PairingState>('api/pairing-code');
/** `keepalive`: the request still goes out when the page closes. */
export const cancelCode = () => call<void>('api/pairing-code', { method: 'DELETE', keepalive: true });

/**
 * Signs this browser out. `POST /signout` ends the cookie and every record of this browser; `DELETE` would end one row only, and
 * one browser can hold two.
 */
export async function signOut(): Promise<void> {
  const answer = await fetch(apiUrl('signout'), { method: 'POST', redirect: 'manual' });
  // The server answers 303 to the app, which the request is not to follow.
  if (answer.type === 'opaqueredirect' || answer.ok) return;
  // Neither says no: above 500 a proxy lost the server's answer, and 401 is a device that is signed out, perhaps by the request before.
  throw answer.status > 500 || answer.status === 401 ? new Error(`lif-serve: ${answer.status}`) : new SignOutRefused(`lif-serve: ${answer.status}`);
}

/** The server said no to "Sign out": the device is still signed in. */
export class SignOutRefused extends Error {}
