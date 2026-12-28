import { normalizeEntry } from "./ingest.js";
import type { NormalizedEntry, PromptLogEntry } from "./types.js";

/** Deterministic PRNG so benchmark numbers are reproducible. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const words = (label: string, n: number) =>
  Array.from({ length: n }, (_, i) => `${label}${i % 37}`).join(" ");

/**
 * Synthetic log with three realistic shapes:
 * - support-chat: big stable system+tools prefix, small user turn (good caching)
 * - rag-answer: variable retrieved context first, shared instructions after (bad)
 * - classify: short prompts below the cache minimum (no caching)
 */
export function syntheticLog(seed = 42, requestsPerRoute = 200): NormalizedEntry[] {
  const rand = mulberry32(seed);
  const entries: PromptLogEntry[] = [];
  const start = Date.parse("2026-12-28T00:00:00Z");
  const system = words("policy", 420);
  const tools = words("tool", 260);
  const ragInstructions = words("grounding", 380);

  for (let i = 0; i < requestsPerRoute; i++) {
    const t = start + i * 45_000 + Math.floor(rand() * 20_000);
    entries.push({
      timestamp: t,
      route: "support-chat",
      model: "example-large",
      segments: [
        { role: "system", text: system },
        { role: "tools", text: tools },
        { role: "user", text: `question ${Math.floor(rand() * 5000)} ${words("detail", 24)}` },
      ],
    });
    entries.push({
      timestamp: t + 15_000,
      route: "rag-answer",
      model: "example-large",
      segments: [
        { role: "context", text: `doc ${Math.floor(rand() * 9000)} ${words("chunk", 300)}` },
        { role: "system", text: ragInstructions },
        { role: "user", text: `ask ${Math.floor(rand() * 5000)}` },
      ],
    });
    entries.push({
      timestamp: t + 30_000,
      route: "classify",
      model: "example-small",
      prompt: `classify ticket ${Math.floor(rand() * 5000)} ${words("label", 40)}`,
    });
  }
  return entries.map((e) => normalizeEntry(e)).sort((a, b) => a.timestampMs - b.timestampMs);
}
