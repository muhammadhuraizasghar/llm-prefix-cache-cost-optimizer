import { PrefixTrie } from "./trie.js";
import type { CacheConfig, NormalizedEntry, RouteStats, SimulationResult } from "./types.js";
import { DEFAULT_CONFIG } from "./types.js";

interface CachedPrefix {
  tokens: string[];
  lastUsedMs: number;
  route: string;
}

/**
 * Replay a prompt log against a model of a provider prefix cache:
 * longest-prefix match, credited in whole blocks, only above a minimum
 * prefix length, with TTL expiry and LRU eviction by cached entry.
 * This mirrors how Anthropic/OpenAI-style prompt caching behaves closely
 * enough to decide whether restructuring prompts is worth it.
 */
/**
 * Reject cache settings that would silently corrupt the result instead of
 * modelling anything real: a zero block size divides the credited prefix
 * into NaN, a zero capacity evicts every entry it just inserted, and
 * negative prices report savings for spending more. The CLI passes user
 * numbers straight through, so validation belongs here, where library
 * callers get it too.
 */
function validateConfig(cfg: CacheConfig): void {
  const positiveInt = (name: string, value: number) => {
    if (!Number.isInteger(value) || value < 1) {
      throw new Error(`${name} must be a positive integer, got ${value}`);
    }
  };
  positiveInt("minPrefixTokens", cfg.minPrefixTokens);
  positiveInt("blockSizeTokens", cfg.blockSizeTokens);
  positiveInt("maxEntries", cfg.maxEntries);
  if (!Number.isFinite(cfg.ttlMs) || cfg.ttlMs < 0) {
    throw new Error(`ttlMs must be a finite number >= 0, got ${cfg.ttlMs}`);
  }
  const pricing = (name: string, p: CacheConfig["defaultPricing"]) => {
    for (const [field, value] of Object.entries(p)) {
      if (!Number.isFinite(value) || value < 0) {
        throw new Error(`${name}.${field} must be a finite number >= 0, got ${value}`);
      }
    }
  };
  pricing("defaultPricing", cfg.defaultPricing);
  for (const [model, p] of Object.entries(cfg.pricing)) pricing(`pricing["${model}"]`, p);
}

