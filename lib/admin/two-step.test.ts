import { describe, expect, it, vi } from "vitest";
import type { Client } from "../supabase/client";
import { cleanCode, tryCode } from "./two-step";

/** A login server that gives these answers, one after the other. */
function server(...codes: (string | null)[]) {
  const challengeAndVerify = vi.fn(async (asked: { factorId: string; code: string }) => {
    void asked;
    const code = codes.shift();
    return { error: code ? { code, status: 422 } : null };
  });
  return { client: { auth: { mfa: { challengeAndVerify } } } as unknown as Client, challengeAndVerify };
}

describe("checking a code", () => {
  it("tries every phone until one fits", async () => {
    const { client, challengeAndVerify } = server("mfa_verification_failed", null);
    expect(await tryCode(client, ["a", "b", "c"], "123456")).toBe("right");
    expect(challengeAndVerify.mock.calls.map(([asked]) => asked.factorId)).toEqual(["a", "b"]);
  });
  it("tells a wrong code from other problems", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const check = (...codes: string[]) => tryCode(server(...codes).client, ["a"], "123456");
    expect(await check("mfa_verification_failed")).toBe("wrong");
    expect(await check("over_request_rate_limit")).toBe("too-many");
    expect(await check("mfa_factor_not_found")).toBe("too-late");
    expect(await check("unexpected_failure")).toBe("unreachable");
  });
  it("asks once more when only the question was too old, and stops after that", async () => {
    expect(await tryCode(server("mfa_challenge_expired", null).client, ["a"], "1")).toBe("right");
    expect(
      await tryCode(server("mfa_ip_address_mismatch", "mfa_verification_failed").client, ["a"], "1"),
    ).toBe("wrong");
  });
  it("does not go on with other phones after too many tries", async () => {
    const { client, challengeAndVerify } = server("over_request_rate_limit", null);
    expect(await tryCode(client, ["a", "b"], "1")).toBe("too-many");
    expect(challengeAndVerify).toHaveBeenCalledTimes(1);
  });
  it("says no without a phone", async () => {
    expect(await tryCode(server().client, [], "1")).not.toBe("right");
  });
  it("takes a code the way apps show it", () => expect(cleanCode(" 123 456 ")).toBe("123456"));
});
