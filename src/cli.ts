#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { parseJsonl } from "./ingest.js";
import { analyze } from "./index.js";
import { syntheticLog } from "./benchmark.js";
import { formatReport } from "./report.js";
import type { CacheConfig } from "./types.js";

function usage(): string {
  return [
    "Usage:",
    "  prefix-cache-optimizer analyze <log.jsonl> [options]",
    "  prefix-cache-optimizer demo",
    "  prefix-cache-optimizer benchmark",
    "",
    "Options:",
    "  --min-prefix <tokens>   minimum credited prefix (default 256)",
    "  --block-size <tokens>   credit block size (default 64)",
    "  --ttl-seconds <n>       cache TTL (default 300)",
    "  --max-entries <n>       LRU capacity (default 1024)",
    "  --input-price <usd>     USD per 1M uncached input tokens (default 3)",
    "  --cached-price <usd>    USD per 1M cached input tokens (default 0.3)",
    "  --json                  print JSON instead of text",
    "",
    "Log format: one JSON object per line with timestamp, route, model, and",
    "either prompt (string) or segments ([{role, text}, ...]).",
  ].join("\n");
}

function parseArgs(argv: string[]): { command: string; file?: string; config: Partial<CacheConfig>; json: boolean } {
  const [command, ...rest] = argv;
  const config: Partial<CacheConfig> = {};
  let file: string | undefined;
  let json = false;
  let inputPrice: number | undefined;
  let cachedPrice: number | undefined;
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    const next = () => {
      const v = Number(rest[++i]);
      if (!Number.isFinite(v)) throw new Error(`${arg} needs a number`);
      return v;
    };
    switch (arg) {
      case "--min-prefix": config.minPrefixTokens = next(); break;
      case "--block-size": config.blockSizeTokens = next(); break;
      case "--ttl-seconds": config.ttlMs = next() * 1000; break;
      case "--max-entries": config.maxEntries = next(); break;
      case "--input-price": inputPrice = next(); break;
      case "--cached-price": cachedPrice = next(); break;
      case "--json": json = true; break;
      default:
        if (arg.startsWith("--")) throw new Error(`unknown option ${arg}`);
        file = arg;
    }
  }
  if (inputPrice !== undefined || cachedPrice !== undefined) {
    config.defaultPricing = {
      inputPerMillion: inputPrice ?? 3.0,
      cachedPerMillion: cachedPrice ?? 0.3,
    };
  }
  return { command: command ?? "help", file, config, json };
}

function main(): void {
  const { command, file, config, json } = parseArgs(process.argv.slice(2));
  if (command === "help" || command === "--help") {
    console.log(usage());
    return;
  }
  let entries;
  if (command === "demo" || command === "benchmark") {
    entries = syntheticLog(42, command === "benchmark" ? 1000 : 200);
  } else if (command === "analyze") {
    if (!file) throw new Error("analyze needs a log file\n\n" + usage());
    const parsed = parseJsonl(readFileSync(file, "utf8"));
    for (const e of parsed.errors) console.error(`warning: skipped line ${e.line}: ${e.message}`);
    if (parsed.entries.length === 0) throw new Error("no valid entries in log");
    entries = parsed.entries;
  } else {
    throw new Error(`unknown command "${command}"\n\n` + usage());
  }
  const { result, shared, recommendations } = analyze(entries, config);
  if (json) {
    console.log(JSON.stringify({ result, shared, recommendations }, null, 2));
  } else {
    console.log(formatReport(result, shared, recommendations));
  }
}

try {
  main();
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
