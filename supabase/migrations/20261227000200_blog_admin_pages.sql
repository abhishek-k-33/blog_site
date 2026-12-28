-- miniblogs v2: what the admin tab reads, and changes to some admin actions.
--
-- Every admin function starts with require_admin(): the owner account AND two-step login.
-- The reading functions give exactly what a page shows. They never give an email address,
-- who sent a report, or anything of a draft or of changes that are not published yet.
--
-- "Changed in the meantime" is error PT409. An action names what its page showed, so a page
-- that is out of date can never quietly undo something newer.

set lock_timeout = '5s';

create index posts_admin_idx on blog.posts (published_at desc, id) where status = 'published';
create index posts_hidden_idx on blog.posts (published_at desc, id) where hidden_at is not null;
create index posts_old_idx on blog.posts (published_at desc, id) where legacy_author_name is not null;
create index comments_created_idx on blog.comments (created_at desc, id);
create index reports_closed_idx on blog.reports (resolved_at desc) where status <> 'open';
create index admin_log_target_idx on blog.admin_log (target_id);

-- Two people can hide a comment: the author of the post, and the admin. Each is remembered by
-- itself, so when the admin shows it again, the author's choice still counts.
alter table blog.comments add column hidden_by_author boolean not null default false;
update blog.comments set hidden_by_author = true where hidden_at is not null and not hidden_by_admin;
alter table blog.comments add constraint comments_hidden_by_somebody check (
  (hidden_at is not null) = (hidden_by_admin or hidden_by_author));

-- As before, and it remembers whose choice it was. While the admin hides a comment, the
-- author's choice cannot be changed. It can again as soon as the admin lets go.
create or replace function blog.set_comment_hidden(p_comment_id uuid, p_hidden boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not blog_private.can_write() then
    raise exception 'You cannot do this' using errcode = '42501';
  end if;
  update blog.comments c
  set hidden_at = case when p_hidden then coalesce(c.hidden_at, now()) end,
      hidden_by_author = coalesce(p_hidden, false)
  from blog.posts p
  where c.id = p_comment_id and p.id = c.post_id
    and p.owner_id = (select auth.uid()) and not c.hidden_by_admin;
  if not found then
    raise exception 'Comment not found' using errcode = 'P0002';
  end if;
end;
$$;

-- Nobody can read who sent a report, not even the admin with a tool of their own. The admin
-- pages read reports through blog.admin_reports(), which leaves the sender out.
drop policy "Only admin reads reports" on blog.reports;
revoke select on blog.reports from authenticated;

-- Is this the admin's account, also before two-step login? Everybody may ask, and only learns
-- it about their own account. It opens nothing: blog.is_admin() decides.
create function blog.is_admin_account()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from blog.admins a where a.user_id = (select auth.uid()))
$$;

create function blog_private.changed_meanwhile()
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Changed in the meantime' using errcode = 'PT409';
end;
$$;

-- True when the search words are somewhere in one of the texts. No patterns: % and _ are normal signs.
create function blog_private.has_words(p_words text, variadic p_texts text[])
returns boolean
language sql immutable
set search_path = ''
as $$
  select coalesce(btrim(p_words), '') = ''
      or exists (select 1 from unnest(p_texts) t where strpos(lower(t), lower(btrim(p_words))) > 0)
$$;

-- Pages ----------------------------------------------------------------------
-- The website asks for one row more than it shows, to know if there is a next page.

create function blog.admin_overview()
returns table (open_reports bigint, oldest_report timestamptz, old_posts bigint,
               new_people bigint, new_posts bigint, new_comments bigint)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform blog_private.require_admin();
  return query select
    (select count(*) from blog.reports r where r.status = 'open'),
    (select min(r.created_at) from blog.reports r where r.status = 'open'),
    (select count(*) from blog.posts p where p.legacy_author_name is not null and p.owner_id is null),
    -- Profiles of old accounts were made on the day of the move, so the account's own date counts.
    (select count(*) from blog.profiles p join auth.users u on u.id = p.id
     where u.created_at > now() - interval '7 days'),
    (select count(*) from blog.posts p where p.status = 'published' and p.published_at > now() - interval '7 days'),
    (select count(*) from blog.comments c join blog.posts p on p.id = c.post_id
     where p.status = 'published' and c.created_at > now() - interval '7 days');
