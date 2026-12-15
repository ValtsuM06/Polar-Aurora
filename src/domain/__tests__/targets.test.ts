import { computeTargets } from '../targets';
import { Profile, Workout } from '../types';

const profile: Profile = { weightKg: 70, sport: 'juoksu', usualTrainingTimes: [] };
const workout = (minutes: number): Workout => ({
  start: '2026-12-15T15:00:00Z',
  end: new Date(Date.parse('2026-12-15T15:00:00Z') + minutes * 60_000).toISOString(),
  kcal: 500,
  sport: 'juoksu',
});

describe('computeTargets', () => {
  it('falls back to profile when Polar has not synced and it is a rest day', () => {
    const t = computeTargets(profile, null, []);
    expect(t).toMatchObject({ kcal: 2310, proteinG: 112, carbsG: 350, source: 'profile' });
  });

  it('uses Polar total expenditure on a training day', () => {
    const t = computeTargets(profile, { localDate: '2026-12-15', activeKcal: 900, totalKcal: 3000 }, [workout(60)]);
    expect(t).toMatchObject({ kcal: 3000, proteinG: 140, carbsG: 490, source: 'polar' });
  });

  it('projects the rest of the day on top of what Polar has measured so far', () => {
    // 08:00 -> 2/3 of the day left: 1200 + 70*24*2/3 = 2320 -> above the 2310 fallback
    const t = computeTargets(profile, { localDate: '2026-12-15', activeKcal: 300, totalKcal: 1200 }, [], 2 / 3);
    expect(t).toMatchObject({ kcal: 2320, source: 'polar' });
  });

  it('never drops below the profile estimate early in the day', () => {
    const t = computeTargets(profile, { localDate: '2026-12-15', activeKcal: 50, totalKcal: 450 }, [], 0.65);
    expect(t.kcal).toBe(2310);
  });

  it('raises carbs for more than 90 minutes of training', () => {
    const t = computeTargets(profile, null, [workout(60), workout(60)]);
    expect(t.carbsG).toBe(630);
  });

  it('treats a day with a planned calendar workout as a training day', () => {
    const planned = [{ start: '2026-12-15T15:00:00Z', end: '2026-12-15T16:40:00Z', title: 'Pitkä lenkki' }];
    const t = computeTargets(profile, null, [], 0, planned);
    expect(t.proteinG).toBe(Math.round(profile.weightKg * 2.0));
    expect(t.carbsG).toBe(Math.round(profile.weightKg * 9));
  });

  it('never sets fat below 0.8 g/kg', () => {
    expect(computeTargets(profile, null, []).fatG).toBeGreaterThanOrEqual(56);
    expect(computeTargets(profile, null, [workout(120)]).fatG).toBeGreaterThanOrEqual(56);
  });

  it('fills the remaining energy with fat when there is room', () => {
    const t = computeTargets(profile, { localDate: '2026-12-15', activeKcal: 2000, totalKcal: 4000 }, []);
    // 4000 - 112*4 - 350*4 = 2152 kcal -> 239 g
    expect(t.fatG).toBe(239);
  });
});
