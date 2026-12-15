import Anthropic from '@anthropic-ai/sdk';
import { analyzeWithClaude } from './claude';
import { deliverDue, Env, handle } from './api';

export type { Env } from './api';
export { handle } from './api';

type WorkerEnv = Env & { ASSETS?: Fetcher; PUBLIC_URL?: string };

export default {
  async fetch(req: Request, env: WorkerEnv): Promise<Response> {
    const res = await handle(req, env, (img, mt) => analyzeWithClaude(new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }), img, mt));
    // Anything the API doesn't know is the web app (static assets, SPA fallback).
    if (res.status === 404 && env.ASSETS && req.method === 'GET') return env.ASSETS.fetch(req);
    return res;
  },
  async scheduled(_event: ScheduledController, env: WorkerEnv, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(deliverDue(env, env.PUBLIC_URL ?? 'https://polar-aurora-worker.workers.dev').then((n) => console.log(`delivered ${n}`)));
  },
};
