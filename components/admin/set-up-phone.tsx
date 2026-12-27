import { redirect } from "next/navigation";
import { justUsedGoogle } from "@/lib/account/proof";
import { readAccount } from "@/lib/account/server";
import type { Admin } from "@/lib/admin/account";
import { requestTime } from "@/lib/auth/viewer";
import { SetUp } from "./two-step";

/** The form for a new phone, with the proof that fits the account. The server checks it again. */
export async function SetUpPhone({ admin, name, next }: { admin: Admin; name: string; next: string }) {
  const account = await readAccount(admin.supabase);
  if (account === "gone") redirect("/");
  const proof = account.hasPassword
    ? "password"
    : justUsedGoogle(admin.viewer.amr, requestTime())
      ? "nothing"
      : "google";
  return <SetUp proof={proof} email={account.google || account.email} name={name} next={next} />;
}
