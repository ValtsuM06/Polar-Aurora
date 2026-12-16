import { carbsBurnedG, durationMin, loadLevelName, sportName } from '../workoutText';

describe('workout texts', () => {
  it('names sports in Finnish', () => {
    expect(sportName('RUNNING')).toBe('Juoksu');
    expect(sportName('STRENGTH_TRAINING')).toBe('Voimaharjoittelu');
    expect(sportName('SOME_NEW_SPORT')).toBe('Some new sport');
    expect(sportName('')).toBe('Treeni');
  });
  it('carbs burned, duration and load level', () => {
    const w = { start: '2026-12-15T15:00:00Z', end: '2026-12-15T16:15:00Z', kcal: 640, sport: 'RUNNING', carbPct: 62 };
    expect(carbsBurnedG(w)).toBe(99);
    expect(carbsBurnedG({ ...w, carbPct: undefined })).toBeUndefined();
    expect(durationMin(w)).toBe(75);
    expect(loadLevelName('VERY_HIGH')).toBe('hyvin kova');
  });
});
