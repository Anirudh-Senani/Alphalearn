import { OpenAICompatibleGateway } from "@/lib/model/openai";
import { ModelError, type ModelGateway } from "@/lib/model/types";
import { maskSecret, type SecretBackend, type SecretStore } from "@/lib/settings/secrets";
import { isProviderConfigured, type Settings } from "@/lib/settings/schema";
import type { SettingsStore } from "@/lib/settings/store";

export interface ProviderOverview {
  settings: Settings;
  configured: boolean;
  hasKey: boolean;
  maskedKey: string | null;
  backend: SecretBackend;
}

export async function providerOverview(
  settingsStore: SettingsStore,
  secretStore: SecretStore,
): Promise<ProviderOverview> {
  const settings = await settingsStore.read();
  const key = await secretStore.get().catch(() => null);
  return {
    settings,
    configured: isProviderConfigured(settings) && key !== null,
    hasKey: key !== null,
    maskedKey: maskSecret(key),
    backend: secretStore.backend,
  };
}

export async function buildGateway(
  settingsStore: SettingsStore,
  secretStore: SecretStore,
): Promise<ModelGateway> {
  const settings = await settingsStore.read();
  const key = await secretStore.get();

  if (!isProviderConfigured(settings)) {
    throw new ModelError("unsupported", "Add a provider URL and authoring model in Settings.", {
      retryable: false,
      detail: "Provider is not configured.",
    });
  }
  if (!key) {
    throw new ModelError("auth", "Add an API key in Settings.", {
      retryable: false,
      detail: "No provider key is stored.",
    });
  }

  return new OpenAICompatibleGateway({
    baseUrl: settings.provider.baseUrl,
    apiKey: key,
  });
}
