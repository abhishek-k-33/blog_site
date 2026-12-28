-- ############################################################################
-- #  FOR LAUNCH DAY ONLY.                                                   #
-- #  This belongs to milestone M9, after a backup, a rehearsal on a copy of  #
-- #  the database, and the owner's OK.                                       #
-- ############################################################################
--
-- Copies old posts, profiles, follows, bookmarks and responses from `public`
-- into `blog`. It only reads `public`. All or nothing: any error undoes it all.
-- One thing it changes outside `blog`: it takes pictures out of the login data.
--
-- To confirm, run this in the same session first:
--     set miniblogs.copy_confirmed = 'yes';
--
-- Safe to run twice: rows that are already there are left alone. But a post
-- that somebody deleted in v2 would come back, and an old post edited on the
-- old site after the first run is not updated. The same goes for people who
-- deleted their account in v2: their old posts and responses are still in
-- `public`, so a second run would publish them again, now with only a name.
-- So do the real run once, just before launch.
--
-- An owner is linked only when the old author_id is the id of an existing
-- account. Never by name, username or email. The last result lists the rest.

begin isolation level repeatable read;

do $$
begin
  if current_setting('miniblogs.copy_confirmed', true) is distinct from 'yes' then
    raise exception 'Not confirmed. Read the top of copy-old-data.sql first.';
  end if;
end;
$$;

drop table if exists pg_temp.copy_report;
create temp table copy_report (line serial, item text, amount bigint, detail text) on commit preserve rows;

-- Old ids are plain text and may be anything.
create function pg_temp.to_uuid(t text) returns uuid language sql immutable as $$
  select case when btrim(t) ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then btrim(t)::uuid end
$$;

