# Security Policy

## Reporting a vulnerability

Please report suspected vulnerabilities through GitHub private vulnerability
reporting on this repository (Security tab, "Report a vulnerability") rather
than a public issue. If that option is unavailable, open an issue that
describes the problem in general terms only, without exploit details or real
prompt-log data, and a private channel can be arranged from there.

## Handling prompt logs

Prompt logs are sensitive input. A JSONL log fed to `analyze` can contain
system prompts, tool schemas, retrieved documents, and user messages copied
from production traffic.

- The tool runs fully offline. It reads the log file you pass it, makes no
  network calls, and prints the report to stdout only.
- Reports are not redacted output. The shared-prefix section prints a short
  preview of the most-shared token sequences, which for a real log means the
  beginning of your system prompt. Treat a saved report as carefully as the
  log it came from, and check previews before pasting a report into an issue,
  a pull request, or a chat.
- Never commit a real prompt log as a fixture or example. Fixtures must be
  synthetic, with invented system prompts and user text, as described in
  `CONTRIBUTING.md`.
- Malformed lines are collected and reported by line number, not echoed back,
  so a bad line does not leak its contents into terminal output or CI logs.
  Keep it that way when changing the ingestion code.

## Scope

The simulation models provider prefix caching; it never sends prompts to a
provider. Cost figures are estimates from the prices you configure, not
billing data, and a wrong estimate is a correctness bug to report as an issue
with a synthetic log that reproduces it.
