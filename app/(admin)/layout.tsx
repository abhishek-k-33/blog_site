import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminNav } from "@/components/admin/nav";
import { initial } from "@/components/avatar";
import { HeaderBar } from "@/components/header-bar";
import { SiteFooter } from "@/components/site-header";
import { ThemeSwitch } from "@/components/theme-switch";
import { getAdmin } from "@/lib/admin/account";
// Not in globals.css: that one goes to every visitor.
import "./admin.css";

export const metadata: Metadata = { robots: { index: false } };

/** The frame of the admin tab. Every page checks for the admin again: a layout alone is no guard. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await getAdmin();
  if (!admin) notFound();
  return (
    <>
      <div className="admin-top">
        <HeaderBar>
          <ThemeSwitch />
          <Link className="avatar" href="/me" aria-label="Your page">
            {initial(admin.viewer.profile?.displayName ?? "")}
          </Link>
          <Link className="btn" href="/">
            Back to site
          </Link>
        </HeaderBar>
      </div>
      <main className="wrap pb-12">
        <div className="office">
          <div className="side">
            <h1>Admin</h1>
            {admin.viewer.aal === "aal2" && <AdminNav />}
          </div>
          {children}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
