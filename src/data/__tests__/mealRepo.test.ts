import { createMealRepo } from '../mealRepo';
import { migrate } from '../sqlDb';
import { memoryDb } from '../../test/betterSqliteDb';
import { FoodItem } from '../../domain/types';

const items: FoodItem[] = [
  { name: 'Kaurapuuro', grams: 300, macros: { kcal: 220, proteinG: 8, carbsG: 38, fatG: 4 }, confidence: 'high' },
];
const total = { kcal: 220, proteinG: 8, carbsG: 38, fatG: 4, kcalLow: 180, kcalHigh: 260 };

async function setup() {
  const db = memoryDb();
  await migrate(db);
  let n = 0;
  return createMealRepo(db, () => `id-${++n}`);
}

describe('mealRepo', () => {
  it('adds a meal and reads it back by local day', async () => {
    const repo = await setup();
    const saved = await repo.addMeal({ eatenAt: '2026-12-15T06:30:00Z', items, total, photoUri: 'file:///a.jpg' });
    expect(saved).toMatchObject({ id: 'id-1', localDate: '2026-12-15' });
    expect(await repo.mealsForDay('2026-12-15')).toEqual([saved]);
  });

  it('files a late-evening UTC meal under the next Helsinki date', async () => {
    const repo = await setup();
    const saved = await repo.addMeal({ eatenAt: '2026-12-15T22:30:00Z', items, total });
    expect(saved.localDate).toBe('2026-12-16');
    expect(await repo.mealsForDay('2026-12-15')).toEqual([]);
    expect(saved.photoUri).toBeUndefined();
  });

  it('orders meals by time and deletes by id', async () => {
    const repo = await setup();
    const b = await repo.addMeal({ eatenAt: '2026-12-15T12:00:00Z', items, total });
    const a = await repo.addMeal({ eatenAt: '2026-12-15T06:00:00Z', items, total });
    expect((await repo.mealsForDay('2026-12-15')).map((m) => m.id)).toEqual([a.id, b.id]);
    await repo.deleteMeal(a.id);
    expect((await repo.mealsForDay('2026-12-15')).map((m) => m.id)).toEqual([b.id]);
  });
});
