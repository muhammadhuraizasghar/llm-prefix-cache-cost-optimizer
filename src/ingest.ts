import type { NormalizedEntry, PromptLogEntry } from "./types.js";

/**
 * Approximate tokenizer: words and punctuation as separate tokens.
 * Provider tokenizers differ, so treat counts as estimates unless the log
 * carries inputTokens, in which case tokens are scaled to match.
 */
export function tokenize(text: string): string[] {
  // Unicode letters and numbers stay inside a word token. The previous
  // ASCII-only class split "café" into "caf" + "é" and every CJK
  // character into its own token, inflating estimates for non-English
  // prompts and breaking shared-prefix matching across scripts.
  // Combining marks (\p{M}) belong to the preceding letter: without
  // them, decomposed "cafe\u0301" split into "cafe" plus a stray accent
  // token, so the same word in NFC and NFD form never shared a prefix.
  return text.match(/[\p{L}\p{M}\p{N}_]+|[^\s\p{L}\p{M}\p{N}_]/gu) ?? [];
}

export function normalizeEntry(entry: PromptLogEntry, lineNo = 0): NormalizedEntry {
  const where = lineNo > 0 ? `line ${lineNo}: ` : "";
  if (!entry || typeof entry !== "object") throw new Error(`${where}entry is not an object`);
  if (typeof entry.route !== "string" || !entry.route) throw new Error(`${where}missing "route"`);
  if (typeof entry.model !== "string" || !entry.model) throw new Error(`${where}missing "model"`);
  const timestampMs =
    typeof entry.timestamp === "number" ? entry.timestamp : Date.parse(String(entry.timestamp));
  if (!Number.isFinite(timestampMs)) throw new Error(`${where}invalid "timestamp"`);

  // Validate shapes before use: a string "segments" value used to be
  // iterated character by character and reported as a segment with no
  // text, and a numeric prompt failed the same confusing way. Log
  // exporters drift; the error should name the field that drifted.
  if (entry.segments !== undefined && !Array.isArray(entry.segments)) {
    throw new Error(`${where}"segments" must be an array of {role, text}`);
  }
  if (entry.prompt !== undefined && typeof entry.prompt !== "string") {
    throw new Error(`${where}"prompt" must be a string`);
  }
  const segments =
    entry.segments && entry.segments.length > 0
      ? entry.segments
      : entry.prompt !== undefined
        ? [{ role: "prompt", text: entry.prompt }]
        : null;
  if (!segments) throw new Error(`${where}entry needs "prompt" or "segments"`);

  const tokens: string[] = [];
  const segmentBoundaries: NormalizedEntry["segmentBoundaries"] = [];
  for (const seg of segments) {
    if (!seg || typeof seg !== "object" || typeof seg.text !== "string") {
      throw new Error(`${where}segment "${(seg as { role?: unknown })?.role}" has no text`);
    }
    const start = tokens.length;
    tokens.push(...tokenize(seg.text));
    segmentBoundaries.push({ role: String(seg.role ?? "segment"), startToken: start, endToken: tokens.length });
  }
  if (tokens.length === 0) throw new Error(`${where}prompt is empty`);
  return { timestampMs, route: entry.route, model: entry.model, tokens, segmentBoundaries };
}

export interface IngestResult {
  entries: NormalizedEntry[];
  errors: { line: number; message: string }[];
}

/** Parse JSONL prompt logs. Bad lines are collected, not fatal, unless strict. */
export function parseJsonl(text: string, opts: { strict?: boolean } = {}): IngestResult {
  const entries: NormalizedEntry[] = [];
  const errors: IngestResult["errors"] = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    try {
      entries.push(normalizeEntry(JSON.parse(line) as PromptLogEntry, i + 1));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (opts.strict) throw new Error(message.startsWith(`line ${i + 1}:`) ? message : `line ${i + 1}: ${message}`);
      errors.push({ line: i + 1, message });
    }
  });
  entries.sort((a, b) => a.timestampMs - b.timestampMs);
  return { entries, errors };
}
