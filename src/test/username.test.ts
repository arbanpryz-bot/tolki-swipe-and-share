import { describe, expect, it } from "vitest";

import { normalizeUsername, usernameError, usernameToEmail } from "@/lib/username";

describe("username rules", () => {
  it("signs in with username@tolki.app behind the scenes", () => {
    expect(usernameToEmail(normalizeUsername(" @Urban.Pryz "))).toBe("urban.pryz@tolki.app");
  });
  it("accepts simple usernames", () => {
    expect(usernameError("speed.king")).toBeNull();
    expect(usernameError("ali_256")).toBeNull();
  });
  it("rejects usernames that are too short, too long or have other characters", () => {
    expect(usernameError("ab")).not.toBeNull();
    expect(usernameError("a".repeat(21))).not.toBeNull();
    expect(usernameError("ali baba")).not.toBeNull();
    expect(usernameError("ali@home")).not.toBeNull();
    expect(usernameError(".ali")).not.toBeNull();
  });
});
