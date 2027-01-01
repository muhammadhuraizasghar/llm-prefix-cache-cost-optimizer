import { describe, expect, it } from "vitest";
import { simulate } from "../src/simulate.js";
import type { NormalizedEntry } from "../src/types.js";

const entry = (tokens: string[], timestampMs: number, route = "r"): NormalizedEntry => ({
  timestampMs,
  route,
  model: "m",
  tokens,
  segmentBoundaries: [{ role: "prompt", startToken: 0, endToken: tokens.length }],
});
const prompt = (label: string, n = 300) =>
  Array.from({ length: n }, (_, i) => `${label}${i}`);

describe("cache entry refresh", () => {
  it("exact repeats refresh one entry instead of evicting distinct prefixes", () => {
    const a = prompt("a");
    const b = prompt("b");
    // Capacity 2 holds both distinct prompts. Repeating A must not push
    // copies of A into the cache and evict B, so the final B still hits.
    const result = simulate(
      [entry(b, 0), entry(a, 1_000), entry(a, 2_000), entry(a, 3_000), entry(b, 4_000)],
      { maxEntries: 2 },
    );
    expect(result.misses.evicted).toBe(0);
    // A hits twice, B hits once; each 300-token prompt credits 256.
    expect(result.cachedTokens).toBe(3 * 256);
  });

  it("a repeat refreshes the TTL window", () => {
    const a = prompt("a");
    const result = simulate(
      [entry(a, 0), entry(a, 4 * 60_000), entry(a, 8 * 60_000)],
      { ttlMs: 5 * 60_000 },
    );
    // Each gap is inside the TTL because the middle request refreshed
    // the entry; without refresh the third request would miss expired.
    expect(result.misses.expired).toBe(0);
    expect(result.cachedTokens).toBe(2 * 256);
  });

  it("counts a zero-credit block alignment as a below-minimum miss", () => {
    const a = prompt("a");
    const result = simulate([entry(a, 0), entry(a, 1_000)], {
      minPrefixTokens: 256,
      blockSizeTokens: 512,
    });
    expect(result.cachedTokens).toBe(0);
    expect(result.misses.belowMinPrefix).toBe(1);
    expect(result.misses.cold).toBe(1);
  });
});
