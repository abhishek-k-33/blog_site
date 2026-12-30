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
| `migrations/..._blog_keep_old_posts.sql` | Posts with an old author's name (`legacy_author_name`) stay when a linked account is deleted |
| `migrations/..._blog_post_preview.sql` | A plain-text preview and the length of each post, for the cards |
| `migrations/..._blog_writing.sql` | Saving, publishing, unfinished changes, and the folder for pictures |
| `migrations/..._blog_reactions.sql` | Claps and comments that are sent again count once; speed limits for comments and reports |
| `migrations/..._blog_account.sql` | Saving the profile, and which pictures go when an account is deleted |
| `migrations/..._blog_admin_pages.sql` | What the admin tab reads, and newer versions of some admin actions |
| `copy-old-data.sql` | **Only on launch day.** Copies old posts into `blog` at launch (M9) |
| `backup.sh` | Makes a backup of the live database on your own computer. Only reads |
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
| `reports` | Reports from users. The admin reads them through a function that leaves out who sent them. Nobody can look that up through the site or its data address, only in the Supabase dashboard |
| `admins` | The owner's account id. Can only be changed by hand in Supabase |
| `admin_log` | Every admin action. Lines can be added, never changed |
| `site_settings` | One row: sign-ups open, comments open, notice |

Pictures are files in Supabase Storage, in the bucket `post-pictures`, as `<post id>/<random name>`. The site shows them at `/pictures/...`, so posts never hold the address of the Supabase project. Limits: 50 for each post, 1000 for each person.

Things to remember when building the site:

- Save with `save_post()`, not by writing to `posts`. It answers null when the post was saved somewhere else in the meantime. Then nothing was written, and the person must be asked.
- `posts.content` is HTML that a user can write straight through the API. **Clean it every time it is shown.** Comments, titles and names are plain text: show them as text.
- Leave `owner_id`, `author_id`, `user_id` and similar out of inserts. The database fills them in and refuses calls that send them. Adding a report must not ask for the row back, because the reporter may not read it.

## Run the tests

You need Node 22 and podman or docker. The browser tests also need `openssl`, and no internet once the images are there.

    npm run test:db

It starts a small Postgres 17 without any network, runs everything, prints PASS or FAIL and removes the container. It never connects to Supabase. The first run downloads the Postgres image.

`pnpm test` and `pnpm test:e2e` are separate and test the website.

## Later: put it on the live project

Only the owner does this, and only when we get there.

1. **Make a backup** with `bash supabase/backup.sh`. It only reads the live database, asks for the password without showing it, and puts the file in `~/miniblogs-backup`. Then try the steps on a copy first.
2. In a terminal in this folder's parent: `npx supabase login`, then look at what would happen: `npx supabase db push --remote=<project-ref> --dry-run`. It should list exactly the files in `migrations/`. Run it again without `--dry-run` to apply them.
3. Dashboard, Data API settings, **Exposed schemas**: add `blog`. Do **not** add `blog_private`.
4. Dashboard, Authentication, **Multi-Factor**: set **TOTP (App Authenticator)** to **Enabled** and save. This is for the whole project, so for every account, not only yours. It is on only until the end of step 5.
5. Make the owner account the admin, and set up two-step login **right after it, in one go**. Until the first phone is there, whoever is signed in to this account could add their own phone by talking to Supabase directly. So first change the password of the account (or, with Google only, check the security of the Google account) and sign out everywhere. Then, in Dashboard, Authentication, Users, copy your user id. Then in the SQL editor:

       insert into blog.admins (user_id) values ('<your user id>');

   Never put the real id in this repository. Then, in the new site:
   - Sign in, open your own page and press **Admin**. The button is only there for the admin. If it is missing, check the id.
   - Prove who you are, scan the picture with the app, and type the code.
   - In the admin tab, open **Two-step login** and add a second device, such as an old phone or a tablet.
   - Check that only your phones are there. This only reads:

         select friendly_name, status, created_at from auth.mfa_factors
         where user_id = (select user_id from blog.admins);

   - **Do not skip this:** go back to Dashboard, Authentication, Multi-Factor, set **TOTP (App Authenticator)** to **Verify Enabled** and save. Codes are still checked, but nobody can add a phone any more. Otherwise somebody with a stolen login of *any* account can add their own phone to it by talking to Supabase directly, and then its owner cannot change the password or the email address any more. When you want to add a phone yourself, choose Enabled for a moment, and Verify Enabled again right after. **Never choose Disabled**: the admin could not get in.
   - Check that nobody else got a phone in the meantime. This only reads, and should give no rows:

         select f.user_id, p.username, f.friendly_name, f.created_at
         from auth.mfa_factors f left join blog.profiles p on p.id = f.user_id
         where f.user_id not in (select user_id from blog.admins);

     If there is one, see "Somebody has a phone that is not theirs" below.
