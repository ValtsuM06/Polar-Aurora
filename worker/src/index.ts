import Anthropic from '@anthropic-ai/sdk';
import { analyzeWithClaude, MediaType } from './claude';
import { FoodAnalysis, toResponse } from './schema';

export interface Env {
  ANTHROPIC_API_KEY: string;
  /** Shared secret the app sends in X-App-Token */
  APP_TOKEN: string;
  /** Cloudflare rate-limit binding (wrangler.toml); limits analyses per client IP */
  LIMITER?: RateLimit;
}

export type Analyzer = (imageBase64: string, mediaType: MediaType) => Promise<FoodAnalysis>;

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MEDIA_TYPES: MediaType[] = ['image/jpeg', 'image/png', 'image/webp'];

/** Constant-time string comparison so the token can't be guessed byte by byte from response timing. */
function sameToken(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export async function handle(req: Request, env: Env, analyze: Analyzer): Promise<Response> {
  const url = new URL(req.url);
  if (req.method !== 'POST' || url.pathname !== '/analyze') return json(404, { error: 'not_found' });
  if (!env.APP_TOKEN || !sameToken(req.headers.get('x-app-token') ?? '', env.APP_TOKEN)) {
    return json(401, { error: 'unauthorized' });
  }
  if (env.LIMITER) {
    const { success } = await env.LIMITER.limit({ key: req.headers.get('cf-connecting-ip') ?? 'unknown' });
    if (!success) return json(429, { error: 'rate_limited' });
  }

  let body: { imageBase64?: unknown; mediaType?: unknown };
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'bad_json' });
  }
  const { imageBase64, mediaType } = body;
  if (typeof imageBase64 !== 'string' || !MEDIA_TYPES.includes(mediaType as MediaType)) {
    return json(400, { error: 'bad_request' });
  }
  if ((imageBase64.length * 3) / 4 > MAX_IMAGE_BYTES) return json(413, { error: 'too_large' });

  try {
    const analysis = await analyze(imageBase64, mediaType as MediaType);
    return json(200, toResponse(analysis));
  } catch (e) {
    console.error('analyze failed', e);
    return json(502, { error: 'upstream' });
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
    return handle(req, env, (img, mt) => analyzeWithClaude(client, img, mt));
  },
};
