import { Estimate, FoodItem, Macros, sumMacros } from '../domain/types';

export type AnalyzeResult =
  | { ok: true; items: FoodItem[]; total: Estimate }
  | { ok: false; reason: 'not_food' | 'offline' | 'server' };

export type AnalyzeDeps = {
  /** full URL of the analyze endpoint */
  url: string;
  /** auth headers (native app token or web device id) */
  headers: Record<string, string>;
  prepareImage: (uri: string) => Promise<{ base64: string; mediaType: 'image/jpeg' }>;
  fetch: typeof fetch;
  timeoutMs?: number;
};

type ServerBody = { notFood: boolean; items: FoodItem[]; kcalLow: number; kcalHigh: number };

export async function analyzeFoodPhoto(uri: string, deps: AnalyzeDeps): Promise<AnalyzeResult> {
  let image: { base64: string; mediaType: 'image/jpeg' };
  try {
    image = await deps.prepareImage(uri);
  } catch {
    return { ok: false, reason: 'server' };
  }
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), deps.timeoutMs ?? 45_000);
  let res: Response;
  try {
    res = await deps.fetch(deps.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...deps.headers },
      body: JSON.stringify({ imageBase64: image.base64, mediaType: image.mediaType }),
      signal: abort.signal,
    });
  } catch {
    return { ok: false, reason: 'offline' };
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) return { ok: false, reason: 'server' };
  let body: ServerBody;
  try {
    body = (await res.json()) as ServerBody;
  } catch {
    return { ok: false, reason: 'server' };
  }
  if (body.notFood || !Array.isArray(body.items) || body.items.length === 0) return { ok: false, reason: 'not_food' };
  const sum = sumMacros(body.items);
  return {
    ok: true,
    items: body.items,
    total: {
      ...sum,
      kcalLow: Math.min(body.kcalLow, sum.kcal),
      kcalHigh: Math.max(body.kcalHigh, sum.kcal),
    },
  };
}

/** Scales an item's macros when the user corrects its weight on the review screen. */
/** A food the user typed in: nutrition is given per 100 g, as on packages, and scaled to the grams eaten. */
export function manualItem(name: string, grams: number, per100g: Macros): FoodItem {
  return rescaleItem({ name, grams: 100, macros: per100g, confidence: 'high' }, grams);
}

export function rescaleItem(item: FoodItem, grams: number): FoodItem {
  const f = item.grams > 0 ? grams / item.grams : 0;
  const r = (n: number) => Math.round(n * f * 10) / 10;
  return {
    ...item,
    grams,
    macros: {
      kcal: Math.round(item.macros.kcal * f),
      proteinG: r(item.macros.proteinG),
      carbsG: r(item.macros.carbsG),
      fatG: r(item.macros.fatG),
    },
  };
}
