// The plain helpers behind the design / brand / tone guideline cards.
//
// The onboarding submit fields are the part worth pinning: they decide what
// reaches the companies row, and every way they can be wrong is silent —
// an empty voice saved as "checked", the word lists dropped, or "" stored
// where null was meant.

import { describe, it, expect } from "vitest";
import { confirmedColors, onboardingGuidelineFields, summaryOverCap, voiceFromTone } from "@/lib/guidelines";
import { EMPTY_GUIDELINES } from "@/types/brand";

const tone = {
  name: "tone.pdf",
  text: "Tone file text.",
  chars: 15,
  summary: "  Write plainly.  ",
  voice: { summary: "Write plainly.", banned_words: ["synergy"], preferred_words: ["customers"] },
};

describe("onboardingGuidelineFields", () => {
  it("sends null for every guideline that was not uploaded, and no voice", () => {
    const fields = onboardingGuidelineFields(EMPTY_GUIDELINES);
    expect(fields).toEqual({
      design_guideline: null,
      brand_guideline: null,
      brand_summary: null,
      brand_identity: null,
    });
    // Sending brand_voice would save an empty voice as checked by the user.
    expect(fields).not.toHaveProperty("brand_voice");
  });

  it("sends each file's text to its own column", () => {
    const fields = onboardingGuidelineFields({
      design: { name: "d.pdf", text: "Design text.", chars: 12, colors: null },
      brand: { name: "b.pdf", text: "Brand text.", chars: 11, summary: " We build. " },
      tone,
    });
    expect(fields.design_guideline).toBe("Design text.");
    expect(fields.brand_guideline).toBe("Brand text.");
    expect(fields.brand_summary).toBe("We build.");
    // brand_identity holds the TONE file (its name predates the split).
    expect(fields.brand_identity).toBe("Tone file text.");
  });

  it("sends the edited paragraph with the hidden word lists", () => {
    const fields = onboardingGuidelineFields({ ...EMPTY_GUIDELINES, tone });
    expect(fields.brand_voice).toEqual({
      summary: "Write plainly.",
      banned_words: ["synergy"],
      preferred_words: ["customers"],
    });
  });

  it("sends null, not an empty string, for a cleared Who you are paragraph", () => {
    const fields = onboardingGuidelineFields({
      ...EMPTY_GUIDELINES,
      brand: { name: "b.pdf", text: "Brand text.", chars: 11, summary: "   " },
    });
    expect(fields.brand_summary).toBeNull();
  });
});

describe("voiceFromTone", () => {
  it("gives empty word lists when the file had none", () => {
    expect(voiceFromTone({ name: "t.pdf", text: "x", chars: 1, summary: "Write." })).toEqual({
      summary: "Write.", banned_words: [], preferred_words: [],
    });
  });
});

describe("summaryOverCap", () => {
  it("is false at the cap and true one past it", () => {
    const at = { name: "", text: "", chars: 0, summary: "x".repeat(2000) };
    expect(summaryOverCap(at)).toBe(false);
    expect(summaryOverCap({ ...at, summary: "x".repeat(2001) })).toBe(true);
    expect(summaryOverCap(null)).toBe(false);
  });
});

describe("confirmedColors", () => {
  it("normalizes, marks custom, and drops an invalid optional role", () => {
    expect(
      confirmedColors({ primary: "#1F3A68", secondary: "c8a24a", accent: "blue", light: "#FFF", palette_key: "" }),
    ).toEqual({ primary: "#1f3a68", secondary: "#c8a24a", light: "#ffffff", palette_key: "custom" });
  });

  it("refuses colours without a valid primary or secondary", () => {
    expect(confirmedColors({ primary: "", secondary: "#C8A24A", palette_key: "custom" })).toBeNull();
    expect(confirmedColors({ primary: "#1F3A68", secondary: "gold", palette_key: "custom" })).toBeNull();
  });
});
