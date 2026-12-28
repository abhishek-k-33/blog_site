"use server";

import { redirect } from "next/navigation";
import { forgetSession, supabaseForRequest } from "@/lib/supabase/client";

/** Signs out this browser only. Works even when Supabase cannot be reached. */
export async function signOut() {
  const supabase = await supabaseForRequest();
  await supabase?.auth.signOut({ scope: "local" });
  await forgetSession();
  redirect("/");
}
