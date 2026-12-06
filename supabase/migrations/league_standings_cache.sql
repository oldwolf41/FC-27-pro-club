create table if not exists public.league_standings_cache (
  league_key text primary key check (league_key in ('nex','eml')),
  league_name text not null,
  source_url text not null,
  standings jsonb not null default '[]'::jsonb,
  last_success_at timestamptz,
  last_attempt_at timestamptz,
  last_error text,
  updated_at timestamptz not null default now()
);
alter table public.league_standings_cache enable row level security;
drop policy if exists "approved read league standings cache" on public.league_standings_cache;
create policy "approved read league standings cache" on public.league_standings_cache
  for select to authenticated using (public.is_approved());
grant select on public.league_standings_cache to authenticated;