end;
$$;

-- p_show: all, hidden, featured, reported, unlinked, linked. The last two are old posts.
create function blog.admin_posts(p_show text, p_words text, p_id uuid, p_limit integer, p_offset integer)
returns table (
  id uuid, title text, author text, username text, owner_id uuid, old_author text, first_site boolean,
  published_at timestamptz, hidden_at timestamptz, hidden_reason text, featured boolean, is_private boolean,
  reports bigint, claps bigint, comments bigint, pictures bigint)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform blog_private.require_admin();
  return query
    with page as (
      select p.*, o.display_name, o.username, o.is_private
      from blog.posts p left join blog.profiles o on o.id = p.owner_id
      where p.status = 'published'
        and (p_id is null or p.id = p_id)
        and case p_show
              when 'hidden' then p.hidden_at is not null
              when 'featured' then p.featured
              when 'reported' then exists (select 1 from blog.reports r where r.post_id = p.id and r.status = 'open')
              when 'unlinked' then p.legacy_author_name is not null and p.owner_id is null
              when 'linked' then p.legacy_author_name is not null and p.owner_id is not null
              else true
            end
        and blog_private.has_words(p_words, p.title, p.legacy_author_name, o.display_name, o.username)
      order by p.published_at desc, p.id
      limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)
    )
    select p.id, p.title, coalesce(p.display_name, p.legacy_author_name), p.username, p.owner_id,
           p.legacy_author_name, p.imported or p.legacy_author_name is not null,
           p.published_at, p.hidden_at, p.hidden_reason, p.featured, coalesce(p.is_private, false),
           (select count(*) from blog.reports r where r.post_id = p.id and r.status = 'open'),
           p.legacy_claps + (select coalesce(sum(c.count), 0) from blog.claps c where c.post_id = p.id),
           (select count(*) from blog.comments c where c.post_id = p.id),
           case when p.hidden_at is null then 0 else
             (select count(*) from storage.objects f
              where f.bucket_id = 'post-pictures' and starts_with(f.name, p.id || '/')) end
    from page p
    order by p.published_at desc, p.id;
end;
$$;

-- p_show: all, hidden, reported. hidden_by is 'admin' or 'author' (the author of the post).
-- The admin comes first; author_hides says if the author of the post hides it as well.
create function blog.admin_comments(p_show text, p_words text, p_id uuid, p_limit integer, p_offset integer)
returns table (
  id uuid, post_id uuid, post_title text, author text, username text, body text, is_reply boolean,
  created_at timestamptz, hidden_by text, author_hides boolean, hidden_at timestamptz, hidden_reason text,
  reports bigint)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform blog_private.require_admin();
  return query
    select c.id, c.post_id, p.title, coalesce(a.display_name, c.legacy_author_name), a.username, c.body,
           c.parent_id is not null, c.created_at,
           case when c.hidden_by_admin then 'admin' when c.hidden_by_author then 'author' end,
           c.hidden_by_author, c.hidden_at, c.hidden_reason,
           (select count(*) from blog.reports r where r.comment_id = c.id and r.status = 'open')
    from blog.comments c
    join blog.posts p on p.id = c.post_id and p.status = 'published'
    left join blog.profiles a on a.id = c.author_id
    where (p_id is null or c.id = p_id)
      and case p_show
            when 'hidden' then c.hidden_at is not null
            when 'reported' then exists (select 1 from blog.reports r where r.comment_id = c.id and r.status = 'open')
            else true
          end
      and blog_private.has_words(p_words, c.body, c.legacy_author_name, a.display_name, a.username)
    order by c.created_at desc, c.id
    limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end;
$$;

