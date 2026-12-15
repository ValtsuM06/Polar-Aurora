import { describe, expect, it } from 'vitest';
import { isCalendarUrl, plannedWorkouts, DEFAULT_KEYWORDS } from '../src/calendar';

const cal = (...events: string[]) =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events.flatMap((e) => ['BEGIN:VEVENT', ...e.trim().split('\n').map((l) => l.trim()), 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
const all = { allEvents: true, keywords: [] };
const kw = { allEvents: false, keywords: DEFAULT_KEYWORDS };
const day = (d: string) => [Date.parse(`${d}T00:00:00+02:00`), Date.parse(`${d}T24:00:00+02:00`)] as const;

describe('plannedWorkouts', () => {
  it('reads a single timed event in Helsinki time', () => {
    const ics = cal(`UID:a\nSUMMARY:Juoksu\\, kevyt\nDTSTART;TZID=Europe/Helsinki:20261215T170000\nDTEND;TZID=Europe/Helsinki:20261215T181500`);
    expect(plannedWorkouts(ics, ...day('2026-12-15'), all)).toEqual([
      { start: '2026-12-15T15:00:00.000Z', end: '2026-12-15T16:15:00.000Z', title: 'Juoksu, kevyt' },
    ]);
  });

  it('skips all-day events and cancelled ones', () => {
    const ics = cal(`UID:a\nSUMMARY:Treeni\nDTSTART;VALUE=DATE:20261215`, `UID:b\nSUMMARY:Treeni\nSTATUS:CANCELLED\nDTSTART:20261215T150000Z`);
    expect(plannedWorkouts(ics, ...day('2026-12-15'), all)).toEqual([]);
  });

  it('expands a weekly series and keeps 18:00 local across the DST change', () => {
    const ics = cal(`UID:w\nSUMMARY:Sali\nDTSTART;TZID=Europe/Helsinki:20260302T180000\nDTEND;TZID=Europe/Helsinki:20260302T190000\nRRULE:FREQ=WEEKLY;BYDAY=MO,TH`);
    // Finland moves to summer time on 2026-03-29.
    const res = plannedWorkouts(ics, Date.parse('2026-03-23T00:00:00Z'), Date.parse('2026-04-03T00:00:00Z'), all);
    expect(res.map((w) => w.start)).toEqual(['2026-03-23T16:00:00.000Z', '2026-03-26T16:00:00.000Z', '2026-03-30T15:00:00.000Z', '2026-04-02T15:00:00.000Z']);
  });

  it('honours INTERVAL, COUNT, UNTIL and EXDATE', () => {
    const ics = cal(
      `UID:i\nSUMMARY:Intervallit\nDTSTART:20261201T160000Z\nRRULE:FREQ=WEEKLY;INTERVAL=2`,
      `UID:c\nSUMMARY:Uinti\nDTSTART:20261201T060000Z\nRRULE:FREQ=DAILY;COUNT=3`,
      `UID:u\nSUMMARY:Lenkki\nDTSTART:20261201T170000Z\nRRULE:FREQ=DAILY;UNTIL=20261202T235959Z\nEXDATE:20261202T170000Z`,
    );
    const res = plannedWorkouts(ics, Date.parse('2026-12-01T00:00:00Z'), Date.parse('2026-12-31T00:00:00Z'), all);
    expect(res.filter((w) => w.title === 'Intervallit').map((w) => w.start.slice(0, 10))).toEqual(['2026-12-01', '2026-12-15', '2026-12-29']);
    expect(res.filter((w) => w.title === 'Uinti')).toHaveLength(3);
    expect(res.filter((w) => w.title === 'Lenkki').map((w) => w.start.slice(0, 10))).toEqual(['2026-12-01']);
  });

  it('replaces a moved occurrence (RECURRENCE-ID) instead of showing both', () => {
    const ics = cal(
      `UID:m\nSUMMARY:Treeni\nDTSTART:20261214T160000Z\nRRULE:FREQ=DAILY`,
      `UID:m\nSUMMARY:Treeni\nRECURRENCE-ID:20261215T160000Z\nDTSTART:20261215T180000Z`,
    );
    expect(plannedWorkouts(ics, ...day('2026-12-15'), all).map((w) => w.start)).toEqual(['2026-12-15T18:00:00.000Z']);
  });

  it('filters by keywords when not every event is a workout', () => {
    const ics = cal(`UID:1\nSUMMARY:Hammaslääkäri\nDTSTART:20261215T080000Z`, `UID:2\nSUMMARY:Kuntosali jalat\nDTSTART:20261215T150000Z`);
    expect(plannedWorkouts(ics, ...day('2026-12-15'), kw).map((w) => w.title)).toEqual(['Kuntosali jalat']);
  });
});

describe('isCalendarUrl', () => {
  it('accepts only Google secret iCal addresses', () => {
    expect(isCalendarUrl('https://calendar.google.com/calendar/ical/abc%40gmail.com/private-123/basic.ics')).toBe(true);
    expect(isCalendarUrl('http://calendar.google.com/calendar/ical/a/b/basic.ics')).toBe(false);
    expect(isCalendarUrl('https://evil.example/basic.ics')).toBe(false);
  });
});

describe('training words', () => {
  it('recognises laji, aamulaji, puntti and sali', async () => {
    const { isWorkout, DEFAULT_KEYWORDS } = await import('../src/calendar');
    const f = { allEvents: false, keywords: DEFAULT_KEYWORDS };
    for (const t of ['Laji', 'Aamulaji', 'Puntti', 'Sali', 'Punttisali']) expect(isWorkout(t, f)).toBe(true);
    expect(isWorkout('Hammaslääkäri', f)).toBe(false);
  });

  it('adds the new words to a list saved with the earlier defaults, not to a trimmed list', async () => {
    const { isWorkout, upgradeKeywords } = await import('../src/calendar');
    const old = ['treeni', 'harjoitus', 'juoksu', 'lenkki', 'sali', 'kuntosali', 'pyöräily', 'uinti', 'hiihto', 'intervalli', 'peli', 'ottelu', 'kisa', 'workout', 'training', 'run', 'gym'];
    expect(isWorkout('Aamulaji', { allEvents: false, keywords: old })).toBe(true);
    expect(upgradeKeywords(['treeni'])).toEqual(['treeni']);
  });
});
