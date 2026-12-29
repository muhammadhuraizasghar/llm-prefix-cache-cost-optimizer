import { describe, expect, it } from "vitest";
import { parseJsonl, tokenize } from "../src/ingest.js";
import { PrefixTrie } from "../src/trie.js";
import { simulate } from "../src/simulate.js";
import { recommend } from "../src/recommend.js";
import { syntheticLog } from "../src/benchmark.js";
import { analyze } from "../src/index.js";
import type { NormalizedEntry } from "../src/types.js";

const entry = (t: number, text: string, route = "r", model = "m"): NormalizedEntry => ({
  timestampMs: t,
  route,
  model,
  tokens: tokenize(text),
  segmentBoundaries: [{ role: "prompt", startToken: 0, endToken: tokenize(text).length }],
});
const repeat = (w: string, n: number) => Array.from({ length: n }, (_, i) => `${w}${i}`).join(" ");

describe("ingest", () => {
  it("parses JSONL, sorts by time, collects bad lines", () => {
    const text = [
      JSON.stringify({ timestamp: "2026-12-28T00:01:00Z", route: "a", model: "m", prompt: "hello world" }),
      "not json",
      JSON.stringify({ timestamp: "2026-12-28T00:00:00Z", route: "a", model: "m", segments: [{ role: "system", text: "be brief" }, { role: "user", text: "hi" }] }),
      JSON.stringify({ timestamp: "bad", route: "a", model: "m", prompt: "x" }),
    ].join("\n");
    const { entries, errors } = parseJsonl(text);
    expect(entries).toHaveLength(2);
    expect(errors).toHaveLength(2);
    expect(entries[0].segmentBoundaries.map((s) => s.role)).toEqual(["system", "user"]);
  });
});

describe("trie", () => {
  it("finds longest match and shared prefixes", () => {
    const trie = new PrefixTrie();
    trie.insert(["a", "b", "c", "x"]);
    trie.insert(["a", "b", "c", "y"]);
    trie.insert(["a", "b", "z"]);
    expect(trie.longestMatch(["a", "b", "c", "q"])).toBe(3);
    expect(trie.longestMatch(["nope"])).toBe(0);
    const shared = trie.sharedPrefixes(2);
    expect(shared[0].depthTokens).toBe(3);
    expect(shared[0].requestsSharing).toBe(2);
  });
});

describe("simulate", () => {
  const cfg = { minPrefixTokens: 10, blockSizeTokens: 10, ttlMs: 60_000, maxEntries: 100 };

  it("credits block-aligned hits above the minimum", () => {
    const shared = repeat("s", 25);
    const result = simulate(
      [entry(0, `${shared} first`), entry(1000, `${shared} second`)],
      cfg,
    );
    expect(result.cachedTokens).toBe(20); // 25 matched, floored to blocks of 10
    expect(result.savingsUsd).toBeGreaterThan(0);
  });

  it("does not credit below the minimum prefix", () => {
    const result = simulate([entry(0, "a b c d e f"), entry(1000, "a b c d e g")], cfg);
    expect(result.cachedTokens).toBe(0);
    expect(result.misses.belowMinPrefix).toBe(1);
  });

  it("expires entries after TTL", () => {
    const shared = repeat("s", 30);
    const result = simulate(
      [entry(0, `${shared} one`), entry(120_000, `${shared} two`)],
      cfg,
    );
    expect(result.cachedTokens).toBe(0);
    expect(result.misses.expired).toBe(1);
  });

  it("evicts LRU beyond capacity", () => {
    const a = repeat("a", 30);
    const b = repeat("b", 30);
    const result = simulate(
      [entry(0, `${a} x`), entry(1000, `${b} x`), entry(2000, `${a} y`)],
      { ...cfg, maxEntries: 1 },
    );
    expect(result.misses.evicted).toBeGreaterThan(0);
    expect(result.cachedTokens).toBe(0);
  });

  it("rejects cache settings that would corrupt the result", () => {
    const entries = [entry(0, "a b c"), entry(1000, "a b d")];
    // A zero block size used to divide the credited prefix into NaN, which
    // then poisoned cachedTokens and every cost figure in the report.
    expect(() => simulate(entries, { ...cfg, blockSizeTokens: 0 })).toThrow(/blockSizeTokens/);
    expect(() => simulate(entries, { ...cfg, minPrefixTokens: 0 })).toThrow(/minPrefixTokens/);
    expect(() => simulate(entries, { ...cfg, maxEntries: 0 })).toThrow(/maxEntries/);
    expect(() => simulate(entries, { ...cfg, ttlMs: -1 })).toThrow(/ttlMs/);
    expect(() =>
      simulate(entries, { ...cfg, defaultPricing: { inputPerMillion: -3, cachedPerMillion: 0.3 } }),
    ).toThrow(/defaultPricing\.inputPerMillion/);
    expect(() =>
      simulate(entries, { ...cfg, pricing: { m: { inputPerMillion: 3, cachedPerMillion: Number.NaN } } }),
    ).toThrow(/pricing\["m"\]\.cachedPerMillion/);
  });

  it("prices per model and reports per route", () => {
    const shared = repeat("s", 100);
    const result = simulate(
      [entry(0, `${shared} x`, "chat", "big"), entry(1000, `${shared} y`, "chat", "big")],
      { ...cfg, pricing: { big: { inputPerMillion: 10, cachedPerMillion: 1 } } },
    );
    expect(result.routes[0].route).toBe("chat");
    expect(result.costWithoutCacheUsd).toBeCloseTo((202 / 1e6) * 10, 8);
  });
});

describe("recommend + benchmark", () => {
  it("flags a shared block buried behind variable context", () => {
    const { result, recommendations } = analyze(syntheticLog(42, 60));
    expect(result.requests).toBe(180);
    const support = result.routes.find((r) => r.route === "support-chat")!;
    const rag = result.routes.find((r) => r.route === "rag-answer")!;
    expect(support.hitRate).toBeGreaterThan(0.7);
    expect(rag.hitRate).toBeLessThan(0.2);
    expect(recommendations.some((r) => r.kind === "move-shared-prefix-first")).toBe(true);
  });

  it("is deterministic for a fixed seed", () => {
    const a = analyze(syntheticLog(7, 30)).result;
    const b = analyze(syntheticLog(7, 30)).result;
    expect(a.cachedTokens).toBe(b.cachedTokens);
    expect(a.savingsUsd).toBe(b.savingsUsd);
  });

  it("recommend returns good-hit-rate when nothing is wrong", () => {
    const shared = repeat("s", 300);
    const entries = [entry(0, `${shared} a`), entry(1000, `${shared} b`), entry(2000, `${shared} c`)];
    const result = simulate(entries);
    const recs = recommend(entries, result);
    expect(recs[0].kind).toBe("good-hit-rate");
  });
});
