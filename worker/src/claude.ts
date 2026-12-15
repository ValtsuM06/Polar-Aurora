import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { FoodAnalysis, FoodAnalysisSchema } from './schema';

export type MediaType = 'image/jpeg' | 'image/png' | 'image/webp';

const MODEL = 'claude-opus-5-5';

const SYSTEM = `Arvioit ruokakuvista ravintoarvot urheilijan ruokapäiväkirjaa varten.
Tunnista kuvan jokainen ruoka-aine, arvioi sen määrä grammoina lautasen, aterimien ja pakkausten koon perusteella,
ja anna kalorit, proteiini, hiilihydraatit ja rasva suomalaisten ruokien tyypillisillä arvoilla (Fineli).
Anna koko aterialle realistinen kaloriväli (kcalLow–kcalHigh), joka kattaa annoskoon epävarmuuden.
Merkitse confidence "low", jos ruoka-aine tai määrä on epäselvä (esim. piilossa oleva kastike tai öljy).
Jos kuvassa ei ole ruokaa tai juomaa, aseta notFood true ja jätä items tyhjäksi.
Kirjoita ruokien nimet suomeksi.`;

export class RefusedError extends Error {}

export async function analyzeWithClaude(
  client: Anthropic,
  imageBase64: string,
  mediaType: MediaType,
): Promise<FoodAnalysis> {
  const response = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: zodOutputFormat(FoodAnalysisSchema) },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mediaType, data: imageBase64 } },
          { type: 'text', text: 'Arvioi tämän aterian ravintoarvot.' },
        ],
      },
    ],
  });
  if (response.stop_reason === 'refusal' || !response.parsed_output) {
    throw new RefusedError(`no analysis (stop_reason=${response.stop_reason})`);
  }
  return response.parsed_output;
}
