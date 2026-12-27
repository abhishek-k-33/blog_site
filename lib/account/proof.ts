/** How long a new Google sign-in counts as proof for deleting an account. */
export const PROOF_MINUTES = 10;

/**
 * Did this very session just sign in with Google? `amr` is the list of sign-ins inside the
 * login token, which Supabase signs, so nobody can change it. Renewing a session keeps the
 * old time.
 */
export const justUsedGoogle = (amr: { method: string; timestamp: number }[], now: number) =>
  amr.some(({ method, timestamp }) => {
    const age = now / 1000 - timestamp;
    // The clocks of two servers can differ a little.
    return method === "oauth" && age > -60 && age < PROOF_MINUTES * 60;
  });
