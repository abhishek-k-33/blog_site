import type { Metadata } from "next";
import Link from "next/link";
import { Door } from "@/components/door";
import { Message } from "@/components/message";
import { SignInIsOff } from "@/components/sign-in-is-off";
import { linkProblemText } from "@/lib/auth/errors";
import { supabaseConfig } from "@/lib/config";
import { ForgotForm } from "../forms";

export const metadata: Metadata = { title: "New password" };

export default async function ForgotPage({ searchParams }: PageProps<"/forgot">) {
  const problem = linkProblemText((await searchParams).problem);
  return (
    <Door
      title={["Forgot it?", "Happens."]}
      text="We send you a link, and you choose a new one."
      pose="curious"
    >
      <h2>Get a new password</h2>
      {supabaseConfig() ? (
        <>
          {problem && <Message tone="error">{problem} Ask for a new one here.</Message>}
          <ForgotForm />
        </>
      ) : (
        <SignInIsOff />
      )}
      <p>
        Remembered it?{" "}
        <Link className="link" href="/login">
          Sign in
        </Link>
      </p>
    </Door>
  );
}
