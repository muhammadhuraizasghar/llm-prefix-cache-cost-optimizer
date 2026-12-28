export interface PromptSegment {
  role: string;
  text: string;
}

export interface PromptLogEntry {
  /** ISO timestamp or epoch milliseconds. */
  timestamp: string | number;
  route: string;
  model: string;
  /** Either a flat prompt or ordered segments (system, tools, history, user...). */
  prompt?: string;
  segments?: PromptSegment[];
  /** Optional provider-reported input tokens; used to scale token estimates. */
  inputTokens?: number;
}

export interface NormalizedEntry {
  timestampMs: number;
  route: string;
  model: string;
  tokens: string[];
  segmentBoundaries: { role: string; startToken: number; endToken: number }[];
}

export interface ModelPricing {
  /** USD per 1M uncached input tokens. */
  inputPerMillion: number;
  /** USD per 1M cached input tokens. */
  cachedPerMillion: number;
}

export interface CacheConfig {
  /** Minimum matched prefix length (tokens) before a hit is credited. */
  minPrefixTokens: number;
  /** Hits are credited in whole blocks of this many tokens. */
  blockSizeTokens: number;
  /** Entries expire this many milliseconds after last use. */
  ttlMs: number;
  /** Maximum number of cached prompt prefixes kept (LRU eviction). */
  maxEntries: number;
  pricing: Record<string, ModelPricing>;
  defaultPricing: ModelPricing;
}

export const DEFAULT_CONFIG: CacheConfig = {
  minPrefixTokens: 256,
  blockSizeTokens: 64,
  ttlMs: 5 * 60 * 1000,
  maxEntries: 1024,
  pricing: {},
  defaultPricing: { inputPerMillion: 3.0, cachedPerMillion: 0.3 },
};

export interface RouteStats {
  route: string;
  model: string;
  requests: number;
  inputTokens: number;
  cachedTokens: number;
  hitRate: number;
  costWithoutCacheUsd: number;
  costWithCacheUsd: number;
  savingsUsd: number;
}

export interface SimulationResult {
  requests: number;
  inputTokens: number;
  cachedTokens: number;
  hitRate: number;
  costWithoutCacheUsd: number;
  costWithCacheUsd: number;
  savingsUsd: number;
  savingsPercent: number;
  /** Projected monthly savings if the log window repeats. */
  projectedMonthlySavingsUsd: number;
  logWindowMs: number;
  misses: { cold: number; expired: number; evicted: number; belowMinPrefix: number };
  routes: RouteStats[];
}

export interface SharedPrefix {
  depthTokens: number;
  requestsSharing: number;
  preview: string;
}

export interface Recommendation {
  kind:
    | "move-shared-prefix-first"
    | "prefix-below-minimum"
    | "ttl-too-short"
    | "cache-too-small"
    | "low-hit-rate-route"
    | "good-hit-rate";
  route?: string;
  message: string;
  estimatedGainTokens?: number;
}
