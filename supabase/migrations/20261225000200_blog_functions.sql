-- miniblogs v2, part 2 of 4: helper functions, triggers, functions for users.
--
-- SECURITY DEFINER functions skip row-level security, so each one checks the
-- caller itself. All have an empty search_path and fully qualified names.
-- Who may call what is set at the end of part 4.

set lock_timeout = '5s';

-- Who is asking? -------------------------------------------------------------

-- The admins table AND a session that passed two-step login (aal2).
create function blog.is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
     and exists (select 1 from blog.admins a where a.user_id = (select auth.uid()))
$$;

-- Signed in with a real, not paused account.
create function blog_private.can_write()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') <> 'true'
     and exists (select 1 from blog.profiles p where p.id = (select auth.uid()))
     and not exists (select 1 from blog.account_pauses a where a.user_id = (select auth.uid()))
$$;

-- The same rule as the SELECT policies on blog.posts (part 3), for use inside
-- SECURITY DEFINER functions. Change both together; a test compares them.
create function blog_private.can_read_post(p_post_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
cost 500
as $$
  select exists (
    select 1
    from blog.posts p
    left join blog.profiles o on o.id = p.owner_id
    where p.id = p_post_id
      and (
        p.owner_id = (select auth.uid())
        or (p.status = 'published' and p.hidden_at is null
            and (p.owner_id is null or not o.is_private))
        or (p.status = 'published' and blog.is_admin())
      )
  )
$$;

-- Readable, published and not hidden: can be clapped, viewed, reported.
create function blog_private.can_react_to_post(p_post_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select blog_private.can_read_post(p_post_id)
     and exists (select 1 from blog.posts p
                 where p.id = p_post_id and p.status = 'published' and p.hidden_at is null)
$$;

create function blog_private.can_comment_on(p_post_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select blog_private.can_react_to_post(p_post_id)
     and exists (select 1 from blog.posts p where p.id = p_post_id and not p.comments_closed)
     and exists (select 1 from blog.site_settings s where s.comments_open)
$$;

-- Sign-up --------------------------------------------------------------------

-- Gives an account its profile. A wished username or name is used when it is
-- valid and free; otherwise a random username is made. Email is never used.
create function blog_private.ensure_profile(p_user_id uuid, p_meta jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_username text := btrim(p_meta ->> 'username');
  v_name     text := btrim(left(btrim(regexp_replace(
                       coalesce(p_meta ->> 'display_name', ''), '[[:cntrl:]]+', ' ', 'g')), 60));
begin
  if v_name !~ '\S' or v_name ~ '\S@\S' then
    v_name := null;
  end if;

  for attempt in 1..20 loop
    if exists (select 1 from blog.profiles where id = p_user_id) then
      return;
    end if;
    if attempt > 1 or v_username is null or v_username !~ '^[A-Za-z0-9_]{3,30}$' then
      v_username := 'user_' || left(replace(gen_random_uuid()::text, '-', ''), 12);
    end if;
    begin
      insert into blog.profiles (id, username, display_name)
      values (p_user_id, v_username, coalesce(v_name, v_username));
      insert into blog.profile_details (id) values (p_user_id);
      return;
    exception when unique_violation or check_violation then
      null; -- taken or reserved: try again with a random username
    end;
  end loop;
  raise exception 'no free username found';
end;
$$;

-- auth.users is shared with the old site, so a problem here must never stop a
-- sign-up. ensure_my_profile() repairs an account that was left without a profile.
create function blog_private.on_auth_user_created()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  begin
    perform blog_private.ensure_profile(new.id, new.raw_user_meta_data);
  exception when others then
    raise warning 'miniblogs: profile not created at sign-up (%)', sqlstate;
  end;
  return null;
end;
$$;

create function blog_private.check_signups_open()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if exists (select 1 from blog.site_settings where not signups_open) then
    raise exception 'New sign-ups are closed' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger blog_check_signups_open
  before insert on auth.users
  for each row execute function blog_private.check_signups_open();
create trigger blog_on_auth_user_created
  after insert on auth.users
  for each row execute function blog_private.on_auth_user_created();

-- Accounts made before this migration.
do $$
declare
  u record;
begin
  for u in select id, raw_user_meta_data from auth.users order by created_at, id loop
    perform blog_private.ensure_profile(u.id, u.raw_user_meta_data);
  end loop;
end;
$$;

create function blog.ensure_my_profile()
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_meta jsonb;
begin
  select u.raw_user_meta_data into v_meta from auth.users u where u.id = (select auth.uid());
  if not found then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  perform blog_private.ensure_profile((select auth.uid()), v_meta);
end;
$$;

-- Row upkeep -----------------------------------------------------------------

create function blog_private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

create trigger profiles_touch before update on blog.profiles
  for each row execute function blog_private.touch_updated_at();
create trigger profile_details_touch before update on blog.profile_details
  for each row execute function blog_private.touch_updated_at();
create trigger site_settings_touch before update on blog.site_settings
  for each row execute function blog_private.touch_updated_at();
-- Only real edits count; hiding or featuring must not look like one.
create trigger posts_touch before update on blog.posts
  for each row
  when ((old.title, old.content, old.excerpt, old.cover_url, old.cover_alt, old.status)
        is distinct from
        (new.title, new.content, new.excerpt, new.cover_url, new.cover_alt, new.status))
  execute function blog_private.touch_updated_at();
create trigger comments_touch before update on blog.comments
  for each row when (old.body is distinct from new.body)
  execute function blog_private.touch_updated_at();

create function blog_private.set_published_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.published_at := now();
  return new;
end;
$$;
create trigger posts_set_published_at before insert or update on blog.posts
  for each row when (new.status = 'published' and new.published_at is null)
  execute function blog_private.set_published_at();

-- One level of replies. The foreign key already keeps them on the same post.
create function blog_private.check_comment_parent()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from blog.comments c
    where c.id = new.parent_id and c.post_id = new.post_id and c.parent_id is null
      -- Copying old data has no signed-in user and may reply to a hidden comment.
      and (c.hidden_at is null or (select auth.uid()) is null)
  ) then
    raise exception 'You cannot reply to this comment' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger comments_check_parent before insert on blog.comments
  for each row when (new.parent_id is not null)
  execute function blog_private.check_comment_parent();

create function blog_private.refuse_log_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'The admin log cannot be changed' using errcode = '42501';
end;
$$;
create trigger admin_log_append_only before update or delete or truncate on blog.admin_log
  for each statement execute function blog_private.refuse_log_change();

-- Functions for users --------------------------------------------------------

-- Adds claps and returns the caller's own total for the post, at most 50.
create function blog.add_claps(p_post_id uuid, p_amount integer default 1)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not blog_private.can_write() then
    raise exception 'You cannot do this' using errcode = '42501';
  end if;
  if p_amount is null or p_amount not between 1 and 50 then
    raise exception 'Clap between 1 and 50 times' using errcode = '22023';
  end if;
  if not blog_private.can_react_to_post(p_post_id) then
    raise exception 'Post not found' using errcode = 'P0002';
  end if;

  -- The conflict locks the row, so two calls at once add up one after the other.
  insert into blog.claps as c (post_id, user_id, count)
  values (p_post_id, (select auth.uid()), p_amount)
  on conflict (post_id, user_id) do update
    set count = least(50, c.count + excluded.count), updated_at = clock_timestamp()
  returning c.count into v_count;
  return v_count;
end;
$$;

-- Counts a visit once per visitor key. Says nothing back, so it cannot be used
-- to ask whether somebody has read a post or whether a post exists.
create function blog.record_view(p_post_id uuid, p_visitor_key text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if char_length(p_visitor_key) between 8 and 200
     and blog_private.can_react_to_post(p_post_id) then
    insert into blog.post_views (post_id, visitor_hash)
    values (p_post_id, sha256(convert_to(p_post_id::text || ':' || p_visitor_key, 'UTF8')))
    on conflict do nothing;
  end if;
end;
$$;

-- Totals for up to 100 posts. Posts the caller cannot read are left out.
create function blog.post_counts(p_post_ids uuid[])
returns table (post_id uuid, claps bigint, comments bigint, views bigint)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if cardinality(p_post_ids) > 100 then
    raise exception 'Ask for at most 100 posts' using errcode = '22023';
  end if;
  return query
    select p.id,
           p.legacy_claps + (select coalesce(sum(c.count), 0) from blog.claps c where c.post_id = p.id),
           (select count(*) from blog.comments c where c.post_id = p.id and c.hidden_at is null),
           p.legacy_views + (select count(*) from blog.post_views v where v.post_id = p.id)
    from blog.posts p
    where p.id = any (p_post_ids) and blog_private.can_read_post(p.id);
end;
$$;

-- Runs with the caller's own rights: only follows the caller may see are counted.
create function blog.follow_counts(p_profile_id uuid)
returns table (followers bigint, following bigint)
language sql stable
set search_path = ''
as $$
  select (select count(*) from blog.follows f where f.following_id = p_profile_id),
         (select count(*) from blog.follows f where f.follower_id = p_profile_id)
$$;

create function blog.popular_tags(p_limit integer default 20)
returns table (id bigint, name text, posts bigint)
language sql stable
set search_path = ''
as $$
  select t.id, t.name, count(*)
  from blog.tags t
  join blog.post_tags pt on pt.tag_id = t.id
  join blog.posts p on p.id = pt.post_id
  where p.status = 'published' and p.hidden_at is null
  group by t.id, t.name
  order by count(*) desc, t.name
  limit least(greatest(p_limit, 1), 100)
$$;

-- SECURITY DEFINER because under row-level security Postgres may not use the
-- search index. can_read_post() is what keeps other people's rows out.
-- Posts with the words in the title come first, then newest first. Full ranking
-- would rebuild the word list of every match: 8 seconds for 4500 matches.
create function blog.search_posts(p_query text, p_limit integer default 20, p_offset integer default 0)
returns setof blog.posts
language sql stable security definer
set search_path = ''
as $$
  select p.*
  from blog.posts p,
       websearch_to_tsquery('pg_catalog.english'::regconfig, left(coalesce(p_query, ''), 200)) q
  where p.status = 'published' and p.hidden_at is null
    and blog_private.post_search_vector(p.title, p.content) @@ q
    and blog_private.can_read_post(p.id)
  order by to_tsvector('pg_catalog.english'::regconfig, p.title) @@ q desc, p.published_at desc, p.id
  limit least(greatest(p_limit, 1), 50) offset greatest(p_offset, 0)
$$;

-- "  #Soup   day " -> "Soup day"; empty becomes null.
create function blog_private.clean_tag(p_name text)
returns text
language sql immutable
set search_path = ''
as $$
  select nullif(btrim(regexp_replace(regexp_replace(p_name, '[[:cntrl:][:space:]]+', ' ', 'g'), '^[ #]+', '')), '')
$$;

-- Adds tags to a post, creating the ones that do not exist yet.
create function blog_private.add_post_tags(p_post_id uuid, p_names text[])
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into blog.tags (name)
  select distinct on (lower(n)) n from unnest(p_names) n order by lower(n), n
  on conflict (lower(name)) do nothing;

  insert into blog.post_tags (post_id, tag_id)
  select p_post_id, t.id from blog.tags t
  where lower(t.name) in (select lower(n) from unnest(p_names) n)
  on conflict do nothing;
end;
$$;

-- Replaces all tags of the caller's own post.
create function blog.set_post_tags(p_post_id uuid, p_tags text[])
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_names text[];
begin
  if not blog_private.can_write() then
    raise exception 'You cannot do this' using errcode = '42501';
  end if;
  perform 1 from blog.posts where id = p_post_id and owner_id = (select auth.uid()) for update;
  if not found then
    raise exception 'Post not found' using errcode = 'P0002';
  end if;

  select coalesce(array_agg(distinct blog_private.clean_tag(t)), '{}') into v_names
  from unnest(p_tags) t where blog_private.clean_tag(t) is not null;
  if cardinality(v_names) > 10 then
    raise exception 'Use at most 10 tags' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(v_names) n where char_length(n) > 40) then
    raise exception 'A tag can have at most 40 characters' using errcode = '22023';
  end if;

  delete from blog.post_tags where post_id = p_post_id;
  perform blog_private.add_post_tags(p_post_id, v_names);
end;
$$;

-- A post's author hides or shows a comment under it. What an admin hid stays hidden.
create function blog.set_comment_hidden(p_comment_id uuid, p_hidden boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not blog_private.can_write() then
    raise exception 'You cannot do this' using errcode = '42501';
  end if;
  update blog.comments c
  set hidden_at = case when p_hidden then coalesce(c.hidden_at, now()) end
  from blog.posts p
  where c.id = p_comment_id and p.id = c.post_id
    and p.owner_id = (select auth.uid()) and not c.hidden_by_admin;
  if not found then
    raise exception 'Comment not found' using errcode = 'P0002';
  end if;
end;
$$;

reset lock_timeout;
