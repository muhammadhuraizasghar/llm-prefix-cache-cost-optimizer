import { describe, expect, it } from "vitest";
import { formatReport } from "../src/report.js";
import { simulate } from "../src/simulate.js";
import { tokenize } from "../src/ingest.js";
import type { NormalizedEntry, SimulationResult } from "../src/types.js";

// formatReport had no coverage: the text report is what most users read, so
// pin its sections, miss classification line, and empty-section behaviour.
const baseResult: SimulationResult = {
  requests: 3,
  inputTokens: 1000,
  cachedTokens: 400,
  hitRate: 0.4,
  costWithoutCacheUsd: 0.003,
  costWithCacheUsd: 0.00192,
  savingsUsd: 0.00108,
  savingsPercent: 36,
  projectedMonthlySavingsUsd: 12.5,
  logWindowMs: 60_000,
  misses: { cold: 1, expired: 1, evicted: 0, belowMinPrefix: 1 },
  routes: [
    {
      route: "support-chat",
      model: "example-large",
      requests: 3,
      inputTokens: 1000,
      cachedTokens: 400,
      hitRate: 0.4,
      costWithoutCacheUsd: 0.003,
      costWithCacheUsd: 0.00192,
      savingsUsd: 0.00108,
    },
  ],
};

describe("formatReport", () => {
  it("prints totals, miss classes, routes, shared prefixes, and recommendations", () => {
    const text = formatReport(
      baseResult,
      [{ depthTokens: 380, requestsSharing: 200, preview: "you are a support agent" }],
      [{ kind: "ttl-too-short", message: "Batch related calls closer together." }],
    );
    expect(text).toContain("Requests:            3");
    expect(text).toContain("Cached tokens:       400 (40.0% hit rate)");
    expect(text).toContain("Misses: cold=1 expired=1 evicted=0 below-min-prefix=1");
    expect(text).toContain("support-chat");
    expect(text).toContain('380 tokens shared by 200 requests: "you are a support agent..."');
    expect(text).toContain("- [ttl-too-short] Batch related calls closer together.");
  });

  it("omits shared-prefix and recommendation sections when empty", () => {
    const text = formatReport(baseResult, [], []);
    expect(text).not.toContain("Longest shared prefixes:");
    expect(text).not.toContain("Recommendations:");
    expect(text).toContain("Per route:");
  });

  it("renders a zero-request simulation without NaN percentages", () => {
    const entry: NormalizedEntry = {
      timestampMs: 0,
      route: "r",
      model: "m",
      tokens: tokenize("hello world"),
      segmentBoundaries: [{ role: "prompt", startToken: 0, endToken: 2 }],
    };
    const single = simulate([entry]);
    expect(single.projectedMonthlySavingsUsd).toBe(single.savingsUsd);
    const text = formatReport(simulate([]), [], []);
    expect(text).toContain("0.0% hit rate");
    expect(text).not.toContain("NaN");
  });
});
