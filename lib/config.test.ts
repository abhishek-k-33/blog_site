import { describe, expect, it } from "vitest";
import { readConfig } from "./config";
import { isSecretKey } from "./secret-key";

const jwt = (payload: object) =>
  ["{}", JSON.stringify(payload), "x"].map((part) => Buffer.from(part).toString("base64url")).join(".");
const url = "https://project.example";

describe("isSecretKey", () => {
  it("knows public keys", () => {
    expect(isSecretKey("sb_publishable_abc")).toBe(false);
    expect(isSecretKey(jwt({ role: "anon" }))).toBe(false);
  });
  it.each([
    "sb_secret_abc",
    "sb_something_new",
    jwt({ role: "service_role" }),
    jwt({}),
    "a.b.c",
    `${Buffer.from("{}").toString("base64url")}.${Buffer.from("null").toString("base64url")}.x`,
  ])("treats %s as secret", (key) => expect(isSecretKey(key)).toBe(true));
});

describe("readConfig", () => {
  it("reads the settings and removes line breaks and paths", () => {
    expect(
      readConfig({ SUPABASE_URL: ` ${url}/rest/v1 `, SUPABASE_ANON_KEY: "sb_publishable_\nabc " }),
    ).toEqual({ ok: true, config: { url, publicKey: "sb_publishable_abc" } });
  });
  it("says which settings are missing", () => {
    const result = readConfig({ SUPABASE_URL: "", SUPABASE_ANON_KEY: undefined });
    expect(result.ok || result.problems).toEqual([
      "SUPABASE_URL is missing or is not a web address.",
      "SUPABASE_ANON_KEY is missing.",
    ]);
  });
  it.each(["sb_secret_topsecret", jwt({ role: "service_role" })])(
    "refuses a secret key without repeating it",
    (key) => {
      const result = readConfig({ SUPABASE_URL: url, SUPABASE_ANON_KEY: key });
      expect(result.ok).toBe(false);
      expect(JSON.stringify(result)).toContain("holds a secret key");
      expect(JSON.stringify(result)).not.toContain(key);
    },
  );
});
