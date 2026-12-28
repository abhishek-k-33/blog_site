import { z } from "zod";

/** Input checks for the sign-in forms. Messages say how to fix the field. */

const email = z
  .string()
  .trim()
  .max(254, "That email address is too long.")
  .pipe(z.email("Write an email address, like you@example.com."));

export const PASSWORD_MIN = 8;
const newPassword = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`)
  // The login server uses bcrypt, which cannot take more.
  .refine((value) => new TextEncoder().encode(value).length <= 72, "Use at most 72 characters.");

export const signInInput = z.object({ email, password: z.string().min(1, "Write your password.") });
export const signUpInput = z.object({ email, password: newPassword });
export const emailInput = z.object({ email });
export const newPasswordInput = z.object({ password: newPassword });

/** The same list and rules as the checks on blog.profiles. The database has the last word. */
const RESERVED = new Set([
  "admin",
  "administrator",
  "moderator",
  "support",
  "staff",
  "system",
  "root",
  "miniblogs",
  "mero",
  "official",
  "owner",
]);
export const RESERVED_MESSAGE = "That username is kept for the site. Try another.";

export const nameInput = z.object({
  username: z
    .string()
    .trim()
    .min(3, "Use at least 3 characters.")
    .max(30, "Use at most 30 characters.")
    .regex(/^[A-Za-z0-9_]+$/, "Use only letters without accents, numbers and _.")
    .refine((name) => !RESERVED.has(name.toLowerCase()), RESERVED_MESSAGE),
  displayName: z
    .string()
    .trim()
    .min(1, "Write the name people will see.")
    .max(60, "Use at most 60 characters.")
    .refine((name) => !/\p{Cc}/u.test(name), "Write the name on one line.")
    .refine((name) => !/\S@\S/.test(name), "Do not use your email address. Everyone can see this name."),
});

export const BIO_MAX = 500;
export const profileInput = nameInput.extend({
  bio: z
    .string()
    // Browsers send line ends in a form as two signs. NUL is the one sign Postgres cannot keep.
    .transform((text) => text.replace(/\r\n?/g, "\n").replaceAll("\0", "").trim())
    .refine((text) => [...text].length <= BIO_MAX, `Use at most ${BIO_MAX} characters.`),
});

const currentPassword = z.string().min(1, "Write your password.");
export const changeEmailInput = z.object({ newEmail: email, emailPassword: currentPassword });
export const changePasswordInput = z.object({ currentPassword, newPassword });

/** A username the database made up, so nobody has picked one yet. */
export const isRandomUsername = (username: string) => /^user_[0-9a-f]{12}$/.test(username);

export type FieldErrors = Record<string, string>;

/** Reads a form with a schema: the clean values, or one message per field. */
export function readForm<T extends z.ZodType>(
  schema: T,
  form: FormData,
): { ok: true; data: z.output<T> } | { ok: false; errors: FieldErrors } {
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (parsed.success) return { ok: true, data: parsed.data };
  const errors: FieldErrors = {};
  for (const issue of parsed.error.issues) errors[String(issue.path[0])] ??= issue.message;
  return { ok: false, errors };
}
