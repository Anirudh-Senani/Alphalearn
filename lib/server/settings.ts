import "server-only";

import { resolveSecretStore, type SecretStore } from "@/lib/settings/secrets";
import { SettingsStore } from "@/lib/settings/store";
import { getDataDir } from "@/lib/server/store";

const globalForSettings = globalThis as unknown as {
  __alphalearnSettings?: SettingsStore;
  __alphalearnSecrets?: Promise<SecretStore>;
};

export function getSettingsStore(): SettingsStore {
  if (!globalForSettings.__alphalearnSettings) {
    globalForSettings.__alphalearnSettings = new SettingsStore({ root: getDataDir() });
  }
  return globalForSettings.__alphalearnSettings;
}

export function getSecretStore(): Promise<SecretStore> {
  if (!globalForSettings.__alphalearnSecrets) {
    globalForSettings.__alphalearnSecrets = resolveSecretStore();
  }
  return globalForSettings.__alphalearnSecrets;
}
