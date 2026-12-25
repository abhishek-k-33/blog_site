import Link from "next/link";
import { getViewer } from "@/lib/auth/viewer";
import { HeaderBar } from "./header-bar";
import { Icon } from "./icon";
import { ThemeSwitch } from "./theme-switch";

export async function SiteHeader() {
  const viewer = await getViewer();
  return (
    <HeaderBar>
      <form className="search" action="/search" role="search">
        <Icon name="search" />
        <input
          className="input"
          type="search"
          name="q"
          placeholder="Search posts"
          aria-label="Search posts"
        />
      </form>
      <Link className="icon-btn only-small" href="/search" aria-label="Search">
        <Icon name="search" />
      </Link>
      <ThemeSwitch />
      {viewer ? (
        <Link className="avatar" href="/me" aria-label="Your page">
          {[...(viewer.profile?.displayName ?? "?")][0].toUpperCase()}
        </Link>
      ) : (
        <Link className="btn" href="/login">
          Sign in
        </Link>
      )}
      <Link
        className={`btn btn-strong max-phone:ml-1 max-phone:min-h-11 max-phone:w-11 ${viewer ? "" : "max-phone:hidden"}`}
        href="/write"
      >
        <Icon name="pen" />
        <span className="max-phone:sr-only">Write</span>
      </Link>
    </HeaderBar>
  );
}

/** Sign-in pages: nothing to distract, and a way out. */
export function DoorHeader() {
  return (
    <HeaderBar>
      <ThemeSwitch />
      <Link className="btn" href="/">
        Just read
      </Link>
    </HeaderBar>
  );
}

export function SiteFooter() {
  return (
    <footer className="bottom">
      <div className="wrap">miniblogs</div>
    </footer>
  );
}