-- The old site stored plain text HTML-escaped ("Tom &amp; Jerry").
create function pg_temp.plain(t text) returns text language sql immutable as $$
  select btrim(replace(replace(replace(replace(replace(replace(coalesce(t, ''),
    '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#39;', ''''), '&#039;', ''''), '&amp;', '&'))
$$;

-- The old site sometimes hid the cover and the author's EMAIL inside the
-- content. Content is public in v2, so these must go.
create function pg_temp.strip_markers(t text) returns text language sql immutable as $$
  select regexp_replace(regexp_replace(coalesce(t, ''),
    '<!--\s*?(?:COVER_IMAGE|AUTHOR_ID|AUTHOR_EMAIL|AUTHOR_USERNAME|AUTHOR):.*?-->', '', 'gi'),
    '<div\s+?data-cover-image=["''][^>]*?>\s*?</div>', '', 'gi')
$$;

create function pg_temp.old_name(t text) returns text language sql immutable as $$
  select case when n !~ '\S' or n ~ '\S@\S' then 'Unknown author' else n end
  from (select btrim(left(btrim(regexp_replace(pg_temp.plain(t), '[[:cntrl:]]+', ' ', 'g')), 200)) as n) s
$$;

-- The old site could also keep follows, bookmarks and responses as JSON in rows of `posts`
-- (__SYSTEM_FOLLOWS__ and so on), next to or instead of the real tables. Both are read.
-- A row that is not a JSON list stops everything: better no copy than one with a hole.
create function pg_temp.system_rows(t text) returns setof jsonb language sql stable as $$
  select e from public.posts p, jsonb_array_elements(p.content::jsonb) e where p.title = t and btrim(p.content) <> ''
$$;
create function pg_temp.to_time(t text) returns timestamptz language plpgsql stable as $$
begin
  return coalesce(t::timestamptz, now());
exception when others then
  return now();
end;
$$;

create temp table all_follows on commit drop as
select follower_id::text, following_id::text, created_at from public.follows
union all
select e ->> 'followerId', e ->> 'followingId', pg_temp.to_time(e ->> 'createdAt')
from pg_temp.system_rows('__SYSTEM_FOLLOWS__') e;

create temp table all_bookmarks on commit drop as
select user_id::text, post_id, created_at from public.bookmarks
union all
select e ->> 'userId', pg_temp.to_uuid(e ->> 'postId'), pg_temp.to_time(e ->> 'createdAt')
from pg_temp.system_rows('__SYSTEM_BOOKMARKS__') e;

create temp table all_responses on commit drop as
select id, post_id, parent_id, author_id::text, author_name, content, quoted_text, is_hidden, claps, created_at, updated_at
from public.responses;
insert into all_responses
select distinct on (id) id, post_id, parent_id, author_id, author_name, content, quoted_text, is_hidden, claps, created_at, created_at
from (
  -- An id that is no uuid gets one that is the same in every run.
  select coalesce(pg_temp.to_uuid(e ->> 'id'), md5('response:' || (e ->> 'id'))::uuid) as id,
         pg_temp.to_uuid(e ->> 'postId') as post_id,
         coalesce(pg_temp.to_uuid(e ->> 'parentId'), md5('response:' || nullif(e ->> 'parentId', ''))::uuid) as parent_id,
         e ->> 'authorId' as author_id, e ->> 'authorName' as author_name, e ->> 'content' as content,
         e ->> 'quotedText' as quoted_text, coalesce(e ->> 'isHidden', 'false') = 'true' as is_hidden,
         case when e ->> 'claps' ~ '^[0-9]{1,6}$' then (e ->> 'claps')::integer else 0 end as claps,
         pg_temp.to_time(e ->> 'createdAt') as created_at
  from pg_temp.system_rows('__SYSTEM_RESPONSES__') e
) r
where id is not null and post_id is not null and not exists (select 1 from public.responses o where o.id = r.id);

-- Profiles: only for existing accounts, and only if not yet changed in v2 -----

do $$
declare
  u record;
  o record;
  v_name text;
  v_username text;
begin
  for u in select a.id, a.raw_user_meta_data as meta from auth.users a
           where not exists (select 1 from blog.profiles p where p.id = a.id) loop
    perform blog_private.ensure_profile(u.id, u.meta);
  end loop;

  for o in
    select p.id, p.created_at, old.data from public.profiles old
    join blog.profiles p on p.id = pg_temp.to_uuid(old.id)
    where p.updated_at = p.created_at
    order by old.updated_at desc, old.id
  loop
    -- Two old rows can point at one account; the newest wins.
    continue when exists (select 1 from blog.profiles where id = o.id and updated_at <> created_at);

    v_name := btrim(left(btrim(regexp_replace(pg_temp.plain(o.data ->> 'name'), '[[:cntrl:]]+', ' ', 'g')), 60));
    update blog.profiles
    set display_name = case when v_name ~ '\S' and v_name !~ '\S@\S' then v_name else display_name end,
        is_private = coalesce(o.data -> 'privacy' ->> 'isPublic', 'true') <> 'true'
    where id = o.id;

    v_username := lower(regexp_replace(coalesce(o.data ->> 'username', ''), '[^A-Za-z0-9_]', '', 'g'));
    begin
      if v_username <> '' then
        update blog.profiles set username = v_username where id = o.id and lower(username) <> v_username;
      end if;
    exception when unique_violation or check_violation then
      insert into copy_report (item, detail)
      values ('Old username taken or not allowed, account keeps its generated one', o.id::text);
    end;

    update blog.profile_details
    set bio = left(pg_temp.plain(o.data ->> 'bio'), 500),
        avatar_url = case when o.data ->> 'avatar' ~ '^(https://|/[^/])' and char_length(o.data ->> 'avatar') <= 2048
                          then o.data ->> 'avatar' end
    where id = o.id and updated_at = o.created_at;
  end loop;
end;
$$;

insert into copy_report (item, amount)
select 'Old profiles in total', count(*) from public.profiles;
insert into copy_report (item, detail)
select 'Old profile without an account, not copied', case when pg_temp.to_uuid(id) is null then 'id is not an account id' else id end
from public.profiles where not exists (select 1 from auth.users u where u.id = pg_temp.to_uuid(profiles.id));
insert into copy_report (item, amount)
select 'Old profile pictures stored as raw data, not copied', count(*)
from public.profiles where data ->> 'avatar' like 'data:%';

-- Login data -----------------------------------------------------------------

-- The old site also saved the profile, with its pictures as raw data, in the login data of the
-- account. All of that travels in the login cookie, so one picture makes every page fail
-- ("494 REQUEST_HEADER_TOO_LARGE"). Everything else in the login data stays.
-- The backup can be the only other place that has the pictures, so make a fresh one just before.
with cleaned as (
  update auth.users u
  set raw_user_meta_data = (
    select coalesce(jsonb_object_agg(key, value), '{}') from jsonb_each(u.raw_user_meta_data)
    where value #>> '{}' not like 'data:%' or value = 'null')
  where jsonb_typeof(u.raw_user_meta_data) = 'object'
    and exists (select 1 from jsonb_each(u.raw_user_meta_data) where value #>> '{}' like 'data:%')
  returning 1
)
insert into copy_report (item, amount) select 'Accounts with pictures taken out of the login data', count(*) from cleaned;
insert into copy_report (item, amount, detail)
select 'STILL TOO MUCH login data: this account cannot use the site', length(raw_user_meta_data::text), id::text
from auth.users where length(raw_user_meta_data::text) > 4000;

-- Posts ----------------------------------------------------------------------

create temp table old_posts on commit drop as
select o.id, u.id as owner_id,
       case when u.id is null then pg_temp.old_name(o.author) end as legacy_author_name,
       coalesce(nullif(pg_temp.plain(o.title), ''), 'Untitled') as title,
       pg_temp.strip_markers(o.content) as content,
       pg_temp.plain(pg_temp.strip_markers(o.excerpt)) as excerpt,
       btrim(coalesce(
         nullif(btrim(o.cover_image), ''),
         substring(o.content from '<!--\s*?COVER_IMAGE:\s*?(\S+?)\s*?-->'),
         substring(o.content from '<div\s+?data-cover-image=["'']([^"'']+?)["'']'))) as cover_url,
       coalesce(s.discussion_closed, false) or coalesce(s.responses_hidden, false) as comments_closed,
       coalesce(s.responses_hidden, false) as comments_hidden,
       greatest(coalesce(o.claps, 0), 0) as claps,
       greatest(coalesce(o.views, 0), 0) as views,
       o.tags, o.created_at
from public.posts o
left join auth.users u on u.id = pg_temp.to_uuid(o.author_id)
left join public.post_settings s on s.post_id = o.id
-- The old site also kept its own state in rows of this table.
where not starts_with(coalesce(o.title, ''), '__SYSTEM_') and coalesce(o.author, '') <> '__SYSTEM__';

create temp table new_posts (id uuid primary key) on commit drop;

with added as (
  insert into blog.posts (id, owner_id, legacy_author_name, title, content, excerpt, cover_url, status,
                          comments_closed, imported, legacy_claps, legacy_views,
                          created_at, updated_at, published_at)
  select id, owner_id, legacy_author_name, title, content, excerpt,
         case when cover_url ~* '^(https?://|/[^/]|data:image/(png|jpe?g|webp|gif);base64,)' then cover_url end,
         'published', comments_closed, true, claps, views, created_at, created_at, created_at
  from old_posts
  on conflict (id) do nothing
  returning id
)
insert into new_posts select id from added;

do $$
declare
  p record;
begin
  -- Only posts added just now, so tags changed in v2 are not put back.
  for p in select o.id, o.tags from old_posts o join new_posts using (id) where o.tags is not null loop
    perform blog_private.add_post_tags(p.id, (
      select coalesce(array_agg(btrim(left(c, 40))), '{}')
      from unnest(p.tags) t, blog_private.clean_tag(pg_temp.plain(t)) c where c is not null));
  end loop;

  if exists (select 1 from old_posts o where not exists (select 1 from blog.posts b where b.id = o.id)) then
    raise exception 'Some old posts were not copied. Nothing was saved.';
  end if;
  if exists (select 1 from blog.posts b join new_posts using (id) where b.content ~* '<!--\s*AUTHOR_EMAIL') then
    raise exception 'An author email is still inside a copied post. Nothing was saved.';
  end if;
end;
$$;

insert into copy_report (item, amount) select 'Old rows in posts', count(*) from public.posts;
insert into copy_report (item, amount)
select 'System rows skipped', (select count(*) from public.posts) - (select count(*) from old_posts);
insert into copy_report (item, amount) select 'Real old posts', count(*) from old_posts;
insert into copy_report (item, amount) select 'Posts added in this run', count(*) from new_posts;
insert into copy_report (item, amount)
select 'Covers stored as raw data (large; move to Storage)', count(*) from old_posts where cover_url ~* '^data:';
insert into copy_report (item, detail)
select 'Cover address not usable, left out', id::text from old_posts
where cover_url <> '' and cover_url !~* '^(https?://|/[^/]|data:image/(png|jpe?g|webp|gif);base64,)';
insert into copy_report (item, detail)
select 'Post without a known owner', id::text from old_posts where owner_id is null order by created_at;

-- Follows and bookmarks ------------------------------------------------------

with added as (
  insert into blog.follows (follower_id, following_id, created_at)
  select a.id, b.id, min(o.created_at)
  from all_follows o
  join blog.profiles a on a.id = pg_temp.to_uuid(o.follower_id)
  join blog.profiles b on b.id = pg_temp.to_uuid(o.following_id)
  where a.id <> b.id
  group by a.id, b.id
  on conflict do nothing returning 1
)
insert into copy_report (item, amount, detail)
select 'Follows added', count(*), 'of ' || (select count(*) from all_follows) || ' old rows' from added;

with added as (
  insert into blog.bookmarks (user_id, post_id, created_at)
  select a.id, p.id, min(o.created_at)
  from all_bookmarks o
  join blog.profiles a on a.id = pg_temp.to_uuid(o.user_id)
  join blog.posts p on p.id = o.post_id
  group by a.id, p.id
  on conflict do nothing returning 1
)
insert into copy_report (item, amount, detail)
select 'Bookmarks added', count(*), 'of ' || (select count(*) from all_bookmarks) || ' old rows' from added;

-- Responses become comments. Deeper replies move up to the first level. -------

create temp table old_comments on commit drop as
with recursive tree as (
  select r.id, r.post_id, r.id as top_id from all_responses r
  where not exists (select 1 from all_responses p where p.id = r.parent_id and p.post_id = r.post_id)
  union all
  select r.id, r.post_id, t.top_id from all_responses r
  join tree t on t.id = r.parent_id and t.post_id = r.post_id
)
select r.id, r.post_id, nullif(t.top_id, r.id) as parent_id, u.id as author_id,
       case when u.id is null then pg_temp.old_name(r.author_name) end as legacy_author_name,
       nullif(pg_temp.plain(r.quoted_text), '') as legacy_quote,
       pg_temp.plain(r.content) as body,
       coalesce(r.is_hidden, false) or p.comments_hidden as hidden,
       r.created_at, r.updated_at
from all_responses r
join old_posts p on p.id = r.post_id
left join tree t on t.id = r.id
left join auth.users u on u.id = pg_temp.to_uuid(r.author_id);

-- The old updated_at also changed with every clap. Here it would make a comment say "edited".
insert into blog.comments (id, post_id, author_id, legacy_author_name, legacy_quote, body, hidden_at, hidden_by_author, created_at, updated_at)
select id, post_id, author_id, legacy_author_name, legacy_quote, body,
       case when hidden then updated_at end, hidden and updated_at is not null, created_at, created_at
from old_comments where parent_id is null and body ~ '\S'
on conflict (id) do nothing;

insert into blog.comments (id, post_id, parent_id, author_id, legacy_author_name, legacy_quote, body, hidden_at, hidden_by_author, created_at, updated_at)
select o.id, o.post_id, p.id, o.author_id, o.legacy_author_name, o.legacy_quote, o.body,
       case when o.hidden then o.updated_at end, o.hidden and o.updated_at is not null, o.created_at, o.created_at
from old_comments o
left join blog.comments p on p.id = o.parent_id and p.post_id = o.post_id and p.parent_id is null
where o.parent_id is not null and o.body ~ '\S'
on conflict (id) do nothing;

insert into copy_report (item, amount, detail)
select 'Responses now in v2', count(*), 'of ' || (select count(*) from all_responses) || ' old rows'
from blog.comments c join old_comments o using (id);
insert into copy_report (item, detail)
select 'Response without a known author', id::text from old_comments where author_id is null;
insert into copy_report (item, amount)
select 'Old claps on responses, not copied', coalesce(sum(claps), 0) from all_responses;

commit;

-- Last, so that every tool shows it.
select item, amount, detail from copy_report order by line;
