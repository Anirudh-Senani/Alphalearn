"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { OpenAICompatibleGateway } from "@/lib/model/openai";
import { isModelError } from "@/lib/model/types";
import { getSecretStore, getSettingsStore } from "@/lib/server/settings";
import { overrideBudget } from "@/lib/server/budget";
import {
  BudgetSettingsSchema,
  ProviderSettingsSchema,
  SettingsSchema,
  type Settings,
} from "@/lib/settings/schema";

export interface ProviderFormState {
  status: "idle" | "saved" | "error";
  message?: string;
  detail?: string;
  fieldErrors?: Record<string, string>;
  test?: { ok: boolean; message: string; latencyMs?: number; model?: string };
}

const FieldInput = z.object({
  intent: z.enum(["save", "test"]).default("save"),
  baseUrl: z.string().trim().max(500),
  authoringModel: z.string().trim().max(200),
  visionModel: z.string().trim().max(200),
  apiKey: z.string().max(500).optional(),
  perSessionUsd: z.string().trim(),
  dailyUsd: z.string().trim(),
  monthlyUsd: z.string().trim(),
  inputPricePerMillion: z.string().trim(),
  outputPricePerMillion: z.string().trim(),
});

type FieldInput = z.infer<typeof FieldInput>;

function optionalNumber(value: string, label: string, errors: Record<string, string>, field: string) {
  if (value.trim() === "") return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    errors[field] = `${label} must be a positive number.`;
    return undefined;
  }
  return parsed;
}

export async function providerAction(
  _previous: ProviderFormState,
  formData: FormData,
): Promise<ProviderFormState> {
  const parsed = FieldInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { status: "error", message: "Check the form and try again." };
  }
  const input = parsed.data;
  const fieldErrors: Record<string, string> = {};

  const provider = ProviderSettingsSchema.safeParse({
    baseUrl: input.baseUrl,
    authoringModel: input.authoringModel,
    visionModel: input.visionModel,
  });
  if (!provider.success) {
    for (const issue of provider.error.issues) {
      const field = issue.path[0];
      if (typeof field === "string") fieldErrors[field] = issue.message;
    }
  }

  const budgets = {
    perSessionUsd: optionalNumber(input.perSessionUsd, "Session budget", fieldErrors, "perSessionUsd"),
    dailyUsd: optionalNumber(input.dailyUsd, "Daily budget", fieldErrors, "dailyUsd"),
    monthlyUsd: optionalNumber(input.monthlyUsd, "Monthly budget", fieldErrors, "monthlyUsd"),
    inputPricePerMillion: optionalNumber(
      input.inputPricePerMillion,
      "Input price",
      fieldErrors,
      "inputPricePerMillion",
    ),
    outputPricePerMillion: optionalNumber(
      input.outputPricePerMillion,
      "Output price",
      fieldErrors,
      "outputPricePerMillion",
    ),
  };
  const budgetResult = BudgetSettingsSchema.safeParse(budgets);
  if (!budgetResult.success) {
    for (const issue of budgetResult.error.issues) {
      const field = issue.path[0];
      if (typeof field === "string") fieldErrors[field] = issue.message;
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { status: "error", message: "Some fields need attention.", fieldErrors };
  }

  const settings: Settings = SettingsSchema.parse({
    version: 1,
    provider: provider.data,
    budgets: budgetResult.data ?? {},
  });

  const secrets = await getSecretStore();
  const typedKey = input.apiKey?.trim();

  if (input.intent === "test") {
    return testProvider(settings, typedKey && typedKey.length > 0 ? typedKey : await secrets.get());
  }

  if (typedKey && typedKey.length > 0) {
    await secrets.set(typedKey);
  }

  await getSettingsStore().write(settings);
  revalidatePath("/settings");
  revalidatePath("/");

  return {
    status: "saved",
    message: typedKey ? "Settings and key saved." : "Settings saved. The stored key is unchanged.",
  };
}

async function testProvider(settings: Settings, key: string | null): Promise<ProviderFormState> {
  if (!settings.provider.baseUrl || !settings.provider.authoringModel) {
    return { status: "error", message: "Add a base URL and authoring model before testing." };
  }
  if (!key) {
    return { status: "error", message: "Add an API key before testing." };
  }

  try {
    const gateway = new OpenAICompatibleGateway({
      baseUrl: settings.provider.baseUrl,
      apiKey: key,
      timeoutMs: 20_000,
      maxRetries: 0,
    });
    const result = await gateway.probe(settings.provider.authoringModel);
    return {
      status: "idle",
      test: {
        ok: true,
        message: `Connected in ${result.latencyMs} ms. Nothing was saved.`,
        latencyMs: result.latencyMs,
        model: result.model,
      },
    };
  } catch (error) {
    if (isModelError(error)) {
      return {
        status: "idle",
        test: { ok: false, message: error.message },
        detail: error.detail?.slice(0, 400),
      };
    }
    return { status: "idle", test: { ok: false, message: "The connection test failed." } };
  }
}

export async function clearKeyAction(): Promise<void> {
  const secrets = await getSecretStore();
  await secrets.clear();
  revalidatePath("/settings");
}

export async function overrideBudgetAction(): Promise<void> {
  await overrideBudget(60);
  revalidatePath("/settings");
}
