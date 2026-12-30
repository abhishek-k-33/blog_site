import { describe, expect, it } from "vitest";
import { askedOrigin, betterOrigin, pickOrigin } from "./site-origin";

const vercel = {
  VERCEL_URL: "app-abc123.vercel.example",
  VERCEL_BRANCH_URL: "app-git-v2.vercel.example",
  VERCEL_PROJECT_PRODUCTION_URL: "app.vercel.example",
};

describe("pickOrigin", () => {
  it("uses the asked address when it is ours", () => {
    for (const host of Object.values(vercel)) {
      expect(pickOrigin(`https://${host}`, { ...vercel, VERCEL_ENV: "preview" })).toBe(`https://${host}`);
    }
  });
  it("ignores a made-up Host header", () => {
    expect(pickOrigin("https://evil.example", { ...vercel, VERCEL_ENV: "production" })).toBe(
      "https://app.vercel.example",
    );
    // A preview links to itself, never to the live site.
    expect(pickOrigin("https://evil.example", { ...vercel, VERCEL_ENV: "preview" })).toBe(
      "https://app-git-v2.vercel.example",
    );
    expect(pickOrigin("http://evil.example", { SITE_URL: "https://blog.example/" })).toBe(
      "https://blog.example",
    );
  });
  it("uses the header in local development", () => {
    expect(pickOrigin("http://localhost:3000", {})).toBe("http://localhost:3000");
  });
  it("ignores a mistyped SITE_URL", () => {
    for (const SITE_URL of [
      "ttps://blog.example",
      "htttps://blog.example",
      "blog.example",
      "blog.example:443",
    ]) {
      expect(pickOrigin("https://evil.example", { ...vercel, VERCEL_ENV: "production", SITE_URL })).toBe(
        "https://app.vercel.example",
      );
    }
  });
});

describe("betterOrigin", () => {
  const live = { ...vercel, VERCEL_ENV: "production", SITE_URL: "https://blog.example" };

  it("sends visitors of the other addresses to the main one", () => {
    for (const host of Object.values(vercel)) {
      expect(betterOrigin(`https://${host}`, live)).toBe("https://blog.example");
    }
  });
  it("leaves the main address alone", () => {
    expect(betterOrigin("https://blog.example", live)).toBeNull();
    expect(
      betterOrigin("https://app.vercel.example", { ...live, SITE_URL: "https://app.vercel.example/" }),
    ).toBeNull();
  });
  it("sends nobody away from an address it does not know, so a wrong SITE_URL cannot close the site", () => {
    expect(betterOrigin("https://blog.example", { ...live, SITE_URL: "https://typo.example" })).toBeNull();
  });
  it("does nothing on previews, on localhost, and without a usable SITE_URL", () => {
    const asked = "https://app.vercel.example";
    expect(betterOrigin(asked, { ...live, VERCEL_ENV: "preview" })).toBeNull();
    expect(betterOrigin("http://localhost:3000", { SITE_URL: "http://localhost:4000" })).toBeNull();
    expect(betterOrigin(asked, { ...live, SITE_URL: "ttps://blog.example" })).toBeNull();
    expect(betterOrigin(asked, { ...live, SITE_URL: undefined })).toBeNull();
  });
});

describe("askedOrigin", () => {
  it("prefers what the server in front of us says", () => {
    const headers = {
      host: "inside:3000",
      "x-forwarded-host": "blog.example",
      "x-forwarded-proto": "https,http",
    };
    expect(askedOrigin(new Headers(headers))).toBe("https://blog.example");
    expect(askedOrigin(new Headers({ host: "localhost:3000" }))).toBe("http://localhost:3000");
  });
});
