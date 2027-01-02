#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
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
    "  --strict                fail on malformed log lines instead of skipping them",
    "",
    "Log format: one JSON object per line with timestamp, route, model, and",
    "either prompt (string) or segments ([{role, text}, ...]).",
  ].join("\n");
}

export function parseArgs(argv: string[]): {
  command: string;
  file?: string;
  config: Partial<CacheConfig>;
  json: boolean;
  strict: boolean;
} {
  const [command, ...rest] = argv;
  const config: Partial<CacheConfig> = {};
  let file: string | undefined;
  let json = false;
  let strict = false;
  let inputPrice: number | undefined;
  let cachedPrice: number | undefined;
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    const next = () => {
      const raw = rest[++i];
      // Number("") is 0, so an empty value from a shell variable that
      // expanded to nothing silently set --ttl-seconds to 0 instead of
      // failing. Treat missing and blank values as the error they are.
      if (raw === undefined || raw.trim() === "") {
        throw new Error(`${arg} needs a number`);
      }
      const v = Number(raw);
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
      case "--strict": strict = true; break;
      default:
        if (arg.startsWith("--")) throw new Error(`unknown option ${arg}`);
        if (file) throw new Error(`unexpected argument ${arg} (log file already set to ${file})`);
        file = arg;
    }
  }
  // Only analyze takes a log file. A positional after demo/benchmark
  // used to be stored and silently ignored, so "demo prompts.jsonl"
  // looked like it analyzed the file while running synthetic data.
  if (file && command !== "analyze") {
    throw new Error(
      `unexpected argument ${file} (${command ?? "help"} takes no log file; use analyze)`,
    );
  }
  if (inputPrice !== undefined || cachedPrice !== undefined) {
    config.defaultPricing = {
      inputPerMillion: inputPrice ?? 3.0,
      cachedPerMillion: cachedPrice ?? 0.3,
    };
  }
  return { command: command ?? "help", file, config, json, strict };
}

function main(): void {
  const { command, file, config, json, strict } = parseArgs(process.argv.slice(2));
  if (command === "help" || command === "--help") {
    console.log(usage());
    return;
  }
  let entries;
  if (command === "demo" || command === "benchmark") {
    entries = syntheticLog(42, command === "benchmark" ? 1000 : 200);
  } else if (command === "analyze") {
    if (!file) throw new Error("analyze needs a log file\n\n" + usage());
    const parsed = parseJsonl(readFileSync(file, "utf8"), { strict });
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

// Run only when invoked as the CLI entry point, so tests can import
// parseArgs without executing a command.
const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
try {
  if (invokedDirectly) main();
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
