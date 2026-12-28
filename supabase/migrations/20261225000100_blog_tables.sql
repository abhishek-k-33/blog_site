-- miniblogs v2, part 1 of 4: schemas, tables, constraints, indexes.
--
-- Everything new lives in `blog` (reachable through the API once the owner
-- exposes it) and `blog_private` (helpers, never exposed). Nothing in `public`
-- is touched. Row-level security is on from the start and no client role has
-- any grant until part 3, so a half-applied set of files exposes nothing.

set lock_timeout = '5s';

create schema blog;
create schema blog_private;
revoke all on schema blog, blog_private from public;

comment on schema blog is 'miniblogs v2 tables and API functions.';
comment on schema blog_private is 'miniblogs v2 internals. Never add to the exposed schemas.';

-- Used by an index on posts, so it has to exist before the table.
-- Inline images are cut out and the text is capped: a tsvector may not pass 1 MB.
create function blog_private.post_search_vector(title text, content text)
returns tsvector
language sql
immutable
parallel safe
set search_path = ''
as $$
  select setweight(to_tsvector('pg_catalog.english'::regconfig, left(title, 2000)), 'A')
      || setweight(to_tsvector('pg_catalog.english'::regconfig,
           left(regexp_replace(content, 'data:image/[^"''\s>]*', '', 'g'), 100000)), 'B')
$$;

-- People ---------------------------------------------------------------------

-- Only what may appear next to a comment. RLS cannot hide single columns, so
-- everything a private person hides is in profile_details.
create table blog.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  username     text not null,
  display_name text not null,
  is_private   boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint profiles_username_format check (username ~ '^[A-Za-z0-9_]{3,30}$'),
  constraint profiles_username_not_reserved check (lower(username) not in (
    'admin', 'administrator', 'moderator', 'support', 'staff', 'system', 'root',
    'miniblogs', 'mero', 'official', 'owner')),
  constraint profiles_display_name_ok check (
    char_length(display_name) <= 60 and display_name ~ '\S' and display_name !~ '[[:cntrl:]]')
);
create unique index profiles_username_key on blog.profiles (lower(username));

create table blog.profile_details (
  id         uuid primary key references blog.profiles (id) on delete cascade,
  bio        text not null default '',
  avatar_url text,
  updated_at timestamptz not null default now(),
  constraint profile_details_bio_length check (char_length(bio) <= 500),
  constraint profile_details_avatar_ok check (
    char_length(avatar_url) <= 2048 and avatar_url ~ '^(https://|/[^/])')
);

-- A row here means: may sign in and read, may not write.
create table blog.account_pauses (
  user_id   uuid primary key references blog.profiles (id) on delete cascade,
  reason    text not null,
  paused_at timestamptz not null default now(),
  constraint account_pauses_reason_length check (reason ~ '\S' and char_length(reason) <= 500)
);

