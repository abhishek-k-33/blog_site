import { expect, test } from "vitest";
import { editedDate, shortDate } from "./dates";

const now = new Date("2026-12-26T00:00:00Z");

test.each([
  ["2026-12-12T10:00:00.123456+00:00", "12 Dec"],
  ["2025-01-01T00:00:00Z", "1 Jan 2025"],
  ["2026-06-30T23:30:00-05:00", "1 Jul"],
  ["nonsense", ""],
])("%s is %s", (value, text) => expect(shortDate(value, now)).toBe(text));

test("a draft says when it was edited", () => {
  expect(editedDate("2026-12-26T00:00:00Z", now)).toBe("Edited today");
  expect(editedDate("2026-12-09T00:00:00Z", now)).toBe("Edited 9 Dec");
  expect(editedDate("2025-12-26T00:00:00Z", now)).toBe("Edited 26 Dec 2025");
});
