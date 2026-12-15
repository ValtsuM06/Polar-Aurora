import { localParts, toLocalDate } from '../time';

describe('time', () => {
  it('attributes late-evening UTC times to the next Helsinki day', () => {
    expect(toLocalDate('2026-12-15T22:30:00Z')).toBe('2026-12-16');
  });
  it('gives local minutes of day', () => {
    expect(localParts('2026-12-15T13:00:00Z')).toEqual({ date: '2026-12-15', minutesOfDay: 15 * 60 });
  });
  it('handles summer time', () => {
    expect(localParts('2026-07-01T12:00:00Z').minutesOfDay).toBe(15 * 60);
  });
});
