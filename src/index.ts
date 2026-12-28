export * from "./types.js";
export { tokenize, normalizeEntry, parseJsonl } from "./ingest.js";
export { PrefixTrie, buildTrie } from "./trie.js";
export { simulate } from "./simulate.js";
export { recommend } from "./recommend.js";
export { syntheticLog, mulberry32 } from "./benchmark.js";
export { formatReport } from "./report.js";

import { buildTrie } from "./trie.js";
import { simulate } from "./simulate.js";
import { recommend } from "./recommend.js";
import type { CacheConfig, NormalizedEntry } from "./types.js";

/** One-call analysis: simulation + shared prefixes + recommendations. */
export function analyze(entries: NormalizedEntry[], config: Partial<CacheConfig> = {}) {
  const result = simulate(entries, config);
  const shared = buildTrie(entries).sharedPrefixes(
    Math.max(2, Math.ceil(entries.length * 0.02)),
    5,
  );
  const recommendations = recommend(entries, result, config);
  return { result, shared, recommendations };
}
