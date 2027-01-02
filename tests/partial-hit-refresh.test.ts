import { describe, expect, it } from "vitest";
import { simulate } from "../src/simulate.js";
import type { NormalizedEntry } from "../src/types.js";

const entry = (timestampMs: number, tokens: string[]): NormalizedEntry => ({
  timestampMs,
  route: "support",
  model: "example-large",
  tokens,
  segmentBoundaries: [{ role: "prompt", startToken: 0, endToken: tokens.length }],
});

describe("partial prefix hits refresh the matched entry", () => {
  it("keeps a shared prefix alive past its insertion TTL", () => {
    const full = Array.from({ length: 100 }, (_, i) => `a${i}`);
    const sibling = [...full.slice(0, 60), ...Array.from({ length: 40 }, (_, i) => `b${i}`)];
    const result = simulate([entry(0, full), entry(900, sibling), entry(1500, full)], {
      minPrefixTokens: 10,
      blockSizeTokens: 1,
      ttlMs: 1000,
      maxEntries: 10,
    });
    // Sibling credits 60 at t=900 and refreshes the full entry, so the
    // repeat at t=1500 credits all 100 instead of only the sibling's 60.
    expect(result.cachedTokens).toBe(160);
  });
});
