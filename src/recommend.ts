import { buildTrie } from "./trie.js";
import type { CacheConfig, NormalizedEntry, Recommendation, SimulationResult } from "./types.js";
import { DEFAULT_CONFIG } from "./types.js";

/**
 * Turn simulation output into restructuring advice. The expensive mistake
 * this catches: a large shared block (system prompt, tool schemas, few-shot
 * examples) placed after a per-request variable segment, so no prefix ever
 * matches even though most tokens are identical across requests.
 */
export function recommend(
  entries: NormalizedEntry[],
  result: SimulationResult,
  config: Partial<CacheConfig> = {},
): Recommendation[] {
  const cfg: CacheConfig = { ...DEFAULT_CONFIG, ...config };
  const recs: Recommendation[] = [];

  // Shared segment buried behind a variable head segment.
  const segmentText = new Map<
    string,
    { count: number; tokens: number; firstAtHead: number; buriedBehindVariable: number }
  >();
  // How often each exact head segment occurs: a shared block behind a head
  // that itself repeats is fine (system -> tools), behind a variable head
  // (retrieved context -> instructions) it can never match. Segment identity
  // uses the full token text: truncating the key would treat long retrieved
  // contexts that differ only in their tail as the same repeating head and
  // hide the buried-prefix recommendation.
  const headCounts = new Map<string, number>();
  for (const entry of entries) {
    const head = entry.segmentBoundaries[0];
    if (head) {
      const key = entry.tokens.slice(head.startToken, head.endToken).join(" ");
      headCounts.set(key, (headCounts.get(key) ?? 0) + 1);
    }
  }
  for (const entry of entries) {
    const head = entry.segmentBoundaries[0];
    const headKey = head
      ? entry.tokens.slice(head.startToken, head.endToken).join(" ")
      : "";
    const headRepeats = (headCounts.get(headKey) ?? 0) >= 3;
    entry.segmentBoundaries.forEach((seg, idx) => {
      const text = entry.tokens.slice(seg.startToken, seg.endToken).join(" ");
      const key = `${seg.role}\u0000${text}`;
      const cur =
        segmentText.get(key) ??
        { count: 0, tokens: seg.endToken - seg.startToken, firstAtHead: 0, buriedBehindVariable: 0 };
      cur.count += 1;
      if (idx === 0) cur.firstAtHead += 1;
      else if (!headRepeats) cur.buriedBehindVariable += 1;
      segmentText.set(key, cur);
    });
  }
  for (const [key, info] of segmentText) {
    const role = key.split("\u0000")[0];
    if (
      info.count >= 3 &&
      info.tokens >= cfg.minPrefixTokens &&
      info.firstAtHead === 0 &&
      info.buriedBehindVariable >= 3
    ) {
      recs.push({
        kind: "move-shared-prefix-first",
        message:
          `A shared "${role}" block of ~${info.tokens} tokens appears in ${info.count} requests ` +
          `but never at the start of the prompt. Move it before per-request content so the ` +
          `prefix cache can match it.`,
        estimatedGainTokens: info.tokens * (info.count - 1),
      });
    }
  }

  const trie = buildTrie(entries);
  const top = trie.sharedPrefixes(2, 1)[0];
  if (top && top.depthTokens < cfg.minPrefixTokens && result.cachedTokens === 0) {
    recs.push({
      kind: "prefix-below-minimum",
      message:
        `The longest shared prefix is ${top.depthTokens} tokens, below the ${cfg.minPrefixTokens}-token ` +
        `cache minimum, so nothing is credited. Consolidate shared instructions/tools into one ` +
        `stable block above the minimum, or lower minPrefixTokens if your provider allows it.`,
    });
  }

  if (result.misses.expired > 0 && result.misses.expired >= result.requests * 0.1) {
    recs.push({
      kind: "ttl-too-short",
      message:
        `${result.misses.expired} requests missed because the cached prefix expired ` +
        `(TTL ${Math.round(cfg.ttlMs / 1000)}s). Batch related calls closer together or check ` +
        `whether your provider offers a longer cache TTL.`,
    });
  }
  if (result.misses.evicted > 0) {
    recs.push({
      kind: "cache-too-small",
      message:
        `${result.misses.evicted} cached prefixes were evicted at maxEntries=${cfg.maxEntries}. ` +
        `Fewer distinct prompt templates per route would keep the working set cached.`,
    });
  }

  for (const route of result.routes) {
    if (route.requests >= 5 && route.hitRate < 0.2) {
      recs.push({
        kind: "low-hit-rate-route",
        route: route.route,
        message:
          `Route "${route.route}" hit rate is ${(route.hitRate * 100).toFixed(1)}% over ` +
          `${route.requests} requests. Put static system/tool content first and variable ` +
          `user content last on this route.`,
      });
    }
  }

  if (recs.length === 0 && result.hitRate >= 0.5) {
    recs.push({
      kind: "good-hit-rate",
      message:
        `Hit rate ${(result.hitRate * 100).toFixed(1)}% is already strong. Remaining gains are ` +
        `in the tail routes and in keeping the shared prefix byte-stable across deploys.`,
    });
  }
  return recs;
}
