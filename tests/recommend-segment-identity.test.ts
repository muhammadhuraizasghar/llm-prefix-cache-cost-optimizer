import { describe, expect, it } from "vitest";
import { normalizeEntry } from "../src/ingest.js";
import { recommend } from "../src/recommend.js";
import { simulate } from "../src/simulate.js";

// Regression: segment identity used to be keyed on the first 200 characters
// of the joined tokens. Long retrieved contexts that share an opening but
// differ in the tail were counted as one repeating head segment, so a shared
// instruction block buried behind them was never flagged.
describe("recommend segment identity", () => {
  it("flags a shared block behind long heads that differ only in the tail", () => {
    const headBase = Array.from({ length: 60 }, (_, i) => `contextword${i}`).join(" ");
    const shared = Array.from({ length: 30 }, (_, i) => `instruction${i}`).join(" ");
    const entries = [0, 1, 2].map((i) =>
      normalizeEntry({
        timestamp: i * 1000,
        route: "rag",
        model: "m",
        segments: [
          { role: "context", text: `${headBase} uniquetail${i}` },
          { role: "system", text: shared },
          { role: "user", text: `q${i}` },
        ],
      }),
    );
    const cfg = { minPrefixTokens: 10, blockSizeTokens: 10, ttlMs: 60_000, maxEntries: 100 };
    const recs = recommend(entries, simulate(entries, cfg), cfg);
    expect(recs.some((r) => r.kind === "move-shared-prefix-first")).toBe(true);
  });

  it("does not flag a shared block behind a genuinely repeating head", () => {
    const head = Array.from({ length: 60 }, (_, i) => `systemword${i}`).join(" ");
    const shared = Array.from({ length: 30 }, (_, i) => `instruction${i}`).join(" ");
    const entries = [0, 1, 2].map((i) =>
      normalizeEntry({
        timestamp: i * 1000,
        route: "chat",
        model: "m",
        segments: [
          { role: "system", text: head },
          { role: "tools", text: shared },
          { role: "user", text: `q${i}` },
        ],
      }),
    );
    const cfg = { minPrefixTokens: 10, blockSizeTokens: 10, ttlMs: 60_000, maxEntries: 100 };
    const recs = recommend(entries, simulate(entries, cfg), cfg);
    expect(recs.some((r) => r.kind === "move-shared-prefix-first")).toBe(false);
  });
});
