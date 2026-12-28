-- miniblogs v2: old posts outlive the account they were linked to.
--
-- An old post copied without a known author can be linked to an account by the
-- admin. If that account is deleted, the post goes back to having no owner and
-- shows its old author name again, instead of being deleted with the account.
--
-- A post that was not public at that moment (a draft, or the account was
-- private) must not become public by this. It is kept, but hidden: only the
-- admin can see it.

set lock_timeout = '5s';

create function blog_private.keep_old_posts()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  update blog.posts
  set owner_id      = null,
      title         = case when title ~ '\S' then title else 'Untitled' end,
      hidden_at     = case when status = 'draft' or old.is_private then coalesce(hidden_at, now()) else hidden_at end,
      hidden_reason = case when status = 'draft' or old.is_private
                           then coalesce(hidden_reason, 'Not public when the account was deleted')
                           else hidden_reason end,
      status        = 'published'
  where owner_id = old.id and legacy_author_name is not null;
  return old;
end;
$$;
revoke all on function blog_private.keep_old_posts() from public, anon, authenticated, service_role;

-- Before the row goes, so the cascade no longer finds these posts.
create trigger profiles_keep_old_posts before delete on blog.profiles
  for each row execute function blog_private.keep_old_posts();

reset lock_timeout;
