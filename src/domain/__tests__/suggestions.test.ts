import { suggest, SuggestInput } from '../suggestions';
import { Meal, Profile, Sleep } from '../types';
import { Targets } from '../targets';

const profile: Profile = { weightKg: 70, sport: 'juoksu', usualTrainingTimes: [] };
const targets: Targets = { kcal: 3000, proteinG: 140, carbsG: 490, fatG: 60, source: 'polar' };

// Helsinki is UTC+2 in December.
const meal = (eatenAt: string, proteinG = 30): Meal => ({
  id: eatenAt,
  eatenAt,
  localDate: '2026-12-15',
  items: [],
  total: { kcal: 500, proteinG, carbsG: 50, fatG: 15, kcalLow: 400, kcalHigh: 600 },
});

const sleep = (totalMin: number, deepMin: number): Sleep => ({
  endLocalDate: '2026-12-15',
  start: '2026-12-14T21:00:00Z',
  end: '2026-12-15T05:00:00Z',
  totalMin,
  deepMin,
  remMin: 90,
  lightMin: totalMin - deepMin - 90,
  awakeMin: 20,
});

const base = (over: Partial<SuggestInput>): SuggestInput => ({
  now: '2026-12-15T10:00:00Z', // 12:00 local
  profile,
  targets,
  meals: [meal('2026-12-15T08:30:00Z')],
  workouts: [],
  sleep: sleep(480, 90),
  ...over,
});

const kinds = (input: SuggestInput) => suggest(input).map((s) => s.kind);

