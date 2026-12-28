import { expect, test } from "vitest";
import { drawable } from "./drawable";

test.each([
  ["Early train.", "Early train."],
  ["Cafe\u0301 \u201cna\u00efve\u201d \u2013 5 \u20ac", "Caf\u00e9 \u201cna\u00efve\u201d \u2013 5 \u20ac"],
  ["Rain \u{1F327}\ufe0f at last\u00a9\u2122", "Rain at last"],
  ["\u0928\u092e\u0938\u094d\u0924\u0947", null],
  ["Tea \u8336", null],
  ["\u{1F431}\u{1F431}", null],
  ["", null],
])("%s", (text, expected) => expect(drawable(text)).toBe(expected));
