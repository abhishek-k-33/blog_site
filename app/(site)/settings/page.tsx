import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Message } from "@/components/message";
import { DeleteAccount } from "@/components/settings/delete-account";
import { DownloadData } from "@/components/settings/download-data";
import { PrivacySwitch } from "@/components/settings/privacy-switch";
import { ProfileForm } from "@/components/settings/profile-form";
import { SideNav } from "@/components/settings/side-nav";
import { SignInRows } from "@/components/settings/sign-in-rows";
import { readAccount } from "@/lib/account/server";
import { adminNeedsCode } from "@/lib/admin/account";
import { codePath } from "@/lib/admin/address";
import { EMAIL_HALF, linkProblemText } from "@/lib/auth/errors";
import { getViewer } from "@/lib/auth/viewer";
import { signInPath } from "@/lib/params";
import { readPerson } from "@/lib/posts/read";
import { supabaseForRequest } from "@/lib/supabase/client";
import { accountTools } from "@/lib/supabase/secret";
import { askToDelete } from "./actions";

export const metadata: Metadata = { title: "Settings", robots: { index: false } };

/**
 * Also for the actions of this page. Deleting an account with a thousand pictures, a slow
 * storage and the last look afterwards can take minutes. 300 seconds is the most that
 * Vercel allows on its free plan.
 */
export const maxDuration = 300;

const SECTIONS = [
  { id: "profile", label: "Profile" },
  { id: "privacy", label: "Privacy" },
  { id: "sign-in", label: "Password and sign-in" },
  { id: "your-data", label: "Your data" },
];

export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const query = await searchParams;
  const supabase = await supabaseForRequest();
  const viewer = await getViewer();
  if (!supabase || !viewer) redirect(signInPath("/settings"));
  const [account, person] = await Promise.all([readAccount(supabase), readPerson("id", viewer.id)]);
  // Signed out or deleted from another browser. The token itself is still valid for a while.
  if (account === "gone") redirect("/");
  if (!person) throw new Error("miniblogs: the settings page found no profile");

  const problem = linkProblemText(query.problem);
  return (
    <div className="office">
      <div className="side">
        <h1>Settings</h1>
        <SideNav sections={SECTIONS} />
      </div>
      <div className="stack">
        {problem && <Message tone="error">{problem}</Message>}
        {/* Not tied to a waiting address: that would tell whether the new address was free. */}
        {query.news === "email-half" && <Message>{EMAIL_HALF}</Message>}
        {query.news === "email" && <Message>Your email address is {account.email} now.</Message>}

        <section className="sheet panel" id="profile" aria-labelledby="profile-title">
          <h2 id="profile-title">Profile</h2>
          <ProfileForm
            key={viewer.id}
            userId={viewer.id}
            username={person.username}
            name={person.name}
            bio={person.bio}
          />
        </section>

        <section className="sheet sheet-b panel" id="privacy" aria-labelledby="privacy-title">
          <h2 id="privacy-title">Privacy</h2>
          <p className="mb-3">Your email is never shown to anyone on the site.</p>
          <PrivacySwitch key={viewer.id} userId={viewer.id} isPrivate={person.isPrivate} />
        </section>

        <section className="sheet panel" id="sign-in" aria-labelledby="sign-in-title">
          <h2 id="sign-in-title">Password and sign-in</h2>
          {(await adminNeedsCode()) && (
            <p className="mb-3">
              This account uses two-step login. To change something here,{" "}
              <a className="link" href={codePath("/settings")}>
                enter a code first
              </a>
              .
            </p>
          )}
          <SignInRows
            key={viewer.id}
            userId={viewer.id}
            email={account.email}
            hasPassword={account.hasPassword}
            google={account.google}
          />
        </section>

        <section className="sheet sheet-b panel" id="your-data" aria-labelledby="your-data-title">
          <h2 id="your-data-title">Your data</h2>
          <p className="mb-4">
            Get a file with your profile, posts, drafts, comments, claps, saved posts and whom you follow. It
            has the addresses of your pictures, not the pictures themselves, and not the reports you sent.
          </p>
          <DownloadData key={viewer.id} userId={viewer.id} />
          <div className="part">
            <h3>Delete account</h3>
            {accountTools() ? (
              <>
                <p className="mb-4">
                  This deletes your account, posts, drafts and comments for good.{" "}
                  {account.hasPassword || account.google === null
                    ? "We ask for your password first."
                    : "You sign in with Google again first."}
                </p>
                <DeleteAccount
                  key={viewer.id}
                  userId={viewer.id}
                  start={query.confirm === "delete" && !problem ? await askToDelete(viewer.id) : null}
                />
              </>
            ) : (
              <p>Deleting an account is not possible right now. Try again later.</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
