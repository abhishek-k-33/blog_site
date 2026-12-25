const BASE = "http://same-site.invalid";

/** Pages that make no sense as a place to go after signing in. */
const NOT_AFTER_LOGIN = /^\/(auth|login|signup|check-email|forgot|new-password)(\/|$)/;

/**
 * Where to go after signing in, from an untrusted `next` value. Only paths on this
 * site pass; everything else becomes "/". Also refuses paths that would turn into
 * another address after one more decoding ("/%2F%2Fevil.example", "/%5Cevil.example").
 */
export function safeNext(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.length > 500) return "/";

  let decoded = value;
  for (let i = 0; i < 4; i++) {
    // Control characters and backslashes: browsers drop the first, and read the second as "/".
    if (/^\/[^a-z0-9]*\/|[\\\u0000-\u001f\u007f]/i.test(decoded)) return "/";
    try {
      const again = decodeURIComponent(decoded);
      if (again === decoded) break;
      decoded = again;
    } catch {
      return "/";
    }
  }

  if (!URL.canParse(value, BASE)) return "/";
  const url = new URL(value, BASE);
  if (url.origin !== BASE || url.pathname.startsWith("//") || NOT_AFTER_LOGIN.test(url.pathname)) return "/";
  return url.pathname + url.search + url.hash;
}
