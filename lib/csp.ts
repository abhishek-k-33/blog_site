type Options = { nonce: string; supabaseOrigin?: string; https: boolean; dev: boolean };

/**
 * The Content-Security-Policy. Scripts run only with this request's nonce.
 * form-action also covers where a form is redirected to: without JavaScript the
 * Google button goes through Supabase to Google.
 */
export function contentSecurityPolicy({ nonce, supabaseOrigin, https, dev }: Options): string {
  const google = supabaseOrigin ? ` ${supabaseOrigin} https://accounts.google.com` : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' ${dev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    // Old posts use pictures from other sites. They are always loaded over https.
    "img-src 'self' data: https:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    `form-action 'self'${google}`,
    "frame-ancestors 'none'",
    ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}
