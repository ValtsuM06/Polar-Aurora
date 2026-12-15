import { DayEnergy, PlannedWorkout, Profile, Sleep, Workout } from '../domain/types';

/** The web app talks to its own Worker (same origin). A random id in localStorage identifies this phone. */
const ID_KEY = 'device-id';

export function deviceId(): string {
  let id = localStorage.getItem(ID_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(ID_KEY, id);
  }
  return id;
}

export function api(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(path, {
    ...init,
    headers: { 'content-type': 'application/json', 'x-device-id': deviceId(), ...(init.headers ?? {}) },
  });
}

export type DeviceStatus = { polarConnected: boolean; pushEnabled: boolean; calendarConnected?: boolean; vapidPublicKey: string };

/** Registers this phone (and its profile) with the Worker. */
export async function registerDevice(profile?: Profile): Promise<DeviceStatus> {
  const res = await api('/api/device', { method: 'POST', body: JSON.stringify(profile ? { profile } : {}) });
  if (!res.ok) throw new Error(`device ${res.status}`);
  return (await res.json()) as DeviceStatus;
}

export const polarLoginUrl = () => `/polar/login?device=${deviceId()}`;

export type PolarDay = { connected: boolean; energy: DayEnergy; sleep: Sleep; workouts: Workout[]; planned?: PlannedWorkout[] };

const cache = new Map<string, { at: number; p: Promise<PolarDay> }>();
/** One request per date per minute: the three health reads share it. */
export function polarDay(localDate: string, now = Date.now()): Promise<PolarDay> {
  const hit = cache.get(localDate);
  if (hit && now - hit.at < 60_000) return hit.p;
  const p = api(`/api/polar/day?date=${localDate}`).then(async (res) => {
    if (!res.ok) throw new Error(`polar day ${res.status}`);
    return (await res.json()) as PolarDay;
  });
  p.catch(() => cache.delete(localDate));
  cache.set(localDate, { at: now, p });
  return p;
}

export type CalendarStatus = {
  connected: boolean;
  /** 'google' = signed in with Google, 'ical' = secret iCal address */
  source: 'google' | 'ical' | null;
  googleAvailable: boolean;
  calendarId?: string;
  /** chosen Google calendars; workouts are merged from all of them */
  calendarIds?: string[];
  calendars?: { id: string; name: string; primary: boolean }[];
  allEvents: boolean;
  keywords: string[];
  upcoming: PlannedWorkout[] | null;
  error?: string;
};

export async function getCalendar(): Promise<CalendarStatus> {
  const res = await api('/api/calendar');
  if (!res.ok) throw new Error(`calendar ${res.status}`);
  return (await res.json()) as CalendarStatus;
}

/** Saves the calendar only if the Worker can read it; the error tells why not. */
export async function saveCalendar(
  choice: { url: string } | { calendarIds: string[] },
  allEvents: boolean,
  keywords: string[],
): Promise<CalendarStatus | { error: string }> {
  const res = await api('/api/calendar', { method: 'POST', body: JSON.stringify({ ...choice, allEvents, keywords }) });
  const body = (await res.json().catch(() => ({ error: 'server' }))) as CalendarStatus | { error: string };
  cache.clear();
  return res.ok ? body : { error: 'error' in body && body.error ? body.error : 'server' };
}

export const googleLoginUrl = () => `/google/login?device=${deviceId()}`;

export async function removeCalendar(): Promise<void> {
  await api('/api/calendar', { method: 'DELETE' });
  cache.clear();
}

export type CalendarEvent = PlannedWorkout & { workout: boolean };

export async function getCalendarEvents(
  range: number | { from: string; to: string } = 7,
): Promise<{ connected: boolean; events: CalendarEvent[] } | { error: string }> {
  const q = typeof range === 'number' ? `days=${range}` : `from=${range.from}&to=${range.to}`;
  const res = await api(`/api/calendar/events?${q}`);
  const body = (await res.json().catch(() => ({ error: 'server' }))) as { connected: boolean; events: CalendarEvent[] } | { error: string };
  return res.ok ? body : { error: 'error' in body ? body.error : 'server' };
}

/** Marks every event with this title as a workout (true) or hidden (false). */
export async function setCalendarChoice(title: string, workout: boolean): Promise<boolean> {
  const res = await api('/api/calendar/choice', { method: 'POST', body: JSON.stringify({ title, workout }) });
  cache.clear();
  return res.ok;
}
