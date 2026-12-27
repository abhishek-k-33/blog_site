import "server-only";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { AccountTools } from "../account/remove";
import type { PostPictureTools } from "../admin/pictures";
import { readServiceKey, supabaseConfig } from "../config";
import { fetchOnce } from "./client";

/*
 * The only file that uses the secret key. The key skips every database rule, so the client
 * never leaves this file: others get only the few steps below.
 */

function secretClient() {
  const config = supabaseConfig();
  const key = config && readServiceKey(process.env);
  if (!key) return null;
  return createClient(config.url, key, {
    db: { schema: "blog" },
    global: { fetch: fetchOnce },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
type SecretClient = NonNullable<ReturnType<typeof secretClient>>;

const removeFiles = (supabase: SecretClient) => async (names: string[]) => {
  const { error } = await supabase.storage.from("post-pictures").remove(names);
  if (error) throw new Error(`removing pictures: ${error.message}`);
};

/**
 * What deleting an account needs, or null when the secret key is not set up. Only after the
 * person proved who they are, and only with the id from their own verified session.
 */
export function accountTools(): AccountTools | null {
  const supabase = secretClient();
  if (!supabase) return null;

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
    removeFiles: removeFiles(supabase),
    async removeLogin(id) {
      const { error } = await supabase.auth.admin.deleteUser(id);
      // Gone already, for example because the button was pressed in two tabs.
      if (error && error.code !== "user_not_found") {
        throw new Error(`removing the login: ${error.status} ${error.code}`);
      }
    },
  };
}

const pictures = z.array(z.object({ file: z.string(), used: z.boolean() }));

/**
 * For the pictures of posts that the admin deleted, or null when the secret key is not set
 * up. Only after the check for the admin and two-step login. The database gives file names
 * only for posts that its own log says were deleted that way.
 */
export function deletedPostTools(): PostPictureTools | null {
  const supabase = secretClient();
  if (!supabase) return null;
  return {
    async find(postId) {
      const { data, error } = await supabase.rpc("deleted_post_pictures", { p_post_id: postId });
      if (error) throw new Error(`listing pictures: ${error.code || error.message}`);
      return pictures.parse(data);
    },
    removeFiles: removeFiles(supabase),
  };
}
