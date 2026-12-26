import { afterEach, expect, test, vi } from "vitest";
import { postPicture, sitePicture } from "./preview-picture";

afterEach(() => vi.unstubAllGlobals());

const post = { title: "Small win", author: "papermoth", publishedAt: "2026-12-12T00:00:00Z" };
const EVERY_SIGN = String.fromCodePoint(...Array.from({ length: 0x2fff - 0x20 }, (_, i) => i + 0x20));

/** next/og would get missing letters and emoji from other servers, and so tell them what people write. */
test.each([
  ["every sign we draw", { ...post, title: EVERY_SIGN.replace(/[\p{L}\p{N}]/gu, "") }],
  ["emoji", { ...post, title: "Rain \u{1F327}\ufe0f \u00a9 \u2122 \u2764\ufe0f 1\ufe0f\u20e3" }],
  ["other alphabets", { ...post, title: "\u0928\u092e\u0938\u094d\u0924\u0947 \u8336" }],
  [
    "latin letters",
    { ...post, title: "\u00c0\u00df\u00e7\u00ef\u00f1\u00f8\u0153 \u20ac5 \u201cok\u201d\u2026" },
  ],
])("draws %s without asking any other server", async (_, words) => {
  const fetched: string[] = [];
  vi.stubGlobal("fetch", async (url: unknown) => {
    fetched.push(String(url));
    throw new Error("no network");
  });
  const oneLine = { ...words, preview: words.title, textLength: 60 };
  for (const each of [oneLine, { ...oneLine, textLength: 5000 }]) {
    const picture = Buffer.from(await (await postPicture(each)).arrayBuffer());
    expect(picture.subarray(1, 4).toString()).toBe("PNG");
    expect([picture.readUInt32BE(16), picture.readUInt32BE(20)]).toEqual([1200, 630]);
  }
  expect(fetched.filter((url) => /^https?:/.test(url))).toEqual([]);
});

test("the picture of the site", async () => {
  expect((await (await sitePicture()).arrayBuffer()).byteLength).toBeGreaterThan(20_000);
});
