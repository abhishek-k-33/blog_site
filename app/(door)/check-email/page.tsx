import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Door } from "@/components/door";
import { readFlow } from "@/lib/auth/flow";
import { SendAgainForm } from "../forms";

export const metadata: Metadata = { title: "Check your email" };

/** The same words whether or not the address has an account. */
export default async function CheckEmailPage() {
  const flow = await readFlow();
  if (!flow?.email) redirect("/login");
  const reset = flow.kind === "reset";

  return (
    <Door title={["One more", "step."]} text="The link works once, and only for a short time." pose="curious">
      <h2>Check your email</h2>
      <p className="wrap-anywhere">
        {reset ? "If there is an account for " : "If "}
        <b className="font-semibold">{flow.email}</b>
        {reset
          ? ", a link to choose a new password is on its way."
          : " is new here, a link to finish your account is on its way."}
      </p>
      <p>Open it in this browser. If nothing comes, look in your spam folder.</p>
      {!reset && (
        <p>
          Had an account already? Then no link comes.{" "}
          <Link className="link" href="/login">
            Sign in
          </Link>{" "}
          or{" "}
          <Link className="link" href="/forgot">
            choose a new password
          </Link>
          .
        </p>
      )}
      <SendAgainForm />
    </Door>
  );
}
