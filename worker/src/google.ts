import { CalendarFilter, isWorkout, PlannedWorkout } from './calendar';

/** Google sign-in (OAuth 2.0, read-only calendar access) for planned workouts. */
export const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const API = 'https://www.googleapis.com/calendar/v3';
export const GOOGLE_SCOPE = 'https://www.googleapis.com/auth/calendar.readonly';

export type GoogleEnv = { GOOGLE_CLIENT_ID?: string; GOOGLE_CLIENT_SECRET?: string };
export type GoogleLink = CalendarFilter & {
  refreshToken: string;
  /** first chosen calendar; kept for links saved before several calendars were allowed */
  calendarId: string;
  calendarIds?: string[];
};

export const MAX_CALENDARS = 10;
export const linkCalendarIds = (link: Pick<GoogleLink, 'calendarId' | 'calendarIds'>): string[] =>
  link.calendarIds?.length ? link.calendarIds : [link.calendarId];

export class GoogleAuthError extends Error {}

export function authorizeUrl(env: GoogleEnv, redirectUri: string, state: string): string {
  const u = new URL(GOOGLE_AUTH_URL);
  u.searchParams.set('client_id', env.GOOGLE_CLIENT_ID ?? '');
  u.searchParams.set('redirect_uri', redirectUri);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', GOOGLE_SCOPE);
  // offline + consent: Google returns a refresh token so the server can read the calendar later (cron).
  u.searchParams.set('access_type', 'offline');
  u.searchParams.set('prompt', 'consent');
  u.searchParams.set('include_granted_scopes', 'true');
  u.searchParams.set('state', state);
  return u.toString();
}

async function tokenRequest(env: GoogleEnv, params: Record<string, string>) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID ?? '', client_secret: env.GOOGLE_CLIENT_SECRET ?? '', ...params }),
  });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string };
  if (!res.ok || !body.access_token) {
    if (body.error === 'invalid_grant') throw new GoogleAuthError('invalid_grant');
    throw new Error(`google token ${res.status} ${body.error ?? ''}`);
  }
  return body;
}

export async function exchangeGoogleCode(env: GoogleEnv, code: string, redirectUri: string) {
  const t = await tokenRequest(env, { grant_type: 'authorization_code', code, redirect_uri: redirectUri });
  if (!t.refresh_token) throw new Error('google: no refresh token');
  if (!t.scope?.split(' ').includes(GOOGLE_SCOPE)) throw new GoogleAuthError('scope_not_granted');
  return { refreshToken: t.refresh_token, accessToken: t.access_token!, expiresIn: t.expires_in ?? 3600 };
}

export async function refreshAccessToken(env: GoogleEnv, refreshToken: string): Promise<{ token: string; expiresIn: number }> {
  const t = await tokenRequest(env, { grant_type: 'refresh_token', refresh_token: refreshToken });
  return { token: t.access_token!, expiresIn: t.expires_in ?? 3600 };
}

async function api<T>(token: string, path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, { headers: { authorization: `Bearer ${token}`, accept: 'application/json' } });
  if (res.status === 401) throw new GoogleAuthError('unauthorized');
  if (!res.ok) throw new Error(`google api ${res.status}`);
  return (await res.json()) as T;
}

export type GoogleCalendar = { id: string; name: string; primary: boolean };

export async function listCalendars(token: string): Promise<GoogleCalendar[]> {
  const body = await api<{ items?: { id: string; summary?: string; summaryOverride?: string; primary?: boolean }[] }>(token, '/users/me/calendarList?minAccessRole=reader&maxResults=100');
  return (body.items ?? []).map((c) => ({ id: c.id, name: (c.summaryOverride ?? c.summary ?? c.id).slice(0, 60), primary: c.primary === true }));
}

type GEvent = { status?: string; summary?: string; start?: { dateTime?: string; date?: string }; end?: { dateTime?: string; date?: string } };

/** Pure: Google events -> planned workouts (timed, not cancelled, matching the filter). */
export function eventsToWorkouts(items: GEvent[], f: CalendarFilter): PlannedWorkout[] {
  return items
    .filter((e) => e.status !== 'cancelled' && e.start?.dateTime)
    .map((e) => {
      const start = Date.parse(e.start!.dateTime!);
      const end = e.end?.dateTime ? Date.parse(e.end.dateTime) : start + 3600_000;
      return { start: new Date(start).toISOString(), end: new Date(end > start ? end : start + 3600_000).toISOString(), title: (e.summary ?? '').trim().slice(0, 60) };
    })
    .filter((w) => isWorkout(w.title, f))
    .sort((a, b) => a.start.localeCompare(b.start));
}

/** Workouts from every chosen calendar, merged. A calendar that fails (e.g. no longer shared) is skipped unless all fail. */
export async function googleWorkouts(token: string, link: GoogleLink, from: number, to: number): Promise<PlannedWorkout[]> {
  const q = new URLSearchParams({
    timeMin: new Date(from).toISOString(),
    timeMax: new Date(to).toISOString(),
    singleEvents: 'true', // Google expands recurring events and applies moved/cancelled occurrences
    orderBy: 'startTime',
    maxResults: '250',
  });
  const ids = linkCalendarIds(link);
  const results = await Promise.allSettled(ids.map((id) => api<{ items?: GEvent[] }>(token, `/calendars/${encodeURIComponent(id)}/events?${q}`)));
  const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
  const auth = failed.find((r) => r.reason instanceof GoogleAuthError);
  if (auth || failed.length === results.length) throw (auth ?? failed[0]).reason;
  const items = results.flatMap((r) => (r.status === 'fulfilled' ? (r.value.items ?? []) : []));
  const seen = new Set<string>();
  return eventsToWorkouts(items, link).filter((w) => {
    const k = `${w.start}|${w.title.toLowerCase()}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export async function revoke(token: string): Promise<void> {
  await fetch(`${REVOKE_URL}?token=${encodeURIComponent(token)}`, { method: 'POST' }).catch(() => undefined);
}
