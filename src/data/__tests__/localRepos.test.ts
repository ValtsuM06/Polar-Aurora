import { createLocalMealRepo, createLocalProfileRepo, KeyValueStorage } from '../localRepos';

const memory = (): KeyValueStorage => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
};
const est = { kcal: 500, proteinG: 30, carbsG: 50, fatG: 15, kcalLow: 400, kcalHigh: 600 };

describe('local meal repo', () => {
  it('stores meals by Helsinki date, sorted, without photos', async () => {
    let n = 0;
    const repo = createLocalMealRepo(memory(), () => `id${++n}`);
    await repo.addMeal({ eatenAt: '2026-12-15T15:00:00Z', items: [], total: est, photoUri: 'data:image/jpeg;base64,xx' });
    await repo.addMeal({ eatenAt: '2026-12-15T06:00:00Z', items: [], total: est });
    // 23:30 UTC is already the next day in Helsinki
    await repo.addMeal({ eatenAt: '2026-12-15T23:30:00Z', items: [], total: est });
    const day = await repo.mealsForDay('2026-12-15');
    expect(day.map((m) => m.id)).toEqual(['id2', 'id1']);
    expect(day[1].photoUri).toBeUndefined();
    expect((await repo.mealsForDay('2026-12-16')).map((m) => m.id)).toEqual(['id3']);
  });

  it('deletes a meal and ignores unknown ids', async () => {
    const repo = createLocalMealRepo(memory(), () => 'a');
    await repo.addMeal({ eatenAt: '2026-12-15T10:00:00Z', items: [], total: est });
    await repo.deleteMeal('nope');
    await repo.deleteMeal('a');
    expect(await repo.mealsForDay('2026-12-15')).toEqual([]);
  });

  it('survives corrupt stored data', async () => {
    const s = memory();
    s.setItem('meals:2026-12-15', '{oops');
    expect(await createLocalMealRepo(s, () => 'x').mealsForDay('2026-12-15')).toEqual([]);
  });
});

describe('local profile repo', () => {
  it('returns defaults, then the saved profile', async () => {
    const repo = createLocalProfileRepo(memory());
    expect((await repo.getProfile()).weightKg).toBe(70);
    await repo.saveProfile({ weightKg: 80, sport: 'hiihto', usualTrainingTimes: ['17:00'] });
    expect(await repo.getProfile()).toEqual({ weightKg: 80, sport: 'hiihto', usualTrainingTimes: ['17:00'] });
  });
});
