import { describe, expect, test } from "vitest";
import { cleanGif, isPicturePath, pictureType, typeOfFile } from "./picture";

const bytes = (text: string) => Uint8Array.from(text, (sign) => sign.charCodeAt(0));
const POST = "b0000000-0000-4000-8000-000000000001";
const FILE = "c0000000-0000-4000-8000-000000000001";

test("the type comes from the first bytes", () => {
  expect(pictureType(bytes("RIFF\x10\x00\x00\x00WEBPVP8 "))).toBe("webp");
  expect(pictureType(bytes("\xff\xd8\xff\xe0"))).toBe("jpg");
  expect(pictureType(bytes("\x89PNG\r\n\x1a\nIHDR"))).toBe("png");
  expect(pictureType(bytes("GIF89a"))).toBe("gif");
  for (const other of [
    "",
    "RIFF",
    "RIFF\x10\x00\x00\x00WAVE",
    "<svg xmlns='http://www.w3.org/2000/svg'/>",
    "<!doctype html>",
    " GIF89a",
    "GIF88a",
    "%PDF-1.7",
  ]) {
    expect(pictureType(bytes(other)), other).toBeNull();
  }
});

test("only names that we made ourselves", () => {
  expect(typeOfFile(`${FILE}.webp`)).toBe("image/webp");
  expect(isPicturePath(`/pictures/${POST}/${FILE}.jpg`)).toBe(true);
  for (const name of [
    `${FILE}.svg`,
    `${FILE}.html`,
    `${FILE}.webp.html`,
    `${FILE}.webp\n`,
    `../${FILE}.webp`,
    `${FILE.toUpperCase()}.webp`,
    `${FILE}`,
    "constructor",
    "",
  ]) {
    expect(typeOfFile(name), name).toBeNull();
    expect(isPicturePath(`/pictures/${POST}/${name}`), name).toBe(false);
  }
  expect(isPicturePath(`//evil.example/pictures/${POST}/${FILE}.jpg`)).toBe(false);
  expect(isPicturePath(`/pictures/${POST}/${FILE}.jpg?x`)).toBe(false);
});

describe("GIF", () => {
  const head = "GIF89a\x01\x00\x01\x00\x80\x00\x00" + "\x00\x00\x00\xff\xff\xff";
  const timing = "\x21\xf9\x04\x00\x0a\x00\x00\x00";
  const frame = "\x2c\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02\x44\x01\x00";
  const repeat = "\x21\xff\x0bNETSCAPE2.0\x03\x01\x00\x00\x00";
  const comment = "\x21\xfe\x0cMy home: 1,2\x00";
  const xmp = "\x21\xff\x0bXMP DataXMP\x05place\x00";

  test("keeps the movement and drops comments and program data", () => {
    const clean = cleanGif(
      bytes(head + repeat + comment + timing + frame + xmp + timing + frame + "\x3bmore"),
    );
    expect(clean).toEqual({
      bytes: bytes(head + repeat + timing + frame + timing + frame + "\x3b"),
      frames: 2,
    });
  });

  test("refuses what is not a complete GIF", () => {
    for (const broken of [
      head,
      head + frame,
      head + "\x3b",
      head + frame.slice(0, 8),
      head + "<svg>",
      "GIF89a",
    ]) {
      expect(cleanGif(bytes(broken))).toBeNull();
    }
  });
});
