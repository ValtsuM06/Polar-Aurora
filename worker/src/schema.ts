import { z } from 'zod';

export const FoodAnalysisSchema = z.object({
  notFood: z.boolean().describe('true if the photo shows no food or drink'),
  items: z.array(
    z.object({
      name: z.string().describe('Food name in Finnish'),
      grams: z.number(),
      kcal: z.number(),
      proteinG: z.number(),
      carbsG: z.number(),
      fatG: z.number(),
      confidence: z.enum(['high', 'medium', 'low']),
    }),
  ),
  kcalLow: z.number().describe('Plausible lower bound for the whole meal'),
  kcalHigh: z.number().describe('Plausible upper bound for the whole meal'),
});

export type FoodAnalysis = z.infer<typeof FoodAnalysisSchema>;

/** Response body the app receives. Items use the app's FoodItem shape. */
export type AnalyzeResponse = {
  notFood: boolean;
  items: {
    name: string;
    grams: number;
    macros: { kcal: number; proteinG: number; carbsG: number; fatG: number };
    confidence: 'high' | 'medium' | 'low';
  }[];
  kcalLow: number;
  kcalHigh: number;
};

export function toResponse(a: FoodAnalysis): AnalyzeResponse {
  return {
    notFood: a.notFood,
    items: a.items.map(({ name, grams, kcal, proteinG, carbsG, fatG, confidence }) => ({
      name,
      grams,
      macros: { kcal, proteinG, carbsG, fatG },
      confidence,
    })),
    kcalLow: a.kcalLow,
    kcalHigh: a.kcalHigh,
  };
}