-- One row for each reported thing, with everything that was said about it. Who said it is left
-- out on purpose. The title and the text are empty when the post is a draft now.
create function blog.admin_reports(p_open boolean, p_limit integer, p_offset integer)
returns table (
  about text, item_id uuid, post_id uuid, title text, item_text text, author text, username text,
  hidden_by text, outcome text, note text, closed_at timestamptz, reports jsonb)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform blog_private.require_admin();
  return query
    with items as (
      select r.post_id, r.comment_id, r.status, r.admin_note, r.resolved_at, min(r.created_at) as first_at,
             jsonb_agg(jsonb_build_object('id', r.id, 'reason', r.reason, 'at', r.created_at)
                       order by r.created_at, r.id) as said
      from blog.reports r
      where (r.status = 'open') = p_open
      group by r.post_id, r.comment_id, r.status, r.admin_note, r.resolved_at
      order by r.resolved_at desc, min(r.created_at), coalesce(r.post_id, r.comment_id)
      limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)
    )
    select case when i.post_id is null then 'comment' else 'post' end, coalesce(i.post_id, i.comment_id), p.id,
           case when p.status = 'published' then p.title end,
           case when p.status = 'published' then coalesce(c.body, p.preview) end,
           case when p.status = 'published' then coalesce(a.display_name,
             case when c.id is null then p.legacy_author_name else c.legacy_author_name end) end,
           case when p.status = 'published' then a.username end,
           case when i.post_id is not null then case when p.hidden_at is not null then 'admin' end
                when c.hidden_by_admin then 'admin' when c.hidden_by_author then 'author' end,
           i.status, i.admin_note, i.resolved_at, i.said
    from items i
    left join blog.comments c on c.id = i.comment_id
    join blog.posts p on p.id = coalesce(i.post_id, c.post_id)
    left join blog.profiles a on a.id = case when c.id is null then p.owner_id else c.author_id end
    order by i.resolved_at desc, i.first_at, coalesce(i.post_id, i.comment_id);
end;
$$;

-- p_show: all, paused. Only counts of what everybody could see, so nothing about drafts.
create function blog.admin_people(p_show text, p_words text, p_limit integer, p_offset integer)
returns table (
  id uuid, username text, name text, is_private boolean, is_admin boolean, joined_at timestamptz,
  posts bigint, comments bigint, paused_at timestamptz, pause_reason text)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform blog_private.require_admin();
  return query
    select p.id, p.username, p.display_name, p.is_private,
           exists (select 1 from blog.admins a where a.user_id = p.id), u.created_at,
           (select count(*) from blog.posts x where x.owner_id = p.id and x.status = 'published'),
           (select count(*) from blog.comments c where c.author_id = p.id),
           s.paused_at, s.reason
    from blog.profiles p
    join auth.users u on u.id = p.id
    left join blog.account_pauses s on s.user_id = p.id
    where (p_show is distinct from 'paused' or s.user_id is not null)
      and blog_private.has_words(p_words, p.username, p.display_name)
    order by u.created_at desc, p.id
    limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end;
$$;

-- Tags on published posts. A tag that is only on drafts is as private as they are, so it is
-- not listed. `drafts` is how many drafts change too when a listed tag gets another name.
-- Known and accepted: renaming to such a tag is refused, and merging into it works, so the
-- admin can find out that some draft uses exactly this word. Not whose, and not which.
create function blog.admin_tags(p_words text, p_limit integer, p_offset integer)
returns table (id bigint, name text, posts bigint, drafts bigint)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform blog_private.require_admin();
  return query
    select t.id, t.name, count(*) filter (where p.status = 'published'), count(*) filter (where p.status = 'draft')
    from blog.tags t
    join blog.post_tags pt on pt.tag_id = t.id
    join blog.posts p on p.id = pt.post_id
    where blog_private.has_words(p_words, t.name)
    group by t.id, t.name
    having count(*) filter (where p.status = 'published') > 0
    order by lower(t.name), t.id
    limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end;
$$;

