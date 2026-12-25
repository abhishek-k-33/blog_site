import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Button } from "@/components/button";
import { Door } from "@/components/door";
import { Message } from "@/components/message";
import { safeNext } from "@/lib/auth/safe-next";
import { getViewer } from "@/lib/auth/viewer";
import { skipName } from "../actions";
import { NameForm } from "../forms";

export const metadata: Metadata = { title: "Choose your name" };

/** For accounts that still have the random username the database gave them. */
export default async function ChooseNamePage({ searchParams }: PageProps<"/choose-name">) {
  const next = safeNext((await searchParams).next);
  const viewer = await getViewer();
  if (!viewer) redirect("/login?next=/choose-name");
  if (viewer.profile && !viewer.profile.needsName) redirect(next);

  return (
    <Door title={["And who", "are you?"]} text="This is the name under everything you write.">
      <h2>Choose your name</h2>
      {viewer.pausedReason ? (
        <Message>Your account is paused, so you cannot change your name now.</Message>
      ) : (
        <>
          <NameForm next={next} />
          <form action={skipName}>
            <input type="hidden" name="next" value={next} />
            <Button busyText="One moment">Not now</Button>
          </form>
          {viewer.profile && (
            <p className="wrap-anywhere">
              Until you choose, you are <b className="font-semibold">{viewer.profile.username}</b>.
            </p>
          )}
        </>
      )}
    </Door>
  );
}
