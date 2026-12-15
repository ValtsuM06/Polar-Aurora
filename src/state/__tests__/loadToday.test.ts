import { loadToday, TodayDeps } from '../loadToday';
import { fakeHealthSource } from '../../health/fake';
import { DEFAULT_PROFILE } from '../../data/profileRepo';
import { Meal } from '../../domain/types';

const meal: Meal = {
  id: '1',
  eatenAt: '2026-12-15T08:00:00Z',
  localDate: '2026-12-15',
  items: [],
  total: { kcal: 600, proteinG: 40, carbsG: 70, fatG: 15, kcalLow: 500, kcalHigh: 700 },
};

const deps = (over: Partial<TodayDeps>): TodayDeps => ({
  health: fakeHealthSource({}),
  permission: 'granted',
  mealsForDay: async () => [meal],
  getProfile: async () => DEFAULT_PROFILE,
  ...over,
});

describe('loadToday', () => {
  it('reports no_polar_data and profile targets when Polar Flow has not synced', async () => {
    const t = await loadToday('2026-12-15T10:00:00Z', deps({}));
    expect(t.status).toBe('no_polar_data');
    expect(t.targets.source).toBe('profile');
    expect(t.eaten.kcal).toBe(600);
  });

  it('reports no_permission when health access is denied', async () => {
    const t = await loadToday('2026-12-15T10:00:00Z', deps({ permission: 'denied', health: fakeHealthSource({ permission: 'denied' }) }));
    expect(t.status).toBe('no_permission');
    expect(t.energy).toBeNull();
  });

  it('uses Polar energy when available', async () => {
    const t = await loadToday(
      '2026-12-15T10:00:00Z',
      deps({ health: fakeHealthSource({ energy: { localDate: '2026-12-15', activeKcal: 800, totalKcal: 2900 } }) }),
    );
    // 12:00 local: 2900 so far + 70*24*0.5 projected resting
    expect(t).toMatchObject({ status: 'ok', targets: { kcal: 3740, source: 'polar' } });
  });
});