-- The owner account. Filled in by hand in the SQL editor; no client role,
-- including service_role, has any grant on it.
create table blog.admins (
  user_id    uuid primary key references blog.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create unique index admins_only_one on blog.admins ((true));

-- Posts ----------------------------------------------------------------------

create table blog.posts (
  id                 uuid primary key default gen_random_uuid(),
  owner_id           uuid default auth.uid() references blog.profiles (id) on delete cascade,
  legacy_author_name text,
  title              text not null default '',
  content            text not null default '',
  excerpt            text not null default '',
  cover_url          text,
  cover_alt          text not null default '',
  status             text not null default 'draft',
  comments_closed    boolean not null default false,
  featured           boolean not null default false,
  hidden_at          timestamptz,
  hidden_reason      text,
  -- Copied from the old site. Such rows may exceed the size limits below,
  -- because old posts must not be cut or lost.
  imported           boolean not null default false,
  legacy_claps       integer not null default 0,
  legacy_views       integer not null default 0,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  published_at       timestamptz,
  constraint posts_status_known check (status in ('draft', 'published')),
  constraint posts_has_author check (owner_id is not null or legacy_author_name ~ '\S'),
  constraint posts_draft_has_owner check (status = 'published' or owner_id is not null),
  constraint posts_published_complete check (
    status = 'draft' or (title ~ '\S' and published_at is not null)),
  constraint posts_title_length check (char_length(title) <= case when imported then 2000 else 200 end),
  constraint posts_content_length check (
    char_length(content) <= case when imported then 20000000 else 200000 end),
  constraint posts_excerpt_length check (char_length(excerpt) <= case when imported then 5000 else 500 end),
  constraint posts_cover_alt_length check (char_length(cover_alt) <= 300),
  constraint posts_cover_ok check (
    (char_length(cover_url) <= 2048 and cover_url ~ '^(https://|/[^/])')
    or (imported and cover_url ~* '^(https?://|/[^/]|data:image/(png|jpe?g|webp|gif);base64,)')),
  -- Also stops an author from turning a hidden post back into a draft, which
  -- would take it out of the admin's sight.
  constraint posts_hidden_consistent check (
    (hidden_at is null and hidden_reason is null)
    or (hidden_at is not null and hidden_reason ~ '\S'
        and char_length(hidden_reason) <= 500 and status = 'published')),
  constraint posts_legacy_counts check (legacy_claps >= 0 and legacy_views >= 0)
);
comment on column blog.posts.content is
  'UNTRUSTED HTML. Any signed-in user can write it straight through the API, so it must be sanitised every time it is displayed.';
comment on column blog.posts.owner_id is
  'Empty only for old posts whose author is unknown. Nobody can edit those; an admin can link an owner.';

-- Home feed. Queries must repeat the two conditions to use this index.
create index posts_feed_idx on blog.posts (published_at desc, id)
  where status = 'published' and hidden_at is null;
create index posts_owner_idx on blog.posts (owner_id, updated_at desc);
create index posts_search_idx on blog.posts
  using gin (blog_private.post_search_vector(title, content))
  where status = 'published' and hidden_at is null;

create table blog.tags (
  id         bigint generated always as identity primary key,
  name       text not null,
  created_at timestamptz not null default now(),
  constraint tags_name_ok check (
    char_length(name) between 1 and 40 and name = btrim(name) and name !~ '[[:cntrl:]]')
);
create unique index tags_name_key on blog.tags (lower(name));

create table blog.post_tags (
  post_id uuid not null references blog.posts (id) on delete cascade,
  tag_id  bigint not null references blog.tags (id) on delete cascade,
  primary key (post_id, tag_id)
);
create index post_tags_tag_idx on blog.post_tags (tag_id);

-- Reactions ------------------------------------------------------------------

create table blog.comments (
  id                 uuid primary key default gen_random_uuid(),
  post_id            uuid not null references blog.posts (id) on delete cascade,
  parent_id          uuid,
  author_id          uuid default auth.uid() references blog.profiles (id) on delete cascade,
  legacy_author_name text,
  legacy_quote       text,
  body               text not null,
  hidden_at          timestamptz,
  hidden_reason      text,
  hidden_by_admin    boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint comments_body_length check (body ~ '\S' and char_length(body) <= 2000),
  constraint comments_has_author check (author_id is not null or legacy_author_name ~ '\S'),
  constraint comments_not_own_parent check (parent_id <> id),
  constraint comments_hidden_consistent check (
    hidden_at is not null or (hidden_reason is null and not hidden_by_admin)),
  constraint comments_hidden_reason_length check (char_length(hidden_reason) <= 500),
  constraint comments_id_post_key unique (id, post_id),
  -- A reply stays on the same post as its parent. If the parent goes, other
  -- people's replies stay and become normal comments.
  constraint comments_parent_fkey foreign key (parent_id, post_id)
    references blog.comments (id, post_id) on delete set null (parent_id)
);
comment on column blog.comments.body is 'Plain text. Show it as text, never as HTML.';
create index comments_post_idx on blog.comments (post_id, created_at);
create index comments_author_idx on blog.comments (author_id);
create index comments_parent_idx on blog.comments (parent_id) where parent_id is not null;

create table blog.claps (
  post_id    uuid not null references blog.posts (id) on delete cascade,
  user_id    uuid not null references blog.profiles (id) on delete cascade,
  count      smallint not null,
  updated_at timestamptz not null default now(),
  primary key (post_id, user_id),
  constraint claps_count_range check (count between 1 and 50)
);
create index claps_user_idx on blog.claps (user_id);

create table blog.follows (
  follower_id  uuid not null default auth.uid() references blog.profiles (id) on delete cascade,
  following_id uuid not null references blog.profiles (id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (follower_id, following_id),
  constraint follows_not_self check (follower_id <> following_id)
);
create index follows_following_idx on blog.follows (following_id);

create table blog.bookmarks (
  user_id    uuid not null default auth.uid() references blog.profiles (id) on delete cascade,
  post_id    uuid not null references blog.posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index bookmarks_post_idx on blog.bookmarks (post_id);

-- One row per visitor and post. The hash covers the post id too, so the same
-- visitor cannot be followed from post to post, even by someone with the table.
create table blog.post_views (
  post_id      uuid not null references blog.posts (id) on delete cascade,
  visitor_hash bytea not null,
  primary key (post_id, visitor_hash)
);

-- Moderation -----------------------------------------------------------------

create table blog.reports (
  id          uuid primary key default gen_random_uuid(),
  -- Emptied when the reporter deletes their account, so the report still counts.
  reporter_id uuid default auth.uid() references blog.profiles (id) on delete set null,
  post_id     uuid references blog.posts (id) on delete cascade,
  comment_id  uuid references blog.comments (id) on delete cascade,
  reason      text not null,
  status      text not null default 'open',
  admin_note  text,
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  constraint reports_one_target check (num_nonnulls(post_id, comment_id) = 1),
  constraint reports_reason_length check (reason ~ '\S' and char_length(reason) <= 1000),
  constraint reports_note_length check (char_length(admin_note) <= 1000),
  constraint reports_status_known check (status in ('open', 'resolved', 'dismissed')),
  constraint reports_resolved_consistent check ((status = 'open') = (resolved_at is null))
);
create unique index reports_one_open_per_post on blog.reports (reporter_id, post_id)
  where status = 'open' and post_id is not null;
create unique index reports_one_open_per_comment on blog.reports (reporter_id, comment_id)
  where status = 'open' and comment_id is not null;
create index reports_open_idx on blog.reports (created_at) where status = 'open';
create index reports_reporter_idx on blog.reports (reporter_id);
create index reports_post_idx on blog.reports (post_id);
create index reports_comment_idx on blog.reports (comment_id);

-- No foreign keys on purpose: history must outlive what it describes and must
-- never block a deletion.
create table blog.admin_log (
  id          bigint generated always as identity primary key,
  admin_id    uuid not null,
  action      text not null,
  target_type text not null,
  target_id   text not null,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index admin_log_created_idx on blog.admin_log (created_at desc);

create table blog.site_settings (
  id            boolean primary key default true,
  signups_open  boolean not null default true,
  comments_open boolean not null default true,
  notice        text not null default '',
  updated_at    timestamptz not null default now(),
  constraint site_settings_single_row check (id),
  constraint site_settings_notice_length check (char_length(notice) <= 300)
);
insert into blog.site_settings default values;

alter table blog.profiles        enable row level security;
alter table blog.profile_details enable row level security;
alter table blog.account_pauses  enable row level security;
alter table blog.admins          enable row level security;
alter table blog.posts           enable row level security;
alter table blog.tags            enable row level security;
alter table blog.post_tags       enable row level security;
alter table blog.comments        enable row level security;
alter table blog.claps           enable row level security;
alter table blog.follows         enable row level security;
alter table blog.bookmarks       enable row level security;
alter table blog.post_views      enable row level security;
alter table blog.reports         enable row level security;
alter table blog.admin_log       enable row level security;
alter table blog.site_settings   enable row level security;

reset lock_timeout;
