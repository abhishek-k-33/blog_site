-- miniblogs v2: saving, publishing, unfinished changes, and pictures.
--
-- A draft is saved in blog.posts itself. Changes to a post that is already public
-- wait in blog.post_edits, seen by nobody but the author, until they are published.
--
-- Every save names the version it started from. If the post was saved somewhere else in
-- the meantime (another tab, another device), nothing is written and the answer is null,
-- so newer text is never overwritten by older text.

set lock_timeout = '5s';

alter table blog.posts add column edit_version integer not null default 0;
comment on column blog.posts.edit_version is 'Goes up by one with every save. See blog.save_post().';

create table blog.post_edits (
  post_id    uuid primary key references blog.posts (id) on delete cascade,
  title      text not null,
  content    text not null,
  cover_url  text,
  cover_alt  text not null,
  tags       text[] not null,
  updated_at timestamptz not null default now()
);
comment on table blog.post_edits is
  'Changes to a published post that are not public yet. The content is UNTRUSTED HTML, like blog.posts.content.';

alter table blog.post_edits enable row level security;
revoke all on blog.post_edits from public, anon, authenticated, service_role;
grant select on blog.post_edits to authenticated;
-- Not for the admin: unfinished text is as private as a draft.
create policy "Your own unfinished changes" on blog.post_edits
  for select to authenticated
  using (exists (select 1 from blog.posts p where p.id = post_edits.post_id and p.owner_id = (select auth.uid())));

-- Unfinished changes belong to the person who wrote them. When an old post loses or
-- changes its owner, they must not pass to somebody else.
create function blog_private.drop_edits_of_old_owner()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from blog.post_edits where post_id = new.id;
  return null;
end;
$$;
create trigger posts_drop_edits after update of owner_id on blog.posts
  for each row when (old.owner_id is distinct from new.owner_id)
  execute function blog_private.drop_edits_of_old_owner();

-- Cleaned tags, each once whatever its case, in the order given.
create function blog_private.tag_list(p_tags text[])
returns text[]
language plpgsql immutable
set search_path = ''
as $$
declare
  v_tags text[];
begin
  select coalesce(array_agg(name order by place), '{}') into v_tags
  from (select distinct on (lower(c)) c as name, place
        from unnest(p_tags) with ordinality t (raw, place), blog_private.clean_tag(raw) c
        where c is not null order by lower(c), place) s;
  if cardinality(v_tags) > 10 then
    raise exception 'Use at most 10 tags' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(v_tags) n where char_length(n) > 40) then
    raise exception 'A tag can have at most 40 characters' using errcode = '22023';
  end if;
  return v_tags;
end;
$$;

-- Locks the caller's own post for a change. The same answer for "gone" and "not yours".
create function blog_private.lock_own_post(p_id uuid)
returns table (status text, imported boolean, edit_version integer)
language plpgsql security definer
set search_path = ''
as $$
begin
  if not blog_private.can_write() then
    raise exception 'You cannot do this' using errcode = '42501';
  end if;
  return query
    select p.status, p.imported, p.edit_version from blog.posts p
    where p.id = p_id and p.owner_id = (select auth.uid()) for update;
  if not found then
    raise exception 'Post not found' using errcode = 'P0002';
  end if;
end;
$$;

-- Saves without publishing. The website chooses the id of a new post, with version 0, so
-- that trying again after a lost answer cannot make a second post.
-- Returns the new version, or null when somebody saved after p_version.
create function blog.save_post(
  p_id uuid, p_version integer, p_title text, p_content text,
  p_cover_url text default null, p_cover_alt text default '', p_tags text[] default '{}')
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_post  record;
  v_title text := coalesce(p_title, '');
  v_text  text := coalesce(p_content, '');
  v_cover text := nullif(p_cover_url, '');
  v_alt   text := case when nullif(p_cover_url, '') is null then '' else coalesce(p_cover_alt, '') end;
  v_tags  text[] := blog_private.tag_list(p_tags);
begin
  if p_id is null or p_version is null then
    raise exception 'Id and version are needed' using errcode = '22004';
  end if;

  if p_version = 0 then
    if not blog_private.can_write() then
      raise exception 'You cannot do this' using errcode = '42501';
    end if;
    insert into blog.posts (id, owner_id, title, content, cover_url, cover_alt, edit_version)
    values (p_id, (select auth.uid()), v_title, v_text, v_cover, v_alt, 1)
    on conflict (id) do nothing;
    if found then
      perform blog.set_post_tags(p_id, v_tags);
      return 1;
    end if;
  end if;

  select * into v_post from blog_private.lock_own_post(p_id);
  if v_post.edit_version <> p_version then
    return null;
  end if;

  if v_post.status = 'draft' then
    update blog.posts
    set title = v_title, content = v_text, cover_url = v_cover, cover_alt = v_alt, edit_version = p_version + 1
    where id = p_id;
    if v_tags is distinct from (
      select coalesce(array_agg(t.name order by array_position(v_tags, t.name)), '{}')
      from blog.post_tags pt join blog.tags t on t.id = pt.tag_id where pt.post_id = p_id) then
      perform blog.set_post_tags(p_id, v_tags);
    end if;
  else
    -- The limits of blog.posts, now and not only when publishing.
    if char_length(v_title) > (case when v_post.imported then 2000 else 200 end)
       or char_length(v_text) > (case when v_post.imported then 20000000 else 200000 end)
       or char_length(v_alt) > 300 then
      raise exception 'Too long' using errcode = '23514';
    end if;
    insert into blog.post_edits (post_id, title, content, cover_url, cover_alt, tags)
    values (p_id, v_title, v_text, v_cover, v_alt, v_tags)
    on conflict (post_id) do update
    set title = excluded.title, content = excluded.content, cover_url = excluded.cover_url,
        cover_alt = excluded.cover_alt, tags = excluded.tags, updated_at = now();
    update blog.posts set edit_version = p_version + 1 where id = p_id;
  end if;
  return p_version + 1;
