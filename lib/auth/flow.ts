import "server-only";
import { cookies } from "next/headers";
import { z } from "zod";
import { safeNext } from "./safe-next";

/**
 * What this browser is in the middle of: signing up, resetting a password, going
 * through Google, changing the email address, or proving with Google who wants to delete
 * their account or add a phone for two-step login. Kept in a short-lived cookie that scripts cannot read, so the
 * address in emails is always exactly /auth/callback (Supabase compares it with its
 * allowed list) and no email address ends up in a URL.
 * The visitor can change their own cookie, so it is only ever a convenience.
 */
const COOKIE = "flow";
const schema = z.object({
  kind: z.enum(["signup", "reset", "google", "email", "delete", "phone"]),
  email: z.string().max(254).optional(),
  /** The account that asked, for "delete" and "phone". */
  user: z.uuid().optional(),
  next: z.string().transform(safeNext).default("/"),
  sentAt: z.number().default(0),
});
export type Flow = z.output<typeof schema>;

export function parseFlow(value: string | undefined): Flow | null {
  if (!value) return null;
  try {
    return schema.safeParse(JSON.parse(value)).data ?? null;
  } catch {
    return null;
  }
}

/** Supabase sends one address at most one email a minute. */
const WAIT_MS = 60_000;
const justSent = (flow: Flow, now: number) => now - flow.sentAt < WAIT_MS && now >= flow.sentAt;
export const mustWait = (flow: Flow | null, email: string, now: number) =>
  flow?.email === email && justSent(flow, now);
/** The same for changing the address: one email a minute for each account, whatever the new address. */
export const mustWaitToChange = (flow: Flow | null, now: number) =>
  flow?.kind === "email" && justSent(flow, now);

export const readFlow = async () => parseFlow((await cookies()).get(COOKIE)?.value);

export async function writeFlow(flow: Flow, secure: boolean) {
  (await cookies()).set(COOKIE, JSON.stringify(flow), {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60,
  });
}

export const clearFlow = async () => void (await cookies()).delete(COOKIE);
