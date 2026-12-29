# miniblogs v2: plan

Status: M0 to M9 done. The new site is live since 28 December 2026. The old tables are still there; the owner decides when they go.

## Goal

A fast, good-looking blog where anyone can read, and signed-in people can write, save, clap and comment. It replaces the old site at the same address, with old posts and logins still working.

## Fixed rules

1. **Old posts are never deleted** by the move or by any script. They are copied. Deleting happens only when the owner asks for it.
2. Old database tables stay as they are until the owner says otherwise.
3. The secret Supabase key is used only on the server. A test fails if it reaches a page.
4. Ownership is always decided by account ID, never by name.
5. `main` is the live site. All work goes into it by pull request, after the checks are green.

## Decisions

| Topic | Decision |
|---|---|
| Look | "Mero's Paper Desk", see `design/DESIGN.md` |
| Logo | Mero, the cat from the owner's portfolio |
| Clap icon | Two paws |
| Greeting on home | Signed-out visitors only |
| Who can write | Anyone who signs up |
| Old posts | All copied to v2 |
| Admin | One owner account only |
| Hidden posts | The author still sees their own hidden post and the reason |
| Later, not in v2 launch | "Let people follow me" switch, "Hide from search engines" switch, holding suspicious comments |

**Kept:** email and Google login, posts, tags, search, profiles, follows, bookmarks, claps, comments, dark mode, data export.
**Added:** drafts, reading without login, reports, admin tab.
**Dropped:** earnings, phone numbers, local-file storage, settings that did nothing.

## Tech stack

| Part | Choice |
|---|---|
| Website | Next.js (App Router), TypeScript, Tailwind |
| Database, login, images | Supabase (Postgres, Auth, Storage) with `@supabase/ssr` |
| Editor | Tiptap |
| Input checks | Zod |
| Tests | Vitest, Playwright, database rule tests |
| Test runs | GitHub Actions |
| Hosting | Vercel |

## Architecture

    Browser -> Next.js on Vercel -> Supabase
               checks the input      checks who is allowed

- The database rules (row-level security) are the real guard. Server checks come on top.
- Every request gets its own Supabase connection. Nothing about a user is shared between requests.
- The secret key is used for account deletion and for admin actions that need it, in one server-only file.
- Post content is cleaned each time it is shown, because a user could write to Supabase directly.

### Data

New tables live in their own schema beside the old ones.

| Table | Main rule |
|---|---|
| `profiles` | Unique username; no email stored; private means private |
| `posts` | Owner is an account ID; drafts visible only to the owner; admin can hide |
| `tags`, `post_tags` | Only the post's owner changes its tags; admin can rename or merge |
| `comments` | Edit or delete your own; the post's author or admin can hide |
| `claps` | Login needed; at most 50 per person per post |
| `follows`, `bookmarks` | One row each; bookmarks are private |
| `post_views` | Not used yet: no page shows views, so none are counted. Old totals are kept |
| `reports` | Any signed-in user can add one; only admin reads them |
| `admins` | Holds the owner's account ID; cannot be changed from the website |
| `admin_log` | Every admin action; can be added to, not edited |
| `site_settings` | Sign-ups, comments, notice; only admin changes them |

Posts copied without a known owner have an empty owner. They show normally, nobody can edit them, and admin can link them to an account.

### Admin access

- Checked on the server for every page and action, and again by the database.
- Everyone else gets the normal "page not found".
- Two-step login (phone code) is required for the owner account.
- Hide and restore are the normal actions. "Delete forever" is separate and asks for the post's title.
- Admin cannot read other people's private drafts.

## Milestones

| # | What | Done when |
|---|---|---|
| M0 | Emergency fix on the old site | Done 2026-12-25: fix live, key replaced, old key deleted, owner saw nothing strange |
| M1 | Design | Main screens drawn; look approved |
| M2 | Database: tables, rules, tests | Done: merged, tests pass. Not yet on a real Supabase project |
| M3 | New app, automatic checks, login | Sign up, log in, reset password and log out work on localhost (done, merged). Google and real emails are tested just before launch |
| M4 | Reading: home, posts, tags, search, profiles, link previews | Done, merged: a signed-out visitor can use it all on phone and desktop, on localhost with sample posts. Claps and comments are shown, but not yet to be changed (M6) |
| M5 | Writing: one editor, drafts, autosave, images | Done, merged: draft to published to edited to deleted works on phone and desktop, on localhost, without losing text |
| M6 | Claps, comments, follows, bookmarks, reports | Done, merged: each works with two test users on localhost, and two actions at once lose nothing |
| M7 | Settings, privacy, export, account deletion | Done, merged: deleting an account removes its login, posts and images, after a clear warning. Old posts without a known author stay, also when they were linked to the account later; old posts of a known account go with it (decided by the owner, 2026-12-27). Works on localhost with a real login server. Real Google and the live project are tested just before launch |
| M8 | Admin tab | Done, merged: every section works for the owner after two-step login, on localhost with a real login server; everybody else gets the ordinary "page not found", and the database refuses the action. Two-step login on the live project is set up just before launch |
| M9 | Move and launch | Done, live. Backup made, copy rehearsed, `account_summary`, `account_pictures`, `deleted_post_pictures` and the admin lists timed on the rehearsal copy, post counts match, old links work, owner approves the preview |

Order: M2 and M3 first. M4 to M7 follow. M8 needs M6. Every pull request is reviewed before the owner merges it.

## Risks

| Risk | Handling |
|---|---|
| The old key was used by someone before it was deleted | Check the logs, review the data before copying |
| Old posts have no owner ID | Copy them without an owner; link them in admin; never guess by name |
| Data is lost in the move | Backup, rehearsal, old tables kept |
| Google login breaks on the new site | Tested on the live project just before launch, after a backup |
| The old site's remaining bugs (fake claps, private profiles) | Fixed by v2, not patched twice |
| The project grows too big | New ideas wait until after launch |
