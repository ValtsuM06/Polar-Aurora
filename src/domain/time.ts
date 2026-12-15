export const DEFAULT_TZ = 'Europe/Helsinki';

export type LocalParts = { date: string; minutesOfDay: number; hhmm: string };

/** Local calendar date and minutes since local midnight for an ISO timestamp. */
export function localParts(iso: string, tz: string = DEFAULT_TZ): LocalParts {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    minutesOfDay: Number(get('hour')) * 60 + Number(get('minute')),
    hhmm: `${get('hour')}:${get('minute')}`,
  };
}

export function toLocalDate(iso: string, tz: string = DEFAULT_TZ): string {
  return localParts(iso, tz).date;
}

export function addMinutes(iso: string, minutes: number): string {
  return new Date(Date.parse(iso) + minutes * 60_000).toISOString();
}

export function minutesBetween(fromIso: string, toIso: string): number {
  return (Date.parse(toIso) - Date.parse(fromIso)) / 60_000;
}

/** "HH:MM" -> minutes since midnight */
export function parseHHMM(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function localEpoch(iso: string, tz: string): number {
  const { date, minutesOfDay } = localParts(iso, tz);
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d) + minutesOfDay * 60_000;
}

/** ISO instant of local wall-clock time `minutesOfDay` on `localDate` in `tz` (DST-safe). */
export function localTimeToIso(localDate: string, minutesOfDay: number, tz: string = DEFAULT_TZ): string {
  const [y, m, d] = localDate.split('-').map(Number);
  const wanted = Date.UTC(y, m - 1, d) + minutesOfDay * 60_000;
  let guess = wanted;
  for (let i = 0; i < 2; i++) {
    const offset = localEpoch(new Date(guess).toISOString(), tz) - guess;
    guess = wanted - offset;
  }
  return new Date(guess).toISOString();
}

export function previousLocalDate(localDate: string): string {
  const [y, m, d] = localDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}
