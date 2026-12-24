import { z } from 'zod';

/** Preferencias guardadas por usuario. Todo es opcional: lo que falta usa su valor por defecto. */
export const preferencesSchema = z.object({
  theme: z.enum(['dark', 'light', 'system']).optional(),
  tradingCapital: z.number().positive().max(1e12).nullable().optional(),
  maxRiskPercent: z.number().positive().max(100).nullable().optional(),
  onboardingDone: z.boolean().optional(),
});
export type Preferences = z.infer<typeof preferencesSchema>;
