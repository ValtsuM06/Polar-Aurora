import { analyzeFoodPhoto, AnalyzeDeps, rescaleItem } from '../analyzeFood';
import { FoodItem } from '../../domain/types';

const lohi: FoodItem = { name: 'Lohi', grams: 150, macros: { kcal: 300, proteinG: 30, carbsG: 0, fatG: 20 }, confidence: 'high' };
const peruna: FoodItem = { name: 'Peruna', grams: 200, macros: { kcal: 150, proteinG: 4, carbsG: 32, fatG: 0 }, confidence: 'low' };

const deps = (fetchImpl: AnalyzeDeps['fetch']): AnalyzeDeps => ({
  url: 'https://w.example/analyze',
  headers: { 'x-app-token': 't' },
  prepareImage: async () => ({ base64: 'abc', mediaType: 'image/jpeg' }),
  fetch: fetchImpl,
});
const respond = (status: number, body: unknown) => (async () =>
  new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('analyzeFoodPhoto', () => {
  it('sums items into a total with the server range', async () => {
    const r = await analyzeFoodPhoto('file:///p.jpg', deps(respond(200, { notFood: false, items: [lohi, peruna], kcalLow: 380, kcalHigh: 540 })));
    expect(r).toEqual({
      ok: true,
      items: [lohi, peruna],
      total: { kcal: 450, proteinG: 34, carbsG: 32, fatG: 20, kcalLow: 380, kcalHigh: 540 },
    });
  });

  it('widens the range so it always contains the total', async () => {
    const r = await analyzeFoodPhoto('x', deps(respond(200, { notFood: false, items: [lohi], kcalLow: 320, kcalHigh: 350 })));
    expect(r.ok && r.total).toMatchObject({ kcalLow: 300, kcalHigh: 350 });
  });

  it('reports not_food', async () => {
    const r = await analyzeFoodPhoto('x', deps(respond(200, { notFood: true, items: [], kcalLow: 0, kcalHigh: 0 })));
    expect(r).toEqual({ ok: false, reason: 'not_food' });
  });

  it('reports offline when fetch throws', async () => {
    const r = await analyzeFoodPhoto('x', deps((async () => { throw new TypeError('Network request failed'); }) as unknown as typeof fetch));
    expect(r).toEqual({ ok: false, reason: 'offline' });
  });

  it('reports server on 502', async () => {
    const r = await analyzeFoodPhoto('x', deps(respond(502, { error: 'upstream' })));
    expect(r).toEqual({ ok: false, reason: 'server' });
  });

  it('reports server when the body is not JSON (captive portal)', async () => {
    const html = (async () => new Response('<html>login</html>', { status: 200 })) as unknown as typeof fetch;
    expect(await analyzeFoodPhoto('x', deps(html))).toEqual({ ok: false, reason: 'server' });
  });

  it('reports server when the image cannot be prepared', async () => {
    const d = { ...deps(respond(200, {})), prepareImage: async () => { throw new Error('HEIC'); } };
    expect(await analyzeFoodPhoto('x', d)).toEqual({ ok: false, reason: 'server' });
  });

  it('gives up as offline after the timeout', async () => {
    const hang = ((_u: string, init: RequestInit) =>
      new Promise((_r, reject) => init.signal?.addEventListener('abort', () => reject(new Error('aborted'))))) as unknown as typeof fetch;
    expect(await analyzeFoodPhoto('x', { ...deps(hang), timeoutMs: 10 })).toEqual({ ok: false, reason: 'offline' });
  });

  it('sends the token and image to /analyze', async () => {
    const f = jest.fn(respond(200, { notFood: false, items: [lohi], kcalLow: 250, kcalHigh: 350 }));
    await analyzeFoodPhoto('x', deps(f as unknown as typeof fetch));
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://w.example/analyze');
    expect((init.headers as Record<string, string>)['x-app-token']).toBe('t');
    expect(JSON.parse(init.body as string)).toEqual({ imageBase64: 'abc', mediaType: 'image/jpeg' });
  });
});

describe('rescaleItem', () => {
  it('scales macros with grams', () => {
    expect(rescaleItem(lohi, 75).macros).toEqual({ kcal: 150, proteinG: 15, carbsG: 0, fatG: 10 });
  });
});

describe('manualItem', () => {
  it('scales per-100 g values to the grams eaten', () => {
    const { manualItem } = require('../analyzeFood') as typeof import('../analyzeFood');
    const it150 = manualItem('Kaurapuuro', 250, { kcal: 70, proteinG: 2.5, carbsG: 12, fatG: 1.4 });
    expect(it150).toEqual({ name: 'Kaurapuuro', grams: 250, confidence: 'high', macros: { kcal: 175, proteinG: 6.3, carbsG: 30, fatG: 3.5 } });
  });
});