-- The log, newest first, with today's names: the log itself keeps only numbers of people and
-- posts, so a name does not stay here after an account is deleted. `name` is empty when the
-- thing is gone or is a draft now. `files` are pictures of a deleted post that still exist,
-- also those whose upload ended after the post was deleted.
create function blog.admin_activity(p_limit integer, p_offset integer)
returns table (
  id bigint, action text, by_you boolean, created_at timestamptz, target_type text, target_id text,
  name text, other_name text, details jsonb, files bigint)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform blog_private.require_admin();
  return query
    with page as (
      select l.*, case when l.target_type in ('post', 'comment', 'user') then l.target_id::uuid end as target
      from blog.admin_log l
      order by l.id desc
      limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)
    )
    select l.id, l.action, l.admin_id = (select auth.uid()), l.created_at, l.target_type, l.target_id,
           case l.target_type
             when 'post' then (select p.title from blog.posts p where p.id = l.target and p.status = 'published')
             when 'comment' then (select p.title from blog.comments c join blog.posts p on p.id = c.post_id
                                  where c.id = l.target and p.status = 'published')
             when 'user' then (select p.username from blog.profiles p where p.id = l.target)
           end,
           case when l.action = 'link_post_owner' then
             (select p.username from blog.profiles p
              where p.id = coalesce(l.details ->> 'to', l.details ->> 'from')::uuid) end,
           l.details - 'pictures',
           case when l.action = 'delete_post' then
             (select count(*) from storage.objects f where f.bucket_id = 'post-pictures'
                and not exists (select 1 from blog.posts p where p.id = l.target)
                and (starts_with(f.name, l.target || '/')
                     or f.name in (select jsonb_array_elements_text(l.details -> 'pictures')))) else 0 end
    from page l
    order by l.id desc;
end;
$$;

-- Actions that change -----------------------------------------------------------

-- Closes all open reports about one thing, so none is left behind. Gives how many.
create function blog_private.close_reports(p_post_id uuid, p_comment_id uuid, p_outcome text, p_note text)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update blog.reports
  set status = p_outcome, admin_note = nullif(btrim(p_note), ''), resolved_at = now()
  where status = 'open' and (post_id = p_post_id or comment_id = p_comment_id);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Hiding also closes all open reports about it, and gives how many that were: one can have
-- arrived after the page was made. The note is for the admin only.
drop function blog.admin_hide_post(uuid, text);
create function blog.admin_hide_post(p_post_id uuid, p_reason text, p_note text default null)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_reports integer;
begin
  perform blog_private.require_admin();
  update blog.posts set hidden_at = now(), hidden_reason = btrim(p_reason)
  where id = p_post_id and status = 'published' and hidden_at is null;
  if not found then
    raise exception 'Post not found or already hidden' using errcode = 'P0002';
  end if;
  v_reports := blog_private.close_reports(p_post_id, null, 'resolved', p_note);
  perform blog_private.log_admin('hide_post', 'post', p_post_id::text,
    jsonb_build_object('reason', btrim(p_reason), 'reports', v_reports));
  return v_reports;
end;
$$;

drop function blog.admin_hide_comment(uuid, text);
create function blog.admin_hide_comment(p_comment_id uuid, p_reason text, p_note text default null)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_reports integer;
begin
  perform blog_private.require_admin();
  if p_reason is null or p_reason !~ '\S' then
    raise exception 'Give a reason' using errcode = '23514';
  end if;
  update blog.comments
  set hidden_at = now(), hidden_reason = btrim(p_reason), hidden_by_admin = true
  where id = p_comment_id and not hidden_by_admin;
  if not found then
    raise exception 'Comment not found or already hidden' using errcode = 'P0002';
  end if;
  v_reports := blog_private.close_reports(null, p_comment_id, 'resolved', p_note);
  perform blog_private.log_admin('hide_comment', 'comment', p_comment_id::text,
    jsonb_build_object('reason', btrim(p_reason), 'reports', v_reports));
  return v_reports;
end;
$$;

