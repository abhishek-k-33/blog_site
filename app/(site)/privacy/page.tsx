import type { Metadata } from "next";
import Link from "next/link";
import { PlainPage } from "@/components/plain-page";
import { CONTACT } from "@/lib/contact";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What miniblogs stores about you, who can see it, and how to take it with you or delete it.",
  alternates: { canonical: "/privacy" },
};

/*
 * Only things that the code or the database really does. Change this page together with
 * them: the rules are in supabase/migrations, the cookies in lib/supabase/client.ts,
 * lib/auth/flow.ts and lib/theme.ts.
 */
export default function PrivacyPage() {
  return (
    <PlainPage title="Privacy">
      <p>
        In short: you can read without an account, there are no ads and no trackers, and your email address is
        never shown on the site.
      </p>

      <h2>What is stored</h2>
      <ul>
        <li>Your email address, and your password in a form that nobody can read.</li>
        <li>
          If you sign in with Google: what Google sends about your account, such as your email address, your
          name and the address of your Google picture. Other people do not see any of this.
        </li>
        <li>Your username, your name, and what you wrote about yourself.</li>
        <li>Your posts, drafts, pictures and comments.</li>
        <li>What you clapped for, what you saved, whom you follow, and reports you sent.</li>
      </ul>
      <p>
        Visits to posts are not counted. Old posts can still have a total from the first version of the site.
      </p>

      <h2>Who can see it</h2>
      <ul>
        <li>
          <strong>Everyone:</strong> your name and username, your public posts, your comments, what you wrote
          about yourself, and whom you follow (pages show only the number). People also see how many claps a
          post has, but not from whom.
        </li>
        <li>
          <strong>Only you:</strong> your saved posts, and on the site also your email address and your
          drafts.
        </li>
        <li>
          <strong>The author of a post:</strong> comments under it, also when they are hidden.
        </li>
        <li>
          <strong>The admin of the site:</strong> published posts, also hidden and private ones, hidden
          comments, and what reports say, but not who sent them. The admin also sees your name, when you
          joined and how many posts and comments you have. The site never shows the admin your drafts, changes
          you did not publish yet, or your email address. Whoever runs the site can reach the database behind
          it, and could see everything in it except your password.
        </li>
      </ul>
      <p>
        You can make your profile private in <Link href="/settings">Settings</Link>. Then other people cannot
        see your posts, what you wrote about yourself, or whom you follow. They still see your name, and your
        comments under other people&apos;s posts.
      </p>

      <h2>What the admin can do</h2>
      <ul>
        <li>
          Hide a post or a comment, or pause an account. You see the reason: on the post, under the comment,
          or at the top of every page.
        </li>
        <li>Rename tags or put two together. That changes the tags on your posts, and on your drafts too.</li>
        <li>
          Delete a post that is hidden, with its comments, claps and pictures. That is for good. If somebody
          reported your post or comment, you are not told.
        </li>
        <li>
          Link a post from the first version of the site to the account of the person who wrote it. That
          person can then change or delete it.
        </li>
      </ul>
      <p>
        Each of these steps is written down in a log that only the admin can read, with the number of the
        post, the comment or the account, and the reason. For a deleted post the log keeps its title.
      </p>

      <h2>Pictures</h2>
      <p>
        Every picture has a long address that cannot be guessed. But{" "}
        <strong>anyone who has the address can open the picture</strong>, also when it is in a draft, a hidden
        post or a private profile. After a picture is deleted, a browser that showed it before can keep its
        copy for up to a day.
      </p>
      <p>
        Some posts show pictures from other websites. Your browser loads those from there, so that website
        sees your internet address, but not which page you were reading.
      </p>

      <h2>Cookies and your browser</h2>
      <ul>
        <li>One cookie keeps you signed in. It can be split into parts.</li>
        <li>Small cookies help while you sign up, sign in with Google, or use a link from an email.</li>
        <li>One cookie remembers the light or dark theme, if you chose one.</li>
        <li>
          Text you did not save yet is kept in your browser, so that it is not lost. It is removed when you
          sign out.
        </li>
      </ul>

      <h2>Who helps to run the site</h2>
      <ul>
        <li>
          <strong>Supabase</strong> keeps the logins, the database and the pictures. It also keeps a log of
          logins and account changes.
        </li>
        <li>
          <strong>Vercel</strong> runs the website, so everything you send to the site or read on it goes
          through Vercel.
        </li>
        <li>
          <strong>Google</strong>, only if you sign in with Google. Google then knows that you use this site.
        </li>
      </ul>

      <h2>Take your data with you</h2>
      <p>
        In <Link href="/settings">Settings</Link>, &quot;Download my data&quot; gives you one file with your
        account, what Google sent about you, profile, posts, drafts, comments, claps, saved posts, whom you
        follow, and the addresses of your pictures. The file itself says what is not in it.
      </p>

      <h2>Delete your account</h2>
      <p>
        Also in <Link href="/settings">Settings</Link>. It deletes your login, your profile and everything
        listed above, and shows you first what goes. This is what stays:
      </p>
      <ul>
        <li>
          Old posts that came from the first version of the site without an account, and were linked to yours
          later. They stay with their pictures and the author name from back then, but are not connected to
          you any more. Old posts that belonged to your account from the start are deleted like your other
          posts.
        </li>
        <li>Replies that other people wrote to your comments, without your comments.</li>
        <li>Reports you sent, without your name.</li>
        <li>
          Entries in the logs. The site&apos;s own log of admin actions can hold the number of your account
          and of your posts, the reasons written there, and the titles of posts that the admin deleted.
          Supabase&apos;s log of logins can hold your email address.
        </li>
        <li>
          What the first version of the site stored, if you used it. It is kept apart, this site does not show
          it, and deleting your account does not change it: your old posts, profile and responses, and the
          email address that was saved with old posts. It stays until the owner of the site removes it.
        </li>
        <li>If a backup was made before, your data is still in that backup.</li>
      </ul>

      <h2>Questions</h2>
      <p>
        Write to <a href={`mailto:${CONTACT}`}>{CONTACT}</a>. If it is about your account, write from the
        email address of that account, so that we know it is you.
      </p>
    </PlainPage>
  );
}
