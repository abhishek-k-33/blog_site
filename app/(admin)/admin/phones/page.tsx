import { redirect } from "next/navigation";
import { DoButton } from "@/components/admin/do-button";
import { Panel } from "@/components/admin/list";
import { SetUpPhone } from "@/components/admin/set-up-phone";
import { Message } from "@/components/message";
import { ShortTime } from "@/components/short-time";
import { adminPage, adminTitle } from "@/lib/admin/account";
import { MAX_PHONES, readPhones } from "@/lib/admin/two-step";
import { phoneProblem } from "@/lib/admin/words";

export const generateMetadata = adminTitle("Two-step login");

export default async function PhonesPage({ searchParams }: PageProps<"/admin/phones">) {
  const admin = await adminPage("/admin/phones");
  const found = await readPhones(admin.supabase);
  if (found === "gone") redirect("/");
  const { phones } = found;
  const problem = phoneProblem((await searchParams).problem);
  return (
    <Panel title="Two-step login">
      {problem && (
        <div className="mb-5">
          <Message tone="error">{problem}</Message>
        </div>
      )}
      {phones.length === 0 ? (
        <div className="mb-5">
          <Message tone="error">
            No phone is left, so your password or Google account alone opens the way to the admin tab. Add one
            now.
          </Message>
        </div>
      ) : (
        <p className="mb-3">
          These phones can make the codes for this account.{" "}
          {phones.length < 2 &&
            "Add a second one, such as an old phone or a tablet: if you lose the only one, you can get back in only through the Supabase dashboard."}
        </p>
      )}
      <ul className="rows">
        {phones.map((phone) => (
          <li key={phone.id} className="talk-row person-row">
            <div>
              <b>{phone.name}</b>
              <p className="text-t1 text-muted">
                Added <ShortTime value={phone.addedAt} />
              </p>
            </div>
            <span className="do">
              {phones.length > 1 ? (
                <DoButton
                  label="Remove"
                  about={phone.name}
                  action={{ do: "remove-phone", phone: phone.id }}
                  ask={{
                    title: `Remove ${phone.name}?`,
                    children: (
                      <p>
                        Its codes stop working. If you used it to sign in here, you are asked for a code from
                        another phone next. A browser that is signed in with it can stay in for up to an hour.
                      </p>
                    ),
                    go: "Remove phone",
                    busyText: "Removing",
                  }}
                />
              ) : (
                <span className="text-t1 text-muted">The only one, so it stays</span>
              )}
            </span>
          </li>
        ))}
      </ul>
      <div className="part">
        <h3 className="mb-3">{phones.length === 0 ? "Add a phone" : "Add another phone"}</h3>
        {phones.length < MAX_PHONES ? (
          <SetUpPhone
            key={phones.length}
            admin={admin}
            name={["My phone", "Second phone"][phones.length] ?? "Third phone"}
            next="/admin/phones"
          />
        ) : (
          <p>{MAX_PHONES} phones are enough. Remove one first.</p>
        )}
      </div>
    </Panel>
  );
}
