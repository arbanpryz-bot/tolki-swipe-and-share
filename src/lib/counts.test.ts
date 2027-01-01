import { describe, expect, it } from "vitest";
import { compact } from "./data";

describe("TikTok-style counts everywhere", () => {
  it.each([[0, "0"], [999, "999"], [1000, "1K"], [1900, "1.9K"], [10500, "10.5K"], [1000000, "1M"]])("formats %s as %s", (value, formatted) => {
    expect(compact(Number(value))).toBe(formatted);
  });
});
