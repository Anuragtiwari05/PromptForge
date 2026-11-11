/** The languages offered for voice input, as Web Speech language tags. */
export const VOICE_LANGUAGES = [
  { code: "en-IN", label: "English" },
  { code: "hi-IN", label: "Hindi" },
  { code: "ta-IN", label: "Tamil" },
  { code: "te-IN", label: "Telugu" },
  { code: "mr-IN", label: "Marathi" },
  { code: "bn-IN", label: "Bengali" },
  { code: "gu-IN", label: "Gujarati" },
  { code: "kn-IN", label: "Kannada" },
  { code: "ml-IN", label: "Malayalam" },
  { code: "ur-IN", label: "Urdu" },
] as const;

export type VoiceLanguage = (typeof VOICE_LANGUAGES)[number]["code"];

export const DEFAULT_VOICE_LANGUAGE: VoiceLanguage = "en-IN";
export const VOICE_LANGUAGE_KEY = "pf-voice-lang";

function isVoiceLanguage(
  value: string | null | undefined,
): value is VoiceLanguage {
  return VOICE_LANGUAGES.some((language) => language.code === value);
}

/**
 * The language to start with: the last one picked, else the browser's language
 * if we offer it, else English.
 */
export function pickVoiceLanguage(
  stored: string | null | undefined,
  browserLanguages: readonly string[],
): VoiceLanguage {
  if (isVoiceLanguage(stored)) return stored;
  for (const tag of browserLanguages) {
    if (isVoiceLanguage(tag)) return tag;
    const primary = tag.split("-")[0]?.toLowerCase();
    const match = VOICE_LANGUAGES.find(
      (language) => language.code.split("-")[0] === primary,
    );
    if (match) return match.code;
  }
  return DEFAULT_VOICE_LANGUAGE;
}

export function loadVoiceLanguage(): VoiceLanguage {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(VOICE_LANGUAGE_KEY);
  } catch {
    // Storage is blocked. Fall back to the browser's language.
  }
  const browser =
    typeof navigator === "undefined"
      ? []
      : navigator.languages?.length
        ? navigator.languages
        : [navigator.language];
  return pickVoiceLanguage(stored, browser);
}

export function saveVoiceLanguage(code: VoiceLanguage): void {
  try {
    localStorage.setItem(VOICE_LANGUAGE_KEY, code);
  } catch {
    // Nothing to do: the choice just won't be remembered.
  }
}

export { isVoiceLanguage };
