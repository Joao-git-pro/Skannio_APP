-- Imita o mínimo do Supabase para testar as migrações num Postgres vazio.
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create schema realtime; create schema storage; create schema extensions;
create table auth.users(id uuid primary key default gen_random_uuid(), email text);
grant usage on schema auth, realtime, storage to authenticated, anon;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid',true),'')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
create table realtime.messages(extension text, topic text); alter table realtime.messages enable row level security;
create function realtime.topic() returns text language sql as $$ select '' $$;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(bucket_id text,name text);
create function storage.foldername(n text) returns text[] language sql as $$ select string_to_array(n,'/') $$;
create publication supabase_realtime;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
