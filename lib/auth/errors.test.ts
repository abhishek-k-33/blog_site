import { describe, expect, it } from "vitest";
import {
  callbackProblem,
  isEmailLimit,
  isTooMany,
  linkProblemText,
  nameProblem,
  passwordProblem,
  signInProblem,
} from "./errors";

describe("sign-in errors", () => {
  it.each([
    [{ code: "invalid_credentials", status: 400 }, "wrong"],
    [{ code: "user_banned", status: 400 }, "wrong"],
    [{ code: "something_new", status: 422 }, "wrong"],
    [{ code: "email_not_confirmed", status: 400 }, "unconfirmed"],
    [{ code: "over_request_rate_limit", status: 429 }, "too-many"],
    [{ status: 429 }, "too-many"],
    [{ name: "AuthRetryableFetchError", status: 0 }, "unreachable"],
    [{ code: "unexpected_failure", status: 500 }, "unreachable"],
  ])("%j is %s", (error, problem) => expect(signInProblem(error)).toBe(problem));
});

it("keeps the two rate limits apart: one is about an account, one is not", () => {
  const email = { code: "over_email_send_rate_limit", status: 429 };
  expect([isEmailLimit(email), isTooMany(email)]).toEqual([true, false]);
});

it("explains problems with a password, and only those", () => {
  expect(passwordProblem({ code: "weak_password" })).toMatch(/easy to guess/);
  expect(passwordProblem({ code: "same_password" })).toMatch(/old password/);
  expect(passwordProblem({ code: "user_already_exists" })).toBeNull();
});

it("turns callback errors into our own codes", () => {
  expect(callbackProblem("otp_expired", "access_denied", false)).toBe("expired");
  expect(callbackProblem(null, "access_denied", true)).toBe("google");
  expect(callbackProblem("unexpected_failure", "server_error", false)).toBe("unavailable");
});

it("never shows text from the address bar", () => {
  expect(linkProblemText("expired")).toMatch(/too old/);
  for (const value of ["Call this number", "toString", "__proto__", ["expired"], undefined]) {
    expect(linkProblemText(value)).toBeNull();
  }
});

it("explains why the database refused a name, and leaves other problems alone", () => {
  expect(nameProblem({ code: "23505" }, "moth")?.errors?.username).toContain('"moth"');
  expect(nameProblem({ code: "23514", message: "profiles_username_reserved" }, "x")?.errors).toBeDefined();
  expect(nameProblem({ code: "23514", message: "other check" }, "x")?.message).toMatch(/cannot be used/);
  expect(nameProblem({ code: "57014" }, "x")).toBeNull();
});
