import Anthropic from '@anthropic-ai/sdk';
import { analyzeWithClaude, MediaType } from './claude';
import { FoodAnalysis, toResponse } from './schema';

export interface Env {
  ANTHROPIC_API_KEY: string;
  /** Shared secret the app sends in X-App-Token */
  APP_TOKEN: string;
}

export type Analyzer = (imageBase64: string, mediaType: MediaType) => Promise<FoodAnalysis>;

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MEDIA_TYPES: MediaType[] = ['image/jpeg', 'image/png', 'image/webp'];

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export async function handle(req: Request, env: Env, analyze: Analyzer): Promise<Response> {
  const url = new URL(req.url);
  if (req.method !== 'POST' || url.pathname !== '/analyze') return json(404, { error: 'not_found' });
  if (!env.APP_TOKEN || req.headers.get('x-app-token') !== env.APP_TOKEN) return json(401, { error: 'unauthorized' });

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