6. Dashboard, Storage: check that the bucket `post-pictures` is there, is public, has a limit of 4 MB and allows only JPEG, PNG, WebP and GIF. The migration makes it. Then write a test draft, add a picture and delete the draft: the picture must be gone from the bucket too.
7. Check that signing up on the old site still works.
8. **Before you switch on deleting accounts**, look at what hangs on the login table in the live database. This only reads:

       select conrelid::regclass as "table", conname as "rule",
              case confdeltype when 'c' then 'CASCADE: rows are deleted too'
                               when 'n' then 'SET NULL: rows stay'
                               when 'd' then 'SET DEFAULT: rows stay'
                               else 'blocks the deletion' end as "when an account is deleted"
       from pg_constraint
       where contype = 'f' and confrelid = 'auth.users'::regclass
       order by 3, 1;

       select tgname as "trigger", tgfoid::regprocedure as "function"
       from pg_trigger where tgrelid = 'auth.users'::regclass and not tgisinternal;

   Expected in the first list: tables that start with `auth.`, and `blog.profiles`. If a table in `public` is there with CASCADE, **stop**: deleting an account would delete old data. If one is there with "blocks the deletion", nothing is lost, but people of the old site cannot delete their account. The schema file in this repository has neither, but the live database may be different. The second list should have only `blog_check_signups_open` and `blog_on_auth_user_created`; read what any other one does.
9. Dashboard, Authentication, check three switches. The tests run with the same settings.
   - Sign In / Providers, Email, **Require current password when updating**: on. The site asks for the current password itself, but somebody with a stolen login could go around the site. This does not stop "Forgot password": a login from such a link is let through.
   - Sign In / Providers, Email, **Secure email change**: on. Then a new address needs a link from the old mailbox too, so a stolen login alone cannot take the account.
   - Sign In / Providers, **Allow manual linking**: off. The site does not use it, and with it a stolen login could add another Google account to somebody's account, and get in with that from then on.
10. In Vercel, Settings, Functions, check that **Fluid compute** is on. Settings may run for up to 300 seconds, the most on the free plan, and that needs it.
11. In Vercel, Settings, Environment Variables, add `SUPABASE_SERVICE_ROLE_KEY` with the secret key, marked as sensitive. **Do this only after the backup of step 1 and the checks of steps 8 and 9.** Until then the site works and says that deleting is not possible right now. Then make a test account with a post and a picture, delete it in Settings, and check that the login and the picture are gone. "Delete forever" in the admin tab needs the same key.
12. Decide when the old tables in `public` can go. Until then they still hold the old posts, profiles, responses and email addresses of people who deleted their account here, and the privacy page says so. When they are removed, update the privacy page (`app/(site)/privacy/page.tsx`).

### Launch day

The live site is what is on `main`. Until step 4 visitors notice nothing.

1. Vercel, Environment Variables: `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are there for **Production**, with the values that Preview uses. `SITE_URL` is there for Production too, with the main address (`https://...`, no path). A site that is already online keeps the values it was built with, so this changes nothing yet.
2. A fresh backup: `bash supabase/backup.sh`.
3. Run `copy-old-data.sql` once, and read its report. Compare the number of posts. Open the posts on the preview.
4. When the owner says yes: merge `v2` into `main`. Vercel builds it and puts it on the live address.
5. On the live address: read a post, sign in with an email address and with Google, write a draft with a picture and delete it, open the admin tab.

**Going back:** in Vercel, Deployments, choose the last one of the old site and press Instant Rollback. The old site is back within a minute, with its own tables, which the new site never changes. What people wrote on the new site stays in `blog`, but the old site does not show it.

### If something goes wrong

If sign-ups fail, remove the two trigger functions; the triggers go with them. This changes nothing else, and a test runs these same lines:

    drop function blog_private.check_signups_open() cascade;
    drop function blog_private.on_auth_user_created() cascade;

After that `blog` and `blog_private` can stay where they are. Dropping them deletes everything written in v2, so do that only on purpose and after a backup.

### The admin lost the phone

