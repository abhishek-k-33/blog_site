import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { LoadingLine } from "@/components/loading-line";
import { siteOrigin } from "@/lib/site-origin";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";
import { fontVariables } from "./fonts";
import "./globals.css";

const description = "Write one line, or a whole page. Anyone can read it.";

export async function generateMetadata(): Promise<Metadata> {
  const origin = await siteOrigin();
  return {
    metadataBase: URL.canParse(origin) ? new URL(origin) : null,
    title: { default: "miniblogs", template: "%s - miniblogs" },
    description,
    openGraph: { siteName: "miniblogs", title: "miniblogs", description, type: "website" },
    twitter: { card: "summary_large_image" },
  };
}

const theme = async () => parseTheme((await cookies()).get(THEME_COOKIE)?.value);
const DESK = { light: "#dde6ef", dark: "#151e38" };

export async function generateViewport(): Promise<Viewport> {
  const chosen = await theme();
  return {
    themeColor: chosen
      ? DESK[chosen]
      : [
          { media: "(prefers-color-scheme: light)", color: DESK.light },
          { media: "(prefers-color-scheme: dark)", color: DESK.dark },
        ],
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The theme button changes data-theme in the browser, so React must not mind a difference.
    <html lang="en" data-theme={await theme()} className={fontVariables} suppressHydrationWarning>
      <body>
        <Suspense>
          <LoadingLine />
        </Suspense>
        {children}
      </body>
    </html>
  );
}
