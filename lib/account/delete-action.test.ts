import { createClient } from "@supabase/supabase-js";
import { beforeEach, expect, it, vi } from "vitest";

/**
 * The browser tests cover deleting from start to end. Not this: a login that was ended
 * somewhere else. On projects with the newer signing keys its token is still accepted for a
 * while without asking the login server, which only then says "session_not_found". The login
 * server in the browser tests has an older kind of key, where that cannot happen.
 */
const ID = "a0000000-0000-4000-8000-000000000001";
const fake = vi.hoisted(() => ({
  code: "session_not_found",
  exists: true as boolean | Error,
  removed: [] as string[],
}));

vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`to ${to}`);
  },
}));
vi.mock("@/lib/auth/flow", () => ({ clearFlow: async () => {} }));
vi.mock("@/lib/auth/viewer", () => ({ getViewer: async () => ({ id: ID, amr: [] }) }));
vi.mock("@/lib/supabase/client", () => ({
  forgetSession: async () => {},
  supabaseForRequest: async () => real,
}));
vi.mock("@/lib/supabase/secret", () => ({
  accountTools: () => ({
    loginExists: async () => {
      if (fake.exists instanceof Error) throw fake.exists;
      return fake.exists;
    },
    nextPictures: async () => [],
    removeFiles: async () => {},
    removeLogin: async (id: string) => void fake.removed.push(id),
  }),
}));

/** The real client, which turns the answers of the login server into errors of its own. */
const login = {
  access_token: "a.b.c",
  refresh_token: "r",
  expires_at: 4102444800,
  expires_in: 3600,
  token_type: "bearer",
  user: { id: ID },
};
const real = createClient("https://project.example", "sb_publishable_x", {
  auth: {
    autoRefreshToken: false,
    storage: { getItem: () => JSON.stringify(login), setItem: () => {}, removeItem: () => {} },
  },
  global: {
    fetch: async () => Response.json({ code: 403, error_code: fake.code, msg: "no" }, { status: 403 }),
  },
});

const { deleteAccount } = await import("@/app/(site)/settings/actions");
const press = () => deleteAccount({ user: ID, password: "anything" });

beforeEach(() => {
  Object.assign(fake, { code: "session_not_found", exists: true, removed: [] });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("deletes nothing for a login that was ended somewhere else", async () => {
  expect((await press()).problem).toMatch(/signed out/);
  expect(fake.removed).toEqual([]);
});

it("deletes nothing when it cannot find out if the account is still there", async () => {
  fake.exists = new Error("no answer");
  expect((await press()).problem).toMatch(/could not reach/);
  expect(fake.removed).toEqual([]);
});

it("is content when another tab deleted the account a moment ago", async () => {
  Object.assign(fake, { code: "user_not_found", exists: false });
  await expect(press()).rejects.toThrow("to /?news=account-deleted");
});
