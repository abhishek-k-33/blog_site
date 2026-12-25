import { describe, expect, it } from "vitest";
import { pickOrigin } from "./site-origin";

const vercel = {
  VERCEL_URL: "app-abc123.vercel.example",
  VERCEL_BRANCH_URL: "app-git-v2.vercel.example",
  VERCEL_PROJECT_PRODUCTION_URL: "app.vercel.example",
};

describe("pickOrigin", () => {
  it("uses the asked address when it is ours", () => {
    for (const host of Object.values(vercel)) {
      expect(pickOrigin(host, "https", { ...vercel, VERCEL_ENV: "preview" })).toBe(`https://${host}`);
    }
  });
  it("ignores a made-up Host header", () => {
    expect(pickOrigin("evil.example", "https", { ...vercel, VERCEL_ENV: "production" })).toBe(
      "https://app.vercel.example",
    );
    // A preview links to itself, never to the live site.
    expect(pickOrigin("evil.example", "https", { ...vercel, VERCEL_ENV: "preview" })).toBe(
      "https://app-git-v2.vercel.example",
    );
    expect(pickOrigin("evil.example", "http", { SITE_URL: "https://blog.example/" })).toBe(
      "https://blog.example",
    );
  });
  it("uses the header in local development", () => {
    expect(pickOrigin("localhost:3000", "http", {})).toBe("http://localhost:3000");
  });
});
