"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isSessionCookie, supabaseForRequest } from "@/lib/supabase/client";

/** Signs out this browser only. Works even when Supabase cannot be reached. */
export async function signOut() {
  const supabase = await supabaseForRequest();
  await supabase?.auth.signOut({ scope: "local" });
  const jar = await cookies();
  for (const { name } of jar.getAll()) if (isSessionCookie(name)) jar.delete(name);
  redirect("/");
}
