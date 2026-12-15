import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import { getDb } from '../data/db';
import { kvGet, kvSet } from '../data/kv';
import { Suggestion } from '../domain/suggestions';
import { toLocalDate } from '../domain/time';
import { planNotifications } from './scheduler';

const CHANNEL = 'suggestions';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

let permitted: Promise<boolean> | null = null;
function ensurePermission(): Promise<boolean> {
  permitted ??= (async () => {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: 'Ruokailuehdotukset',
        importance: AndroidImportance.HIGH,
      });
    }
    const { granted } = await Notifications.requestPermissionsAsync();
    return granted;
  })();
  return permitted;
}

/**
 * Sends due suggestions now and schedules later ones. The Polar watch mirrors phone
 * notifications, so this is how advice reaches the wrist.
 */
export async function syncNotifications(suggestions: Suggestion[]): Promise<void> {
  if (Platform.OS === 'web' || !(await ensurePermission())) return;
  const db = await getDb();
  const now = new Date().toISOString();
  const sentKey = `notified:${toLocalDate(now)}`;
  const scheduledKey = `scheduled:${toLocalDate(now)}`;
  // Scheduled notifications whose time has passed were delivered by the OS: count them as sent.
  const scheduled = await kvGet<{ key: string; at: string }[]>(db, scheduledKey, []);
  const delivered = scheduled.filter((x) => Date.parse(x.at) <= Date.parse(now)).map((x) => x.key);
  const sent = [...new Set([...(await kvGet<string[]>(db, sentKey, [])), ...delivered])];

  // Rebuild the schedule from scratch so stale advice (e.g. a snack already eaten) disappears.
  await Notifications.cancelAllScheduledNotificationsAsync();
  const plan = planNotifications(suggestions, now, sent);
  for (const { suggestion: s, immediate } of plan) {
    await Notifications.scheduleNotificationAsync({
      identifier: s.key,
      content: { title: s.title, body: s.body },
      trigger: immediate
        ? (Platform.OS === 'android' ? { channelId: CHANNEL } : null)
        : { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(s.at), channelId: CHANNEL },
    });
  }
  const newlySent = plan.filter((p) => p.immediate).map((p) => p.suggestion.key);
  await kvSet(db, sentKey, [...sent, ...newlySent]);
  await kvSet(
    db,
    scheduledKey,
    plan.filter((p) => !p.immediate).map((p) => ({ key: p.suggestion.key, at: p.suggestion.at })),
  );
}
