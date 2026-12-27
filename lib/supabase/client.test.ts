import { afterEach, beforeEach, expect, it, vi } from "vitest";

/**
 * Changing the email address: the cookies must be the same whether the new address was free
 * or not, and a login that is renewed on the way must still be kept.
 */
type Cookie = { name: string; value: string };
const jar = vi.hoisted(() => ({ has: [] as Cookie[], set: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => jar.has,
    set: (name: string, value: string) => void jar.set.set(name, value),
  }),
}));
vi.mock("../site-origin", () => ({ siteOrigin: async () => "http://localhost" }));
vi.mock("../config", () => ({
  supabaseConfig: () => ({ url: "https://project.example", publicKey: "sb_publishable_x" }),
}));
const { supabaseOnHold } = await import("./client");

const NOW = Math.floor(Date.now() / 1000);
const token = (name: string) =>
  [{ alg: "HS256" }, { sub: name, exp: NOW + 3600 }, name]
    .map((part) => Buffer.from(JSON.stringify(part)).toString("base64url"))
    .join(".");
const login = (name: string, expires: number) => ({
  access_token: token(name),
  refresh_token: `refresh-${name}`,
  expires_at: expires,
  expires_in: 3600,
  token_type: "bearer",
  user: { id: "me", email: "old@example.com" },
});

let free = true;
beforeEach(() => {
  jar.set.clear();
  vi.stubGlobal("fetch", async (input: URL | string) => {
    if (String(input).includes("/token")) return Response.json(login("new", NOW + 3600));
    return free
      ? Response.json({ id: "me", email: "old@example.com", new_email: "free@example.com" })
      : Response.json({ code: 422, error_code: "email_exists", msg: "taken" }, { status: 422 });
  });
});
afterEach(() => vi.unstubAllGlobals());

async function change(isFree: boolean, expires: number) {
  free = isFree;
  jar.set.clear();
  const session = Buffer.from(JSON.stringify(login("old", expires))).toString("base64url");
  jar.has = [{ name: "session", value: `base64-${session}` }];
  const held = (await supabaseOnHold({ keepProof: true }))!;
  const { error } = await held.supabase.auth.updateUser({ email: "free@example.com" });
  expect(error?.code).toBe(isFree ? undefined : "email_exists");
  held.acceptRenewal(!error);
  // Like the one of Next.js: a name that is written twice is sent once.
  const sent = [...jar.set].map(([name, value]) => ({ name, value }));
  const sessions = sent.filter(({ name }) => /^session(\.\d)?$/.test(name));
  return {
    names: sent.map(({ name, value }) => `${name.replace(/[0-9a-f]{32}/, "ID")} ${value ? "set" : "empty"}`),
    session: Buffer.from(sessions.map(({ value }) => value.replace("base64-", "")).join(""), "base64url").toString(),
  };
}

it("writes the same cookies for a free and a taken address, and no session", async () => {
  const [yes, no] = [await change(true, NOW + 3600), await change(false, NOW + 3600)];
  expect(yes.names).toEqual(no.names);
  expect(yes.names.length).toBeGreaterThan(0);
  expect([yes.session, no.session]).toEqual(["", ""]);
});

it("keeps a login that was renewed on the way, without a word about the new address", async () => {
  const [yes, no] = [await change(true, NOW + 5), await change(false, NOW + 5)];
  expect(yes).toEqual(no);
  expect(yes.session).toContain("refresh-new");
  expect(yes.session).not.toContain("free@example.com");
});
