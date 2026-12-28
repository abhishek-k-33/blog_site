import { describe, expect, it } from "vitest";
import {
  changeEmailInput,
  changePasswordInput,
  isRandomUsername,
  nameInput,
  profileInput,
  readForm,
  signInInput,
  signUpInput,
} from "./inputs";

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};
const errors = (result: ReturnType<typeof readForm>) => (result.ok ? null : result.errors);

describe("sign-up and sign-in input", () => {
  it("trims the email and leaves the password alone", () => {
    expect(readForm(signUpInput, form({ email: " a@example.com ", password: " 8 chars " }))).toEqual({
      ok: true,
      data: { email: "a@example.com", password: " 8 chars " },
    });
  });
  it("explains each mistake at its field", () => {
    expect(errors(readForm(signUpInput, form({ email: "nope", password: "short" })))).toEqual({
      email: "Write an email address, like you@example.com.",
      password: "Use at least 8 characters.",
    });
    expect(errors(readForm(signUpInput, form({})))).toHaveProperty("email");
  });
  it("counts bytes for the longest password, as bcrypt does", () => {
    const check = (password: string) =>
      errors(readForm(signUpInput, form({ email: "a@example.com", password })));
    expect(check("a".repeat(72))).toBeNull();
    expect(check("é".repeat(37))).toHaveProperty("password");
  });
  it("lets old accounts sign in with a shorter password", () => {
    expect(readForm(signInInput, form({ email: "a@example.com", password: "old" })).ok).toBe(true);
  });
});

describe("name input", () => {
  const check = (username: string, displayName = "Paper Moth") =>
    errors(readForm(nameInput, form({ username, displayName })));
  it("accepts good names", () => {
    expect(check("paper_moth9")).toBeNull();
    expect(check("paper", "Zoë 紙")).toBeNull();
  });
  it.each(["ab", "a".repeat(31), "paper moth", "café", "a-b-c", "Admin", "MERO", "you@example.com"])(
    "refuses the username %s",
    (name) => expect(check(name)).toHaveProperty("username"),
  );
  it.each(["  ", "a".repeat(61), "two\nlines", "me@example.com"])("refuses the display name %j", (name) =>
    expect(check("paper", name)).toHaveProperty("displayName"),
  );
  it("knows the usernames the database makes up", () => {
    expect(isRandomUsername("user_0123456789ab")).toBe(true);
    expect(isRandomUsername("user_friendly")).toBe(false);
  });
});

describe("settings input", () => {
  const bio = (text: string) =>
    readForm(profileInput, form({ username: "moth", displayName: "Moth", bio: text }));
  it("counts what people see in About you, as the database does", () => {
    expect(bio("\u{1F431}".repeat(500)).ok).toBe(true);
    expect(errors(bio("a".repeat(501)))).toEqual({ bio: "Use at most 500 characters." });
    // A line end arrives as two signs, and counts as one.
    expect(bio("a\r\n".repeat(249) + "aa").ok).toBe(true);
  });
  it("cleans the text", () => {
    const result = bio(" one\r\ntwo\0 ");
    expect(result.ok && result.data.bio).toBe("one\ntwo");
  });
  it("needs the current password for both changes", () => {
    const email = readForm(changeEmailInput, form({ newEmail: "a@example.com", emailPassword: "" }));
    expect(errors(email)).toEqual({ emailPassword: "Write your password." });
    const password = readForm(changePasswordInput, form({ currentPassword: "", newPassword: "short" }));
    expect(errors(password)).toEqual({
      currentPassword: "Write your password.",
      newPassword: "Use at least 8 characters.",
    });
  });
});
