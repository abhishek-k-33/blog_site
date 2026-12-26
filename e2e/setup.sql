-- TEST ONLY. What a new Supabase project already has before our migrations run:
-- the roles, and schemas for the login server and the storage, which make their own tables.
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create role authenticator login noinherit;
create role supabase_auth_admin login noinherit createrole;
create role postgres login createdb createrole bypassrls;
grant anon, authenticated, service_role to authenticator, postgres;
grant create on database app to postgres, supabase_auth_admin;
alter schema public owner to postgres;
grant usage on schema public to anon, authenticated, service_role;
create schema auth authorization supabase_auth_admin;
grant usage on schema auth to anon, authenticated, service_role, postgres;
alter role supabase_auth_admin set search_path = 'auth';
alter default privileges for role supabase_auth_admin in schema auth grant all on tables to postgres;

create role supabase_storage_admin login noinherit createrole;
grant create on database app to supabase_storage_admin;
grant anon, authenticated, service_role to supabase_storage_admin;
create schema storage authorization supabase_storage_admin;
grant usage on schema storage to anon, authenticated, service_role, postgres;
alter role supabase_storage_admin set search_path = 'storage';
alter default privileges for role supabase_storage_admin in schema storage
  grant all on tables to postgres, anon, authenticated, service_role;
-- On Supabase, postgres may add rules to storage.objects. Here it can because of this.
grant supabase_storage_admin to postgres with inherit true;
