-- Privacy-friendly visitor engagement events table for Bossman Owusu Amoako's Portfolio
-- Tracks anonymous clicks and downloads (CV downloads, email copies/clicks, LinkedIn, GitHub, phone)
-- without storing IP addresses, cookies, or personal details.
-- Run this in Supabase Dashboard -> SQL Editor

create table if not exists public.site_events (
  id bigint generated always as identity primary key,
  visitor_id text not null check (char_length(btrim(visitor_id)) between 8 and 64),
  event_name text not null check (
    event_name in (
      'cv_download',
      'email_copy',
      'email_click',
      'linkedin_click',
      'github_click',
      'phone_click'
    )
  ),
  page_path text not null check (
    char_length(btrim(page_path)) between 1 and 200
    and left(page_path, 1) = '/'
    and page_path <> '/admin'
    and left(page_path, 7) <> '/admin/'
  ),
  label text not null default '' check (char_length(label) <= 120),
  device_type text not null default 'desktop' check (device_type in ('mobile', 'tablet', 'desktop')),
  created_at timestamptz not null default now()
);

-- Indexes for fast recency and per-event breakdown queries
create index if not exists site_events_created_at_idx
  on public.site_events (created_at desc);

create index if not exists site_events_name_created_idx
  on public.site_events (event_name, created_at desc);

-- Explicit least-privilege Data API grants
grant usage on schema public to anon, authenticated;
revoke all on table public.site_events from anon, authenticated;

-- Visitors (anon): INSERT only
grant insert on table public.site_events to anon;

-- Admin (authenticated): SELECT and DELETE (strictly restricted by RLS below)
grant select, delete on table public.site_events to authenticated;

-- Enable Row Level Security
alter table public.site_events enable row level security;

-- 1. Public visitor INSERT policy (allowlisted events and non-admin paths only)
drop policy if exists "allow_public_event_insert" on public.site_events;
create policy "allow_public_event_insert"
  on public.site_events
  for insert
  to anon
  with check (
    char_length(btrim(visitor_id)) between 8 and 64
    and event_name in (
      'cv_download',
      'email_copy',
      'email_click',
      'linkedin_click',
      'github_click',
      'phone_click'
    )
    and char_length(btrim(page_path)) between 1 and 200
    and left(page_path, 1) = '/'
    and page_path <> '/admin'
    and left(page_path, 7) <> '/admin/'
    and char_length(label) <= 120
    and device_type in ('mobile', 'tablet', 'desktop')
  );

-- 2. Admin-only SELECT policy (checks public.admin_emails allowlist)
drop policy if exists "allow_admin_event_select" on public.site_events;
create policy "allow_admin_event_select"
  on public.site_events
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.admin_emails ae
      where ae.email = lower(coalesce((select auth.jwt()) ->> 'email', ''))
    )
  );

-- 3. Admin-only DELETE policy (checks public.admin_emails allowlist)
drop policy if exists "allow_admin_event_delete" on public.site_events;
create policy "allow_admin_event_delete"
  on public.site_events
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.admin_emails ae
      where ae.email = lower(coalesce((select auth.jwt()) ->> 'email', ''))
    )
  );
