import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Door } from "@/components/door";
import { Message } from "@/components/message";
import { SignInIsOff } from "@/components/sign-in-is-off";
import { EMAIL_HALF, linkProblemText } from "@/lib/auth/errors";
import { safeNext } from "@/lib/auth/safe-next";
import { getViewer } from "@/lib/auth/viewer";
import { supabaseConfig } from "@/lib/config";
import { SignInForm } from "../forms";
import { GoogleButton } from "../google-button";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const query = await searchParams;
  const next = safeNext(query.next);
  if (await getViewer()) redirect(next);
  const problem = linkProblemText(query.problem);

  return (
    <Door title={["Come in,", "sit down."]} text="Your drafts and saved posts are where you left them.">
      <h2>Sign in</h2>
      {supabaseConfig() ? (
        <>
          {problem && (
            <Message tone="error">
              {problem}
              {query.problem === "expired" &&
                " Your email may be confirmed already, so just sign in. If it is not, you can get a new link."}
            </Message>
          )}
          {query.news === "email-half" && <Message>{EMAIL_HALF}</Message>}
          <SignInForm next={next} />
          <GoogleButton next={next} />
          <p>
            New here?{" "}
            <Link
              className="link"
              href={next === "/" ? "/signup" : `/signup?next=${encodeURIComponent(next)}`}
            >
              Make an account
            </Link>
          </p>
        </>
      ) : (
        <SignInIsOff />
      )}
    </Door>
  );
}
