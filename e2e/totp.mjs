// The codes that an authenticator app shows (RFC 6238), for the tests and for trying the
// admin tab on this computer. Run it for a code of the sample admin:  node e2e/totp.mjs
import { createHmac } from "node:crypto";

/** Invented, and only in the throwaway database of `pnpm test:e2e --keep`. */
export const SAMPLE_SECRET = "MINIBLOGSSAMPLEONLYNOTASECRET234";

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP = 30;

export function totp(secret, now = Date.now()) {
  const bits = [...secret.replace(/\s/g, "")]
    .map((letter) => LETTERS.indexOf(letter).toString(2).padStart(5, "0"))
    .join("");
  const key = Buffer.from(bits.match(/.{8}/g).map((byte) => parseInt(byte, 2)));
  const time = Buffer.alloc(8);
  time.writeBigUInt64BE(BigInt(Math.floor(now / 1000 / STEP)));
  const hash = createHmac("sha1", key).update(time).digest();
  const number = hash.readUInt32BE(hash[19] & 15) & 0x7fffffff;
  return String(number % 1_000_000).padStart(6, "0");
}

if (process.argv[1]?.endsWith("totp.mjs")) console.log(totp(SAMPLE_SECRET));
