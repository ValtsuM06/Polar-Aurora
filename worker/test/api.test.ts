import { afterEach, describe, expect, it, vi } from 'vitest';
import { deliverDue, Env, handle } from '../src/api';
import { verifySignature } from '../src/polar';
import { duePushes } from '../src/push';
import { recoveryPush } from '../src/recovery';
import { Device, getDevice, putDevice } from '../src/store';
import { memoryKV } from './kvMock';

const ID = '3f1c2a4b-5d6e-4f70-8a9b-0c1d2e3f4a5b';
const BASE = 'https://w.example';
const mkEnv = (): Env => ({
  ANTHROPIC_API_KEY: 'k',
  APP_TOKEN: 'secret',
  STORE: memoryKV(),
  POLAR_CLIENT_ID: 'cid',
  POLAR_CLIENT_SECRET: 'csecret',
  VAPID_PUBLIC_KEY: 'vpub',
  VAPID_PRIVATE_KEY: 'vpriv',
});
const noAnalyze = vi.fn();
const call = (env: Env, path: string, init: RequestInit & { device?: string } = {}) =>
  handle(
    new Request(`${BASE}${path}`, {
      ...init,
      headers: { 'content-type': 'application/json', ...(init.device ? { 'x-device-id': init.device } : {}) },
    }),
    env,
    noAnalyze,
  );

afterEach(() => vi.unstubAllGlobals());

describe('device registration', () => {
  it('rejects a malformed device id', async () => {
    expect((await call(mkEnv(), '/api/device', { method: 'POST', device: 'abc', body: '{}' })).status).toBe(400);
  });

  it('creates the device, stores the profile and returns the VAPID key', async () => {
    const env = mkEnv();
    const profile = { weightKg: 72, sport: 'juoksu', usualTrainingTimes: ['17:00'] };
    const res = await call(env, '/api/device', { method: 'POST', device: ID, body: JSON.stringify({ profile }) });
    expect(await res.json()).toEqual({ polarConnected: false, pushEnabled: false, calendarConnected: false, vapidPublicKey: 'vpub' });
    expect((await getDevice(env.STORE, ID))?.profile).toEqual(profile);
  });
});

describe('POST /api/analyze', () => {
  it('needs a registered device', async () => {
    const env = mkEnv();
    const body = JSON.stringify({ imageBase64: 'aGVsbG8=', mediaType: 'image/jpeg' });
    expect((await call(env, '/api/analyze', { method: 'POST', device: ID, body })).status).toBe(401);
    await putDevice(env.STORE, { id: ID, schedule: [], sent: [] });
    const analyze = async () => ({ notFood: true, items: [], kcalLow: 0, kcalHigh: 0 });
    const res = await handle(
      new Request(`${BASE}/api/analyze`, { method: 'POST', headers: { 'x-device-id': ID }, body }),
      env,
      analyze,
    );
    expect(res.status).toBe(200);
  });
});

describe('Polar login', () => {
  it('redirects to Polar with a stored state', async () => {
    const env = mkEnv();
    await putDevice(env.STORE, { id: ID, schedule: [], sent: [] });
    const res = await call(env, `/polar/login?device=${ID}`);
    expect(res.status).toBe(302);
    const loc = new URL(res.headers.get('location')!);
    expect(loc.origin + loc.pathname).toBe('https://flow.polar.com/oauth2/authorization');
    expect(loc.searchParams.get('redirect_uri')).toBe(`${BASE}/polar/callback`);
    expect(await env.STORE.get(`state:${loc.searchParams.get('state')}`)).toBe(ID);
  });

  it('callback with an unknown state shows an error page and calls nothing', async () => {
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    const res = await call(mkEnv(), '/polar/callback?state=nope&code=x');
    expect(await res.text()).toContain('epäonnistui');
    expect(f).not.toHaveBeenCalled();
  });

  it('callback links the Polar user to the device', async () => {
    const env = mkEnv();
    await putDevice(env.STORE, { id: ID, schedule: [], sent: [] });
    await env.STORE.put('state:s1', ID);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('oauth2/token')) return Response.json({ access_token: 'tok', x_user_id: 42 });
        if (url.endsWith('/v3/users')) return new Response(null, { status: 409 });
        if (url.endsWith('/v3/webhooks')) return Response.json({ data: { signature_secret_key: 'whsec' } }, { status: 201 });
        return new Response(null, { status: 500 });
      }),
    );
    const res = await call(env, '/polar/callback?state=s1&code=c');
    expect(await res.text()).toContain('Polar yhdistetty');
    expect((await getDevice(env.STORE, ID))?.polar).toEqual({ userId: 42, token: 'tok' });
    expect(await env.STORE.get('pu:42')).toBe(ID);
    expect(await env.STORE.get('webhook:secret')).toBe('whsec');
    expect(await env.STORE.get('state:s1')).toBeNull();
  });
});

