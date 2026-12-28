-- TEST ONLY. Makes quietkettle the admin, with a phone that is set up already, and gives the
-- admin tab something to show. Only for `pnpm test:e2e --keep`: the tests make their own admin,
-- and there can be only one.
insert into blog.admins (user_id) values ('a0000000-0000-4000-8000-000000000003');
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, secret, created_at, updated_at)
values ('d0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000003', 'Sample phone', 'totp',
        'verified', 'SAMPLE_SECRET', now(), now());

-- Old posts without an account.
insert into blog.posts (id, owner_id, legacy_author_name, imported, title, content, status, created_at, updated_at, published_at)
select format('b0000000-0000-4000-8000-0000000001%s', lpad(n::text, 2, '0'))::uuid, null, who, true, title, words,
       'published', now() - n * interval '31 days', now() - n * interval '31 days', now() - n * interval '31 days'
from (values
  (12, 'Tin Fox', 'A list of small doors', '<p>There are three small doors in this town. I will not say where.</p>'),
  (13, 'mossy (old)', 'First soup', '<p>It was mostly water, and I was proud of it.</p>'),
  (14, 'Old Owl', 'On buttons', '<p>One button is enough. Two buttons are a discussion.</p>')
) as old(n, who, title, words);

-- An advert, and reports about it, about a comment and about a post.
insert into blog.posts (id, owner_id, title, content, status, published_at) values
  ('b0000000-0000-4000-8000-000000000201', 'a0000000-0000-4000-8000-000000000006', 'Cheap watches',
   '<p>The best watches, for almost nothing. Write to me.</p>', 'published', now() - interval '3 hours');
insert into blog.reports (reporter_id, post_id, comment_id, reason, created_at) values
  ('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000201', null, 'Spam: it only sells watches', now() - interval '2 hours'),
  ('a0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000201', null, 'Spam', now() - interval '1 hour'),
  ('a0000000-0000-4000-8000-000000000004', null, 'c0000000-0000-4000-8000-000000000004', 'Something else: I think this is about my pens', now() - interval '26 hours');

insert into blog.account_pauses (user_id, reason, paused_at)
values ('a0000000-0000-4000-8000-000000000007', 'Too many letters to the same person.', now() - interval '2 days');

insert into blog.admin_log (admin_id, action, target_type, target_id, details, created_at) values
  ('a0000000-0000-4000-8000-000000000003', 'merge_tags', 'tag', '1', '{"from":"walk","into":"Walks","posts":2}', now() - interval '9 days'),
  ('a0000000-0000-4000-8000-000000000003', 'pause_user', 'user', 'a0000000-0000-4000-8000-000000000007', '{"reason":"Too many letters to the same person."}', now() - interval '2 days'),
  ('a0000000-0000-4000-8000-000000000003', 'hide_post', 'post', 'b0000000-0000-4000-8000-000000000019', '{"reason":"It copies a page from a cook book.","reports":0}', now() - interval '1 day');