describe('suggest', () => {
  it('returns nothing on an uneventful well-slept day', () => {
    expect(suggest(base({}))).toEqual([]);
  });

  it('suggests a recovery meal right after a workout with protein and carbs by body weight', () => {
    const out = suggest(
      base({ workouts: [{ start: '2026-12-15T08:45:00Z', end: '2026-12-15T09:40:00Z', kcal: 600, sport: 'juoksu' }] }),
    );
    const r = out.find((s) => s.kind === 'recovery');
    expect(r?.at).toBe('2026-12-15T10:00:00.000Z');
    expect(r?.body).toContain('21 g'); // 0.3 g/kg protein
    expect(r?.body).toContain('70 g'); // 1 g/kg carbs
  });

  it('does not suggest recovery if a meal was eaten after the workout', () => {
    const k = kinds(
      base({
        workouts: [{ start: '2026-12-15T08:00:00Z', end: '2026-12-15T09:20:00Z', kcal: 600, sport: 'juoksu' }],
        meals: [meal('2026-12-15T09:40:00Z')],
      }),
    );
    expect(k).not.toContain('recovery');
  });

  it('does not suggest recovery more than 60 min after the workout', () => {
    const k = kinds(
      base({ workouts: [{ start: '2026-12-15T07:00:00Z', end: '2026-12-15T08:40:00Z', kcal: 600, sport: 'juoksu' }] }),
    );
    expect(k).not.toContain('recovery');
  });

  it('suggests a pre-workout snack 90 min before usual training', () => {
    // now 12:00 local, training at 14:00 local, last meal 10:30 local (90 min ago, < 2 h)... use older meal
    const out = suggest(
      base({ profile: { ...profile, usualTrainingTimes: ['14:00'] }, meals: [meal('2026-12-15T07:00:00Z')] }),
    );
    const pre = out.find((s) => s.kind === 'pre_workout');
    expect(pre?.at).toBe('2026-12-15T10:30:00.000Z');
  });

  it('uses calendar workouts instead of usual training times', () => {
    const out = suggest(
      base({
        profile: { ...profile, usualTrainingTimes: ['14:00'] },
        meals: [meal('2026-12-15T07:00:00Z')],
        // 14:45 local today
        planned: [{ start: '2026-12-15T12:45:00Z', end: '2026-12-15T13:45:00Z', title: 'Sali' }],
      }),
    );
    const pre = out.filter((s) => s.kind === 'pre_workout');
    expect(pre.map((s) => s.key)).toEqual(['pre_workout:2026-12-15:14:45']);
    expect(pre[0].at).toBe('2026-12-15T11:15:00.000Z');
  });

  it('ignores calendar workouts on other days', () => {
    const out = suggest(
      base({
        profile: { ...profile, usualTrainingTimes: ['14:00'] },
        meals: [meal('2026-12-15T07:00:00Z')],
        planned: [{ start: '2026-12-16T13:30:00Z', end: '2026-12-16T14:30:00Z', title: 'Sali' }],
      }),
    );
    expect(out.filter((s) => s.kind === 'pre_workout').map((s) => s.key)).toEqual(['pre_workout:2026-12-15:14:00']);
  });

  it('skips the pre-workout snack if eaten within 2 h', () => {
    const k = kinds(base({ profile: { ...profile, usualTrainingTimes: ['14:00'] } }));
    expect(k).not.toContain('pre_workout');
  });

  it('suggests a snack after more than 4 h without food during the day', () => {
    const k = kinds(base({ now: '2026-12-15T13:00:00Z', meals: [meal('2026-12-15T08:30:00Z')] }));
    expect(k).toContain('snack');
  });

  it('does not nag about snacks before 10:00 when nothing is logged yet', () => {
    expect(kinds(base({ now: '2026-12-15T06:05:00Z', meals: [] }))).not.toContain('snack');
  });

  it('says you have not eaten yet from 10:00 on', () => {
    const out = suggest(base({ now: '2026-12-15T08:30:00Z', meals: [] }));
    expect(out.find((s) => s.kind === 'snack')?.title).toBe('Et ole vielä syönyt tänään');
  });

  it('gives every suggestion a stable key', () => {
    const a = suggest(base({ now: '2026-12-15T13:00:00Z' }));
    const b = suggest(base({ now: '2026-12-15T13:05:00Z' }));
    expect(a.map((s) => s.key)).toEqual(b.map((s) => s.key));
  });

  it('does not suggest snacks at night', () => {
    const k = kinds(base({ now: '2026-12-15T21:00:00Z', meals: [meal('2026-12-15T08:30:00Z', 200)] }));
    expect(k).not.toContain('snack');
  });

  it('adjusts for a short night with little deep sleep', () => {
    const out = suggest(base({ sleep: sleep(400, 65) }));
    const s = out.find((x) => x.kind === 'sleep_adjust');
    expect(s).toBeDefined();
    expect(s?.at).toBe('2026-12-15T10:00:00.000Z'); // sleep synced after waking -> shown now
  });

  it('adjusts when deep sleep is low even if the night was long', () => {
    expect(kinds(base({ sleep: sleep(480, 45) }))).toContain('sleep_adjust');
  });

  it('does not adjust after a good night (7 h 30, 90 min deep)', () => {
    expect(kinds(base({ sleep: sleep(450, 90) }))).not.toContain('sleep_adjust');
  });

  it('adjusts after a long night when Nightly Recharge is compromised (3)', () => {
    const out = suggest(base({ sleep: { ...sleep(480, 90)!, rechargeStatus: 3 } }));
    const s = out.find((x) => x.kind === 'sleep_adjust');
    expect(s?.body).toContain('Heikko palautuminen');
    expect(s!.body.length).toBeLessThanOrEqual(100);
  });

  it('does not adjust when Nightly Recharge is OK (4) after a good night', () => {
    expect(kinds(base({ sleep: { ...sleep(480, 90)!, rechargeStatus: 4 } }))).not.toContain('sleep_adjust');
  });

  it('skips sleep adjustment when no sleep was recorded', () => {
    expect(kinds(base({ sleep: null }))).not.toContain('sleep_adjust');
  });

  it('reminds about remaining protein in the evening', () => {
    const out = suggest(base({ now: '2026-12-15T17:00:00Z', meals: [meal('2026-12-15T15:00:00Z', 60)] }));
    const r = out.find((s) => s.kind === 'remaining');
    expect(r?.body).toContain('80 g');
  });

  it('keeps notification texts short enough for the watch', () => {
    const out = suggest(
      base({
        now: '2026-12-15T17:00:00Z',
        meals: [meal('2026-12-15T11:00:00Z', 10)],
        sleep: sleep(300, 30),
        workouts: [{ start: '2026-12-15T16:00:00Z', end: '2026-12-15T16:50:00Z', kcal: 600, sport: 'juoksu' }],
      }),
    );
    expect(out.length).toBeGreaterThan(2);
    for (const s of out) expect(`${s.title} ${s.body}`.length).toBeLessThanOrEqual(100);
  });

  it('returns suggestions sorted by time', () => {
    const out = suggest(
      base({
        now: '2026-12-15T17:00:00Z',
        meals: [meal('2026-12-15T11:00:00Z', 10)],
        sleep: sleep(300, 30),
      }),
    );
    const times = out.map((s) => Date.parse(s.at));
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });
});
