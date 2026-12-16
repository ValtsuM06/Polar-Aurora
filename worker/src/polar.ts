import { PolarActivity, PolarExercise, PolarNight, PolarRecharge } from './polarMap';

const API = 'https://www.polaraccesslink.com/v3';
export const AUTHORIZE_URL = 'https://flow.polar.com/oauth2/authorization';
const TOKEN_URL = 'https://polarremote.com/v2/oauth2/token';

export type PolarEnv = { POLAR_CLIENT_ID: string; POLAR_CLIENT_SECRET: string };

const basic = (env: PolarEnv) => `Basic ${btoa(`${env.POLAR_CLIENT_ID}:${env.POLAR_CLIENT_SECRET}`)}`;

export async function exchangeCode(env: PolarEnv, code: string, redirectUri: string): Promise<{ token: string; userId: number }> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { authorization: basic(env), 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri }),
  });
  if (!res.ok) throw new Error(`token exchange ${res.status}`);
  const body = (await res.json()) as { access_token: string; x_user_id: number };
  return { token: body.access_token, userId: body.x_user_id };
}

/** Registers the Polar user for this client. 409 = already registered, which is fine. */
export async function registerUser(token: string, memberId: string): Promise<void> {
  const res = await fetch(`${API}/users`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ 'member-id': memberId }),
  });
  if (!res.ok && res.status !== 409) throw new Error(`register ${res.status}`);
}

async function get<T>(token: string, path: string): Promise<T | null> {
  const res = await fetch(`${API}${path}`, { headers: { authorization: `Bearer ${token}`, accept: 'application/json' } });
  if (res.status === 204 || res.status === 404) return null;
  if (!res.ok) throw new Error(`GET ${path} ${res.status}`);
  return (await res.json()) as T;
}

export const getActivity = (token: string, date: string) => get<PolarActivity>(token, `/users/activities/${date}`);
export const listSleep = async (token: string) => (await get<{ nights: PolarNight[] }>(token, '/users/sleep'))?.nights ?? [];
export const listRecharge = async (token: string) =>
  (await get<{ recharges: PolarRecharge[] }>(token, '/users/nightly-recharge'))?.recharges ?? [];
export const listExercises = async (token: string) => (await get<PolarExercise[]>(token, '/exercises?zones=true')) ?? [];
export const getExerciseByUrl = async (token: string, url: string): Promise<PolarExercise | null> => {
  if (!url.startsWith(`${API}/`)) return null;
  const path = url.slice(API.length);
  return get<PolarExercise>(token, `${path}${path.includes('?') ? '&' : '?'}zones=true`);
};

/** Creates the client's single webhook. Returns the signing secret (only available now). */
export async function createWebhook(env: PolarEnv, url: string): Promise<string | null> {
  const res = await fetch(`${API}/webhooks`, {
    method: 'POST',
    headers: { authorization: basic(env), 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ events: ['EXERCISE'], url }),
  });
  if (res.status === 409) return null; // already exists
  if (!res.ok) throw new Error(`webhook ${res.status}`);
  return ((await res.json()) as { data: { signature_secret_key: string } }).data.signature_secret_key;
}

export async function verifySignature(secret: string, body: string, signatureHex: string | null): Promise<boolean> {
  if (!signatureHex) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)));
  const hex = [...mac].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (hex.length !== signatureHex.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ signatureHex.toLowerCase().charCodeAt(i);
  return diff === 0;
}
