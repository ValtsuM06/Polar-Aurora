import type { PushSubscription } from '@block65/webcrypto-web-push';
import type { GoogleLink } from './google';

export type Profile = { weightKg: number; sport: string; usualTrainingTimes: string[] };
export type ScheduledPush = { key: string; at: string; title: string; body: string };

export type Device = {
  id: string;
  profile?: Profile;
  polar?: { userId: number; token: string };
  push?: PushSubscription;
  /** secret iCal address of the user's training calendar (read-only) */
  calendar?: { url: string; allEvents: boolean; keywords: string[] };
  /** Google sign-in (read-only calendar); takes precedence over `calendar` */
  google?: GoogleLink;
  /** workout/hidden picks by event title (see calendar.titleKey) */
  calendarChoices?: Record<string, boolean>;
  schedule: ScheduledPush[];
  /** keys already delivered, newest last (capped) */
  sent: string[];
};

const MAX_SENT = 200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isDeviceId = (s: string | null | undefined): s is string => !!s && UUID.test(s);

export async function getDevice(kv: KVNamespace, id: string): Promise<Device | null> {
  return kv.get<Device>(`dev:${id}`, 'json');
}

export async function getOrCreateDevice(kv: KVNamespace, id: string): Promise<Device> {
  return (await getDevice(kv, id)) ?? { id, schedule: [], sent: [] };
}

export async function putDevice(kv: KVNamespace, d: Device): Promise<void> {
  d.sent = d.sent.slice(-MAX_SENT);
  await kv.put(`dev:${d.id}`, JSON.stringify(d));
}

export async function deviceForPolarUser(kv: KVNamespace, polarUserId: number): Promise<Device | null> {
  const id = await kv.get(`pu:${polarUserId}`);
  return id ? getDevice(kv, id) : null;
}
