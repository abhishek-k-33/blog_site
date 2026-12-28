import { expect, test } from "vitest";
import { answerArrived, confirmedAt, pageArrived } from "./confirmed";

test("a new page confirms the account, an old one from memory does not", () => {
  expect(confirmedAt("bob")).toBe(0);
  // The server's clock is far ahead. Only the browser's times come out.
  pageArrived("bob", 900_000, 1000);
  pageArrived("bob", 900_000, 2000);
  pageArrived("bob", 800_000, 3000);
  expect(confirmedAt("bob")).toBe(1000);
  pageArrived("bob", 900_001, 4000);
  expect(confirmedAt("bob")).toBe(4000);
  expect(confirmedAt("cat")).toBe(0);
});

test("an answer counts from when it was asked, and never takes time back", () => {
  pageArrived("ann", 1, 1000);
  answerArrived("ann", 500);
  expect(confirmedAt("ann")).toBe(1000);
  answerArrived("ann", 1500);
  expect(confirmedAt("ann")).toBe(1500);
});
