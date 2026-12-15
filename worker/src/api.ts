import { MediaType } from './claude';
import { FoodAnalysis, toResponse } from './schema';
import {
  AUTHORIZE_URL,
  createWebhook,
  exchangeCode,
  getActivity,
  getExerciseByUrl,
  listExercises,
  listRecharge,
  listSleep,
  registerUser,
  verifySignature,
} from './polar';
import { energyFromActivity, exerciseToWorkout, sleepForMorning, workoutsForDay } from './polarMap';
import { duePushes, sendPush } from './push';
import { recoveryPush } from './recovery';
import { deviceForPolarUser, getDevice, getOrCreateDevice, isDeviceId, Profile, putDevice, ScheduledPush } from './store';
import type { PushSubscription } from '@block65/webcrypto-web-push';

export interface Env {
  ANTHROPIC_API_KEY: string;
  /** Shared secret for the native app's /analyze */
  APP_TOKEN: string;
  LIMITER?: RateLimit;
  STORE: KVNamespace;
  POLAR_CLIENT_ID: string;
  POLAR_CLIENT_SECRET: string;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  VAPID_SUBJECT?: string;
}

export type Analyzer = (imageBase64: string, mediaType: MediaType) => Promise<FoodAnalysis>;

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MEDIA_TYPES: MediaType[] = ['image/jpeg', 'image/png', 'image/webp'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const RECOVERY_WINDOW_MS = 90 * 60_000;

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function sameToken(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

async function rateLimited(req: Request, env: Env): Promise<boolean> {
  if (!env.LIMITER) return false;
  const { success } = await env.LIMITER.limit({ key: req.headers.get('cf-connecting-ip') ?? 'unknown' });
  return !success;
}

async function analyzeBody(req: Request, analyze: Analyzer): Promise<Response> {
  let body: { imageBase64?: unknown; mediaType?: unknown };
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'bad_json' });
  }
  const { imageBase64, mediaType } = body;
  if (typeof imageBase64 !== 'string' || !MEDIA_TYPES.includes(mediaType as MediaType)) {
    return json(400, { error: 'bad_request' });
  }
  if ((imageBase64.length * 3) / 4 > MAX_IMAGE_BYTES) return json(413, { error: 'too_large' });
  try {
    return json(200, toResponse(await analyze(imageBase64, mediaType as MediaType)));
  } catch (e) {
    console.error('analyze failed', e);
    return json(502, { error: 'upstream' });
  }
}

const deviceId = (req: Request) => req.headers.get('x-device-id');

