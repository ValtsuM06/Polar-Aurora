import { afterEach, describe, expect, it, vi } from 'vitest';
import { Env, handle } from '../src/api';
import { authorizeUrl, eventsToWorkouts, GOOGLE_SCOPE } from '../src/google';
import { getDevice, putDevice } from '../src/store';
import { memoryKV } from './kvMock';

const ID = '3f1c2a4b-5d6e-4f70-8a9b-0c1d2e3f4a5b';
const BASE = 'https://w.example';
const mkEnv = (): Env => ({
  ANTHROPIC_API_KEY: 'k', APP_TOKEN: 's', STORE: memoryKV(), POLAR_CLIENT_ID: 'p', POLAR_CLIENT_SECRET: 'ps',
  VAPID_PUBLIC_KEY: 'v', VAPID_PRIVATE_KEY: 'vp', GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsecret',
});
const call = (env: Env, path: string, init: RequestInit = {}) =>
  handle(new Request(`${BASE}${path}`, { ...init, headers: { 'content-type': 'application/json', 'x-device-id': ID } }), env, vi.fn());

afterEach(() => vi.unstubAllGlobals());

describe('Google sign-in', () => {
  it('asks for offline, read-only calendar access', () => {
    const u = new URL(authorizeUrl({ GOOGLE_CLIENT_ID: 'gid' }, `${BASE}/google/callback`, 'st'));
    expect(u.searchParams.get('scope')).toBe(GOOGLE_SCOPE);
    expect(GOOGLE_SCOPE).toBe('https://www.googleapis.com/auth/calendar.readonly');
    expect(u.searchParams.get('access_type')).toBe('offline');
    expect(u.searchParams.get('state')).toBe('st');
  });

  it('login redirects to Google and remembers the device', async () => {
    const env = mkEnv();
    await putDevice(env.STORE, { id: ID, schedule: [], sent: [] });
    const res = await call(env, `/google/login?device=${ID}`);
    const loc = new URL(res.headers.get('location')!);
    expect(loc.host).toBe('accounts.google.com');
    expect(await env.STORE.get(`gstate:${loc.searchParams.get('state')}`)).toBe(ID);
  });

  it('login explains when Google credentials are missing', async () => {
    const env = { ...mkEnv(), GOOGLE_CLIENT_ID: undefined };
    expect(await (await call(env, `/google/login?device=${ID}`)).text()).toContain('ei ole käytössä');
  });

  it('callback stores the refresh token and replaces an iCal link', async () => {
    const env = mkEnv();
    await putDevice(env.STORE, { id: ID, schedule: [], sent: [], calendar: { url: 'x', allEvents: true, keywords: [] } });
    await env.STORE.put('gstate:s', ID);
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ access_token: 'at', refresh_token: 'rt', expires_in: 3600, scope: GOOGLE_SCOPE })));
    const res = await call(env, '/google/callback?state=s&code=c');
    expect(await res.text()).toContain('yhdistetty');
    const d = await getDevice(env.STORE, ID);
    expect(d?.google).toMatchObject({ refreshToken: 'rt', calendarId: 'primary', allEvents: false });
    expect(d?.calendar).toBeUndefined();
    expect(await env.STORE.get(`gtok:${ID}`)).toBe('at');
  });

  it('callback refuses when calendar access was not granted', async () => {
    const env = mkEnv();
    await putDevice(env.STORE, { id: ID, schedule: [], sent: [] });
    await env.STORE.put('gstate:s', ID);
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ access_token: 'at', refresh_token: 'rt', scope: 'openid' })));
    expect(await (await call(env, '/google/callback?state=s&code=c')).text()).toContain('Salli kalenterin lukeminen');
    expect((await getDevice(env.STORE, ID))?.google).toBeUndefined();
  });

  it('status lists calendars and upcoming workouts; choosing a calendar is validated', async () => {
    const env = mkEnv();
    await putDevice(env.STORE, { id: ID, schedule: [], sent: [], google: { refreshToken: 'rt', calendarId: 'primary', allEvents: false, keywords: ['sali'] } });
    const soon = new Date(Date.now() + 3600_000).toISOString();
    const f = vi.fn(async (url: string) => {
      if (url.includes('oauth2.googleapis.com/token')) return Response.json({ access_token: 'at2', expires_in: 3600 });
      if (url.includes('/calendarList')) return Response.json({ items: [{ id: 'primary@x', summary: 'Oma', primary: true }, { id: 'treenit@group', summary: 'Treenit' }] });
      if (url.includes('/events')) return Response.json({ items: [{ summary: 'Sali', start: { dateTime: soon } }, { summary: 'Palaveri', start: { dateTime: soon } }] });
      return new Response(null, { status: 500 });
    });
    vi.stubGlobal('fetch', f);
    const st = (await (await call(env, '/api/calendar')).json()) as { source: string; calendars: { id: string }[]; upcoming: { title: string }[] };
    expect(st.source).toBe('google');
    expect(st.calendars.map((c) => c.id)).toEqual(['primary@x', 'treenit@group']);
    expect(st.upcoming.map((w) => w.title)).toEqual(['Sali']);
    expect(f.mock.calls.filter(([u]) => String(u).includes('/token'))).toHaveLength(1); // token cached

    expect((await call(env, '/api/calendar', { method: 'POST', body: JSON.stringify({ calendarId: 'nope' }) })).status).toBe(400);
    await call(env, '/api/calendar', { method: 'POST', body: JSON.stringify({ calendarId: 'treenit@group', allEvents: true }) });
    expect((await getDevice(env.STORE, ID))?.google).toMatchObject({ calendarId: 'treenit@group', allEvents: true });
  });

  it('reports google_reauth when the refresh token was revoked', async () => {
    const env = mkEnv();
    await putDevice(env.STORE, { id: ID, schedule: [], sent: [], google: { refreshToken: 'rt', calendarId: 'primary', allEvents: true, keywords: [] } });
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'invalid_grant' }, { status: 400 })));
    expect(((await (await call(env, '/api/calendar')).json()) as { error: string }).error).toBe('google_reauth');
  });

  it('disconnect revokes the token and forgets it', async () => {
    const env = mkEnv();
    await putDevice(env.STORE, { id: ID, schedule: [], sent: [], google: { refreshToken: 'rt', calendarId: 'primary', allEvents: true, keywords: [] } });
    const f = vi.fn(async (_url: string) => new Response('{}'));
    vi.stubGlobal('fetch', f);
    await call(env, '/api/calendar', { method: 'DELETE' });
    expect(String(f.mock.calls[0][0])).toContain('revoke?token=rt');
    expect((await getDevice(env.STORE, ID))?.google).toBeUndefined();
  });
});

describe('eventsToWorkouts', () => {
  it('keeps timed, non-cancelled, matching events', () => {
    const w = eventsToWorkouts(
      [
        { summary: 'Juoksu', start: { dateTime: '2026-12-15T17:00:00+02:00' }, end: { dateTime: '2026-12-15T18:00:00+02:00' } },
        { summary: 'Juoksu', status: 'cancelled', start: { dateTime: '2026-12-16T17:00:00+02:00' } },
        { summary: 'Juoksukisa', start: { date: '2026-12-17' } },
        { summary: 'Hammaslääkäri', start: { dateTime: '2026-12-15T09:00:00+02:00' } },
      ],
      { allEvents: false, keywords: ['juoksu'] },
    );
    expect(w).toEqual([{ start: '2026-12-15T15:00:00.000Z', end: '2026-12-15T16:00:00.000Z', title: 'Juoksu' }]);
  });
});
