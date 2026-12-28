import type { Recommendation, SharedPrefix, SimulationResult } from "./types.js";

const usd = (n: number) => `$${n.toFixed(4)}`;
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

export function formatReport(
  result: SimulationResult,
  shared: SharedPrefix[],
  recs: Recommendation[],
): string {
  const lines: string[] = [];
  lines.push("LLM Prefix-Cache Cost Report");
  lines.push("============================");
  lines.push(`Requests:            ${result.requests}`);
  lines.push(`Input tokens:        ${result.inputTokens.toLocaleString()}`);
  lines.push(`Cached tokens:       ${result.cachedTokens.toLocaleString()} (${pct(result.hitRate)} hit rate)`);
  lines.push(`Cost without cache:  ${usd(result.costWithoutCacheUsd)}`);
  lines.push(`Cost with cache:     ${usd(result.costWithCacheUsd)}`);
  lines.push(
    `Savings in window:   ${usd(result.savingsUsd)} (${result.savingsPercent.toFixed(1)}%)`,
  );
  lines.push(`Projected monthly:   ${usd(result.projectedMonthlySavingsUsd)} saved`);
  lines.push(
    `Misses: cold=${result.misses.cold} expired=${result.misses.expired} ` +
      `evicted=${result.misses.evicted} below-min-prefix=${result.misses.belowMinPrefix}`,
  );
  lines.push("");
  lines.push("Per route:");
  lines.push("  route                 req    hit%    savings");
  for (const r of result.routes) {
    lines.push(
      `  ${r.route.padEnd(20)} ${String(r.requests).padStart(5)}  ${pct(r.hitRate).padStart(6)}  ${usd(r.savingsUsd)}`,
    );
  }
  if (shared.length) {
    lines.push("");
    lines.push("Longest shared prefixes:");
    for (const s of shared) {
      lines.push(`  ${s.depthTokens} tokens shared by ${s.requestsSharing} requests: "${s.preview}..."`);
    }
  }
  if (recs.length) {
    lines.push("");
    lines.push("Recommendations:");
    for (const r of recs) lines.push(`  - [${r.kind}] ${r.message}`);
  }
  return lines.join("\n");
}
