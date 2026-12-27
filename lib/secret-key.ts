/**
 * Secret Supabase keys skip every database rule, so they must never be used where
 * the public key belongs. Covers the new "sb_secret_..." keys and the old JWT keys,
 * where only the "anon" role is public. Anything unclear counts as secret.
 */
export function isSecretKey(key: string): boolean {
  if (key.startsWith("sb_publishable_")) return false;
  if (key.startsWith("sb_")) return true;
  if (key.split(".").length !== 3) return false;
  return roleOf(key) !== "anon";
}

/** The other way round: certainly a secret key. Anything unclear does not count. */
export const isServiceKey = (key: string) => /^sb_secret_[\w-]+$/.test(key) || roleOf(key) === "service_role";

/** The role inside an old JWT key, or null. */
function roleOf(key: string): unknown {
  const parts = key.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload: unknown = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    return (payload as { role?: unknown } | null)?.role ?? null;
  } catch {
    return null;
  }
}
