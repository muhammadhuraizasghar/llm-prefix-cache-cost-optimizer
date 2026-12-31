# Tuning Cache Settings Against Your Own Log

The defaults model a common provider setup: a 256-token minimum credited
prefix, credit in 64-token blocks, a five-minute TTL, and room for 1024
cached prefixes. Your provider may differ, and the right way to find out
what matters for your traffic is to replay the same log while changing one
knob at a time. Every command below runs against the example logs in this
repository; swap in your own JSONL file when you are ready.

## Start strict, start small

```bash
npm run build
node dist/cli.js analyze examples/sample-log.jsonl --min-prefix 8 --block-size 4 --strict
```

`--strict` fails on the first malformed line and names it, instead of
skipping bad lines with a warning. Use it while wiring up a log exporter so
silent data loss does not skew the hit rate; drop it for one-off analysis of
a log you already trust. The small `--min-prefix` and `--block-size` values
above suit the tiny example: it reports 4 requests, 124 input tokens, and
72 cached tokens (58.1% hit rate). With the production defaults the same
log credits nothing, because no shared prefix reaches 256 tokens. That gap
between example scale and production scale is the first thing to check on a
real log too.

## Read the miss line before touching knobs

Each report classifies misses as `cold`, `expired`, `evicted`, or
`below-min-prefix`. The class tells you which knob can help:

| Miss class | Meaning | Knob or fix |
|---|---|---|
| `cold` | No shared prefix at all | Restructure prompts; settings cannot create sharing |
| `below-min-prefix` | Shared prefix exists but is too short to credit | Consolidate shared instructions into one stable block, or lower `--min-prefix` if your provider allows it |
| `expired` | Prefix was cached but the TTL ran out | Batch related calls closer together, or model a longer `--ttl-seconds` |
| `evicted` | Prefix was pushed out by capacity | Reduce distinct prompt templates per route, or raise `--max-entries` in the model |

For example, the buried-prefix log shares a 45-token system block that never
sits at the start of the prompt:

```bash
node dist/cli.js analyze examples/buried-prefix-log.jsonl --min-prefix 8 --block-size 4 --strict
```

It reports 0.0% hit rate with `cold=4` and a `move-shared-prefix-first`
recommendation. No TTL or capacity change fixes that route; moving the
shared block before the retrieved context does.

## Sweep one knob at a time

TTL is the easiest sensitivity check. The sample log spaces requests one
minute apart, so a zero TTL expires every entry before the next request:

```bash
node dist/cli.js analyze examples/sample-log.jsonl --min-prefix 8 --block-size 4 --ttl-seconds 0 --strict
```

Cached tokens drop from 72 to 0. On a real log, compare the default
300-second TTL against your provider's documented TTL and against the
actual spacing of same-route requests. If most same-route gaps exceed the
TTL, restructuring prompts will not pay off until call timing or batching
changes.

Repeat the same pattern for `--min-prefix` (does a lower provider minimum
unlock a route?), `--block-size` (how much credit is lost to block
rounding on short prefixes?), and `--max-entries` (does the working set of
templates fit?). Change one value per run and keep `--strict` on, so each
difference in the report has exactly one cause.

## Prices and JSON output

`--input-price` and `--cached-price` are USD per million tokens and only
rescale the money figures; hit rate and miss classes do not move. Set them
from your provider's price sheet before quoting savings to anyone. Add
`--json` when a script consumes the report: the JSON form carries the full
result, shared prefixes, and recommendations, including per-route savings
that the text report rounds to four decimals.

Invalid settings are rejected with field-named errors rather than silently
producing nonsense: `--block-size 0`, a negative TTL, or a negative price
all exit non-zero. If a sweep script sees a non-zero exit, treat that run
as missing data, not as zero savings.
