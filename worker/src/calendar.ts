/**
 * Reads planned workouts from a calendar's secret iCal address (Google Calendar:
 * Settings › <calendar> › Integrate calendar › Secret address in iCal format).
 * Handles what Google exports for typical training plans: timed events, TZID times,
 * weekly/daily RRULEs with INTERVAL/COUNT/UNTIL/BYDAY, EXDATE and moved occurrences (RECURRENCE-ID).
 */

export type PlannedWorkout = { start: string; end: string; title: string };
export type CalendarFilter = {
  allEvents: boolean;
  keywords: string[];
  /** the user's own picks by event title: true = workout, false = hidden; wins over the rules above */
  choices?: Record<string, boolean>;
};

/** Events with the same title (e.g. a weekly "Sali") share one choice. */
export const titleKey = (title: string) => title.trim().toLowerCase().replace(/\s+/g, ' ');

const PREVIOUS_DEFAULTS = ['treeni', 'harjoitus', 'juoksu', 'lenkki', 'sali', 'kuntosali', 'pyöräily', 'uinti', 'hiihto', 'intervalli', 'peli', 'ottelu', 'kisa', 'workout', 'training', 'run', 'gym'];
const ADDED_KEYWORDS = ['laji', 'aamulaji', 'puntti'];
export const DEFAULT_KEYWORDS = [...PREVIOUS_DEFAULTS.slice(0, 6), ...ADDED_KEYWORDS, ...PREVIOUS_DEFAULTS.slice(6)];

/** Lists saved with the earlier defaults get the new default words too; a list the user trimmed stays as it is. */
export function upgradeKeywords(k: string[]): string[] {
  if (!PREVIOUS_DEFAULTS.every((w) => k.includes(w)) || ADDED_KEYWORDS.some((w) => k.includes(w))) return k;
  const i = k.indexOf('kuntosali') + 1;
  return [...k.slice(0, i), ...ADDED_KEYWORDS, ...k.slice(i)];
}

const GOOGLE_ICAL = /^https:\/\/calendar\.google\.com\/calendar\/ical\/[^/]+\/[^/]+\/basic\.ics$/;
export const isCalendarUrl = (u: string) => GOOGLE_ICAL.test(u);

type Prop = { params: Record<string, string>; value: string };
type VEvent = Record<string, Prop[]>;

function unfold(text: string): string[] {
  return text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
}

function parseLine(line: string): [string, Prop] | null {
  const colon = line.indexOf(':');
  if (colon < 0) return null;
  const [name, ...rawParams] = line.slice(0, colon).split(';');
  const params: Record<string, string> = {};
  for (const p of rawParams) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return [name.toUpperCase(), { params, value: line.slice(colon + 1) }];
}

export function parseEvents(ics: string): VEvent[] {
  const events: VEvent[] = [];
  let cur: VEvent | null = null;
  for (const line of unfold(ics)) {
    if (line === 'BEGIN:VEVENT') cur = {};
    else if (line === 'END:VEVENT') {
      if (cur) events.push(cur);
      cur = null;
    } else if (cur) {
      const p = parseLine(line);
      if (p) (cur[p[0]] ??= []).push(p[1]);
    }
  }
  return events;
}

const unescape = (s: string) => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1');

