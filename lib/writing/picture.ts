/** What a picture may be, decided from its bytes and never from its name or what the sender says. */

export const PICTURE_TYPES = {
  webp: "image/webp",
  jpg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
} as const;
export type PictureType = keyof typeof PICTURE_TYPES;

/** The same limit as the bucket in Supabase. */
export const MAX_PICTURE = 4_000_000;
export const MAX_PER_POST = 50;

const starts = (bytes: Uint8Array, at: number, text: string) =>
  bytes.length >= at + text.length && [...text].every((sign, i) => bytes[at + i] === sign.charCodeAt(0));

export function pictureType(bytes: Uint8Array): PictureType | null {
  if (starts(bytes, 0, "RIFF") && starts(bytes, 8, "WEBP")) return "webp";
  if (starts(bytes, 0, "\xff\xd8\xff")) return "jpg";
  if (starts(bytes, 0, "\x89PNG\r\n\x1a\n")) return "png";
  if (starts(bytes, 0, "GIF87a") || starts(bytes, 0, "GIF89a")) return "gif";
  return null;
}

const UUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const FILE = new RegExp(`^${UUID}\\.(webp|jpg|png|gif)$`);
const PATH = new RegExp(`^/pictures/${UUID}/${UUID}\\.(?:webp|jpg|png|gif)$`);

export const picturePath = (postId: string, file: string) => `/pictures/${postId}/${file}`;
/** An address that our own upload gave out. */
export const isPicturePath = (path: string) => PATH.test(path);
export const isPostFolder = (text: string) => new RegExp(`^${UUID}$`).test(text);
/** The type by the end of a file name that we made ourselves. Null for every other name. */
export const typeOfFile = (file: string) => PICTURE_TYPES[FILE.exec(file)?.[1] as PictureType] ?? null;

/**
 * A moving GIF cannot be drawn again without losing its movement, so it is copied block by
 * block. Comments and program data, where a place or a name could be, are left out. Null
 * when it is not a complete GIF.
 */
export function cleanGif(bytes: Uint8Array): { bytes: Uint8Array; frames: number } | null {
  if (pictureType(bytes) !== "gif" || bytes.length < 13) return null;
  const parts: Uint8Array[] = [];
  let at = 0;
  const keep = (end: number) => parts.push(bytes.subarray(at, end));
  const colours = (flags: number) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);
  /** The place after a row of blocks, each with its length in front and an empty one at the end. */
  const afterBlocks = (from: number) => {
    while (from < bytes.length && bytes[from] !== 0) from += bytes[from] + 1;
    return from + 1;
  };

  let end = 13 + colours(bytes[10]);
  keep(end);
  at = end;
  let frames = 0;
  while (at < bytes.length) {
    const kind = bytes[at];
    if (kind === 0x3b) {
      parts.push(Uint8Array.of(0x3b));
      const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
      let to = 0;
      for (const part of parts) {
        result.set(part, to);
        to += part.length;
      }
      return frames > 0 ? { bytes: result, frames } : null;
    }
    if (kind === 0x2c) {
      frames++;
      end = afterBlocks(at + 10 + colours(bytes[at + 9]) + 1);
      if (end > bytes.length) return null;
      keep(end);
    } else if (kind === 0x21) {
      const label = bytes[at + 1];
      end = afterBlocks(at + 2);
      if (end > bytes.length) return null;
      // Timing, and how often it repeats. Nothing else is needed.
      const repeats =
        label === 0xff && (starts(bytes, at + 3, "NETSCAPE2.0") || starts(bytes, at + 3, "ANIMEXTS1.0"));
      if (label === 0xf9 || repeats) keep(end);
    } else return null;
    at = end;
  }
  return null;
}
