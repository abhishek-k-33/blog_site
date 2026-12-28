import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Door } from "@/components/door";
import { adminNeedsCode } from "@/lib/admin/account";
import { codePath } from "@/lib/admin/address";
import { cameToResetPassword, getViewer } from "@/lib/auth/viewer";
import { NewPasswordForm } from "../forms";

export const metadata: Metadata = { title: "Choose a new password" };

/**
 * Only for people who just used a link from the "forgot password" email. Somebody at
 * an unlocked computer must not be able to change the password from here.
 */
export default async function NewPasswordPage() {
  const viewer = await getViewer();
  if (!viewer || !cameToResetPassword(viewer)) redirect("/forgot?problem=expired");
  if (await adminNeedsCode()) redirect(codePath("/new-password"));
  return (
    <Door title={["Almost", "there."]} text="After this you are signed out everywhere else." pose="curious">
      <h2>Choose a new password</h2>
      <NewPasswordForm />
    </Door>
  );
}
