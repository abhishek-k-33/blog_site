import { describe, expect, test } from "vitest";
import {
  cursorParam,
  cursorText,
  exactly,
  idParam,
  pageParam,
  queryParam,
  tagParam,
  tagPath,
  usernameParam,
} from "./params";

const ID = "0b7e0f0e-1111-4222-8333-444455556666";

test("ids", () => {
  expect(idParam(ID.toUpperCase())).toBe(ID);
  for (const bad of ["", "1", `${ID}x`, `${ID},id.neq.1`, "../x", ID.replaceAll("-", "")]) {
    expect(idParam(bad)).toBeNull();
  }
});

test("usernames", () => {
  expect(usernameParam("Paper_Moth9")).toBe("Paper_Moth9");
  for (const bad of ["ab", "a b c", "a%25b", "x".repeat(31), "name*", "n\u00e4me"]) {
    expect(usernameParam(bad)).toBeNull();
  }
});

test("tags survive the way through an address", () => {
  for (const name of [
    "site news",
    "C#",
    "a/b",
    "100%",
    "\u0939\u093f\u0928\u094d\u0926\u0940",
    "a+b&c=d?",
    "x*",
  ]) {
    expect(tagParam(tagPath(name).slice("/tags/".length))).toBe(name);
  }
  for (const bad of ["%", "%20", "x".repeat(41), "a%00b", "a%0Ab"]) expect(tagParam(bad)).toBeNull();
});

test("search words", () => {
  expect(queryParam("  rain\u0000\n cat ")).toBe("rain  cat");
  expect(queryParam(["one", "two"])).toBe("one");
  expect(queryParam(undefined)).toBe("");
  expect(queryParam("x".repeat(500))).toHaveLength(200);
});

test("page numbers", () => {
  expect(pageParam("3")).toBe(3);
  for (const bad of [undefined, "", "0", "-1", "1.5", "51", "1e9", "x"]) expect(pageParam(bad)).toBe(1);
});

describe("cursor", () => {
  test("keeps the microseconds", () => {
    const text = cursorText({ publishedAt: "2026-12-12T10:00:00.123456+00:00", id: ID });
    expect(text).toBe(`2026-12-12T10:00:00.123456Z_${ID}`);
    expect(cursorParam(text)).toEqual({ publishedAt: "2026-12-12T10:00:00.123456Z", id: ID });
  });

  test.each([
    undefined,
    "",
    "x",
    `2026-12-12_${ID}`,
    `2026-02-30T00:00:00Z_${ID}`,
    `0001-01-01T00:00:00Z_${ID}`,
    `2026-12-12T10:00:00Z_${ID}_x`,
    `2026-12-12T10:00:00Z),or(id.neq.1_${ID}`,
    "2026-12-12T10:00:00Z_1",
  ])("refuses %s", (value) => expect(cursorParam(value)).toBeNull());
});

test("exact patterns hold no working signs", () => {
  expect(exactly("Walks9")).toBe("^Walks9$");
  expect(exactly("a.*%_")).toBe("^a\\u002e\\u002a\\u0025\\u005f$");
  expect(exactly("\u{1F431}")).toBe("^\\U0001f431$");
});
