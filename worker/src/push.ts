import { buildPushPayload, type PushSubscription, type VapidKeys } from '@block65/webcrypto-web-push';
import { Device, ScheduledPush } from './store';

export type PushEnv = { VAPID_PUBLIC_KEY: string; VAPID_PRIVATE_KEY: string; VAPID_SUBJECT?: string };

export async function sendPush(env: PushEnv, sub: PushSubscription, msg: { title: string; body: string }, subject: string): Promise<number> {
  const vapid: VapidKeys = { subject: env.VAPID_SUBJECT ?? subject, publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY };
  const payload = await buildPushPayload({ data: msg, options: { ttl: 3600, urgency: 'high' } }, sub, vapid);
  const res = await fetch(sub.endpoint, payload);
  return res.status;
}

/** Due = time has come, not older than 30 min, not sent before. Pure. */
export function duePushes(d: Device, now: number): ScheduledPush[] {
  const sent = new Set(d.sent);
  return d.schedule.filter((s) => {
    const at = Date.parse(s.at);
    return at <= now && at >= now - 30 * 60_000 && !sent.has(s.key);
  });
}
