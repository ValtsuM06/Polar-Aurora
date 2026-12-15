import { Estimate, FoodItem, sumMacros } from '../domain/types';

export type AnalyzeResult =
  | { ok: true; items: FoodItem[]; total: Estimate }
  | { ok: false; reason: 'not_food' | 'offline' | 'server' };

export type AnalyzeDeps = {
  endpoint: string;
  appToken: string;
  prepareImage: (uri: string) => Promise<{ base64: string; mediaType: 'image/jpeg' }>;
  fetch: typeof fetch;
};

type ServerBody = { notFood: boolean; items: FoodItem[]; kcalLow: number; kcalHigh: number };

export async function analyzeFoodPhoto(uri: string, deps: AnalyzeDeps): Promise<AnalyzeResult> {
  const { base64, mediaType } = await deps.prepareImage(uri);
  let res: Response;
  try {
    res = await deps.fetch(`${deps.endpoint.replace(/\/$/, '')}/analyze`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-app-token': deps.appToken },
      body: JSON.stringify({ imageBase64: base64, mediaType }),
    });
  } catch {
    return { ok: false, reason: 'offline' };
  }
  if (!res.ok) return { ok: false, reason: 'server' };
  const body = (await res.json()) as ServerBody;
  if (body.notFood || body.items.length === 0) return { ok: false, reason: 'not_food' };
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