/** UTC ms of a wall-clock time in an IANA zone (two-pass offset correction, DST-safe enough for training times). */
export function zonedToUtc(y: number, mo: number, d: number, h: number, mi: number, s: number, tz: string): number {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  const offset = (t: number) => {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    const p = Object.fromEntries(f.formatToParts(t).map((x) => [x.type, Number(x.value)]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - t;
  };
  let t = guess - offset(guess);
  t = guess - offset(t);
  return t;
}

/** Parses a DATE-TIME value; returns null for all-day DATE values (no time = not a timed workout). */
export function parseTime(p: Prop | undefined, defaultTz: string): number | null {
  if (!p) return null;
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(p.value.trim());
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number);
  if (m[7] === 'Z') return Date.UTC(y, mo - 1, d, h, mi, s);
  let tz = p.params.TZID ?? defaultTz;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
  } catch {
    tz = defaultTz;
  }
  return zonedToUtc(y, mo, d, h, mi, s, tz);
}

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/** Occurrence start times (UTC ms) of an event within [from, to). Wall-clock times stay fixed across DST. */
export function occurrences(ev: VEvent, from: number, to: number, defaultTz: string): number[] {
  const dt = ev.DTSTART?.[0];
  const start = parseTime(dt, defaultTz);
  if (start === null || !dt) return [];
  const rrule = ev.RRULE?.[0]?.value;
  if (!rrule) return start >= from && start < to ? [start] : [];

  const r = Object.fromEntries(rrule.split(';').map((kv) => kv.split('=') as [string, string]));
  const freq = r.FREQ;
  if (freq !== 'WEEKLY' && freq !== 'DAILY') return start >= from && start < to ? [start] : [];
  const interval = Math.max(1, Number(r.INTERVAL ?? 1));
  const count = r.COUNT ? Number(r.COUNT) : Infinity;
  const until = r.UNTIL ? parseTime({ params: {}, value: r.UNTIL.length === 8 ? `${r.UNTIL}T235959Z` : r.UNTIL }, defaultTz) ?? Infinity : Infinity;
  const exdates = new Set(
    (ev.EXDATE ?? []).flatMap((p) => p.value.split(',').map((v) => parseTime({ params: p.params, value: v }, defaultTz))).filter((x): x is number => x !== null),
  );

  // Walk wall-clock dates in the event's zone so 17:00 stays 17:00 over DST changes.
  const tz = dt.params.TZID ?? (dt.value.endsWith('Z') ? 'UTC' : defaultTz);
  const wall = (t: number) => {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short' });
    const p = Object.fromEntries(f.formatToParts(t).map((x) => [x.type, x.value]));
    return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second, wd: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday) };
  };
  const w0 = wall(start);
  const byDay = r.BYDAY ? r.BYDAY.split(',').map((x) => DAYS.indexOf(x.slice(-2))).filter((x) => x >= 0) : [w0.wd];

  const out: number[] = [];
  let n = 0;
  const startDay = Date.UTC(w0.y, w0.mo - 1, w0.d) / 86_400_000;
  const startWeek = Math.floor((startDay + 3) / 7); // weeks starting Monday (1970-01-01 was a Thursday)
  for (let day = startDay; day < startDay + 3660 && n < count; day++) {
    const date = new Date(day * 86_400_000);
    const wd = date.getUTCDay();
    if (freq === 'DAILY' && (day - startDay) % interval !== 0) continue;
    if (freq === 'WEEKLY' && ((Math.floor((day + 3) / 7) - startWeek) % interval !== 0 || !byDay.includes(wd))) continue;
    const t = zonedToUtc(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), w0.h, w0.mi, w0.s, tz);
    if (t < start) continue;
    if (t > until) break;
    n++;
    if (t >= to) break;
    if (t >= from && !exdates.has(t)) out.push(t);
  }
  return out;
}

export function isWorkout(title: string, f: CalendarFilter): boolean {
  const choice = f.choices?.[titleKey(title)];
  if (choice !== undefined) return choice;
  if (f.allEvents) return true;
  const t = title.toLowerCase();
  return upgradeKeywords(f.keywords).some((k) => k.trim() && t.includes(k.trim().toLowerCase()));
}

/** Planned workouts in [from, to), sorted by start. */
export function plannedWorkouts(ics: string, from: number, to: number, f: CalendarFilter, defaultTz = 'Europe/Helsinki'): PlannedWorkout[] {
  const events = parseEvents(ics);
  // Moved/cancelled single occurrences: RECURRENCE-ID overrides replace the series instance.
  const overridden = new Set<string>();
  for (const ev of events) {
    const rid = parseTime(ev['RECURRENCE-ID']?.[0], defaultTz);
    if (rid !== null) overridden.add(`${ev.UID?.[0]?.value}|${rid}`);
  }
  const out: PlannedWorkout[] = [];
  for (const ev of events) {
    if (ev.STATUS?.[0]?.value === 'CANCELLED') continue;
    const title = unescape(ev.SUMMARY?.[0]?.value ?? '').trim();
    if (!isWorkout(title, f)) continue;
    const s = parseTime(ev.DTSTART?.[0], defaultTz);
    const e = parseTime(ev.DTEND?.[0], defaultTz);
    const dur = s !== null && e !== null && e > s ? e - s : 60 * 60_000;
    const isOverride = !!ev['RECURRENCE-ID'];
    for (const t of occurrences(ev, from, to, defaultTz)) {
      if (!isOverride && overridden.has(`${ev.UID?.[0]?.value}|${t}`)) continue;
      out.push({ start: new Date(t).toISOString(), end: new Date(t + dur).toISOString(), title: title.slice(0, 60) });
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}
