import { describe, expect, it } from "vitest";
import { normalizeEntry, parseJsonl, tokenize } from "../src/ingest.js";
import type { PromptLogEntry } from "../src/types.js";

const base = { timestamp: 0, route: "r", model: "m" };

describe("ingest shape validation", () => {
  it("rejects a non-string prompt naming the field", () => {
    expect(() =>
      normalizeEntry({ ...base, prompt: 42 } as unknown as PromptLogEntry),
    ).toThrow('"prompt" must be a string');
  });

  it("rejects a string segments value naming the field", () => {
    expect(() =>
      normalizeEntry({ ...base, segments: "hello" } as unknown as PromptLogEntry),
    ).toThrow('"segments" must be an array');
  });

  it("rejects a null segment instead of crashing on it", () => {
    expect(() =>
      normalizeEntry({ ...base, segments: [null] } as unknown as PromptLogEntry),
    ).toThrow("has no text");
  });

  it("collects shape errors per line in parseJsonl", () => {
    const text = [
      JSON.stringify({ ...base, prompt: "hello world" }),
      JSON.stringify({ ...base, prompt: 42 }),
      JSON.stringify({ ...base, segments: "hello" }),
    ].join("\n");
    const { entries, errors } = parseJsonl(text);
    expect(entries).toHaveLength(1);
    expect(errors.map((e) => e.line)).toEqual([2, 3]);
    expect(errors[0].message).toContain('"prompt" must be a string');
    expect(errors[1].message).toContain('"segments" must be an array');
  });
});

describe("tokenize", () => {
  it("keeps accented words as single tokens", () => {
    expect(tokenize("café naïve résumé")).toEqual(["café", "naïve", "résumé"]);
  });

  it("keeps CJK runs together instead of one token per character", () => {
    expect(tokenize("東京 test")).toEqual(["東京", "test"]);
  });

  it("still separates punctuation and keeps identifiers intact", () => {
    expect(tokenize("user_id=42, ok?")).toEqual(["user_id", "=", "42", ",", "ok", "?"]);
  });
});
