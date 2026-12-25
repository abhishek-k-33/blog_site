import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";
import { fontVariables } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "miniblogs", template: "%s - miniblogs" },
  description: "Write one line, or a whole page. Anyone can read it.",
};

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
      <body>{children}</body>
    </html>
  );
}
