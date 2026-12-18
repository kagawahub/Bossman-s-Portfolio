-- Multi-admin allowlist for Bossman Owusu Amoako's Portfolio
-- Lets you add or remove admins anytime in Supabase Table Editor -> admin_emails
-- without rewriting Row Level Security policies.
-- Run this in Supabase Dashboard -> SQL Editor

create table if not exists public.admin_emails (
  email text primary key check (
    email = lower(btrim(email))
    and char_length(email) between 5 and 254
    and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  ),
  label text not null default '' check (char_length(label) <= 100),
  created_at timestamptz not null default now()
);

-- Seed authorized admins (replace with real admin emails before running;
-- keep personal addresses out of version control).
insert into public.admin_emails (email, label)
values
  ('owner@example.com', 'Owner'),
  ('admin@example.com', 'Admin')
on conflict (email) do nothing;

-- Least-privilege grants: authenticated users can only check their own row;
-- nobody can add or modify admins through the public API.
grant usage on schema public to authenticated;
revoke all on table public.admin_emails from anon, authenticated;
grant select on table public.admin_emails to authenticated;

alter table public.admin_emails enable row level security;

drop policy if exists "allow_self_check_admin_email" on public.admin_emails;
create policy "allow_self_check_admin_email"
  on public.admin_emails
  for select
  to authenticated
  using (
    email = lower(coalesce((select auth.jwt()) ->> 'email', ''))
  );

-- Update contact_messages admin RLS policies to check public.admin_emails
drop policy if exists "allow_admin_contact_select" on public.contact_messages;
create policy "allow_admin_contact_select"
  on public.contact_messages
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.admin_emails ae
      where ae.email = lower(coalesce((select auth.jwt()) ->> 'email', ''))
    )
  );

drop policy if exists "allow_admin_contact_update" on public.contact_messages;
create policy "allow_admin_contact_update"
  on public.contact_messages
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

drop policy if exists "allow_admin_contact_delete" on public.contact_messages;
create policy "allow_admin_contact_delete"
  on public.contact_messages
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.admin_emails ae
      where ae.email = lower(coalesce((select auth.jwt()) ->> 'email', ''))
    )
  );

-- Update site_visits admin RLS policies to check public.admin_emails
drop policy if exists "allow_admin_visit_select" on public.site_visits;
create policy "allow_admin_visit_select"
  on public.site_visits
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.admin_emails ae
      where ae.email = lower(coalesce((select auth.jwt()) ->> 'email', ''))
    )
  );

drop policy if exists "allow_admin_visit_delete" on public.site_visits;
create policy "allow_admin_visit_delete"
  on public.site_visits
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.admin_emails ae
      where ae.email = lower(coalesce((select auth.jwt()) ->> 'email', ''))
    )
  );
