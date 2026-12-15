import { addMonths, monthGrid } from '../monthGrid';

describe('monthGrid', () => {
  it('starts on the Monday before the 1st and covers 6 weeks', () => {
    const g = monthGrid(2026, 12); // 1.12.2026 is a Tuesday
    expect(g).toHaveLength(42);
    expect(g[0]).toBe('2026-11-30');
    expect(g[1]).toBe('2026-12-01');
    expect(g[41]).toBe('2027-01-10');
  });
  it('starts on the 1st when it is a Monday', () => {
    expect(monthGrid(2026, 6)[0]).toBe('2026-06-01');
  });
  it('steps across years', () => {
    expect(addMonths(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(addMonths(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
  });
});
