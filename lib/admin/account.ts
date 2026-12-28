import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { getViewer, type Viewer } from "../auth/viewer";
import { supabaseForRequest, type Client } from "../supabase/client";
import { codePath } from "./address";
import { hasAdminAccount } from "./is-admin";
import { readPhones } from "./two-step";

export type Admin = { supabase: Client; viewer: Viewer };

/** The admin, also before two-step login. Null for everybody else. */
export const getAdmin = cache(async (): Promise<Admin | null> => {
  const viewer = await getViewer();
  const supabase = viewer && (await supabaseForRequest());
  return supabase && (await hasAdminAccount(supabase)) ? { supabase, viewer } : null;
});

/**
 * The first line of every admin page. proxy.ts already sent everybody else to a page that
 * does not exist; this is the check that counts, and the database makes its own on top.
 */
export async function adminPage(here: string): Promise<Admin> {
  const admin = await getAdmin();
  if (!admin) notFound();
  if (admin.viewer.aal !== "aal2") redirect(codePath(here));
  return admin;
}

/**
 * The admin has a phone for two-step login, but this session has not used it. Supabase then
 * refuses a new password and a new email address. Always false for everybody else.
 */
export async function adminNeedsCode(): Promise<boolean> {
  const admin = await getAdmin();
  if (!admin || admin.viewer.aal === "aal2") return false;
  const found = await readPhones(admin.supabase);
  return found !== "gone" && found.phones.length > 0;
}

/** Behind the same check, so that not even a title can tell a stranger what is here. */
export const adminTitle = (title: string) => async (): Promise<Metadata> => {
  if (!(await getAdmin())) notFound();
  return { title: `${title} - Admin`, robots: { index: false } };
};