Use the second device: sign in with it, open Two-step login in the admin tab and remove the lost phone. If the lost phone was also signed in to the site, change the password too. A login that is open already can last up to an hour.

Without a second device, only somebody who can open the Supabase dashboard can help. That is on purpose.

1. Dashboard, Authentication, Users, open your account, and remove its MFA factors. If the button is not there, this does the same in the SQL editor. It removes the phones and ends every login of the admin's account, and nothing else:

       delete from auth.mfa_factors where user_id = (select user_id from blog.admins);
       delete from auth.sessions where user_id = (select user_id from blog.admins);

2. Dashboard, Authentication, Multi-Factor: set TOTP (App Authenticator) to **Enabled**, so that a new phone can be added.
3. Sign in on the site **at once**, press Admin and set up the new phone. Until then the account is without its second step.
4. Set TOTP (App Authenticator) back to **Verify Enabled**.

Because this works, protect the Supabase account itself with two-step login, on more than one device.

### Somebody has a phone that is not theirs

Only the admin uses two-step login here. If another person writes that the site speaks of "an extra sign-in step" when they change their password or email address, somebody else has probably been in their account and added a phone.

1. Make sure that you talk to the real person: they should write from the email address of the account.
2. Find the account in Dashboard, Authentication, Users, and copy its user id. Then in the SQL editor (it removes every phone of this account and signs it out everywhere, and nothing else):

       delete from auth.mfa_factors where user_id = '<the user id>';
       delete from auth.sessions where user_id = '<the user id>';

3. Tell the person to use "Forgot it?" on the sign-in page and to choose a new password at once.
4. Check that TOTP (App Authenticator) is on **Verify Enabled**, so that it cannot happen again.

### What two-step login does not stop

- The site refuses to remove the last phone. Supabase itself does not: somebody who is signed in with a code and talks to it directly can remove it. Two phones removed at the very same moment, in two windows, can also both go. The site then says so in red, with a link to set up a new one. In both cases the password (or Google) alone opens the way to the admin tab until there is a phone again, and with Verify Enabled a new one needs steps 2 to 4 of "The admin lost the phone".
- The admin can find out that some draft uses a certain tag, but not whose draft: a tag that is only on drafts is not in the list, but renaming another tag to it is refused, and merging into it works.

- Somebody with the password can try codes. Supabase allows only a few tries a minute from one address.
- A code can be used again for about a minute.
- After a phone is removed or a login is ended, a pass that was given out before still works until it runs out, at most an hour.

### Pictures that stayed behind

When an account is deleted but the storage did not answer at the end, the person is told, and the server log has a line with `the account is gone but pictures are left`. This finds such files at any time. It only reads:

    select o.name, o.owner_id, o.created_at
    from (select distinct owner_id from storage.objects
          where bucket_id = 'post-pictures' and owner_id is not null) f
    cross join lateral blog_private.pictures_to_remove(f.owner_id::uuid) as left_over(file)
    join storage.objects o on o.bucket_id = 'post-pictures' and o.name = left_over.file
    where not exists (select 1 from auth.users u where u.id::text = f.owner_id);

Pictures that old posts need are not in the list. Remove the files in Dashboard, Storage, not with SQL.

## The copy script

`copy-old-data.sql` stops with an error unless you confirm it first; the top of the file says how. It only reads the old tables, and either copies everything or nothing. It keeps post ids, so old links work.

- An owner is linked only when the old post has the id of an existing account. The other posts are listed at the end; the admin can link them later. If an account is deleted, the posts that the admin linked later stay, without an owner, because they keep the old author's name. Posts that were linked by the copy itself have no such name, and are deleted with the account.
- Emails and phone numbers are not copied. The old site sometimes hid the author's email inside a post; that is removed from the copy.
- Not copied: claps on responses, view details (only the total), profile cover, location and links, and profile pictures stored as raw data.
- The old site also saved the profile with its pictures in the login data of an account. All of that travels in the login cookie, and with one picture every page of the new site fails with `494 REQUEST_HEADER_TOO_LARGE`. The copy takes such pictures out, for all accounts. **Make a fresh backup just before the copy**: it can be the only other place that has them.
- The old site could also keep follows, bookmarks and responses as JSON inside `__SYSTEM_` rows of `posts`. These are copied too, once each. The rows for profiles and view details are skipped: at the rehearsal the profiles were the same as in the real table.

## Adding a migration later

Postgres lets everybody call a new function. So each new function needs `revoke all on function ... from public`, then a grant to exactly the roles that need it. The tests fail if that is forgotten.
