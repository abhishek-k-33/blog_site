import "server-only";
import { cookies } from "next/headers";
import { z } from "zod";
import { safeNext } from "./safe-next";

/**
 * What this browser is in the middle of: signing up, resetting a password or going
 * through Google. Kept in a short-lived cookie that scripts cannot read, so the
 * address in emails is always exactly /auth/callback (Supabase compares it with its
 * allowed list) and no email address ends up in a URL.
 * The visitor can change their own cookie, so it is only ever a convenience.
 */
const COOKIE = "flow";
const schema = z.object({
  kind: z.enum(["signup", "reset", "google"]),
  email: z.string().max(254).optional(),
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
export const mustWait = (flow: Flow | null, email: string, now: number) =>
  flow?.email === email && now - flow.sentAt < WAIT_MS && now >= flow.sentAt;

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
