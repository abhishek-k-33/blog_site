import { expect, it } from "vitest";
import { cleanText, textProblem } from "./words";

it("knows what is wrong with a text", () => {
  expect(textProblem("Advert", 500, true)).toBe(null);
  expect(textProblem(" \u200b\n", 500, true)).toBe("Write something here first.");
  expect(textProblem("", 500, false)).toBe(null);
  // Counted like the database does: an emoji is one.
  expect(textProblem("🍲".repeat(5), 5, true)).toBe(null);
  expect(textProblem("abcdef", 5, true)).toBe("Use at most 5 characters.");
});

it("cleans a text but keeps its lines", () => {
  expect(cleanText(" a\r\nb\u0000c \ud83c ")).toBe("a\nb c \ufffd");
});
