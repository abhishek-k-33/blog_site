-- miniblogs v2, part 3 of 4: table and column grants, row-level security.
--
-- Two locks on every table: a grant says which columns a role may touch at all,
-- a policy says which rows. Protected columns (owner, moderation, counters) are
-- simply never granted, so an API call that names one is refused.

grant usage on schema blog to anon, authenticated, service_role;
grant usage on schema blog_private to authenticated; -- its policies call helpers there

revoke all on all tables in schema blog, blog_private from public, anon, authenticated, service_role;

-- Reading
grant select on
  blog.profiles, blog.profile_details, blog.posts, blog.tags, blog.post_tags,
  blog.comments, blog.follows, blog.site_settings
to anon, authenticated;
grant select on
  blog.claps, blog.bookmarks, blog.account_pauses, blog.reports, blog.admin_log
to authenticated;

-- Writing
grant update (username, display_name, is_private) on blog.profiles to authenticated;
grant update (bio, avatar_url) on blog.profile_details to authenticated;
grant insert (title, content, excerpt, cover_url, cover_alt, status, comments_closed),
      update (title, content, excerpt, cover_url, cover_alt, status, comments_closed),
      delete
  on blog.posts to authenticated;
grant insert (post_id, parent_id, body), update (body), delete on blog.comments to authenticated;
grant insert (following_id), delete on blog.follows to authenticated;
grant insert (post_id), delete on blog.bookmarks to authenticated;
grant insert (post_id, comment_id, reason) on blog.reports to authenticated;

-- service_role skips row-level security, so it gets close to nothing: not
-- drafts, bookmarks, admins or the log. Add grants when a server task needs one.
grant select on blog.profiles, blog.site_settings to service_role;

-- blog.admins and blog.post_views have no grants and no policies at all.

-- Profiles -------------------------------------------------------------------

create policy "Names are public" on blog.profiles
  for select to anon, authenticated using (true);
create policy "Edit your own profile" on blog.profiles
  for update to authenticated
  using (id = (select auth.uid()) and (select blog_private.can_write()))
  with check (id = (select auth.uid()));

-- Written as "a public profile exists" so that a mistake hides instead of shows.
create policy "Details of public profiles" on blog.profile_details
  for select to anon, authenticated
  using (exists (select 1 from blog.profiles p where p.id = profile_details.id and not p.is_private));
create policy "Your own details" on blog.profile_details
  for select to authenticated using (id = (select auth.uid()));
create policy "Edit your own details" on blog.profile_details
  for update to authenticated
  using (id = (select auth.uid()) and (select blog_private.can_write()))
  with check (id = (select auth.uid()));

create policy "See your own pause, or all as admin" on blog.account_pauses
  for select to authenticated
  using (user_id = (select auth.uid()) or (select blog.is_admin()));

-- Posts ----------------------------------------------------------------------
-- Keep the three SELECT policies in step with blog_private.can_read_post().

create policy "Published posts are public" on blog.posts
  for select to anon, authenticated
  using (
    status = 'published' and hidden_at is null
    and (owner_id is null
         or exists (select 1 from blog.profiles p where p.id = posts.owner_id and not p.is_private))
  );
create policy "Your own posts" on blog.posts
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "Admin sees published posts, never drafts" on blog.posts
  for select to authenticated
  using (status = 'published' and (select blog.is_admin()));
create policy "Write your own posts" on blog.posts
  for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select blog_private.can_write()));
create policy "Edit your own posts" on blog.posts
  for update to authenticated
  using (owner_id = (select auth.uid()) and (select blog_private.can_write()))
  with check (owner_id = (select auth.uid()));
create policy "Delete your own posts" on blog.posts
  for delete to authenticated
  using (owner_id = (select auth.uid()) and (select blog_private.can_write()));

-- Follow the post: the inner query is itself limited by the policies on posts.
create policy "Tags of posts you can read" on blog.post_tags
  for select to anon, authenticated
  using (exists (select 1 from blog.posts p where p.id = post_tags.post_id));
create policy "Tags in use on posts you can read" on blog.tags
  for select to anon, authenticated
  using (exists (select 1 from blog.post_tags pt where pt.tag_id = tags.id));

-- Comments -------------------------------------------------------------------

create policy "Comments on posts you can read" on blog.comments
  for select to anon, authenticated
  using (hidden_at is null and exists (select 1 from blog.posts p where p.id = comments.post_id));
create policy "Your own comments" on blog.comments
  for select to authenticated using (author_id = (select auth.uid()));
create policy "Hidden comments for the post author and admin" on blog.comments
  for select to authenticated
  using (exists (
    select 1 from blog.posts p
    where p.id = comments.post_id
      and (p.owner_id = (select auth.uid()) or (select blog.is_admin()))));
create policy "Comment while comments are open" on blog.comments
  for insert to authenticated
  with check (author_id = (select auth.uid())
              and (select blog_private.can_write())
              and blog_private.can_comment_on(post_id));
create policy "Edit your own comment while comments are open" on blog.comments
  for update to authenticated
  using (author_id = (select auth.uid())
         and (select blog_private.can_write())
         and blog_private.can_comment_on(post_id))
  with check (author_id = (select auth.uid()));
create policy "Delete your own comment" on blog.comments
  for delete to authenticated
  using (author_id = (select auth.uid()) and (select blog_private.can_write()));

-- Claps, follows, bookmarks --------------------------------------------------

create policy "Your own claps" on blog.claps
  for select to authenticated using (user_id = (select auth.uid()));

create policy "Follows between public profiles" on blog.follows
  for select to anon, authenticated
  using (
    exists (select 1 from blog.profiles p where p.id = follows.follower_id and not p.is_private)
    and exists (select 1 from blog.profiles p where p.id = follows.following_id and not p.is_private));
create policy "Whom you follow" on blog.follows
  for select to authenticated using (follower_id = (select auth.uid()));
create policy "Your public followers" on blog.follows
  for select to authenticated
  using (following_id = (select auth.uid())
         and exists (select 1 from blog.profiles p where p.id = follows.follower_id and not p.is_private));
create policy "Follow a public profile" on blog.follows
  for insert to authenticated
  with check (follower_id = (select auth.uid())
              and (select blog_private.can_write())
              and exists (select 1 from blog.profiles p where p.id = follows.following_id and not p.is_private));
create policy "Unfollow" on blog.follows
  for delete to authenticated
  using (follower_id = (select auth.uid()) and (select blog_private.can_write()));

create policy "Your own bookmarks" on blog.bookmarks
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Bookmark a post you can read" on blog.bookmarks
  for insert to authenticated
  with check (user_id = (select auth.uid())
              and (select blog_private.can_write())
              and exists (select 1 from blog.posts p where p.id = bookmarks.post_id));
create policy "Remove your own bookmark" on blog.bookmarks
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select blog_private.can_write()));

-- Moderation -----------------------------------------------------------------

create policy "Report something you can read" on blog.reports
  for insert to authenticated
  with check (reporter_id = (select auth.uid())
              and (select blog_private.can_write())
              and (post_id is null or blog_private.can_react_to_post(post_id))
              and (comment_id is null
                   or exists (select 1 from blog.comments c where c.id = reports.comment_id)));
create policy "Only admin reads reports" on blog.reports
  for select to authenticated using ((select blog.is_admin()));
create policy "Only admin reads the log" on blog.admin_log
  for select to authenticated using ((select blog.is_admin()));
create policy "Site settings are public" on blog.site_settings
  for select to anon, authenticated using (true);
