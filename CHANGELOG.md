# Changelog

## Unreleased

- Fix partial prefix hits not refreshing the matched entry: a hot shared
  system prompt expired on its insertion schedule even when every
  request hit it with a different tail. Credited hits now refresh TTL
  and LRU position.
- Fix expired-miss classification blaming TTL for cold prompts when an
  unrelated entry happened to expire in the same step; a miss counts as
  expired only when the expired entry shared a creditable prefix.
- Keep Unicode combining marks inside their word in the approximate
  tokenizer, so decomposed accents no longer split into stray tokens.
- Reject empty numeric CLI option values; `--ttl-seconds ""` was read
  as zero instead of failing.
- Fix buried-prefix detection treating long segments that differ only in
  their tail as identical, which hid the `move-shared-prefix-first`
  recommendation for RAG-style prompts.
- Add `--strict` to the `analyze` command: malformed log lines fail with
  their line number instead of being skipped with a warning. A second
  positional argument is now rejected instead of silently replacing the
  log file.
- Add text-report test coverage, including empty simulations.
- Add `docs/tuning-cache-settings.md`, a one-knob-at-a-time sweep guide,
  and a README troubleshooting section.
- Fix exact-repeat prompts filling the simulated cache with duplicate
  entries and evicting distinct prefixes; a repeat now refreshes the
  existing entry's TTL and LRU position.
- Count a match that credits zero tokens (block size larger than the
  match) as a below-minimum miss instead of a silent hit.
- Reject non-string `prompt` and non-array `segments` values with errors
  naming the field, instead of iterating a string segment by character.
- Make the approximate tokenizer Unicode-aware so accented and CJK
  prompts are not split into per-character tokens.
- Reject a log-file argument after `demo` or `benchmark`; it was stored
  and silently ignored while synthetic data ran.

## 0.1.0 - 2026-12-28

- JSONL prompt-log ingestion with segment-aware normalization and per-line
  error collection.
- Prefix trie with longest-match lookup and shared-prefix reporting.
- Prefix-cache simulation: block-aligned credit, minimum prefix, TTL
  expiry, LRU eviction, miss classification, per-route cost and savings,
  projected monthly savings.
- Restructuring recommendations, including shared blocks buried behind
  variable content.
- Seeded synthetic benchmark log and CLI (`analyze`, `demo`, `benchmark`)
  with text and JSON reports.
- Vitest suite, CI workflow, Dockerfile, project PDF in docs/.
