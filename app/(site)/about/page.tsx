import type { Metadata } from "next";
import Link from "next/link";
import { PlainPage } from "@/components/plain-page";
import { CONTACT } from "@/lib/contact";

export const metadata: Metadata = {
  title: "About",
  description: "What miniblogs is, and how it works.",
  alternates: { canonical: "/about" },
};

export default function AboutPage() {
  return (
    <PlainPage title="About miniblogs">
      <p>
        miniblogs is a small place to write. One line is enough, and a whole page is fine too. The shorter the
        post, the bigger its words.
      </p>
      <h2>Reading</h2>
      <p>
        Everyone can read, without an account. You can look through <Link href="/">all posts</Link>, pick a
        tag, or <Link href="/search">search</Link>.
      </p>
      <h2>Writing</h2>
      <p>
        With an account you can write posts, add pictures, and keep drafts that only you can see. You can also
        clap, comment, save posts for later and follow people.
      </p>
      <h2>If something is wrong</h2>
      <p>
        Signed-in people can press Report under a post or a comment. The admin of the site reads reports, and
        can hide a post or a comment. The author of a hidden post still sees it, with the reason.
      </p>
      <h2>Your things stay yours</h2>
      <p>
        You can download everything you wrote, or delete your account, in{" "}
        <Link href="/settings">Settings</Link>. What is stored about you is on the{" "}
        <Link href="/privacy">Privacy</Link> page.
      </p>
      <h2>The cat</h2>
      <p>Her name is Mero. She lives on the desk.</p>
      <h2>Write to us</h2>
      <p>
        Questions, or something is broken? Write to <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
      </p>
    </PlainPage>
  );
}
