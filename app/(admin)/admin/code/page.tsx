import { notFound, redirect } from "next/navigation";
import { EnterCode } from "@/components/admin/two-step";
import { SetUpPhone } from "@/components/admin/set-up-phone";
import { Message } from "@/components/message";
import { adminTitle, getAdmin } from "@/lib/admin/account";
import { afterCode } from "@/lib/admin/address";
import { phoneProblem } from "@/lib/admin/words";
import { readPhones } from "@/lib/admin/two-step";

export const generateMetadata = adminTitle("Two-step login");

/** The one admin page that opens before two-step login. It shows nothing of the site. */
export default async function CodePage({ searchParams }: PageProps<"/admin/code">) {
  const admin = await getAdmin();
  if (!admin) notFound();
  const query = await searchParams;
  const next = afterCode(query.next);
  const problem = phoneProblem(query.problem);
  if (admin.viewer.aal === "aal2") redirect(next);
  const found = await readPhones(admin.supabase);
  // This login was ended somewhere else. The pass itself still works for a while.
  if (found === "gone") redirect("/");

  return (
    <section className="sheet panel" aria-labelledby="section">
      <h2 id="section">{found.phones.length > 0 ? "Enter your code" : "Set up two-step login"}</h2>
      {found.phones.length > 0 ? (
        <>
          <p className="mb-5">Open the authenticator app on your phone and type the code for miniblogs.</p>
          <EnterCode next={next} />
          <div className="part">
            <h3>Lost your phone?</h3>
            <p>
              Use another phone that you added. If there is none, only the Supabase dashboard can help. This
              site has no way around the code, on purpose. supabase/README.md has the steps.
            </p>
          </div>
        </>
      ) : (
        <>
          <p className="mb-5">
            The admin tab opens only with a second step: a code from an app on your phone. You need an
            authenticator app, for example Google Authenticator, 2FAS or Aegis. You are signed out everywhere
            else when it is on.
          </p>
          {problem && (
            <div className="mb-5">
              <Message tone="error">{problem}</Message>
            </div>
          )}
          <SetUpPhone admin={admin} name="My phone" next={next} />
        </>
      )}
    </section>
  );
}
