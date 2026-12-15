import { describe, expect, it, vi } from 'vitest';
import { handle, Env } from '../src/index';
import { FoodAnalysis } from '../src/schema';
import { memoryKV } from './kvMock';

const env: Env = {
  ANTHROPIC_API_KEY: 'k',
  APP_TOKEN: 'secret',
  STORE: memoryKV(),
  POLAR_CLIENT_ID: 'cid',
  POLAR_CLIENT_SECRET: 'csecret',
  VAPID_PUBLIC_KEY: 'vpub',
  VAPID_PRIVATE_KEY: 'vpriv',
};
const analysis: FoodAnalysis = {
  notFood: false,
  items: [{ name: 'Lohi', grams: 150, kcal: 300, proteinG: 30, carbsG: 0, fatG: 20, confidence: 'high' }],
  kcalLow: 250,
  kcalHigh: 360,
};
const req = (body: unknown, token = 'secret') =>
  new Request('https://w.example/analyze', {
    method: 'POST',
    headers: { 'x-app-token': token, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
const ok = { imageBase64: 'aGVsbG8=', mediaType: 'image/jpeg' };

describe('POST /analyze', () => {
  it('rejects a missing or wrong token with 401', async () => {
    const analyze = vi.fn();
    expect((await handle(req(ok, 'nope'), env, analyze)).status).toBe(401);
    expect(analyze).not.toHaveBeenCalled();
  });

  it('returns items in the app FoodItem shape', async () => {
    const res = await handle(req(ok), env, async () => analysis);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      notFood: false,
      items: [{ name: 'Lohi', grams: 150, macros: { kcal: 300, proteinG: 30, carbsG: 0, fatG: 20 }, confidence: 'high' }],
      kcalLow: 250,
      kcalHigh: 360,
    });
  });

  it('passes notFood through', async () => {
    const res = await handle(req(ok), env, async () => ({ notFood: true, items: [], kcalLow: 0, kcalHigh: 0 }));
    expect(((await res.json()) as { notFood: boolean }).notFood).toBe(true);
  });

  it('maps upstream failure to 502', async () => {
    const res = await handle(req(ok), env, async () => {
      throw new Error('boom');
    });
    expect(res.status).toBe(502);
  });

  it('rejects images over 5 MB with 413', async () => {
    const big = { ...ok, imageBase64: 'A'.repeat(7_000_000) };
    expect((await handle(req(big), env, async () => analysis)).status).toBe(413);
  });

  it('returns 429 when the rate limit is hit', async () => {
    const limited: Env = { ...env, LIMITER: { limit: async () => ({ success: false }) } as unknown as RateLimit };
    const analyze = vi.fn();
    expect((await handle(req(ok), limited, analyze)).status).toBe(429);
    expect(analyze).not.toHaveBeenCalled();
  });

  it('rejects unsupported media types with 400', async () => {
    expect((await handle(req({ ...ok, mediaType: 'image/gif' }), env, async () => analysis)).status).toBe(400);
  });
});
