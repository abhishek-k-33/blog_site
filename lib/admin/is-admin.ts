import type { Client } from "../supabase/client";

/**
 * Is this visitor signed in to the admin's account? Two-step login is a separate question.
 * When the database does not answer, the answer is no: a stranger must never learn more from
 * a broken database than from a working one.
 */
export async function hasAdminAccount(supabase: Client): Promise<boolean> {
  const { data, error } = await supabase.rpc("is_admin_account");
  // 42501: not signed in, or a login that just ran out.
  if (error && error.code !== "42501" && !error.code?.startsWith("PGRST30")) {
    console.error(`miniblogs: could not look who the admin is (${error.code || error.message})`);
  }
  return data === true;
}
