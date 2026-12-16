-- Contact form submissions table for Bossman Owusu Amoako's Portfolio
-- Run this in Supabase Dashboard -> SQL Editor

create table if not exists public.contact_messages (
  id bigint generated always as identity primary key,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  email text not null check (char_length(btrim(email)) between 5 and 254 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  topic text not null check (char_length(btrim(topic)) between 1 and 120),
  message text not null check (char_length(btrim(message)) between 1 and 5000),
  status text not null default 'new' check (status in ('new', 'read', 'replied', 'archived')),
  created_at timestamptz not null default now()
);

-- Expose only INSERT on this table to the public (anon) Data API role
grant usage on schema public to anon;
revoke all on table public.contact_messages from anon, authenticated;
grant insert on table public.contact_messages to anon;

-- Enable Row Level Security (RLS)
alter table public.contact_messages enable row level security;

-- Allow visitors to submit new contact messages only (no public read, update, or delete)
drop policy if exists "allow_public_contact_insert" on public.contact_messages;
create policy "allow_public_contact_insert"
  on public.contact_messages
  for insert
  to anon
  with check (
    status = 'new'
    and char_length(btrim(name)) between 1 and 120
    and char_length(btrim(email)) between 5 and 254
    and char_length(btrim(topic)) between 1 and 120
    and char_length(btrim(message)) between 1 and 5000
  );
