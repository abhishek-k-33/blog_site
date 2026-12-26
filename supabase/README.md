# The v2 database

Everything here is for the new site. It lives in its own schema (a folder for tables) called `blog`.

**The old tables in `public` are not touched.** The migrations do not change, move or delete anything there, and a test checks it. Two small triggers are added to the login table `auth.users`, which the old and new sites share: one makes a profile for every new account, one can refuse new sign-ups when the switch is off.

Nothing here has been run on the live project yet.

## Files

| File | What it is |
|---|---|
| `migrations/..._blog_tables.sql` | Tables, limits and indexes |
| `migrations/..._blog_functions.sql` | Sign-up, claps, views, search, tags |
| `migrations/..._blog_policies.sql` | Who may read and write which rows |
| `migrations/..._blog_admin.sql` | Admin actions, and who may call which function |
| `migrations/..._blog_keep_old_posts.sql` | Old posts stay when a linked account is deleted |
| `migrations/..._blog_post_preview.sql` | A plain-text preview and the length of each post, for the cards |
| `migrations/..._blog_writing.sql` | Saving, publishing, unfinished changes, and the folder for pictures |
| `migrations/..._blog_reactions.sql` | Claps and comments that are sent again count once; speed limits for comments and reports |
| `copy-old-data.sql` | **Draft, do not run yet.** Copies old posts into `blog` at launch (M9) |
| `tests/` | The tests, invented data, and a small stand-in for Supabase (test only) |

## Tables

| Table | What it is for |
|---|---|
| `profiles` | Username, display name, private or not. Everyone can read these |
| `profile_details` | Bio and picture. Hidden when the profile is private |
| `account_pauses` | Paused accounts: they can read but not write |
| `posts` | All posts. Drafts are visible to their owner only, not even to the admin |
| `post_edits` | Changes to a public post that are not published yet. Only the author sees them |
| `tags`, `post_tags` | Tags, and which post has which |
| `comments` | Comments and one level of replies |
| `claps` | How often a person clapped for a post, 1 to 50 |
| `follows`, `bookmarks` | Who follows whom; saved posts (private) |
| `post_views` | Not used yet: no page shows views, so none are counted. The old totals are kept in `posts` |
| `reports` | Reports from users. Only the admin reads them |
| `admins` | The owner's account id. Can only be changed by hand in Supabase |
| `admin_log` | Every admin action. Lines can be added, never changed |
| `site_settings` | One row: sign-ups open, comments open, notice |

Pictures are files in Supabase Storage, in the bucket `post-pictures`, as `<post id>/<random name>`. The site shows them at `/pictures/...`, so posts never hold the address of the Supabase project. Limits: 50 for each post, 1000 for each person.

Things to remember when building the site:

- Save with `save_post()`, not by writing to `posts`. It answers null when the post was saved somewhere else in the meantime. Then nothing was written, and the person must be asked.
- `posts.content` is HTML that a user can write straight through the API. **Clean it every time it is shown.** Comments, titles and names are plain text: show them as text.
- Leave `owner_id`, `author_id`, `user_id` and similar out of inserts. The database fills them in and refuses calls that send them. Adding a report must not ask for the row back, because the reporter may not read it.

## Run the tests

You need Node 22 and podman or docker.

    npm run test:db

It starts a small Postgres 17 without any network, runs everything, prints PASS or FAIL and removes the container. It never connects to Supabase. The first run downloads the Postgres image.

`pnpm test` and `pnpm test:e2e` are separate and test the website.

## Later: put it on the live project

Only the owner does this, and only when we get there.

1. **Make a backup** (Dashboard, Database, Backups, or an export) and try the steps on a separate test project first.
2. In a terminal in this folder's parent: `npx supabase login`, then look at what would happen: `npx supabase db push --remote=<project-ref> --dry-run`. It should list exactly the files in `migrations/`. Run it again without `--dry-run` to apply them.
3. Dashboard, Data API settings, **Exposed schemas**: add `blog`. Do **not** add `blog_private`.
4. Turn on two-step login for the owner account in the new site.
5. Make the owner account the admin. In Dashboard, Authentication, Users, copy your user id. Then in the SQL editor:

       insert into blog.admins (user_id) values ('<your user id>');

   Never put the real id in this repository.
6. Dashboard, Storage: check that the bucket `post-pictures` is there, is public, has a limit of 4 MB and allows only JPEG, PNG, WebP and GIF. The migration makes it. Then write a test draft, add a picture and delete the draft: the picture must be gone from the bucket too.
7. Check that signing up on the old site still works.

### If something goes wrong

If sign-ups fail, remove the two trigger functions; the triggers go with them. This changes nothing else, and a test runs these same lines:

    drop function blog_private.check_signups_open() cascade;
    drop function blog_private.on_auth_user_created() cascade;

After that `blog` and `blog_private` can stay where they are. Dropping them deletes everything written in v2, so do that only on purpose and after a backup.

## The copy script

`copy-old-data.sql` stops with an error unless you confirm it first; the top of the file says how. It only reads the old tables, and either copies everything or nothing. It keeps post ids, so old links work.

- An owner is linked only when the old post has the id of an existing account. The other posts are listed at the end; the admin can link them later. If a linked account is deleted, the old post stays, without an owner.
- Emails and phone numbers are not copied. The old site sometimes hid the author's email inside a post; that is removed from the copy.
- Not copied: claps on responses, view details (only the total), profile cover, location and links, and profile pictures stored as raw data.
- The old site could also keep follows, bookmarks, responses and profiles inside `__SYSTEM_` rows of `posts`. Those rows are skipped. Before launch, check whether they hold anything the real tables do not.

## Adding a migration later

Postgres lets everybody call a new function. So each new function needs `revoke all on function ... from public`, then a grant to exactly the roles that need it. The tests fail if that is forgotten.
