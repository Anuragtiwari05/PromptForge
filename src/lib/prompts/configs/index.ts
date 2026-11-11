import { configV1 } from "@/lib/prompts/configs/v1";
import type { PromptConfig } from "@/lib/prompts/configs/types";

export type { PromptConfig } from "@/lib/prompts/configs/types";

/** Every config that can be run. Add v2 here when it exists. */
export const CONFIGS: Record<string, PromptConfig> = {
  [configV1.version]: configV1,
};

export const DEFAULT_CONFIG_VERSION = configV1.version;

let active: PromptConfig = configV1;

/** The config the app is using. */
export function getActiveConfig(): PromptConfig {
  return active;
}

/** Switch the config for this process. Used by the Eval Lab for `--config`. */
export function setActiveConfig(version: string): PromptConfig {
  const config = CONFIGS[version];
  if (!config) {
    throw new Error(
      `Unknown prompt config "${version}". Available: ${Object.keys(CONFIGS).join(", ")}.`,
    );
  }
  active = config;
  return config;
}
