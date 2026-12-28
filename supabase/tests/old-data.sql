-- TEST ONLY. Invented rows for the old tables, including broken ones.
insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-4000-8000-000000000001', 'one@example.test', '{"display_name": "One"}'),
  ('a0000000-0000-4000-8000-000000000002', 'two@example.test', '{"display_name": "Two", "username": "taken", "bio": null, "social": {"x": "y"}, "cover": "data:image/jpeg;base64,AAAA", "avatar": "data:image/png;base64,AAAA"}'),
  ('a0000000-0000-4000-8000-000000000003', 'three@example.test', null);

insert into public.profiles (id, data) values
  ('a0000000-0000-4000-8000-000000000001', '{"name": "One &amp; Only", "username": "one", "bio": "Hi", "email": "one@example.test", "phone": "000", "avatar": "data:image/png;base64,AAAA", "privacy": {"isPublic": false}}'),
  ('a0000000-0000-4000-8000-000000000002', '{"name": "Two", "username": "two", "avatar": "https://example.test/a.png", "privacy": {"isPublic": true}}'),
  ('A0000000-0000-4000-8000-000000000003', '{"name": "three@example.test", "username": "one"}'),
  ('local_user', '{"name": "Local"}'),
  ('b0000000-0000-4000-8000-000000000009', '"not an object"');

insert into public.posts (id, title, content, excerpt, author, author_id, author_email, cover_image, tags, claps, views, created_at) values
  ('c0000000-0000-4000-8000-000000000001', 'Private &lt;life&gt;', '<p>one</p>', 'one', 'One', 'a0000000-0000-4000-8000-000000000001', 'one@example.test', '/uploads/a.png', array['Soup',' #soup ','',null,'Long tag that goes on and on and on and on and on'], 7, 90, '2025-01-01 10:00+00'),
  ('c0000000-0000-4000-8000-000000000002', 'Public', '<!-- AUTHOR_EMAIL: two@example.test --><!-- COVER_IMAGE: https://example.test/c.png --><p>two</p>', null, 'Two', 'a0000000-0000-4000-8000-000000000002', null, null, null, null, -3, '2025-01-02 10:00+00'),
  -- The name and email match an account, the id does not: must stay unlinked.
  ('c0000000-0000-4000-8000-000000000003', 'By name only', '<p>three</p>', '', 'Two', null, 'two@example.test', 'javascript:alert(1)', '{}', 0, 0, '2025-01-03 10:00+00'),
  ('c0000000-0000-4000-8000-000000000004', '   ', '', '', 'four@example.test', 'd0000000-0000-4000-8000-000000000004', null, 'data:image/png;base64,AAAA', array['Thoughts'], 1, 1, '2025-01-04 10:00+00'),
  ('c0000000-0000-4000-8000-000000000005', repeat('long ', 100), repeat('<p>word</p>', 40000), '', '', 'not-an-id', null, null, null, 0, 0, '2025-01-05 10:00+00'),
  ('c0000000-0000-4000-8000-0000000000f1', '__SYSTEM_PROFILES__', '[{"email":"one@example.test"}]', '', '__SYSTEM__', null, null, null, null, 0, 0, now()),
  ('c0000000-0000-4000-8000-0000000000f2', 'Odd system row', '{}', '', '__SYSTEM__', null, null, null, null, 0, 0, now());

insert into public.follows (follower_id, following_id) values
  ('a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002'),
  ('A0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002'),
  ('a0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002'),
  ('two@example.test', 'a0000000-0000-4000-8000-000000000001');

insert into public.bookmarks (user_id, post_id) values
  ('a0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000003'),
  ('a0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-0000000000f1'),
  ('nobody', 'c0000000-0000-4000-8000-000000000003');

insert into public.responses (id, post_id, author_id, author_name, content, quoted_text, parent_id, claps, is_hidden) values
  ('e0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000002', 'Two', 'Top &amp; first', 'a quote', null, 4, false),
  ('e0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000003', 'gone', 'Gone', 'Reply', null, 'e0000000-0000-4000-8000-000000000001', 0, null),
  ('e0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000002', 'Two', 'Deep reply', null, 'e0000000-0000-4000-8000-000000000002', 0, false),
  ('e0000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000002', 'Two', 'Hidden one', null, null, 0, true),
  ('e0000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002', 'Two', 'Under closed post', null, null, 0, false),
  ('e0000000-0000-4000-8000-000000000006', 'c0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000002', 'Two', '   ', null, null, 0, false);
-- As after a clap on the old site.
update public.responses set updated_at = created_at + interval '1 day';

insert into public.post_settings (post_id, discussion_closed, responses_hidden) values
  ('c0000000-0000-4000-8000-000000000002', false, true);
insert into public.post_views (post_id, reader_id) values
  ('c0000000-0000-4000-8000-000000000001', 'one@example.test');

-- What the old site kept in rows of `posts`: one that is also in the table, one that is only
-- here, and one of nobody we know.
insert into public.posts (id, title, content, excerpt, author, created_at) values
  ('c0000000-0000-4000-8000-0000000000f3', '__SYSTEM_FOLLOWS__', '[{"followerId":"a0000000-0000-4000-8000-000000000002","followingId":"a0000000-0000-4000-8000-000000000001","createdAt":"2026-01-02T03:04:05.000Z"},{"followerId":"guest","followingId":"a0000000-0000-4000-8000-000000000001","createdAt":"x"}]', '', '__SYSTEM__', now()),
  ('c0000000-0000-4000-8000-0000000000f4', '__SYSTEM_BOOKMARKS__', '[{"userId":"a0000000-0000-4000-8000-000000000002","postId":"c0000000-0000-4000-8000-000000000001","createdAt":"2026-01-02T03:04:05.000Z"},{"userId":"a0000000-0000-4000-8000-000000000002","postId":"gone"}]', '', '__SYSTEM__', now()),
  ('c0000000-0000-4000-8000-0000000000f5', '__SYSTEM_RESPONSES__', '[{"id":"e0000000-0000-4000-8000-0000000000aa","postId":"c0000000-0000-4000-8000-000000000001","authorId":"a0000000-0000-4000-8000-000000000002","authorName":"Two","content":"Only in the system row","createdAt":"2026-01-02T03:04:05.000Z"},{"id":"old-7","parentId":"e0000000-0000-4000-8000-0000000000aa","postId":"c0000000-0000-4000-8000-000000000001","authorName":"Guest","content":"Its reply"},{"id":"e0000000-0000-4000-8000-000000000001","postId":"c0000000-0000-4000-8000-000000000001","content":"Not this text: the table has it"}]', '', '__SYSTEM__', now());
