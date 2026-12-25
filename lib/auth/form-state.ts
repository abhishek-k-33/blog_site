import type { FieldErrors } from "./inputs";

/** What a form gets back when it did not lead to a new page. */
export type FormState = {
  errors?: FieldErrors;
  /** A problem with the whole form. */
  message?: string;
  /** Good news, on the "check your email" page. */
  done?: string;
  /** What the visitor typed, so it is still there. Never a password. */
  values?: Record<string, string>;
  /** Right password, but the email address is not confirmed yet. */
  unconfirmed?: boolean;
};
export const EMPTY: FormState = {};
