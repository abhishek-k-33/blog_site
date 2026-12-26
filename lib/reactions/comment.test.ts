import { expect, test } from "vitest";
import { cleanComment, commentProblem, roomLeft } from "./comment";
import { reportText, wordsProblem } from "./report";
import { refusal } from "./words";

test("a comment keeps its line breaks and loses what the database cannot take", () => {
  expect(cleanComment(" one\r\ntwo\rthree\n\tfour ")).toBe("one\ntwo\nthree\n\tfour");
  expect(cleanComment("a\0b\u0007c\u009bd")).toBe("abcd");
  expect(cleanComment("half \ud83d")).toBe("half \ufffd");
  expect(cleanComment("<b>not html</b> \u{1f63a}")).toBe("<b>not html</b> \u{1f63a}");
});

test("empty and too long comments say what to do", () => {
  for (const empty of ["", "\n", "\u200b", "\u00a0\u2060"]) {
    expect(commentProblem(cleanComment(empty))).toBe("Write something first.");
  }
  // An emoji is one character, as in the database.
  expect(commentProblem("\u{1f63a}".repeat(2000))).toBeNull();
  expect(commentProblem("x".repeat(2001))).toBe("This is 1 character too long. Make it shorter.");
});

test("the counter shows up only near the end", () => {
  expect(roomLeft("x".repeat(1799))).toBeNull();
  expect(roomLeft("x".repeat(1800))).toBe("200 characters left");
  expect(roomLeft("x".repeat(1999))).toBe("1 character left");
  expect(roomLeft("x".repeat(2003))).toBe("This is 3 characters too long. Make it shorter.");
});

test("a report needs words only for something else, and always fits", () => {
  expect(wordsProblem("spam", "")).toBeNull();
  expect(wordsProblem("other", " \n")).toBe("Tell us in a few words what is wrong.");
  expect(wordsProblem("rude", "x".repeat(901))).toBe("Use at most 900 characters.");
  expect(reportText("spam", " ")).toBe("Spam");
  expect(reportText("other", " it bites ")).toBe("Something else: it bites");
  expect(reportText("other", "x".repeat(900)).length).toBeLessThanOrEqual(1000);
});

test("answers of the database have words, and unknown ones go to the log", () => {
  expect(refusal("comment", "PT429")).toContain("Wait ten minutes");
  expect(refusal("report", "PT429")).toContain("tomorrow");
  expect(refusal("reply", "23514")).toContain("cannot reply");
  expect(refusal("save", "42501")).toContain("not here any more");
  expect(refusal("comment", "23514")).toBeNull();
  expect(refusal("save", "XX000")).toBeNull();
  expect(refusal("save", undefined)).toBeNull();
});
