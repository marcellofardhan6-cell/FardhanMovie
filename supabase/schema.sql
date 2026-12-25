-- FardTV Supabase Schema: User Favorites & Watch History with Row Level Security
-- Run this SQL in Supabase Dashboard > SQL Editor

create table if not exists public.user_favorites (
  id uuid default gen_random_uuid() primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  tmdb_id integer not null,
  media_type text not null check (media_type in ('movie', 'tv')),
  title text,
  name text,
  poster_path text,
  backdrop_path text,
  vote_average real default 0,
  vote_count integer default 0,
  release_date text,
  first_air_date text,
  created_at timestamptz not null default now(),
  unique (user_id, tmdb_id, media_type)
);

create index if not exists idx_user_favorites_user_created
  on public.user_favorites (user_id, created_at desc);

alter table public.user_favorites enable row level security;

create policy "Users can view their own favorites"
  on public.user_favorites for select
  using (auth.uid() = user_id);

create policy "Users can insert their own favorites"
  on public.user_favorites for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own favorites"
  on public.user_favorites for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete their own favorites"
  on public.user_favorites for delete
  using (auth.uid() = user_id);

create table if not exists public.user_watch_history (
  id uuid default gen_random_uuid() primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  tmdb_id integer not null,
  media_type text not null check (media_type in ('movie', 'tv')),
  title text not null,
  poster_path text,
  backdrop_path text,
  vote_average real,
  season integer,
  episode integer,
  current_time_sec integer,
  duration_sec integer,
  progress integer,
  updated_at_ms bigint not null,
  unique (user_id, tmdb_id, media_type)
);

create index if not exists idx_user_watch_history_user_updated
  on public.user_watch_history (user_id, updated_at_ms desc);

alter table public.user_watch_history enable row level security;

create policy "Users can view their own watch history"
  on public.user_watch_history for select
  using (auth.uid() = user_id);

create policy "Users can insert their own watch history"
  on public.user_watch_history for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own watch history"
  on public.user_watch_history for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete their own watch history"
  on public.user_watch_history for delete
  using (auth.uid() = user_id);
