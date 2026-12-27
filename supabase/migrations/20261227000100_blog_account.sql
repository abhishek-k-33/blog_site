-- miniblogs v2: settings, "Download my data", and deleting an account.
--
-- Deleting the login itself is done by the login server. Everything in blog.* goes with it
-- in the same step (on delete cascade), except posts that keep an old author's name: see
-- keep_old_posts(). Only the
-- picture files have to be removed one by one, by the website. The functions here say which.

set lock_timeout = '5s';

-- Settings -------------------------------------------------------------------

-- Both tables or neither. Runs with the caller's own rights, so the policies and limits of
-- the two tables decide.
create function blog.save_profile(p_username text, p_display_name text, p_bio text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update blog.profiles set username = p_username, display_name = p_display_name
  where id = (select auth.uid());
  if not found then
    raise exception 'You cannot do this' using errcode = '42501';
  end if;
  update blog.profile_details set bio = p_bio where id = (select auth.uid());
  if not found then
    raise exception 'You cannot do this' using errcode = '42501';
  end if;
end;
$$;

-- Your data ------------------------------------------------------------------

-- The caller's own pictures, in order, at most 500 after the given one. With the caller's
-- own rights: the rule "Find your own pictures" decides.
create function blog.my_pictures(p_after text default '')
returns setof text
language sql stable
set search_path = ''
as $$
  select o.name from storage.objects o
  where o.bucket_id = 'post-pictures' and o.owner_id = (select auth.uid())::text
    and o.name collate "C" > p_after
  order by o.name collate "C"
  limit 500
$$;

-- Deleting an account --------------------------------------------------------

-- Every picture id in a text. A file is kept when its id is found here, so this finds too
-- much rather than too little: anywhere in the text, however the address around it is
-- written. The second look is for signs of the id itself that are written in another way
-- (&#45; or &#x2d; or %2d for a "-"), or that have a line break between them.
create function blog_private.picture_ids(p_text text)
returns setof text
language plpgsql immutable
set search_path = ''
as $$
declare
  c_id constant text := '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
  v_text text;
  v_sign text;
  v_code integer;
begin
  return query select lower(m[1]) from regexp_matches(p_text, '(' || c_id || ')', 'gi') m;

  -- Pictures stored as text can be megabytes long, and hold no address.
  v_text := regexp_replace(p_text, '[A-Za-z0-9+/]{200,}', ' ', 'g');
  -- "&amp;#45;" is "&#45;" that was made safe once more.
  v_text := replace(v_text, '&amp;', '&');
  foreach v_code in array array[9, 10, 13, 45] || array(select generate_series(48, 57))
                          || array(select generate_series(65, 70)) || array(select generate_series(97, 102)) loop
    v_sign := case when v_code < 45 then '' else chr(v_code) end;
    v_text := regexp_replace(v_text,
      '&#0*' || v_code || ';?|&#x0*' || to_hex(v_code) || ';?|%' || lpad(to_hex(v_code), 2, '0'), v_sign, 'gi');
  end loop;
  v_text := regexp_replace(v_text, '&(?:Tab|NewLine);|[\t\r\n]', '', 'g');
  return query select lower(m[1]) from regexp_matches(v_text, '(' || c_id || ')', 'gi') m;
end;
$$;

-- "Old posts" here are the posts that keep the name of an author from the first site
-- (legacy_author_name). They stay when an account is deleted, see keep_old_posts(). Posts
-- that were copied for a known account have no such name, and go like any other post.
--
-- Every picture a person added, except those that old posts need: a picture stays when its
-- folder belongs to an old post, or when the text or cover of any old post holds its id.
-- Found by who added it, so pictures of deleted posts are in the list too.
create function blog_private.pictures_to_remove(p_user_id uuid)
returns setof text
language sql stable security definer
set search_path = ''
as $$
  with mine as materialized (
    select o.name from storage.objects o
    where o.bucket_id = 'post-pictures' and o.owner_id = p_user_id::text
  ), shown as materialized (
    select distinct found.id
    from blog.posts p, blog_private.picture_ids(p.content || ' ' || coalesce(p.cover_url, '')) found(id)
    where p.legacy_author_name is not null
      and exists (select 1 from mine) -- reading every old post takes time
  )
  select m.name from mine m
  where not exists (select 1 from shown s where s.id = lower(left(split_part(m.name, '/', 2), 36)))
    and not exists (select 1 from blog.posts p
                    where p.legacy_author_name is not null and p.id::text = split_part(m.name, '/', 1))
$$;

-- For the server's secret key only: the next 500 files to remove. Also works after the
-- account is gone, to find a file that arrived at the last moment.
create function blog.account_pictures(p_user_id uuid)
returns setof text
language sql stable security definer
set search_path = ''
as $$
  select name from blog_private.pictures_to_remove(p_user_id) name order by name limit 500
$$;

-- What goes and what stays when the caller deletes their account. Counts only.
create function blog.account_summary()
returns table (
  is_owner       boolean, -- the admin account, which cannot be deleted on the website
  posts          bigint,
  moved_posts    bigint,  -- how many of them came from the first site
  drafts         bigint,
  other_comments bigint,  -- by other people, under the posts that go
  old_posts      bigint,  -- stay, without an owner
  comments       bigint,
  kept_replies   bigint,  -- by other people, under this person's comments elsewhere
  claps          bigint,  -- posts clapped for
  saved          bigint,
  follows        bigint,  -- in both directions
  pictures       bigint)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_id uuid := (select auth.uid());
begin
  if v_id is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  return query
    with gone as (
      select p.id, p.status, p.imported from blog.posts p where p.owner_id = v_id and p.legacy_author_name is null
    )
    select
      exists (select 1 from blog.admins a where a.user_id = v_id),
      (select count(*) from gone g where g.status = 'published'),
      (select count(*) from gone g where g.status = 'published' and g.imported),
      (select count(*) from gone g where g.status = 'draft'),
      (select count(*) from blog.comments c join gone g on g.id = c.post_id
       where c.author_id is distinct from v_id),
      (select count(*) from blog.posts p where p.owner_id = v_id and p.legacy_author_name is not null),
      (select count(*) from blog.comments c where c.author_id = v_id),
      (select count(*) from blog.comments r join blog.comments c on c.id = r.parent_id
       where c.author_id = v_id and r.author_id is distinct from v_id
         and not exists (select 1 from gone g where g.id = r.post_id)),
      (select count(*) from blog.claps c where c.user_id = v_id),
      (select count(*) from blog.bookmarks b where b.user_id = v_id),
      (select count(*) from blog.follows f where v_id in (f.follower_id, f.following_id)),
      (select count(*) from blog_private.pictures_to_remove(v_id));
end;
$$;

-- Does the caller have a password? The login server does not say so in a direct way, and its
-- list of ways to sign in can miss a password that was added to a Google account.
create function blog.has_password()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select u.encrypted_password <> '' from auth.users u where u.id = (select auth.uid())), false)
$$;

-- Who may call what ----------------------------------------------------------

revoke all on function
  blog.save_profile(text, text, text),
  blog.my_pictures(text),
  blog_private.picture_ids(text),
  blog_private.pictures_to_remove(uuid),
  blog.account_pictures(uuid),
  blog.account_summary(),
  blog.has_password()
from public, anon, authenticated, service_role;

grant execute on function
  blog.save_profile(text, text, text),
  blog.my_pictures(text),
  blog.account_summary(),
  blog.has_password()
to authenticated;

grant execute on function blog.account_pictures(uuid) to service_role;

reset lock_timeout;
