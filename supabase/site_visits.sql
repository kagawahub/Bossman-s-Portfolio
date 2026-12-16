-- Privacy-friendly visitor analytics table for Bossman Owusu Amoako's Portfolio
-- Stores no IP addresses, cookies, or personal information.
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
  created_at timestamptz not null default now()
);

-- Indexes for fast time-range summaries and top-page aggregation
create index if not exists site_visits_created_at_idx
  on public.site_visits (created_at desc);

create index if not exists site_visits_page_path_idx
  on public.site_visits (page_path);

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
