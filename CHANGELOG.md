# Changelog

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
