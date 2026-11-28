-- Organizasyon tamamlama ve MVP alanları
alter table public.team_competitions
  add column if not exists status text not null default 'active',
  add column if not exists ended_at timestamptz,
  add column if not exists mvp_player_id uuid references public.profiles(id) on delete set null;

alter table public.team_competitions
  drop constraint if exists team_competitions_status_check;

alter table public.team_competitions
  add constraint team_competitions_status_check
  check (status in ('active','completed'));

create index if not exists team_competitions_status_idx
  on public.team_competitions(status);