export function simulate(entries: NormalizedEntry[], config: Partial<CacheConfig> = {}): SimulationResult {
  const cfg: CacheConfig = { ...DEFAULT_CONFIG, ...config };
  validateConfig(cfg);
  const sorted = [...entries].sort((a, b) => a.timestampMs - b.timestampMs);

  // Live cache: trie for matching plus entry list for TTL/LRU bookkeeping.
  // Expired/evicted entries are removed lazily by rebuilding the trie from
  // surviving entries when removals happen (logs are analysis-sized).
  let cache: CachedPrefix[] = [];
  let trie = new PrefixTrie();
  const rebuild = () => {
    trie = new PrefixTrie();
    for (const c of cache) trie.insert(c.tokens);
  };

  const misses = { cold: 0, expired: 0, evicted: 0, belowMinPrefix: 0 };
  const routeMap = new Map<string, RouteStats>();
  let inputTokens = 0;
  let cachedTokens = 0;
  let costWithout = 0;
  let costWith = 0;

  for (const entry of sorted) {
    // Expire stale entries.
    const expired = cache.filter((c) => entry.timestampMs - c.lastUsedMs > cfg.ttlMs);
    cache = cache.filter((c) => entry.timestampMs - c.lastUsedMs <= cfg.ttlMs);
    if (expired.length > 0) rebuild();
    // An expiry only explains this request's miss if the expired entry
    // actually shared a creditable prefix with it. Counting any expiry
    // in the same step blamed TTL for cold prompts on unrelated routes
    // and inflated the ttl-too-short recommendation.
    const expiredSharedPrefix = expired.some((c) => {
      let common = 0;
      while (
        common < cfg.minPrefixTokens &&
        common < c.tokens.length &&
        c.tokens[common] === entry.tokens[common]
      ) {
        common += 1;
      }
      return common >= cfg.minPrefixTokens;
    });

    const match = trie.longestMatch(entry.tokens);
    let credited = 0;
    if (match >= cfg.minPrefixTokens) {
      credited = Math.floor(match / cfg.blockSizeTokens) * cfg.blockSizeTokens;
      credited = Math.min(credited, entry.tokens.length);
    }
    // A match above the minimum can still credit zero when the block
    // size is larger than the match itself (min 256, block 512, match
    // 300). That is a miss the report must count, not a silent hit.
    if (credited > 0) {
      // A credited hit is a use of the matched prefix, so it refreshes
      // that entry's TTL and LRU position like a provider cache would.
      // Only exact repeats refreshed before, so a hot shared system
      // prompt expired on schedule despite being hit by every request
      // whose tail differed.
      for (const c of cache) {
        let common = 0;
        while (
          common < credited &&
          common < c.tokens.length &&
          c.tokens[common] === entry.tokens[common]
        ) {
          common += 1;
        }
        if (common >= credited) c.lastUsedMs = entry.timestampMs;
      }
    } else if (match > 0) {
      misses.belowMinPrefix += 1;
    } else if (expiredSharedPrefix) {
      misses.expired += 1;
    } else {
      misses.cold += 1;
    }

    const pricing = cfg.pricing[entry.model] ?? cfg.defaultPricing;
    const total = entry.tokens.length;
    const without = (total / 1e6) * pricing.inputPerMillion;
    const withCache =
      ((total - credited) / 1e6) * pricing.inputPerMillion +
      (credited / 1e6) * pricing.cachedPerMillion;
    inputTokens += total;
    cachedTokens += credited;
    costWithout += without;
    costWith += withCache;

    const key = `${entry.route}\u0000${entry.model}`;
    const stats =
      routeMap.get(key) ??
      ({
        route: entry.route,
        model: entry.model,
        requests: 0,
        inputTokens: 0,
        cachedTokens: 0,
        hitRate: 0,
        costWithoutCacheUsd: 0,
        costWithCacheUsd: 0,
        savingsUsd: 0,
      } satisfies RouteStats);
    stats.requests += 1;
    stats.inputTokens += total;
    stats.cachedTokens += credited;
    stats.costWithoutCacheUsd += without;
    stats.costWithCacheUsd += withCache;
    stats.savingsUsd = stats.costWithoutCacheUsd - stats.costWithCacheUsd;
    stats.hitRate = stats.inputTokens ? stats.cachedTokens / stats.inputTokens : 0;
    routeMap.set(key, stats);

    // Insert this prompt's prefix, evicting LRU beyond capacity. An exact
    // repeat of a cached prompt refreshes that entry's TTL/LRU position
    // instead of adding a duplicate: duplicates used to fill the cache
    // with copies of one hot prompt and evict other distinct prefixes,
    // even though a provider cache holds each distinct prefix once.
    const existing = cache.find(
      (c) =>
        c.tokens.length === entry.tokens.length &&
        c.tokens.every((token, i) => token === entry.tokens[i]),
    );
    if (existing) {
      existing.lastUsedMs = entry.timestampMs;
    } else {
      cache.push({ tokens: entry.tokens, lastUsedMs: entry.timestampMs, route: entry.route });
      trie.insert(entry.tokens);
    }
    if (cache.length > cfg.maxEntries) {
      cache.sort((a, b) => a.lastUsedMs - b.lastUsedMs);
      const evictCount = cache.length - cfg.maxEntries;
      cache = cache.slice(evictCount);
      misses.evicted += evictCount;
      rebuild();
    }
  }

  const logWindowMs =
    sorted.length > 1 ? sorted[sorted.length - 1].timestampMs - sorted[0].timestampMs : 0;
  const savings = costWithout - costWith;
  const projectedMonthly =
    logWindowMs > 0 ? savings * ((30 * 24 * 3600 * 1000) / logWindowMs) : savings;

  return {
    requests: sorted.length,
    inputTokens,
    cachedTokens,
    hitRate: inputTokens ? cachedTokens / inputTokens : 0,
    costWithoutCacheUsd: costWithout,
    costWithCacheUsd: costWith,
    savingsUsd: savings,
    savingsPercent: costWithout ? (savings / costWithout) * 100 : 0,
    projectedMonthlySavingsUsd: projectedMonthly,
    logWindowMs,
    misses,
    routes: [...routeMap.values()].sort((a, b) => b.savingsUsd - a.savingsUsd),
  };
}
