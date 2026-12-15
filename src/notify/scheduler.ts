import { Suggestion } from '../domain/suggestions';
import { toLocalDate } from '../domain/time';

export const MAX_PER_DAY = 6;
/** Suggestions that became due this long ago are still worth showing. */
const GRACE_MIN = 30;

export type Planned = { suggestion: Suggestion; immediate: boolean };

/**
 * Picks which suggestions to notify: not yet sent, not stale, at most MAX_PER_DAY per local day
 * counting those already sent today. Due ones fire immediately; later ones are scheduled.
 */
export function planNotifications(suggestions: Suggestion[], now: string, sentToday: string[]): Planned[] {
  const nowMs = Date.parse(now);
  const today = toLocalDate(now);
  const sent = new Set(sentToday);
  const seen = new Set<string>();
  const fresh = suggestions
    .filter((s) => Date.parse(s.at) >= nowMs - GRACE_MIN * 60_000)
    .filter((s) => toLocalDate(s.at) === today)
    .filter((s) => !sent.has(s.key) && !seen.has(s.key) && seen.add(s.key))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return fresh
    .slice(0, Math.max(0, MAX_PER_DAY - sent.size))
    .map((s) => ({ suggestion: s, immediate: Date.parse(s.at) <= nowMs }));
}
