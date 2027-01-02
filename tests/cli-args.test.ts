import { describe, expect, it } from "vitest";
import { parseArgs } from "../src/cli.js";
import { parseJsonl } from "../src/ingest.js";

describe("cli parseArgs", () => {
  it("defaults to non-strict ingestion", () => {
    const parsed = parseArgs(["analyze", "prompts.jsonl"]);
    expect(parsed.command).toBe("analyze");
    expect(parsed.file).toBe("prompts.jsonl");
    expect(parsed.strict).toBe(false);
    expect(parsed.json).toBe(false);
  });

  it("accepts --strict alongside cache options", () => {
    const parsed = parseArgs([
      "analyze",
      "prompts.jsonl",
      "--strict",
      "--min-prefix",
      "1024",
      "--ttl-seconds",
      "3600",
      "--json",
    ]);
    expect(parsed.strict).toBe(true);
    expect(parsed.json).toBe(true);
    expect(parsed.config.minPrefixTokens).toBe(1024);
    expect(parsed.config.ttlMs).toBe(3_600_000);
  });

  it("rejects a second positional argument instead of silently replacing the log file", () => {
    expect(() => parseArgs(["analyze", "a.jsonl", "b.jsonl"])).toThrow(/unexpected argument b\.jsonl/);
  });

  it("strict ingestion names the malformed line", () => {
    const log = [
      JSON.stringify({ timestamp: 0, route: "r", model: "m", prompt: "hello" }),
      "not json",
    ].join("\n");
    expect(() => parseJsonl(log, { strict: true })).toThrow(/^line 2: /);
    expect(parseJsonl(log).errors).toHaveLength(1);
  });

  it("rejects a log file after demo or benchmark instead of ignoring it", () => {
    expect(() => parseArgs(["demo", "prompts.jsonl"])).toThrow(
      /unexpected argument prompts\.jsonl \(demo takes no log file/,
    );
    expect(() => parseArgs(["benchmark", "prompts.jsonl"])).toThrow(
      /benchmark takes no log file/,
    );
    expect(parseArgs(["demo"]).file).toBeUndefined();
    expect(parseArgs(["benchmark", "--json"]).json).toBe(true);
  });

  it("rejects unknown options and non-numeric option values", () => {
    expect(() => parseArgs(["analyze", "a.jsonl", "--bogus"])).toThrow(/unknown option --bogus/);
    expect(() => parseArgs(["analyze", "a.jsonl", "--min-prefix", "lots"])).toThrow(
      /--min-prefix needs a number/,
    );
  });
});

describe("cli numeric option values", () => {
  it("rejects an empty value instead of reading it as zero", () => {
    expect(() => parseArgs(["analyze", "a.jsonl", "--ttl-seconds", ""])).toThrow(
      /--ttl-seconds needs a number/,
    );
    expect(() => parseArgs(["analyze", "a.jsonl", "--min-prefix", "  "])).toThrow(
      /--min-prefix needs a number/,
    );
  });
});
