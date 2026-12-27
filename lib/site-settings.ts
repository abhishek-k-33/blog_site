import "server-only";
import { cache } from "react";
import { z } from "zod";
import { supabaseForRequest } from "./supabase/client";

const schema = z.object({ signups_open: z.boolean(), comments_open: z.boolean(), notice: z.string() });

/**
 * The switches of the whole site, asked once per request. When they cannot be read, everything
 * counts as open and there is no notice: the database decides anyway.
 */
export const siteSettings = cache(async () => {
  const supabase = await supabaseForRequest();
  const answer = await supabase
    ?.from("site_settings")
    .select("signups_open, comments_open, notice")
    .maybeSingle();
  if (answer?.error) {
    console.error(`miniblogs: could not read the site switches (${answer.error.code || "no answer"})`);
  }
  const row = schema.safeParse(answer?.data).data;
  return {
    signUpsOpen: row?.signups_open ?? true,
    commentsOpen: row?.comments_open ?? true,
    notice: row?.notice ?? "",
  };
});
