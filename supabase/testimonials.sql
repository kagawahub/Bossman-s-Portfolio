-- Testimonials table & moderation RLS for Bossman Owusu Amoako's Portfolio
-- Visitors can submit new testimonials (saved as 'pending' for review) and read only 'approved' ones.
-- Authorized admins (in public.admin_emails) can approve, hide, feature, edit, add, reorder, and delete.
-- Run this in Supabase Dashboard -> SQL Editor

create table if not exists public.testimonials (
  id bigint generated always as identity primary key,
  name text not null check (char_length(btrim(name)) between 2 and 100),
  role text not null check (char_length(btrim(role)) between 2 and 100),
  organization text not null default '' check (char_length(organization) <= 120),
  relationship text not null default 'Colleague' check (char_length(relationship) <= 60),
  rating smallint not null default 5 check (rating between 1 and 5),
  quote text not null check (char_length(btrim(quote)) between 15 and 1000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'hidden')),
  featured boolean not null default false,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Index for fast public carousel sorting and admin moderation filtering
create index if not exists testimonials_status_sort_idx
  on public.testimonials (status, featured desc, display_order asc, created_at desc);

-- Automatically refresh updated_at on updates (SECURITY INVOKER, fixed search_path)
create or replace function public.set_testimonials_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_testimonials_updated_at on public.testimonials;
create trigger trg_testimonials_updated_at
  before update on public.testimonials
  for each row
  execute function public.set_testimonials_updated_at();

-- Explicit least-privilege Data API grants
grant usage on schema public to anon, authenticated;
revoke all on table public.testimonials from anon, authenticated;

-- Visitors (anon): read approved rows & insert pending submissions only
grant select, insert on table public.testimonials to anon;

-- Authenticated admins: full CRUD (restricted strictly to public.admin_emails via RLS below)
grant select, insert, update, delete on table public.testimonials to authenticated;

-- Enable Row Level Security
alter table public.testimonials enable row level security;

-- 1. Public visitor SELECT policy (approved only)
drop policy if exists "allow_public_testimonial_select" on public.testimonials;
create policy "allow_public_testimonial_select"
  on public.testimonials
  for select
  to anon
  using (status = 'approved');

-- 2. Public visitor INSERT policy (always pending, cannot spoof featured or display_order)
drop policy if exists "allow_public_testimonial_insert" on public.testimonials;
create policy "allow_public_testimonial_insert"
  on public.testimonials
  for insert
  to anon
  with check (
    status = 'pending'
    and featured = false
    and display_order = 0
    and rating between 1 and 5
    and char_length(btrim(name)) between 2 and 100
    and char_length(btrim(role)) between 2 and 100
    and char_length(btrim(quote)) between 15 and 1000
    and char_length(organization) <= 120
    and char_length(relationship) <= 60
  );

-- 3. Authenticated non-admin / admin SELECT: admins see all rows; other authenticated users only see approved
drop policy if exists "allow_authenticated_testimonial_select" on public.testimonials;
create policy "allow_authenticated_testimonial_select"
  on public.testimonials
  for select
  to authenticated
  using (
    status = 'approved'
    or exists (
      select 1
      from public.admin_emails ae
      where ae.email = lower(coalesce((select auth.jwt()) ->> 'email', ''))
    )
  );

-- 4. Admin INSERT policy (allows admins to add already-approved testimonials directly)
drop policy if exists "allow_admin_testimonial_insert" on public.testimonials;
create policy "allow_admin_testimonial_insert"
  on public.testimonials
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.admin_emails ae
      where ae.email = lower(coalesce((select auth.jwt()) ->> 'email', ''))
    )
  );

-- 5. Admin UPDATE policy (requires both USING and WITH CHECK)
drop policy if exists "allow_admin_testimonial_update" on public.testimonials;
create policy "allow_admin_testimonial_update"
  on public.testimonials
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.admin_emails ae
      where ae.email = lower(coalesce((select auth.jwt()) ->> 'email', ''))
    )
  )
  with check (
    exists (
      select 1
      from public.admin_emails ae
      where ae.email = lower(coalesce((select auth.jwt()) ->> 'email', ''))
    )
  );

-- 6. Admin DELETE policy
drop policy if exists "allow_admin_testimonial_delete" on public.testimonials;
create policy "allow_admin_testimonial_delete"
  on public.testimonials
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.admin_emails ae
      where ae.email = lower(coalesce((select auth.jwt()) ->> 'email', ''))
    )
  );