describe('GET /api/polar/day', () => {
  it('reports not connected without a Polar link', async () => {
    const res = await call(mkEnv(), '/api/polar/day?date=2026-12-15', { device: ID });
    expect(await res.json()).toEqual({ connected: false, energy: null, sleep: null, workouts: [], planned: [] });
  });

  it('rejects a bad date', async () => {
    expect((await call(mkEnv(), '/api/polar/day?date=15.12.', { device: ID })).status).toBe(400);
  });
});

describe('push schedule', () => {
  it('keeps at most 12 valid items and trims text', async () => {
    const env = mkEnv();
    await putDevice(env.STORE, { id: ID, schedule: [], sent: ['a'] });
    const items = [
      { key: 'bad', at: 'not a date', title: 't', body: 'b' },
      ...Array.from({ length: 15 }, (_, i) => ({ key: `k${i}`, at: '2026-12-15T10:00:00Z', title: 'x'.repeat(200), body: 'b' })),
    ];
    const res = await call(env, '/api/push/schedule', { method: 'POST', device: ID, body: JSON.stringify({ items }) });
    expect(await res.json()).toEqual({ ok: true, sent: ['a'] });
    const d = (await getDevice(env.STORE, ID))!;
    expect(d.schedule).toHaveLength(12);
    expect(d.schedule[0].key).toBe('k0');
    expect(d.schedule[0].title).toHaveLength(80);
  });

  it('rejects a non-https subscription', async () => {
    const body = JSON.stringify({ subscription: { endpoint: 'http://x', keys: { p256dh: 'a', auth: 'b' } } });
    expect((await call(mkEnv(), '/api/push/subscribe', { method: 'POST', device: ID, body })).status).toBe(400);
  });
});

describe('duePushes', () => {
  const now = Date.parse('2026-12-15T12:00:00Z');
  const d: Device = {
    id: ID,
    sent: ['done'],
    schedule: [
      { key: 'due', at: '2026-12-15T11:50:00Z', title: '', body: '' },
      { key: 'done', at: '2026-12-15T11:55:00Z', title: '', body: '' },
      { key: 'stale', at: '2026-12-15T11:00:00Z', title: '', body: '' },
      { key: 'future', at: '2026-12-15T12:10:00Z', title: '', body: '' },
    ],
  };
  it('returns only due, recent, unsent items', () => {
    expect(duePushes(d, now).map((s) => s.key)).toEqual(['due']);
  });
  it('deliverDue skips devices without a subscription', async () => {
    const env = mkEnv();
    await putDevice(env.STORE, d);
    expect(await deliverDue(env, BASE, now)).toBe(0);
  });
});

describe('webhook', () => {
  async function sign(secret: string, body: string) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
    return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  it('verifySignature accepts the right HMAC and rejects others', async () => {
    const sig = await sign('s', 'body');
    expect(await verifySignature('s', 'body', sig)).toBe(true);
    expect(await verifySignature('s', 'body2', sig)).toBe(false);
    expect(await verifySignature('s', 'body', null)).toBe(false);
  });

  it('answers PING and refuses unsigned events', async () => {
    const env = mkEnv();
    const ping = handle(new Request(`${BASE}/polar/webhook`, { method: 'POST', headers: { 'polar-webhook-event': 'PING' }, body: '{}' }), env, noAnalyze);
    expect((await ping).status).toBe(200);
    await env.STORE.put('webhook:secret', 's');
    const ev = handle(
      new Request(`${BASE}/polar/webhook`, { method: 'POST', headers: { 'polar-webhook-event': 'EXERCISE', 'polar-webhook-signature': '00' }, body: '{}' }),
      env,
      noAnalyze,
    );
    expect((await ev).status).toBe(401);
  });
});

describe('recoveryPush', () => {
  it('scales to body weight and uses the same key as the app', () => {
    const m = recoveryPush({ start: '2026-12-15T16:00:00Z', end: '2026-12-15T17:00:00Z', kcal: 500, sport: 'RUNNING' }, 70);
    expect(m.key).toBe('recovery:2026-12-15T17:00:00Z');
    expect(m.body).toContain('~21 g');
    expect(m.body).toContain('~70 g');
  });
});