export async function handle(req: Request, env: Env, analyze: Analyzer): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;
  const origin = url.origin;

  // Native app: shared token.
  if (req.method === 'POST' && path === '/analyze') {
    if (!env.APP_TOKEN || !sameToken(req.headers.get('x-app-token') ?? '', env.APP_TOKEN)) return json(401, { error: 'unauthorized' });
    if (await rateLimited(req, env)) return json(429, { error: 'rate_limited' });
    return analyzeBody(req, analyze);
  }

  // Web app: a registered device id.
  if (req.method === 'POST' && path === '/api/analyze') {
    const id = deviceId(req);
    if (!isDeviceId(id) || !(await getDevice(env.STORE, id))) return json(401, { error: 'unauthorized' });
    if (await rateLimited(req, env)) return json(429, { error: 'rate_limited' });
    return analyzeBody(req, analyze);
  }

  if (req.method === 'POST' && path === '/api/device') {
    const id = deviceId(req);
    if (!isDeviceId(id)) return json(400, { error: 'bad_device' });
    const body = (await req.json().catch(() => ({}))) as { profile?: Profile };
    const d = await getOrCreateDevice(env.STORE, id);
    if (body.profile && typeof body.profile.weightKg === 'number') d.profile = body.profile;
    await putDevice(env.STORE, d);
    return json(200, { polarConnected: !!d.polar, pushEnabled: !!d.push, vapidPublicKey: env.VAPID_PUBLIC_KEY });
  }

  if (req.method === 'GET' && path === '/polar/login') {
    const id = url.searchParams.get('device');
    if (!isDeviceId(id) || !(await getDevice(env.STORE, id))) return json(400, { error: 'bad_device' });
    const state = crypto.randomUUID();
    await env.STORE.put(`state:${state}`, id, { expirationTtl: 900 });
    const auth = new URL(AUTHORIZE_URL);
    auth.searchParams.set('response_type', 'code');
    auth.searchParams.set('client_id', env.POLAR_CLIENT_ID);
    auth.searchParams.set('redirect_uri', `${origin}/polar/callback`);
    auth.searchParams.set('scope', 'accesslink.read_all');
    auth.searchParams.set('state', state);
    return Response.redirect(auth.toString(), 302);
  }

  if (req.method === 'GET' && path === '/polar/callback') {
    const state = url.searchParams.get('state') ?? '';
    const code = url.searchParams.get('code');
    const id = await env.STORE.get(`state:${state}`);
    if (!id || !code) return page('Polar-yhteys epäonnistui', 'Linkki on vanhentunut. Yritä uudelleen sovelluksen asetuksista.');
    await env.STORE.delete(`state:${state}`);
    try {
      const { token, userId } = await exchangeCode(env, code, `${origin}/polar/callback`);
      await registerUser(token, id);
      const d = await getOrCreateDevice(env.STORE, id);
      d.polar = { userId, token };
      await putDevice(env.STORE, d);
      await env.STORE.put(`pu:${userId}`, id);
      if (!(await env.STORE.get('webhook:secret'))) {
        const secret = await createWebhook(env, `${origin}/polar/webhook`).catch((e) => (console.error('webhook', e), null));
        if (secret) await env.STORE.put('webhook:secret', secret);
      }
    } catch (e) {
      console.error('polar callback', e);
      return page('Polar-yhteys epäonnistui', 'Hyväksy kaikki Polarin pyytämät suostumukset ja yritä uudelleen.');
    }
    return page('Polar yhdistetty ✓', 'Voit palata Polar Aurora -sovellukseen.', '/');
  }

  if (req.method === 'GET' && path === '/api/polar/day') {
    const id = deviceId(req);
    const date = url.searchParams.get('date') ?? '';
    if (!isDeviceId(id) || !DATE.test(date)) return json(400, { error: 'bad_request' });
    const d = await getDevice(env.STORE, id);
    if (!d?.polar) return json(200, { connected: false, energy: null, sleep: null, workouts: [] });
    const t = d.polar.token;
    try {
      const [activity, nights, recharges, exercises] = await Promise.all([
        getActivity(t, date),
        listSleep(t),
        listRecharge(t),
        listExercises(t),
      ]);
      return json(200, {
        connected: true,
        energy: energyFromActivity(date, activity),
        sleep: sleepForMorning(date, nights, recharges),
        workouts: workoutsForDay(date, exercises),
      });
    } catch (e) {
      console.error('polar day', e);
      return json(502, { error: 'polar' });
    }
  }

  if (req.method === 'POST' && path === '/api/push/subscribe') {
    const id = deviceId(req);
    if (!isDeviceId(id)) return json(400, { error: 'bad_device' });
    const body = (await req.json().catch(() => ({}))) as { subscription?: PushSubscription };
    if (!body.subscription?.endpoint?.startsWith('https://')) return json(400, { error: 'bad_subscription' });
    const d = await getOrCreateDevice(env.STORE, id);
    d.push = body.subscription;
    await putDevice(env.STORE, d);
    return json(200, { ok: true });
  }

  if (req.method === 'POST' && path === '/api/push/schedule') {
    const id = deviceId(req);
    if (!isDeviceId(id)) return json(400, { error: 'bad_device' });
    const body = (await req.json().catch(() => ({}))) as { items?: ScheduledPush[] };
    const d = await getDevice(env.STORE, id);
    if (!d) return json(404, { error: 'no_device' });
    d.schedule = (body.items ?? [])
      .filter((s) => typeof s.key === 'string' && !Number.isNaN(Date.parse(s.at)))
      .slice(0, 12)
      .map(({ key, at, title, body: b }) => ({ key, at, title: String(title).slice(0, 80), body: String(b).slice(0, 160) }));
    await putDevice(env.STORE, d);
    return json(200, { ok: true, sent: d.sent.slice(-20) });
  }

  if (req.method === 'POST' && path === '/polar/webhook') {
    const raw = await req.text();
    const event = req.headers.get('polar-webhook-event');
    if (event === 'PING') return json(200, { ok: true });
    const secret = await env.STORE.get('webhook:secret');
    if (!secret || !(await verifySignature(secret, raw, req.headers.get('polar-webhook-signature')))) return json(401, { error: 'bad_signature' });
    const payload = JSON.parse(raw) as { event: string; user_id: number; url: string };
    if (payload.event === 'EXERCISE') await onExercise(env, payload, origin);
    return json(200, { ok: true });
  }

  return json(404, { error: 'not_found' });
}

async function onExercise(env: Env, p: { user_id: number; url: string }, origin: string): Promise<void> {
  const d = await deviceForPolarUser(env.STORE, p.user_id);
  if (!d?.polar || !d.push) return;
  const ex = await getExerciseByUrl(d.polar.token, p.url);
  if (!ex) return;
  const w = exerciseToWorkout(ex);
  if (Date.now() - Date.parse(w.end) > RECOVERY_WINDOW_MS) return;
  const msg = recoveryPush(w, d.profile?.weightKg ?? 70);
  if (d.sent.includes(msg.key)) return;
  const status = await sendPush(env, d.push, msg, origin);
  if (status === 404 || status === 410) delete d.push;
  d.sent.push(msg.key);
  await putDevice(env.STORE, d);
}

/** Cron: deliver scheduled suggestions that are due. */
export async function deliverDue(env: Env, origin: string, now = Date.now()): Promise<number> {
  let count = 0;
  let cursor: string | undefined;
  do {
    const list = await env.STORE.list({ prefix: 'dev:', cursor });
    for (const k of list.keys) {
      const d = await getDevice(env.STORE, k.name.slice(4));
      if (!d?.push) continue;
      const due = duePushes(d, now);
      if (due.length === 0) continue;
      for (const s of due) {
        const status = await sendPush(env, d.push, s, origin);
        if (status === 404 || status === 410) {
          delete d.push;
          break;
        }
        d.sent.push(s.key);
        count++;
      }
      await putDevice(env.STORE, d);
    }
    cursor = list.list_complete ? undefined : list.cursor;
  } while (cursor);
  return count;
}

function page(title: string, text: string, href?: string): Response {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const html = `<!doctype html><html lang="fi"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<body style="font-family:system-ui;background:#0E1116;color:#F2F4F7;padding:32px"><h1>${esc(title)}</h1><p>${esc(text)}</p>${href ? `<p><a style="color:#E5002B" href="${href}">Avaa Polar Aurora</a></p>` : ''}</body></html>`;
  return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
}
