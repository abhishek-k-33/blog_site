import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Door } from "@/components/door";
import { Message } from "@/components/message";
import { SignInIsOff } from "@/components/sign-in-is-off";
import { LINK_PROBLEMS } from "@/lib/auth/errors";
import { safeNext } from "@/lib/auth/safe-next";
import { getViewer } from "@/lib/auth/viewer";
import { siteSettings } from "@/lib/site-settings";
import { supabaseForRequest } from "@/lib/supabase/client";
import { SignUpForm } from "../forms";
import { GoogleButton } from "../google-button";

export const metadata: Metadata = { title: "Make an account" };

export default async function SignUpPage({ searchParams }: PageProps<"/signup">) {
  const next = safeNext((await searchParams).next);
  if (await getViewer()) redirect(next);
  const supabase = await supabaseForRequest();
  const closed = supabase && !(await siteSettings()).signUpsOpen;

  return (
    <Door title={["Pull up", "a chair."]} text="Write one line or a whole page. Anyone can read it.">
      <h2>Make an account</h2>
      {!supabase ? (
        <SignInIsOff />
      ) : closed ? (
        <Message>{LINK_PROBLEMS.closed}</Message>
      ) : (
        <>
          <SignUpForm next={next} />
          <GoogleButton next={next} />
        </>
      )}
      <p>
        Have one already?{" "}
        <Link className="link" href={next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`}>
          Sign in
        </Link>
      </p>
    </Door>
  );
}
