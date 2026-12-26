import { expect, test } from "vitest";
import { isSafeLink, linkFrom, ownPicture } from "./links";

test.each([
  ["example.com", "https://example.com/"],
  [" https://example.com/a b ", "https://example.com/ab"],
  ["http://example.com", "http://example.com/"],
  ["example.com:8080/x", "https://example.com:8080/x"],
  ["me@example.com", "mailto:me@example.com"],
  ["mailto:me@example.com", "mailto:me@example.com"],
  ["/posts/1", "/posts/1"],
  ["soup", null],
  ["", null],
  ["//evil.example", null],
  ["/\\evil.example", null],
  ["javascript:alert(1)", null],
  ["java\nscript:alert(1)", null],
  ["data:text/html,x", null],
  ["ftp://example.com", null],
])("%j becomes %j", (typed, link) => expect(linkFrom(typed)).toBe(link));

test("dangerous links do not get into the editor", () => {
  for (const good of ["https://a.example", "mailto:a@b.example", "/x"]) expect(isSafeLink(good)).toBe(true);
  for (const bad of ["javascript:x", " javascript:x", "//a.example", "/\\a", "data:x", "", null]) {
    expect(isSafeLink(bad)).toBe(false);
  }
});

test("only our own pictures count as our own", () => {
  const path = "/pictures/b0000000-0000-4000-8000-000000000001/c0000000-0000-4000-8000-000000000001.webp";
  const here = "https://blog.example";
  expect(ownPicture(path, here)).toBe(path);
  expect(ownPicture(here + path, here)).toBe(path);
  expect(ownPicture(`https://evil.example${path}`, here)).toBeNull();
  expect(ownPicture("/auth/callback?code=1", here)).toBeNull();
  expect(ownPicture("blob:https://blog.example/1", here)).toBeNull();
});
