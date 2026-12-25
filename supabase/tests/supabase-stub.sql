-- TEST ONLY. Never run this on a real project.
--
-- A small stand-in for what Supabase adds to Postgres, just enough for the
-- migrations: the roles, auth.users, auth.uid() and auth.jwt(). As on Supabase,
-- `postgres` is not a superuser, does not own auth.users, and account changes
-- are made by supabase_auth_admin.

create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create role supabase_auth_admin nologin noinherit;
create role postgres login createdb createrole bypassrls;
grant anon, authenticated, service_role to postgres;

do $$ begin execute format('alter database %I owner to postgres', current_database()); end $$;
alter schema public owner to postgres;
grant usage on schema public to anon, authenticated, service_role;

create schema auth authorization supabase_auth_admin;
grant usage on schema auth to anon, authenticated, service_role, postgres;

create table auth.users (
  id                 uuid primary key,
  email              text,
  raw_user_meta_data jsonb,
  created_at         timestamptz default now()
);
alter table auth.users owner to supabase_auth_admin;
grant all on auth.users to postgres;

create function auth.jwt() returns jsonb language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true), '')::jsonb
$$;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid
$$;
