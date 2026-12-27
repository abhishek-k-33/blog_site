import "server-only";
import { z } from "zod";
import { isSecretKey, isServiceKey } from "./secret-key";

/**
 * The only place that reads the Supabase settings. Server only: nothing here is
 * ever sent to the browser. Read at request time, so `next build` needs no settings.
 */
const schema = z.object({
  SUPABASE_URL: z
    .url({ protocol: /^https?$/, error: "SUPABASE_URL is missing or is not a web address." })
    .transform((url) => new URL(url).origin),
  SUPABASE_ANON_KEY: z
    .string({ error: "SUPABASE_ANON_KEY is missing." })
    .min(1, "SUPABASE_ANON_KEY is missing.")
    .refine((key) => !isSecretKey(key), {
      error: "SUPABASE_ANON_KEY holds a secret key. Put the public key there and replace the secret one.",
    }),
});

export type SupabaseConfig = { url: string; publicKey: string };
export type ConfigResult = { ok: true; config: SupabaseConfig } | { ok: false; problems: string[] };

export function readConfig(env: Record<string, string | undefined>): ConfigResult {
  const parsed = schema.safeParse({
    SUPABASE_URL: env.SUPABASE_URL?.trim(),
    // A key pasted with a line break in it is a common mistake.
    SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY?.replace(/\s/g, ""),
  });
  if (!parsed.success) return { ok: false, problems: parsed.error.issues.map((issue) => issue.message) };
  return {
    ok: true,
    config: { url: parsed.data.SUPABASE_URL, publicKey: parsed.data.SUPABASE_ANON_KEY },
  };
}

let current: ConfigResult | undefined;

/** The settings, or null when sign-in cannot work. The reason goes to the server log, once. */
export function supabaseConfig(): SupabaseConfig | null {
  if (!current) {
    current = readConfig(process.env);
    if (!current.ok) console.error(`miniblogs: sign-in is off. ${current.problems.join(" ")}`);
  }
  return current.ok ? current.config : null;
}

/** The secret key from the settings, or null when it is missing or is not a secret key. */
export function readServiceKey(env: Record<string, string | undefined>): string | null {
  const key = env.SUPABASE_SERVICE_ROLE_KEY?.replace(/\s/g, "") ?? "";
  return isServiceKey(key) ? key : null;
}
