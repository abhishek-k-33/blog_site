-- miniblogs v2, part 4 of 4: admin actions, then who may call which function.
--
-- Each action checks blog.is_admin() (owner account + two-step login), makes the
-- change and writes the log. A function runs in one transaction, so there is
-- never a change without a log line or the other way round.

create function blog_private.require_admin()
returns void
language plpgsql stable
set search_path = ''
as $$
begin
  if blog.is_admin() is not true then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
end;
$$;

create function blog_private.log_admin(p_action text, p_type text, p_target text, p_details jsonb default '{}')
returns void
language sql
set search_path = ''
as $$
  insert into blog.admin_log (admin_id, action, target_type, target_id, details)
  values ((select auth.uid()), p_action, p_type, p_target, p_details)
$$;

-- Posts. Drafts always answer "not found": the admin has no business there.

create function blog.admin_hide_post(p_post_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform blog_private.require_admin();
  update blog.posts set hidden_at = now(), hidden_reason = btrim(p_reason)
  where id = p_post_id and status = 'published' and hidden_at is null;
  if not found then
    raise exception 'Post not found or already hidden' using errcode = 'P0002';
  end if;
  perform blog_private.log_admin('hide_post', 'post', p_post_id::text,
    jsonb_build_object('reason', btrim(p_reason)));
end;
$$;

create function blog.admin_restore_post(p_post_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform blog_private.require_admin();
  update blog.posts set hidden_at = null, hidden_reason = null
  where id = p_post_id and hidden_at is not null;
  if not found then
    raise exception 'Hidden post not found' using errcode = 'P0002';
  end if;
  perform blog_private.log_admin('restore_post', 'post', p_post_id::text);
end;
$$;

create function blog.admin_set_featured(p_post_id uuid, p_featured boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform blog_private.require_admin();
  update blog.posts set featured = p_featured
  where id = p_post_id and status = 'published' and hidden_at is null;
  if not found then
    raise exception 'Post not found' using errcode = 'P0002';
  end if;
  perform blog_private.log_admin(case when p_featured then 'feature_post' else 'unfeature_post' end,
    'post', p_post_id::text);
end;
$$;

-- Only posts copied without a known author. An empty p_user_id undoes a wrong link.
create function blog.admin_link_post_owner(p_post_id uuid, p_user_id uuid)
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
  if p_user_id is not null and not exists (select 1 from blog.profiles where id = p_user_id) then
    raise exception 'Account not found' using errcode = 'P0002';
  end if;
  update blog.posts set owner_id = p_user_id where id = p_post_id;
  perform blog_private.log_admin('link_post_owner', 'post', p_post_id::text,
    jsonb_build_object('from', v_before, 'to', p_user_id));
end;
$$;

-- Only a hidden post, and only with its exact title.
create function blog.admin_delete_post(p_post_id uuid, p_title text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_title text;
begin
  perform blog_private.require_admin();
  select title into v_title from blog.posts
  where id = p_post_id and hidden_at is not null for update;
  if not found then
    raise exception 'Hidden post not found' using errcode = 'P0002';
  end if;
  if v_title is distinct from p_title then
    raise exception 'The title does not match' using errcode = '22023';
  end if;
  delete from blog.posts where id = p_post_id;
  perform blog_private.log_admin('delete_post', 'post', p_post_id::text,
    jsonb_build_object('title', v_title));
end;
$$;

-- Comments

create function blog.admin_hide_comment(p_comment_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform blog_private.require_admin();
  if p_reason is null or p_reason !~ '\S' then
    raise exception 'Give a reason' using errcode = '23514';
  end if;
  update blog.comments
  set hidden_at = coalesce(hidden_at, now()), hidden_reason = btrim(p_reason), hidden_by_admin = true
  where id = p_comment_id and not hidden_by_admin;
  if not found then
    raise exception 'Comment not found or already hidden' using errcode = 'P0002';
  end if;
  perform blog_private.log_admin('hide_comment', 'comment', p_comment_id::text,
    jsonb_build_object('reason', btrim(p_reason)));
end;
$$;

create function blog.admin_restore_comment(p_comment_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform blog_private.require_admin();
  update blog.comments set hidden_at = null, hidden_reason = null, hidden_by_admin = false
  where id = p_comment_id and hidden_at is not null;
  if not found then
    raise exception 'Hidden comment not found' using errcode = 'P0002';
  end if;
  perform blog_private.log_admin('restore_comment', 'comment', p_comment_id::text);
end;
$$;

-- People

create function blog.admin_pause_user(p_user_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform blog_private.require_admin();
  if exists (select 1 from blog.admins where user_id = p_user_id) then
    raise exception 'The owner account cannot be paused' using errcode = '22023';
  end if;
  if not exists (select 1 from blog.profiles where id = p_user_id) then
    raise exception 'Account not found' using errcode = 'P0002';
  end if;
  insert into blog.account_pauses (user_id, reason) values (p_user_id, btrim(p_reason))
  on conflict (user_id) do nothing;
  if not found then
    raise exception 'Account is already paused' using errcode = 'P0002';
  end if;
  perform blog_private.log_admin('pause_user', 'user', p_user_id::text,
    jsonb_build_object('reason', btrim(p_reason)));
end;
$$;

create function blog.admin_unpause_user(p_user_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform blog_private.require_admin();
  delete from blog.account_pauses where user_id = p_user_id;
  if not found then
    raise exception 'Paused account not found' using errcode = 'P0002';
  end if;
  perform blog_private.log_admin('unpause_user', 'user', p_user_id::text);
end;
$$;

-- Tags

create function blog.admin_rename_tag(p_tag_id bigint, p_name text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_before text;
  v_name   text := blog_private.clean_tag(p_name);
begin
  perform blog_private.require_admin();
  select name into v_before from blog.tags where id = p_tag_id for update;
  if not found then
    raise exception 'Tag not found' using errcode = 'P0002';
  end if;
  begin
    update blog.tags set name = v_name where id = p_tag_id;
  exception when unique_violation then
    raise exception 'That tag already exists. Merge them instead' using errcode = '23505';
  end;
  perform blog_private.log_admin('rename_tag', 'tag', p_tag_id::text,
    jsonb_build_object('from', v_before, 'to', v_name));
end;
$$;

create function blog.admin_merge_tags(p_from_id bigint, p_into_id bigint)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_from text;
  v_into text;
begin
  perform blog_private.require_admin();
  -- Always locked in the same order, so two merges cannot block each other.
  perform 1 from blog.tags where id in (p_from_id, p_into_id) order by id for update;
  select name into v_from from blog.tags where id = p_from_id;
  select name into v_into from blog.tags where id = p_into_id;
  if v_from is null or v_into is null or p_from_id = p_into_id then
    raise exception 'Choose two existing tags' using errcode = 'P0002';
  end if;
  insert into blog.post_tags (post_id, tag_id)
  select post_id, p_into_id from blog.post_tags where tag_id = p_from_id
  on conflict do nothing;
  delete from blog.tags where id = p_from_id;
  perform blog_private.log_admin('merge_tags', 'tag', p_into_id::text,
    jsonb_build_object('from', v_from, 'into', v_into));
end;
$$;

-- Reports and settings

create function blog.admin_resolve_report(p_report_id uuid, p_outcome text, p_note text default null)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform blog_private.require_admin();
  if p_outcome is null or p_outcome not in ('resolved', 'dismissed') then
    raise exception 'Outcome must be resolved or dismissed' using errcode = '22023';
  end if;
  update blog.reports set status = p_outcome, admin_note = p_note, resolved_at = now()
  where id = p_report_id and status = 'open';
  if not found then
    raise exception 'Open report not found' using errcode = 'P0002';
  end if;
  perform blog_private.log_admin('resolve_report', 'report', p_report_id::text,
    jsonb_build_object('outcome', p_outcome));
end;
$$;

-- Leave a value out (null) to keep it. An empty notice removes the notice.
create function blog.admin_update_settings(
  p_signups_open boolean default null, p_comments_open boolean default null, p_notice text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v blog.site_settings;
begin
  perform blog_private.require_admin();
  update blog.site_settings
  set signups_open  = coalesce(p_signups_open, signups_open),
      comments_open = coalesce(p_comments_open, comments_open),
      notice        = coalesce(btrim(p_notice), notice)
  where id returning * into strict v;
  perform blog_private.log_admin('update_settings', 'settings', 'site',
    jsonb_build_object('signups_open', v.signups_open, 'comments_open', v.comments_open, 'notice', v.notice));
end;
$$;

-- Who may call what ----------------------------------------------------------
-- Postgres lets everyone call a new function. Per-schema default privileges
-- cannot switch that off, so every later migration that adds a function must
-- revoke it as well. A test fails if one is forgotten.

revoke all on all functions in schema blog, blog_private from public, anon, authenticated, service_role;

grant execute on function
  blog.record_view(uuid, text),
  blog.post_counts(uuid[]),
  blog.follow_counts(uuid),
  blog.popular_tags(integer),
  blog.search_posts(text, integer, integer)
to anon, authenticated;

grant execute on function
  blog.is_admin(),
  blog.ensure_my_profile(),
  blog.add_claps(uuid, integer),
  blog.set_post_tags(uuid, text[]),
  blog.set_comment_hidden(uuid, boolean),
  -- Safe to grant: each one starts with require_admin().
  blog.admin_hide_post(uuid, text),
  blog.admin_restore_post(uuid),
  blog.admin_set_featured(uuid, boolean),
  blog.admin_link_post_owner(uuid, uuid),
  blog.admin_delete_post(uuid, text),
  blog.admin_hide_comment(uuid, text),
  blog.admin_restore_comment(uuid),
  blog.admin_pause_user(uuid, text),
  blog.admin_unpause_user(uuid),
  blog.admin_rename_tag(bigint, text),
  blog.admin_merge_tags(bigint, bigint),
  blog.admin_resolve_report(uuid, text, text),
  blog.admin_update_settings(boolean, boolean, text)
to authenticated;

-- Policies and the search index run as the caller, so the caller needs these.
grant execute on function
  blog_private.can_write(),
  blog_private.can_react_to_post(uuid),
  blog_private.can_comment_on(uuid),
  blog_private.post_search_vector(text, text)
to authenticated;
