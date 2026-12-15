import { Workout } from './polarMap';

/** Recovery advice pushed straight from the Polar webhook (≈0.3 g/kg protein, 1 g/kg carbs). */
export function recoveryPush(w: Workout, weightKg: number) {
  const p = Math.round(weightKg * 0.3);
  const c = Math.round(weightKg * 1);
  return {
    key: `recovery:${w.end}`,
    title: 'Palautumisateria nyt',
    body: `Proteiinia ~${p} g ja hiilareita ~${c} g tunnin sisällä treenistä.`,
  };
}
