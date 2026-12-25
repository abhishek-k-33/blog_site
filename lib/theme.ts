/**
 * Light or dark: a plain cookie the server reads, so the first paint is right and
 * no inline script is needed. No cookie means "follow the system" (app/globals.css).
 */
export const THEME_COOKIE = "theme";
export type Theme = "light" | "dark";

export const parseTheme = (value: string | undefined): Theme | undefined =>
  value === "light" || value === "dark" ? value : undefined;

export const themeCookie = (theme: Theme) =>
  `${THEME_COOKIE}=${theme}; Path=/; Max-Age=31536000; SameSite=Lax`;
