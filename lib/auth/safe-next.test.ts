import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it.each(["/", "/write", "/me?tab=drafts", "/post/1#comments", "/search?q=a%20b", "/tag/caf%C3%A9"])(
    "keeps %s",
    (path) => expect(safeNext(path)).toBe(path),
  );

  it.each([
    undefined,
    null,
    ["/write"],
    "",
    "write",
    "https://evil.example",
    "javascript:alert(1)",
    "//evil.example",
    "///evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "/\t/evil.example",
    "/\n/evil.example",
    "/.//evil.example",
    "/..//evil.example",
    "/a/..//evil.example",
    "/%2Fevil.example",
    "/%2f%2fevil.example",
    "/%5Cevil.example",
    "/%255Cevil.example",
    "/%252F%252Fevil.example",
    "/%09/evil.example",
    "/%0d%0aLocation:%20https://evil.example",
    "/%",
    ` //evil.example`,
    `/${"a".repeat(600)}`,
  ])("refuses %j", (value) => expect(safeNext(value)).toBe("/"));

  it("does not lead back to the sign-in pages", () => {
    for (const path of ["/login", "/signup?next=/x", "/auth/callback?code=1", "/new-password"]) {
      expect(safeNext(path)).toBe("/");
    }
    expect(safeNext("/login-tips")).toBe("/login-tips");
  });
});