-- Only takes back what the admin did. A comment that the post's author hides too stays hidden,
-- and is theirs to show. True: that is the case here.
drop function blog.admin_restore_comment(uuid);
create function blog.admin_restore_comment(p_comment_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  v_still boolean;
begin
  perform blog_private.require_admin();
  update blog.comments
  set hidden_at = case when hidden_by_author then hidden_at end, hidden_reason = null, hidden_by_admin = false
  where id = p_comment_id and hidden_by_admin
  returning hidden_by_author into v_still;
  if not found then
    raise exception 'Hidden comment not found' using errcode = 'P0002';
  end if;
  perform blog_private.log_admin('restore_comment', 'comment', p_comment_id::text,
    jsonb_build_object('author_hides', v_still));
  return v_still;
end;
$$;

-- p_seen: the reports that were on the page. With a newer one, nothing is dismissed unread.
drop function blog.admin_resolve_report(uuid, text, text);
create function blog.admin_dismiss_reports(p_about text, p_item_id uuid, p_seen uuid[], p_note text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_open uuid[];
begin
  perform blog_private.require_admin();
  if p_about is null or p_about not in ('post', 'comment') then
    raise exception 'Say post or comment' using errcode = '22023';
  end if;
  select array_agg(id) into v_open from (
    select id from blog.reports
    where status = 'open' and p_item_id = case p_about when 'post' then post_id else comment_id end
    for update) r;
  if v_open is null then
    raise exception 'Open report not found' using errcode = 'P0002';
  end if;
  if not v_open <@ coalesce(p_seen, '{}') then
    perform blog_private.changed_meanwhile();
  end if;
  -- By id, so a report that arrives right now stays open.
  update blog.reports set status = 'dismissed', admin_note = nullif(btrim(p_note), ''), resolved_at = now()
  where id = any (v_open);
  perform blog_private.log_admin('dismiss_reports', p_about, p_item_id::text,
    jsonb_build_object('reports', cardinality(v_open)));
end;
$$;

create or replace function blog.admin_set_featured(p_post_id uuid, p_featured boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform blog_private.require_admin();
  update blog.posts set featured = p_featured
  where id = p_post_id and status = 'published' and hidden_at is null and featured <> p_featured;
  if not found then
    raise exception 'Post not found, or nothing to change' using errcode = 'P0002';
  end if;
  perform blog_private.log_admin(case when p_featured then 'feature_post' else 'unfeature_post' end,
    'post', p_post_id::text);
end;
$$;

-- Only posts copied without a known author. An empty p_user_id undoes a wrong link.
-- p_before: whom the page showed as the owner.
drop function blog.admin_link_post_owner(uuid, uuid);
create function blog.admin_link_post_owner(p_post_id uuid, p_before uuid, p_user_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_before uuid;
begin
  perform blog_private.require_admin();
  select owner_id into v_before from blog.posts
  where id = p_post_id and legacy_author_name is not null and status = 'published'
  for update;
  if not found then
    raise exception 'Old post not found' using errcode = 'P0002';
  end if;
  if v_before is distinct from p_before or v_before is not distinct from p_user_id then
    perform blog_private.changed_meanwhile();
  end if;
  if p_user_id is not null and not exists (select 1 from blog.profiles where id = p_user_id) then
    raise exception 'Account not found' using errcode = 'P0002';
  end if;
  update blog.posts set owner_id = p_user_id where id = p_post_id;
  perform blog_private.log_admin('link_post_owner', 'post', p_post_id::text,
    jsonb_build_object('from', v_before, 'to', p_user_id));
end;
$$;

-- p_before: the name the page showed. Gives how many posts have the new name now.
drop function blog.admin_rename_tag(bigint, text);
create function blog.admin_rename_tag(p_tag_id bigint, p_before text, p_name text)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_before text;
  v_name   text := blog_private.clean_tag(p_name);
  v_posts  integer;
begin
  perform blog_private.require_admin();
  select name into v_before from blog.tags where id = p_tag_id for update;
  if not found then
    raise exception 'Tag not found' using errcode = 'P0002';
  end if;
  if v_before is distinct from p_before then
    perform blog_private.changed_meanwhile();
  end if;
  begin
    update blog.tags set name = v_name where id = p_tag_id;
  exception when unique_violation then
    raise exception 'That tag already exists. Merge them instead' using errcode = '23505';
  end;
  select count(*) into v_posts from blog.post_tags where tag_id = p_tag_id;
  perform blog_private.log_admin('rename_tag', 'tag', p_tag_id::text,
    jsonb_build_object('from', v_before, 'to', v_name, 'posts', v_posts));
  return v_posts;
end;
$$;

-- p_before: the name the page showed for the tag that goes. Gives how many posts had it.
drop function blog.admin_merge_tags(bigint, bigint);
create function blog.admin_merge_tags(p_from_id bigint, p_before text, p_into text)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_from    text;
  v_into    text;
  v_into_id bigint;
  v_posts   integer;
begin
  perform blog_private.require_admin();
  select id into v_into_id from blog.tags where lower(name) = lower(blog_private.clean_tag(p_into));
  -- Always locked in the same order, so two merges cannot block each other.
  perform 1 from blog.tags where id in (p_from_id, v_into_id) order by id for update;
  select name into v_from from blog.tags where id = p_from_id;
  select name into v_into from blog.tags where id = v_into_id;
  if v_from is null or v_into is null or p_from_id = v_into_id then
    raise exception 'Choose two existing tags' using errcode = 'P0002';
  end if;
  if v_from is distinct from p_before then
    perform blog_private.changed_meanwhile();
  end if;
  insert into blog.post_tags (post_id, tag_id)
  select post_id, v_into_id from blog.post_tags where tag_id = p_from_id
  on conflict do nothing;
  select count(*) into v_posts from blog.post_tags where tag_id = p_from_id;
  delete from blog.tags where id = p_from_id;
  perform blog_private.log_admin('merge_tags', 'tag', v_into_id::text,
    jsonb_build_object('from', v_from, 'into', v_into, 'posts', v_posts));
  return v_posts;
end;
$$;

-- Leave a value out (null) to keep it. An empty notice removes the notice.
-- p_seen: site_settings.updated_at as the page showed it. Only what changed goes into the log.
drop function blog.admin_update_settings(boolean, boolean, text);
create function blog.admin_update_settings(
  p_seen timestamptz, p_signups_open boolean default null, p_comments_open boolean default null,
  p_notice text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_old blog.site_settings;
  v_new blog.site_settings;
begin
  perform blog_private.require_admin();
  select * into strict v_old from blog.site_settings where id for update;
  if v_old.updated_at is distinct from p_seen then
    perform blog_private.changed_meanwhile();
  end if;
  update blog.site_settings
  set signups_open  = coalesce(p_signups_open, signups_open),
      comments_open = coalesce(p_comments_open, comments_open),
      notice        = coalesce(btrim(p_notice), notice)
  where id returning * into strict v_new;
  perform blog_private.log_admin('update_settings', 'settings', 'site', jsonb_strip_nulls(jsonb_build_object(
    'signups_open', case when v_new.signups_open <> v_old.signups_open then v_new.signups_open end,
    'comments_open', case when v_new.comments_open <> v_old.comments_open then v_new.comments_open end,
    'notice', case when v_new.notice <> v_old.notice then v_new.notice end)));
end;
$$;

-- Deleting a post for good ----------------------------------------------------------

-- Only a hidden post, and only with its exact title. The log keeps the names of the picture
-- files that may go with it, so they can still be removed later when the storage did not
-- answer: those in the post's own folder, and those it shows from the folder of a post that
-- is gone already.
create or replace function blog.admin_delete_post(p_post_id uuid, p_title text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_post  record;
  v_files jsonb;
begin
  perform blog_private.require_admin();
  select p.title, concat_ws(' ', p.content, p.cover_url, e.content, e.cover_url) as shown into v_post
  from blog.posts p left join blog.post_edits e on e.post_id = p.id
  where p.id = p_post_id and p.hidden_at is not null for update of p;
  if not found then
    raise exception 'Hidden post not found' using errcode = 'P0002';
  end if;
  if v_post.title is distinct from p_title then
    raise exception 'The title does not match' using errcode = '22023';
  end if;
  with shown as materialized (select blog_private.picture_ids(v_post.shown) as id)
  select coalesce(jsonb_agg(f.name order by f.name), '[]') into v_files
  from storage.objects f
  where f.bucket_id = 'post-pictures'
    and (starts_with(f.name, p_post_id || '/')
         or (lower(left(split_part(f.name, '/', 2), 36)) in (select s.id from shown s)
             and not exists (select 1 from blog.posts p where p.id::text = split_part(f.name, '/', 1))));
  delete from blog.posts where id = p_post_id;
  perform blog_private.log_admin('delete_post', 'post', p_post_id::text,
    jsonb_build_object('title', v_post.title, 'pictures', v_files));
end;
$$;

-- For the server's secret key only: the picture files of a post that the admin deleted. Those
-- in its own folder are looked up now, because an upload can end after the post was deleted.
-- `used`: another post, a draft or waiting changes still show it, so it must stay. Nothing is
-- listed for a post that still exists, or that somebody else deleted.
create function blog.deleted_post_pictures(p_post_id uuid)
returns table (file text, used boolean)
language sql stable security definer
set search_path = ''
as $$
  with files as materialized (
    select f.name, lower(left(split_part(f.name, '/', 2), 36)) as id
    from storage.objects f
    where f.bucket_id = 'post-pictures'
      and not exists (select 1 from blog.posts p where p.id = p_post_id)
      and exists (select 1 from blog.admin_log l
                  where l.target_id = p_post_id::text and l.action = 'delete_post'
                    and (starts_with(f.name, p_post_id || '/') or l.details -> 'pictures' ? f.name))
  ), shown as materialized (
    select distinct found.id
    from (select concat_ws(' ', p.content, p.cover_url) as text from blog.posts p
          union all
          select concat_ws(' ', e.content, e.cover_url) from blog.post_edits e) texts,
         blog_private.picture_ids(texts.text) found(id)
    where exists (select 1 from files) -- reading every post takes time
  )
  select f.name, exists (select 1 from shown s where s.id = f.id) from files f order by f.name
$$;

-- Who may call what ----------------------------------------------------------

revoke all on function
  blog.is_admin_account(),
  blog_private.changed_meanwhile(),
  blog_private.has_words(text, text[]),
  blog_private.close_reports(uuid, uuid, text, text),
  blog.admin_overview(),
  blog.admin_posts(text, text, uuid, integer, integer),
  blog.admin_comments(text, text, uuid, integer, integer),
  blog.admin_reports(boolean, integer, integer),
  blog.admin_people(text, text, integer, integer),
  blog.admin_tags(text, integer, integer),
  blog.admin_activity(integer, integer),
  blog.admin_hide_post(uuid, text, text),
  blog.admin_hide_comment(uuid, text, text),
  blog.admin_restore_comment(uuid),
  blog.admin_dismiss_reports(text, uuid, uuid[], text),
  blog.admin_link_post_owner(uuid, uuid, uuid),
  blog.admin_rename_tag(bigint, text, text),
  blog.admin_merge_tags(bigint, text, text),
  blog.admin_update_settings(timestamptz, boolean, boolean, text),
  blog.deleted_post_pictures(uuid)
from public, anon, authenticated, service_role;

grant execute on function
  blog.is_admin_account(),
  -- Safe to grant: each one starts with require_admin().
  blog.admin_overview(),
  blog.admin_posts(text, text, uuid, integer, integer),
  blog.admin_comments(text, text, uuid, integer, integer),
  blog.admin_reports(boolean, integer, integer),
  blog.admin_people(text, text, integer, integer),
  blog.admin_tags(text, integer, integer),
  blog.admin_activity(integer, integer),
  blog.admin_hide_post(uuid, text, text),
  blog.admin_hide_comment(uuid, text, text),
  blog.admin_restore_comment(uuid),
  blog.admin_dismiss_reports(text, uuid, uuid[], text),
  blog.admin_link_post_owner(uuid, uuid, uuid),
  blog.admin_rename_tag(bigint, text, text),
  blog.admin_merge_tags(bigint, text, text),
  blog.admin_update_settings(timestamptz, boolean, boolean, text)
to authenticated;

grant execute on function blog.deleted_post_pictures(uuid) to service_role;

reset lock_timeout;
