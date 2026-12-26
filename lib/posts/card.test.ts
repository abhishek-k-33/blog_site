import { expect, test } from "vitest";
import { bigWords, isBigLine, isOneLine, kindOf, readingMinutes, shorten } from "./card";

test.each([
  [0, "tiny"],
  [24, "tiny"],
  [25, "note"],
  [140, "note"],
  [141, "page"],
  [9_000_000, "page"],
])("%i characters is a %s", (length, kind) => {
  expect(kindOf(length)).toBe(kind);
  expect(isOneLine(length)).toBe(kind !== "page");
});

test("one-line posts step down after 60 characters", () => {
  expect([isBigLine(60), isBigLine(61)]).toEqual([true, false]);
});

test.each([
  ["Early train.", "t7"],
  ["Congratulations", "t5"],
  ["Hello, Bengaluru!", "t6"],
  ["Fixed the squeaky door. Now the house is too quiet.", "t5"],
])("size of %s", (text, size) => expect(bigWords(text)).toEqual({ text, size }));

test("reading time is at least a minute, and works without spaces between words", () => {
  expect(readingMinutes(0, 0)).toBe(1);
  expect(readingMinutes(800, 4400)).toBe(4);
  expect(readingMinutes(1, 6000)).toBe(4);
});

test("shorten cuts at a word and never inside an emoji", () => {
  expect(shorten("  short  ", 20)).toBe("short");
  expect(shorten("one two three four", 10)).toBe("one two\u2026");
  expect(shorten("\u{1F431}".repeat(5), 3)).toBe("\u{1F431}\u{1F431}\u2026");
});
