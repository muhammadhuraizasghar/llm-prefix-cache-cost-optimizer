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

const config = { minPrefixTokens: 10, blockSizeTokens: 1, ttlMs: 1000, maxEntries: 10 };
const prompt = (label: string) => Array.from({ length: 50 }, (_, i) => `${label}${i}`);

describe("expired miss classification", () => {
  it("counts a cold prompt as cold even when an unrelated entry expired", () => {
    const result = simulate([entry(0, prompt("x")), entry(5000, prompt("y"))], config);
    expect(result.misses).toEqual({ cold: 2, expired: 0, evicted: 0, belowMinPrefix: 0 });
  });

  it("counts a repeat after TTL as expired", () => {
    const result = simulate([entry(0, prompt("x")), entry(5000, prompt("x"))], config);
    expect(result.misses.expired).toBe(1);
    expect(result.misses.cold).toBe(1);
  });
});
