import { z } from "zod";

export const SETTINGS_VERSION = 1 as const;

export const ProviderSettingsSchema = z.object({
  baseUrl: z
    .string()
    .trim()
    .max(500)
    .default("https://api.openai.com/v1")
    .refine((value) => value === "" || /^https?:\/\//.test(value), {
      message: "Use an http(s) URL.",
    }),
  authoringModel: z.string().trim().max(200).default(""),
  visionModel: z.string().trim().max(200).default(""),
});

export const BudgetSettingsSchema = z.object({
  perSessionUsd: z.number().positive().max(10_000).optional(),
  dailyUsd: z.number().positive().max(10_000).optional(),
  monthlyUsd: z.number().positive().max(10_000).optional(),
  inputPricePerMillion: z.number().nonnegative().max(10_000).optional(),
  outputPricePerMillion: z.number().nonnegative().max(10_000).optional(),
});

export const SettingsSchema = z.object({
  version: z.literal(SETTINGS_VERSION),
  provider: z.preprocess((value) => value ?? {}, ProviderSettingsSchema),
  budgets: z.preprocess((value) => value ?? {}, BudgetSettingsSchema),
  updatedAt: z.iso.datetime().optional(),
});

export type Settings = z.infer<typeof SettingsSchema>;
export type ProviderSettings = z.infer<typeof ProviderSettingsSchema>;
export type BudgetSettings = z.infer<typeof BudgetSettingsSchema>;

export const DEFAULT_SETTINGS: Settings = SettingsSchema.parse({
  version: SETTINGS_VERSION,
  provider: {},
  budgets: {},
});

export function isProviderConfigured(settings: Settings): boolean {
  return settings.provider.baseUrl.trim() !== "" && settings.provider.authoringModel.trim() !== "";
}