describe('calendar', () => {
  const URL_OK = 'https://calendar.google.com/calendar/ical/x%40gmail.com/private-abc/basic.ics';
  const soon = new Date(Date.now() + 2 * 60 * 60_000);
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const ics = `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:1\r\nSUMMARY:Juoksu\r\nDTSTART:${stamp(soon)}\r\nEND:VEVENT\r\nEND:VCALENDAR`;

  it('rejects addresses that are not Google secret iCal links', async () => {
    const env = mkEnv();
    await putDevice(env.STORE, { id: ID, schedule: [], sent: [] });
    const res = await call(env, '/api/calendar', { method: 'POST', device: ID, body: JSON.stringify({ url: 'https://evil.example/x.ics' }) });
    expect(res.status).toBe(400);
  });

  it('saves a working calendar, lists upcoming workouts, and can be removed', async () => {
    const env = mkEnv();
    await putDevice(env.STORE, { id: ID, schedule: [], sent: [] });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(ics)));
    const res = await call(env, '/api/calendar', { method: 'POST', device: ID, body: JSON.stringify({ url: URL_OK, allEvents: true }) });
    const body = (await res.json()) as { connected: boolean; upcoming: { title: string }[] };
    expect(body.connected).toBe(true);
    expect(body.upcoming.map((w) => w.title)).toEqual(['Juoksu']);
    expect((await getDevice(env.STORE, ID))?.calendar?.url).toBe(URL_OK);
    await call(env, '/api/calendar', { method: 'DELETE', device: ID });
    expect((await getDevice(env.STORE, ID))?.calendar).toBeUndefined();
  });

  it('does not save a calendar that cannot be fetched', async () => {
    const env = mkEnv();
    await putDevice(env.STORE, { id: ID, schedule: [], sent: [] });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 404 })));
    const res = await call(env, '/api/calendar', { method: 'POST', device: ID, body: JSON.stringify({ url: URL_OK }) });
    expect(res.status).toBe(502);
    expect((await getDevice(env.STORE, ID))?.calendar).toBeUndefined();
  });

  it('day data includes planned workouts even without Polar', async () => {
    const env = mkEnv();
    const date = new Date(Date.now() + 2 * 60 * 60_000).toLocaleDateString('en-CA', { timeZone: 'Europe/Helsinki' });
    await putDevice(env.STORE, { id: ID, schedule: [], sent: [], calendar: { url: URL_OK, allEvents: true, keywords: [] } });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(ics)));
    const res = await call(env, `/api/polar/day?date=${date}`, { device: ID });
    const body = (await res.json()) as { connected: boolean; planned: { title: string }[] };
    expect(body.connected).toBe(false);
    expect(body.planned.map((w) => w.title)).toEqual(['Juoksu']);
  });
});

describe('preWorkoutPushes', () => {
  it('fires 90 min before a calendar workout with the app-compatible key, once', async () => {
    const { preWorkoutPushes } = await import('../src/api');
    const w = { start: '2026-12-15T15:00:00.000Z', end: '2026-12-15T16:00:00.000Z', title: 'Sali' };
    const at = Date.parse('2026-12-15T13:31:00Z');
    expect(preWorkoutPushes([w], [], Date.parse('2026-12-15T13:20:00Z'))).toEqual([]);
    const due = preWorkoutPushes([w], [], at);
    expect(due.map((p) => p.key)).toEqual(['pre_workout:2026-12-15:17:00']);
    expect(due[0].title).toBe('Välipala ennen klo 17:00 treeniä');
    expect(preWorkoutPushes([w], ['pre_workout:2026-12-15:17:00'], at)).toEqual([]);
  });

  it('dayRange covers a Helsinki day', async () => {
    const { dayRange } = await import('../src/api');
    expect(dayRange('2026-12-15').map((t) => new Date(t).toISOString())).toEqual(['2026-12-14T22:00:00.000Z', '2026-12-15T22:00:00.000Z']);
    expect(new Date(dayRange('2026-07-01')[0]).toISOString()).toBe('2026-06-30T21:00:00.000Z');
  });
});

describe('google calendar redirect page', () => {
  it('redirects to the web settings by script', async () => {
    const { handle } = await import('../src/api');
    const res = await handle(new Request('https://x.dev/go/google-calendar?to=settings'), {} as never, (async () => ({})) as never);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    const html = await res.text();
    expect(html).toContain('location.replace("https://calendar.google.com/calendar/r/settings")');
  });
});

describe('privacy page', () => {
  it('is served in Finnish and names the calendar scope', async () => {
    const { handle } = await import('../src/api');
    const res = await handle(new Request('https://x.dev/tietosuoja'), {} as never, (async () => ({})) as never);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('calendar.readonly');
  });
});
