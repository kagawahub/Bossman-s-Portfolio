-- Contact form & Admin Portal schema for Bossman Owusu Amoako's Portfolio
-- Safe to run on both fresh projects and projects where contact_messages already exists.
-- Run this in Supabase Dashboard -> SQL Editor

create table if not exists public.contact_messages (
  id bigint generated always as identity primary key,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  email text not null check (char_length(btrim(email)) between 5 and 254 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  topic text not null check (char_length(btrim(topic)) between 1 and 120),
  message text not null check (char_length(btrim(message)) between 1 and 5000),
  status text not null default 'new' check (status in ('new', 'read', 'replied', 'archived')),
  admin_notes text not null default '' check (char_length(admin_notes) <= 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Add admin columns safely if the table was created earlier without them
alter table public.contact_messages
  add column if not exists admin_notes text not null default '';

alter table public.contact_messages
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'contact_messages_admin_notes_len'
      and conrelid = 'public.contact_messages'::regclass
  ) then
    alter table public.contact_messages
      add constraint contact_messages_admin_notes_len
      check (char_length(admin_notes) <= 5000);
  end if;
end $$;

-- Indexes for fast inbox sorting and status filtering
create index if not exists contact_messages_created_at_idx
  on public.contact_messages (created_at desc);

create index if not exists contact_messages_status_created_at_idx
  on public.contact_messages (status, created_at desc);

-- Automatically refresh updated_at on row updates (SECURITY INVOKER, fixed search_path)
create or replace function public.set_contact_messages_updated_at()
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

drop trigger if exists trg_contact_messages_updated_at on public.contact_messages;
create trigger trg_contact_messages_updated_at
  before update on public.contact_messages
  for each row
  execute function public.set_contact_messages_updated_at();

-- Explicit least-privilege Data API grants
grant usage on schema public to anon, authenticated;
revoke all on table public.contact_messages from anon, authenticated;

-- Visitors (anon): INSERT only
grant insert on table public.contact_messages to anon;

-- Authenticated admin: SELECT, UPDATE, DELETE (further restricted by RLS email check below)
grant select, update, delete on table public.contact_messages to authenticated;

-- Enable Row Level Security
alter table public.contact_messages enable row level security;

-- 1. Public visitor INSERT policy (cannot spoof status or inject admin_notes)
drop policy if exists "allow_public_contact_insert" on public.contact_messages;
create policy "allow_public_contact_insert"
  on public.contact_messages
  for insert
  to anon
  with check (
    status = 'new'
    and admin_notes = ''
    and char_length(btrim(name)) between 1 and 120
    and char_length(btrim(email)) between 5 and 254
    and char_length(btrim(topic)) between 1 and 120
    and char_length(btrim(message)) between 1 and 5000
  );

-- 2. Admin-only SELECT policy (restricted strictly to your admin email, not just any authenticated user)
drop policy if exists "allow_admin_contact_select" on public.contact_messages;
create policy "allow_admin_contact_select"
  on public.contact_messages
  for select
  to authenticated
  using (
    lower(coalesce((select auth.jwt()) ->> 'email', '')) = 'ghowusuboss@gmail.com'
  );

-- 3. Admin-only UPDATE policy (requires both USING and WITH CHECK)
drop policy if exists "allow_admin_contact_update" on public.contact_messages;
create policy "allow_admin_contact_update"
  on public.contact_messages
  for update
  to authenticated
  using (
    lower(coalesce((select auth.jwt()) ->> 'email', '')) = 'ghowusuboss@gmail.com'
  )
  with check (
    lower(coalesce((select auth.jwt()) ->> 'email', '')) = 'ghowusuboss@gmail.com'
  );

-- 4. Admin-only DELETE policy
drop policy if exists "allow_admin_contact_delete" on public.contact_messages;
create policy "allow_admin_contact_delete"
  on public.contact_messages
  for delete
  to authenticated
  using (
    lower(coalesce((select auth.jwt()) ->> 'email', '')) = 'ghowusuboss@gmail.com'
  );
