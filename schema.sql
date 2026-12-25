-- Запусти в Supabase → SQL Editor → New query.
create extension if not exists pgcrypto;

create table if not exists public.friendship_quizzes (
  id uuid primary key default gen_random_uuid(),
  owner_token_hash text not null,
  title text not null check (char_length(title) between 1 and 60),
  owner_name text not null default 'Друг' check (char_length(owner_name) <= 32),
  questions jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.friendship_results (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.friendship_quizzes(id) on delete cascade,
  friend_name text not null default 'Аноним' check (char_length(friend_name) <= 32),
  score integer not null check (score between 0 and 100),
  answers jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.friendship_quizzes enable row level security;
alter table public.friendship_results enable row level security;

-- Вся запись/чтение выполняется Edge Function через service role.
-- Не создавай публичные SELECT/INSERT policies.
revoke all on public.friendship_quizzes from anon, authenticated;
revoke all on public.friendship_results from anon, authenticated;
grant usage on schema public to service_role;
grant all on public.friendship_quizzes to service_role;
grant all on public.friendship_results to service_role;