end;
$$;

-- Makes a draft public, or the waiting changes of a public post. All or nothing.
-- Returns the new version, or null when somebody saved after p_version.
create function blog.publish_post(p_id uuid, p_version integer)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_post record;
  v_edit blog.post_edits;
begin
  select * into v_post from blog_private.lock_own_post(p_id);
  if v_post.edit_version is distinct from p_version then
    return null;
  end if;
  select * into v_edit from blog.post_edits where post_id = p_id;
  if v_post.status = 'published' and v_edit.post_id is null then
    return p_version;
  end if;
  if coalesce(v_edit.title, (select title from blog.posts where id = p_id)) !~ '\S' then
    raise exception 'Give the post a title' using errcode = '22023';
  end if;

  if v_post.status = 'draft' then
    update blog.posts set status = 'published', edit_version = p_version + 1 where id = p_id;
  else
    update blog.posts
    set title = v_edit.title,
        -- An old summary no longer fits a changed text; cards then show the start of the text.
        excerpt = case when content = v_edit.content then excerpt else '' end,
        content = v_edit.content, cover_url = v_edit.cover_url, cover_alt = v_edit.cover_alt,
        edit_version = p_version + 1
    where id = p_id;
    perform blog.set_post_tags(p_id, v_edit.tags);
    delete from blog.post_edits where post_id = p_id;
  end if;
  return p_version + 1;
end;
$$;

-- Throws the waiting changes of a public post away. The public post stays as it is.
create function blog.discard_edits(p_id uuid, p_version integer)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_post record;
begin
  select * into v_post from blog_private.lock_own_post(p_id);
  if v_post.edit_version is distinct from p_version then
    return null;
  end if;
  delete from blog.post_edits where post_id = p_id;
  if not found then
    return p_version;
  end if;
  update blog.posts set edit_version = p_version + 1 where id = p_id;
  return p_version + 1;
end;
$$;

-- Pictures -------------------------------------------------------------------
-- Files are named <post id>/<random id>.<type>. Anyone who knows the full address can see
-- a picture, also one in a draft; the random part cannot be guessed. Nobody can list them.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('post-pictures', 'post-pictures', true, 4000000, array['image/webp', 'image/jpeg', 'image/png', 'image/gif']);

-- Only for your own post, and at most 50 per post and 1000 per person.
create function blog_private.can_add_picture(p_name text)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_post uuid;
begin
  if p_name !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(webp|jpg|png|gif)$' then
    return false;
  end if;
  v_post := split_part(p_name, '/', 1)::uuid;
  return blog_private.can_write()
     and exists (select 1 from blog.posts where id = v_post and owner_id = (select auth.uid()))
     and (select count(*) from storage.objects
          where bucket_id = 'post-pictures' and starts_with(name, v_post || '/')) < 50
     and (select count(*) from storage.objects
          where bucket_id = 'post-pictures' and owner_id = (select auth.uid())::text) < 1000;
end;
$$;

create policy "Add pictures to your own posts" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'post-pictures' and blog_private.can_add_picture(name));
-- By uploader and not by post, so they can still be removed after the post is gone.
create policy "Find your own pictures" on storage.objects
  for select to authenticated
  using (bucket_id = 'post-pictures' and owner_id = (select auth.uid())::text);
create policy "Remove your own pictures" on storage.objects
  for delete to authenticated
  using (bucket_id = 'post-pictures' and owner_id = (select auth.uid())::text
         and (select blog_private.can_write()));

-- Who may call what ----------------------------------------------------------

revoke all on function
  blog_private.drop_edits_of_old_owner(),
  blog_private.tag_list(text[]),
  blog_private.lock_own_post(uuid),
  blog_private.can_add_picture(text),
  blog.save_post(uuid, integer, text, text, text, text, text[]),
  blog.publish_post(uuid, integer),
  blog.discard_edits(uuid, integer)
from public, anon, authenticated, service_role;

grant execute on function
  blog_private.can_add_picture(text), -- its policy runs as the caller
  blog.save_post(uuid, integer, text, text, text, text, text[]),
  blog.publish_post(uuid, integer),
  blog.discard_edits(uuid, integer)
to authenticated;

reset lock_timeout;
