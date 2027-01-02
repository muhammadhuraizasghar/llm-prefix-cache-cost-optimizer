import { describe, expect, it } from "vitest";
import { tokenize } from "../src/ingest.js";

describe("tokenize combining marks", () => {
  it("keeps a decomposed accent inside its word", () => {
    expect(tokenize("cafe\u0301 test")).toEqual(["cafe\u0301", "test"]);
  });

  it("still splits punctuation from words", () => {
    expect(tokenize("hello, world")).toEqual(["hello", ",", "world"]);
  });
});
