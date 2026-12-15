import { FoodItem, sumMacros } from '../types';

const item = (kcal: number, proteinG: number, carbsG: number, fatG: number): FoodItem => ({
  name: 'x',
  grams: 100,
  macros: { kcal, proteinG, carbsG, fatG },
  confidence: 'high',
});

describe('sumMacros', () => {
  it('sums kcal and macros', () => {
    expect(sumMacros([item(300, 20, 30, 10), item(200, 10, 25, 5)])).toEqual({
      kcal: 500,
      proteinG: 30,
      carbsG: 55,
      fatG: 15,
    });
  });

  it('returns zeros for an empty list', () => {
    expect(sumMacros([])).toEqual({ kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 });
  });
});
