"use client";

import { themeCookie, type Theme } from "@/lib/theme";
import { Icon } from "./icon";

/**
 * Two buttons, and CSS shows the one that fits the current theme. So the server does
 * not need to know the system's theme and nothing changes after loading.
 */
export function ThemeSwitch() {
  const use = (theme: Theme) => {
    document.documentElement.dataset.theme = theme;
    document.cookie = themeCookie(theme) + (location.protocol === "https:" ? "; Secure" : "");
    // The pressed button is hidden now: keep keyboard users in the same place.
    document
      .querySelector<HTMLElement>(`[data-theme-button="${theme === "dark" ? "light" : "dark"}"]`)
      ?.focus();
  };
  return (
    <>
      <button
        type="button"
        className="icon-btn when-light"
        data-theme-button="dark"
        aria-label="Use dark theme"
        onClick={() => use("dark")}
      >
        <Icon name="moon" />
      </button>
      <button
        type="button"
        className="icon-btn when-dark"
        data-theme-button="light"
        aria-label="Use light theme"
        onClick={() => use("light")}
      >
        <Icon name="sun" />
      </button>
    </>
  );
}
