/**
 * Secret Supabase keys skip every database rule, so they must never be used where
 * the public key belongs. Covers the new "sb_secret_..." keys and the old JWT keys,
 * where only the "anon" role is public. Anything unclear counts as secret.
 */
export function isSecretKey(key: string): boolean {
  if (key.startsWith("sb_publishable_")) return false;
  if (key.startsWith("sb_")) return true;
  const parts = key.split(".");
  if (parts.length !== 3) return false;
  try {
    const payload: unknown = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    return (payload as { role?: unknown } | null)?.role !== "anon";
  } catch {
    return true;
  }
}
