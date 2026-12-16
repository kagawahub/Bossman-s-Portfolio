-- Privacy-friendly visitor analytics table for Bossman Owusu Amoako's Portfolio
-- Stores approximate Country & City (resolved from Vercel geo headers) without storing IP addresses or cookies.
-- Safe to run on both fresh databases and existing site_visits tables.
-- Run this in Supabase Dashboard -> SQL Editor

create table if not exists public.site_visits (
  id bigint generated always as identity primary key,
  visitor_id text not null check (char_length(btrim(visitor_id)) between 8 and 64),
  page_path text not null check (
    char_length(btrim(page_path)) between 1 and 200
    and left(page_path, 1) = '/'
    and page_path <> '/admin'
    and left(page_path, 7) <> '/admin/'
  ),
  referrer text not null default 'Direct' check (char_length(referrer) <= 200),
  device_type text not null default 'desktop' check (device_type in ('mobile', 'tablet', 'desktop')),
  country text not null default 'Unknown' check (char_length(country) <= 100),
  city text not null default 'Unknown' check (char_length(city) <= 120),
  country_code text not null default '' check (char_length(country_code) <= 8),
  created_at timestamptz not null default now()
);

-- Upgrade existing site_visits tables safely without losing recorded visits
alter table public.site_visits
  add column if not exists country text not null default 'Unknown';

alter table public.site_visits
  add column if not exists city text not null default 'Unknown';

alter table public.site_visits
  add column if not exists country_code text not null default '';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'site_visits_country_len'
      and conrelid = 'public.site_visits'::regclass
  ) then
    alter table public.site_visits
      add constraint site_visits_country_len
      check (char_length(country) <= 100);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'site_visits_city_len'
      and conrelid = 'public.site_visits'::regclass
  ) then
    alter table public.site_visits
      add constraint site_visits_city_len
      check (char_length(city) <= 120);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'site_visits_country_code_len'
      and conrelid = 'public.site_visits'::regclass
  ) then
    alter table public.site_visits
      add constraint site_visits_country_code_len
      check (char_length(country_code) <= 8);
  end if;
end $$;

-- Indexes for fast time-range, page, and location queries
create index if not exists site_visits_created_at_idx
  on public.site_visits (created_at desc);

create index if not exists site_visits_page_path_idx
  on public.site_visits (page_path);

create index if not exists site_visits_location_idx
  on public.site_visits (country, city);

-- Explicit least-privilege Data API grants
grant usage on schema public to anon, authenticated;
revoke all on table public.site_visits from anon, authenticated;

-- Visitors (anon): INSERT only
grant insert on table public.site_visits to anon;

-- Admin (authenticated): SELECT and DELETE (strictly restricted by RLS below)
grant select, delete on table public.site_visits to authenticated;

-- Enable Row Level Security
alter table public.site_visits enable row level security;

-- 1. Public visitor INSERT policy (non-admin paths only)
drop policy if exists "allow_public_visit_insert" on public.site_visits;
create policy "allow_public_visit_insert"
  on public.site_visits
  for insert
  to anon
  with check (
    char_length(btrim(visitor_id)) between 8 and 64
    and char_length(btrim(page_path)) between 1 and 200
    and left(page_path, 1) = '/'
    and page_path <> '/admin'
    and left(page_path, 7) <> '/admin/'
    and device_type in ('mobile', 'tablet', 'desktop')
    and char_length(referrer) <= 200
    and char_length(country) <= 100
    and char_length(city) <= 120
    and char_length(country_code) <= 8
  );

-- 2. Admin-only SELECT policy
drop policy if exists "allow_admin_visit_select" on public.site_visits;
create policy "allow_admin_visit_select"
  on public.site_visits
  for select
  to authenticated
  using (
    lower(coalesce((select auth.jwt()) ->> 'email', '')) = 'ghowusuboss@gmail.com'
  );

-- 3. Admin-only DELETE policy
drop policy if exists "allow_admin_visit_delete" on public.site_visits;
create policy "allow_admin_visit_delete"
  on public.site_visits
  for delete
  to authenticated
  using (
    lower(coalesce((select auth.jwt()) ->> 'email', '')) = 'ghowusuboss@gmail.com'
  );
