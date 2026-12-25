import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/button";
import { getViewer } from "@/lib/auth/viewer";
import { signOut } from "./actions";

export const metadata: Metadata = { title: "Your page" };

/** Your own page, for now with your name and "Sign out". Posts come in M4, settings in M7. */
export default async function MyPage() {
  const viewer = await getViewer();
  if (!viewer) redirect("/login?next=/me");
  const { profile } = viewer;

  return (
    <section className="sheet mt-12 max-w-2xl px-11 pt-10 pb-11 max-phone:mt-6 max-phone:px-6 max-phone:pt-7">
      <h1 className="text-t6 wrap-anywhere">{profile?.displayName ?? "Your page"}</h1>
      {profile ? (
        <p className="mt-2 text-muted wrap-anywhere">@{profile.username}</p>
      ) : (
        <p className="mt-2">We could not load your name just now. You are signed in, so try again later.</p>
      )}
      <p className="mt-6">Your posts, drafts and saved posts will be here.</p>
      <div className="mt-6 flex flex-wrap gap-3">
        {profile?.needsName && !viewer.pausedReason && (
          <Link className="btn btn-strong" href="/choose-name?next=/me">
            Choose your name
          </Link>
        )}
        <form action={signOut}>
          <Button busyText="Signing out">Sign out</Button>
        </form>
      </div>
    </section>
  );
}
