-- miniblogs v2: what a post card needs, stored beside the post.
--
-- The design sizes a card by the length of its text. Working that out for every
-- list would mean loading every whole post, and old ones can hold megabytes of
-- inline pictures. So the database keeps the plain text's start and its size.
--
-- No client role is granted insert or update on these columns.

set lock_timeout = '5s';

alter table blog.posts
  add column preview     text    not null default '',
  add column text_length integer not null default 0,
  add column word_count  integer not null default 0;
comment on column blog.posts.preview is
  'Start of the content as plain text, set by a trigger. Still user text: show it as text, never as HTML.';

-- Not a sanitiser: the result is plain text and may contain "<" again.
-- Old content can hold an author's email in a comment, also in one that never closes,
-- so comments go first. The tag patterns stop at the next "<", so hostile input cannot
-- make them slow.
create function blog_private.html_to_text(p_html text)
returns text
language plpgsql immutable
set search_path = ''
as $$
declare
  -- The rest of a tag. A ">" inside quotes does not end it.
  c_rest constant text := '(?:"[^"<]*"|''[^''<]*''|[^<>"''])*>';
  c_inline constant text := '</?(?:a|b|i|u|s|strong|em|span|code|mark|small|del|ins|strike)';
  v text := left(regexp_replace(p_html, 'data:image/[^"''\s>]*', '', 'g'), 1000000);
  v_sign text[];
begin
  v := regexp_replace(v, '<!--.*?(?:-->|$)', ' ', 'g');
  v := regexp_replace(v, '<script\M.*?(?:</script\s*>|$)', ' ', 'gi');
  v := regexp_replace(v, '<style\M.*?(?:</style\s*>|$)', ' ', 'gi');
  v := regexp_replace(v, c_inline || '(?:\s' || c_rest || '|>)', '', 'gi');
  v := regexp_replace(v, '<[!/a-z]' || c_rest, ' ', 'gi');
  v := regexp_replace(v, '<[!/a-z][^<>]*>', ' ', 'gi'); -- tags with a quote that never closes

  -- "&amp;" last, so that "&amp;lt;" becomes "&lt;" and not "<".
  foreach v_sign slice 1 in array array[
    ['nbsp', ' '], ['lt', '<'], ['gt', '>'], ['quot', '"'], ['apos', ''''],
    ['#39', ''''], ['#039', ''''], ['#x27', ''''], ['#34', '"'], ['#x2F', '/'], ['#47', '/'],
    ['#160', ' '], ['#xa0', ' '], ['lsquo', '‘'], ['rsquo', '’'], ['ldquo', '“'], ['rdquo', '”'],
    ['ndash', '–'], ['mdash', '—'], ['hellip', '…'], ['amp', '&']
  ] loop
    v := replace(v, '&' || v_sign[1] || ';', v_sign[2]);
  end loop;
  return btrim(regexp_replace(v, '[[:space:]\u00a0]+', ' ', 'g'));
end;
$$;

create function blog_private.set_post_preview()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_text text := blog_private.html_to_text(new.content);
begin
  new.preview     := left(v_text, 400);
  new.text_length := char_length(v_text);
  new.word_count  := case when v_text = '' then 0 else cardinality(string_to_array(v_text, ' ')) end;
  return new;
end;
$$;

revoke all on function blog_private.html_to_text(text), blog_private.set_post_preview()
  from public, anon, authenticated, service_role;

create trigger posts_set_preview before insert or update of content on blog.posts
  for each row execute function blog_private.set_post_preview();

-- Posts that are already there. Changes nothing else, not even updated_at.
update blog.posts set content = content;

reset lock_timeout;
