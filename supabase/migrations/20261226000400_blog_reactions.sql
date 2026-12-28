-- miniblogs v2: small additions for claps, comments and reports.
--
-- Claps, follows and bookmarks need no speed limit: each person has at most one row for
-- each post or person.

set lock_timeout = '5s';

-- The browser chooses the id of a comment. When an answer gets lost and the same comment
-- is sent again, the second one hits the primary key, so nothing is posted twice.
grant insert (id) on blog.comments to authenticated;

-- The same for claps, which come in batches. Each batch has an id from the browser, and
-- the row remembers the last ones, so a batch that is sent again is not counted again.
alter table blog.claps add column batches uuid[] not null default '{}';
comment on column blog.claps.batches is 'The newest 50 batch ids, newest first. See blog.add_claps().';

drop function blog.add_claps(uuid, integer);
-- Adds claps and returns the caller's own total for the post, at most 50.
create function blog.add_claps(p_post_id uuid, p_amount integer default 1, p_batch uuid default gen_random_uuid())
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
  if p_amount is null or p_amount not between 1 and 50 or p_batch is null then
    raise exception 'Clap between 1 and 50 times' using errcode = '22023';
  end if;
  if not blog_private.can_react_to_post(p_post_id) then
    raise exception 'Post not found' using errcode = 'P0002';
  end if;

  -- The conflict locks the row, so two calls at once add up one after the other.
  insert into blog.claps as c (post_id, user_id, count, batches)
  values (p_post_id, (select auth.uid()), p_amount, array[p_batch])
  on conflict (post_id, user_id) do update
    set count = case when p_batch = any (c.batches) then c.count
                     else least(50, c.count + excluded.count) end,
        batches = case when p_batch = any (c.batches) then c.batches
                       else (p_batch || c.batches)[1:50] end,
        updated_at = clock_timestamp()
  returning c.count into v_count;
  return v_count;
end;
$$;
revoke all on function blog.add_claps(uuid, integer, uuid) from public, anon, authenticated, service_role;
grant execute on function blog.add_claps(uuid, integer, uuid) to authenticated;

-- Stops floods, also from somebody who talks to the database without the website.
-- Arguments: how many, in what time.
create function blog_private.limit_new_rows()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user  uuid := (select auth.uid());
  v_count integer;
begin
  -- Copying old data has no signed-in user.
  if v_user is null then
    return new;
  end if;
  -- One at a time for each person, or many requests at once would all see the old number.
  perform pg_advisory_xact_lock(hashtextextended(tg_table_name || ':' || v_user::text, 0));
  if tg_table_name = 'comments' then
    select count(*) into v_count from blog.comments c
    where c.author_id = v_user and c.created_at > clock_timestamp() - tg_argv[1]::interval;
  else
    select count(*) into v_count from blog.reports r
    where r.reporter_id = v_user and r.created_at > clock_timestamp() - tg_argv[1]::interval;
  end if;
  if v_count >= tg_argv[0]::integer then
    -- The API answers this code with HTTP 429, "too many requests".
    raise exception 'Too many at once. Wait a little.' using errcode = 'PT429';
  end if;
  return new;
end;
$$;
revoke all on function blog_private.limit_new_rows() from public, anon, authenticated, service_role;

create trigger comments_limit before insert on blog.comments
  for each row execute function blog_private.limit_new_rows('20', '10 minutes');
create trigger reports_limit before insert on blog.reports
  for each row execute function blog_private.limit_new_rows('20', '1 day');

-- Views are not counted for now: no page shows them. Until one does, nobody may add rows.
revoke execute on function blog.record_view(uuid, text) from anon, authenticated;

reset lock_timeout;
