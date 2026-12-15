import { Suggestion } from '../domain/suggestions';
import { toLocalDate } from '../domain/time';
import { api } from '../web/api';
import { planNotifications } from './scheduler';

const SENT_KEY = 'push-sent';

/**
 * Web: the Worker sends the notifications (cron every 5 min), because a web page can't schedule
 * them on the phone. It skips keys it has already sent, so re-sending the plan is safe; the keys it
 * reports back keep the daily cap of the shared planner.
 */
export async function syncNotifications(suggestions: Suggestion[]): Promise<void> {
  const now = new Date().toISOString();
  const today = toLocalDate(now);
  const sentToday = (JSON.parse(localStorage.getItem(SENT_KEY) ?? '[]') as string[]).filter((k) => k.includes(today));
  const items = planNotifications(suggestions, now, sentToday).map(({ suggestion: s, immediate }) => ({
    key: s.key,
    at: immediate ? now : s.at,
    title: s.title,
    body: s.body,
  }));
  try {
    const res = await api('/api/push/schedule', { method: 'POST', body: JSON.stringify({ items }) });
    if (res.ok) localStorage.setItem(SENT_KEY, JSON.stringify(((await res.json()) as { sent: string[] }).sent));
  } catch (e) {
    console.warn('schedule sync failed', e);
  }
}
