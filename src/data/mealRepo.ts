import { DEFAULT_TZ, toLocalDate } from '../domain/time';
import { Estimate, FoodItem, Meal } from '../domain/types';
import { SqlDb } from './sqlDb';

type Row = {
  id: string;
  eaten_at: string;
  local_date: string;
  items_json: string;
  total_json: string;
  photo_uri: string | null;
};

const fromRow = (r: Row): Meal => ({
  id: r.id,
  eatenAt: r.eaten_at,
  localDate: r.local_date,
  items: JSON.parse(r.items_json) as FoodItem[],
  total: JSON.parse(r.total_json) as Estimate,
  ...(r.photo_uri ? { photoUri: r.photo_uri } : {}),
});

export type MealRepo = {
  addMeal(m: Omit<Meal, 'id' | 'localDate'>): Promise<Meal>;
  mealsForDay(localDate: string): Promise<Meal[]>;
  deleteMeal(id: string): Promise<void>;
};

export function createMealRepo(db: SqlDb, newId: () => string, tz: string = DEFAULT_TZ): MealRepo {
  return {
    async addMeal(m) {
      const meal: Meal = { ...m, id: newId(), localDate: toLocalDate(m.eatenAt, tz) };
      await db.runAsync(
        'INSERT INTO meals (id, eaten_at, local_date, items_json, total_json, photo_uri) VALUES (?, ?, ?, ?, ?, ?)',
        [meal.id, meal.eatenAt, meal.localDate, JSON.stringify(meal.items), JSON.stringify(meal.total), meal.photoUri ?? null],
      );
      return meal;
    },
    async mealsForDay(localDate) {
      const rows = await db.getAllAsync<Row>('SELECT * FROM meals WHERE local_date = ? ORDER BY eaten_at', [localDate]);
      return rows.map(fromRow);
    },
    async deleteMeal(id) {
      await db.runAsync('DELETE FROM meals WHERE id = ?', [id]);
    },
  };
}
