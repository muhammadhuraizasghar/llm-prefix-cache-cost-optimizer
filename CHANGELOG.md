# Changelog

## Unreleased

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
