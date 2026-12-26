-- miniblogs v2: small additions for comments and reports.
--
-- Claps, follows and bookmarks need no limit: each person has at most one row for each
-- post or person.

set lock_timeout = '5s';

-- The browser chooses the id of a comment. When an answer gets lost and the same comment
-- is sent again, the second one hits the primary key, so nothing is posted twice.
grant insert (id) on blog.comments to authenticated;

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
