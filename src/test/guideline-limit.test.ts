// getGuidelineMaxMb: the guideline size limit comes from the backend
// (GET /lookups/upload-limits), so changing the env value changes the screens.
// It is asked once and shared, and a failed call must not stop the uploads.

import { describe, it, expect, vi, beforeEach } from "vitest";

const uploadLimits = vi.fn();

vi.mock("@/lib/api", () => ({
  lookups: { uploadLimits: () => uploadLimits() },
  auth: {},
}));

// A fresh module per test: the limit is cached at module level.
async function loadHelpers() {
  vi.resetModules();
  return import("@/lib/guidelines");
}

const fileOf = (bytes: number) => ({ size: bytes }) as File;

beforeEach(() => {
  uploadLimits.mockReset();
});

describe("getGuidelineMaxMb", () => {
  it("returns the number the backend reports", async () => {
    uploadLimits.mockResolvedValue({ guideline_max_mb: 80 });
    const { getGuidelineMaxMb } = await loadHelpers();
    expect(await getGuidelineMaxMb()).toBe(80);
  });

  it("asks the backend once for all three cards", async () => {
    uploadLimits.mockResolvedValue({ guideline_max_mb: 50 });
    const { getGuidelineMaxMb } = await loadHelpers();
    await Promise.all([getGuidelineMaxMb(), getGuidelineMaxMb(), getGuidelineMaxMb()]);
    expect(uploadLimits).toHaveBeenCalledOnce();
  });

  it("gives null when the call fails, and tries again next time", async () => {
    uploadLimits.mockRejectedValueOnce(new Error("offline"));
    uploadLimits.mockResolvedValueOnce({ guideline_max_mb: 50 });
    const { getGuidelineMaxMb } = await loadHelpers();
    expect(await getGuidelineMaxMb()).toBeNull();
    expect(await getGuidelineMaxMb()).toBe(50);
  });

  it("gives null for a nonsense answer", async () => {
    uploadLimits.mockResolvedValue({ guideline_max_mb: 0 });
    const { getGuidelineMaxMb } = await loadHelpers();
    expect(await getGuidelineMaxMb()).toBeNull();
  });
});

describe("guidelineTooLargeMessage", () => {
  it("allows a file at the limit and refuses one byte over", async () => {
    const { guidelineTooLargeMessage } = await loadHelpers();
    expect(guidelineTooLargeMessage(fileOf(50 * 1024 * 1024), 50)).toBeNull();
    expect(guidelineTooLargeMessage(fileOf(62.3 * 1024 * 1024), 50)).toBe(
      "That file is 62.3 MB — the limit is 50 MB.",
    );
  });

  it("checks nothing when the limit is unknown — the backend still does", async () => {
    const { guidelineTooLargeMessage } = await loadHelpers();
    expect(guidelineTooLargeMessage(fileOf(500 * 1024 * 1024), null)).toBeNull();
  });
});
