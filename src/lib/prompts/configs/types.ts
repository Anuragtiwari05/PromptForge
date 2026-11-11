import type { Target } from "@/lib/forge/schemas";

/**
 * Everything the model is told, in one versioned object. The app uses the
 * active config; the Eval Lab can run any registered one.
 */
export interface PromptConfig {
  version: string;
  /** Reads the idea and asks the missing questions. */
  clarifier: string;
  /** Builds the PET (Persona, Environment, Task) object. */
  pet: string;
  /** Writes the final prompt for a tool. */
  formatter: string;
  /** What each tool's prompt must look like. */
  targetFormats: Record<Target, string>;
  /** Scores a finished prompt. */
  judge: string;
}
