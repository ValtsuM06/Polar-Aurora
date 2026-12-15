import { planNotifications } from '../scheduler';
import { Suggestion } from '../../domain/suggestions';

const now = '2026-12-15T10:00:00.000Z';
const s = (key: string, at: string): Suggestion => ({ key, at, kind: 'snack', title: 't', body: 'b' });

describe('planNotifications', () => {
  it('drops stale suggestions and keeps recently due ones as immediate', () => {
    const out = planNotifications([s('old', '2026-12-15T08:00:00Z'), s('due', '2026-12-15T09:50:00Z'), s('later', '2026-12-15T12:00:00Z')], now, []);
    expect(out.map((p) => [p.suggestion.key, p.immediate])).toEqual([
      ['due', true],
      ['later', false],
    ]);
  });

  it('caps at 6 per day including already sent', () => {
    const many = Array.from({ length: 8 }, (_, i) => s(`k${i}`, `2026-12-15T1${i}:00:00Z`));
    expect(planNotifications(many, now, [])).toHaveLength(6);
    expect(planNotifications(many, now, ['a', 'b'])).toHaveLength(4);
  });

  it('skips duplicates and already sent keys', () => {
    const out = planNotifications([s('a', now), s('a', now), s('b', now)], now, ['b']);
    expect(out.map((p) => p.suggestion.key)).toEqual(['a']);
  });

  it('ignores suggestions for another local day', () => {
    expect(planNotifications([s('tomorrow', '2026-12-15T23:00:00Z')], now, [])).toEqual([]);
  });
});
