import { expect, it } from "vitest";
import { justUsedGoogle, PROOF_MINUTES } from "./proof";

const NOW = 1_800_000_000_000;
const signedIn = (method: string, secondsAgo: number) => [{ method, timestamp: NOW / 1000 - secondsAgo }];

it("takes only a new Google sign-in as proof", () => {
  expect(justUsedGoogle(signedIn("oauth", 5), NOW)).toBe(true);
  expect(justUsedGoogle(signedIn("oauth", PROOF_MINUTES * 60 - 1), NOW)).toBe(true);
  expect(justUsedGoogle(signedIn("oauth", PROOF_MINUTES * 60), NOW)).toBe(false);
  expect(justUsedGoogle(signedIn("password", 5), NOW)).toBe(false);
  expect(justUsedGoogle([], NOW)).toBe(false);
});

it("allows for clocks that differ a little, but not for times far ahead", () => {
  expect(justUsedGoogle(signedIn("oauth", -30), NOW)).toBe(true);
  expect(justUsedGoogle(signedIn("oauth", -3600), NOW)).toBe(false);
});
