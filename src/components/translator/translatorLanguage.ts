// Translator: small helpers about the language a translation goes INTO.

import type { TranslatorLanguage } from "@/types/translator";

/** "Arabic" / "English", for the page's own wording. */
export function languageName(language: TranslatorLanguage): string {
  return language === "en" ? "English" : "Arabic";
}
