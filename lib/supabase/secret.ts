import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { AccountTools } from "../account/remove";
import { readServiceKey, supabaseConfig } from "../config";
import { fetchOnce } from "./client";

/*
 * The only file that uses the secret key. The key skips every database rule, so the client
 * never leaves this file: others get only the few steps below. Call them only after the
 * person proved who they are, and only with the id from their own verified session.
 */

/** What deleting an account needs, or null when the secret key is not set up. */
export function accountTools(): AccountTools | null {
  const config = supabaseConfig();
  const key = config && readServiceKey(process.env);
  if (!key) return null;
  const supabase = createClient(config.url, key, {
    db: { schema: "blog" },
    global: { fetch: fetchOnce },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const files = supabase.storage.from("post-pictures");

  return {
    async loginExists(id) {
      const { error } = await supabase.auth.admin.getUserById(id);
      if (!error) return true;
      if (error.code === "user_not_found") return false;
      throw new Error(`looking for the login: ${error.status} ${error.code}`);
    },
    async nextPictures(id) {
      const { data, error } = await supabase.rpc("account_pictures", { p_user_id: id });
      if (error) throw new Error(`listing pictures: ${error.code || error.message}`);
      return data as string[];
    },
    async removeFiles(names) {
      const { error } = await files.remove(names);
      if (error) throw new Error(`removing pictures: ${error.message}`);
    },
    async removeLogin(id) {
      const { error } = await supabase.auth.admin.deleteUser(id);
      // Gone already, for example because the button was pressed in two tabs.
      if (error && error.code !== "user_not_found") {
        throw new Error(`removing the login: ${error.status} ${error.code}`);
      }
    },
  };
}
