# llm-prefix-cache-cost-optimizer

Analyze LLM prompt logs for shared prefixes and simulate prefix-cache hit
rates and cost savings before restructuring prompts.

Most LLM apps pay full price for the same system prompt, tool schemas, and
few-shot examples on every call. Provider prefix caching can cut that cost
sharply, but only when the shared block sits at the very start of the prompt
and stays byte-stable. This tool replays your prompt log against a model of
that cache so you can see, per route, what caching would save and which
prompts are structured in a way that can never hit.

## Demo

```bash
npm install
npm run demo
```

```
LLM Prefix-Cache Cost Report
============================
Requests:            600
Input tokens:        286,600
Cached tokens:       127,424 (44.5% hit rate)
Cost without cache:  $0.8598
Cost with cache:     $0.5158
Savings in window:   $0.3440 (40.0%)
Projected monthly:   $99.3374 saved

Per route:
  route                 req    hit%    savings
  support-chat           200   90.2%  $0.3440
  rag-answer             200    0.0%  $0.0000
  classify               200    0.0%  $0.0000

Recommendations:
  - [move-shared-prefix-first] A shared "system" block of ~380 tokens appears
    in 200 requests but never at the start of the prompt...
```

The synthetic demo log has three shapes: a support chat with a stable
system+tools prefix (90.2% hit rate), a RAG route that puts variable
retrieved context before shared instructions (0%, the classic mistake), and
short classification prompts below the cache minimum.

## Analyze your own log

One JSON object per line:

```json
{"timestamp":"2026-12-28T10:00:00Z","route":"support-chat","model":"example-large","segments":[{"role":"system","text":"..."},{"role":"user","text":"..."}]}
```

A flat `"prompt"` string works too. Then:

```bash
npm run build
node dist/cli.js analyze prompts.jsonl
node dist/cli.js analyze prompts.jsonl --min-prefix 1024 --ttl-seconds 3600 \
  --input-price 3 --cached-price 0.3 --json
```

Options mirror provider knobs: minimum credited prefix, credit block size,
cache TTL, LRU capacity, and per-million-token prices for uncached vs
cached input. Add `--strict` to fail on the first malformed log line
instead of skipping it with a warning, which is the safer default while
wiring up a log exporter. See
[docs/tuning-cache-settings.md](docs/tuning-cache-settings.md) for a
one-knob-at-a-time sweep workflow.

## How it works

- **Ingestion** (`src/ingest.ts`): JSONL parsing with per-line error
  collection, segment-aware normalization, approximate tokenization.
  The tokenizer is Unicode-aware, so accented and CJK text stays in word
  tokens instead of splitting per character. Malformed shapes (a numeric
  `prompt`, a string `segments`) are reported per line naming the field.
- **Prefix trie** (`src/trie.ts`): every prompt inserted token by token;
  a node shared by N requests at depth D is exactly what a prefix cache
  can reuse. Reports the deepest shared prefixes.
- **Simulation** (`src/simulate.ts`): chronological replay with
  longest-prefix match, block-aligned credit, minimum prefix, TTL expiry,
  and LRU eviction. An exact repeat of a cached prompt refreshes that
  entry instead of taking another slot, matching how a provider cache
  holds each distinct prefix once, and any credited hit refreshes the
  matched entry's TTL and LRU position. Misses are classified cold /
  expired / evicted / below-minimum so you know which knob matters; a
  miss counts as expired only when the expired entry shared a creditable
  prefix with the request, and a match that credits zero because the
  block size exceeds it counts as below-minimum, not as a hit.
- **Recommendations** (`src/recommend.ts`): shared blocks buried behind
  variable content, prefixes below the cache minimum, TTL and capacity
  pressure, and low-hit-rate routes.
- **Benchmark** (`src/benchmark.ts`): seeded synthetic log, deterministic
  across runs (`npm run benchmark`, 3,000 requests).

## Library use

```ts
import { parseJsonl, analyze } from "llm-prefix-cache-cost-optimizer";

const { entries } = parseJsonl(logText);
const { result, shared, recommendations } = analyze(entries, {
  minPrefixTokens: 1024,
  ttlMs: 3600_000,
});
console.log(result.hitRate, result.projectedMonthlySavingsUsd);
```

## Tests and Docker

```bash
npm test          # Vitest suite: ingest, trie, simulation, recommendations
npm run typecheck
docker build -t prefix-cache-optimizer . && docker run prefix-cache-optimizer demo
```

## Troubleshooting

- **0.0% hit rate on a route that shares a system prompt.** Check the
  recommendation list and the miss line. `cold` misses with a
  `move-shared-prefix-first` recommendation mean the shared block sits
  behind per-request content such as retrieved context; move static
  content to the start of the prompt. `examples/buried-prefix-log.jsonl`
  reproduces this shape.
- **Shared prefixes exist but nothing is credited.** The longest shared
  prefix is probably below `--min-prefix` (256 by default), or credit is
  being rounded down by `--block-size`. Lower both for small example logs;
  on real traffic, consolidate shared instructions into one stable block
  above your provider's minimum.
- **Hit rate collapses when requests are spaced out.** Entries expire
  after `--ttl-seconds` (300 by default). Compare same-route request gaps
  in your log against the TTL before restructuring prompts.
- **Warnings about skipped lines, or `no valid entries in log`.** Each log
  line must be one JSON object with `timestamp`, `route`, `model`, and
  either `prompt` or `segments`. Re-run with `--strict` to stop at the
  first bad line with its line number.
- **A settings error such as `blockSizeTokens must be a positive
  integer`.** Cache settings are validated up front; a zero block size,
  negative TTL, or negative price exits non-zero instead of reporting
  corrupted savings.

## Limitations

Token counts are estimates from a word/punctuation tokenizer, not a
provider BPE tokenizer, so absolute costs are approximate while hit rates
and route comparisons hold up. The cache model (block credit, TTL, LRU by
entry) approximates provider behavior; exact eviction policies are not
public. Treat projected monthly savings as a planning number, then verify
against provider usage reports after restructuring.

## License

PolyForm Noncommercial License 1.0.0. Free for local, personal, research,
educational, and other noncommercial use. Commercial use requires prior
written permission. See [LICENSE](LICENSE).

Required Notice: Copyright (c) 2026 Muhammad Huraiz Asghar
