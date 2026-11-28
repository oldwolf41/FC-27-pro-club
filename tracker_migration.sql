-- Tracker entegrasyonu: Supabase SQL Editor'de bir kez çalıştır.
-- Mevcut maçlar ve oyuncu istatistikleri korunur. Eski maçlar manuel/onaylı kabul edilir.

create table if not exists public.tracker_teams (
  id uuid primary key default gen_random_uuid(),
  team_name text not null,
  club_id text not null,
  platform text not null default 'common-gen5',
  division integer,
  tracker_url text,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Aynı anda yalnızca bir Tracker takımı aktif olabilir.
create unique index if not exists tracker_teams_one_active_idx
  on public.tracker_teams (is_active) where is_active = true;

alter table public.matches
  add column if not exists source text not null default 'manual',
  add column if not exists tracker_team_id uuid references public.tracker_teams(id) on delete set null,
  add column if not exists tracker_match_id text,
  add column if not exists review_status text not null default 'approved',
  add column if not exists raw_payload jsonb,
  add column if not exists imported_at timestamptz,
  add column if not exists reviewed_by uuid references public.profiles(id),
  add column if not exists reviewed_at timestamptz;

alter table public.matches drop constraint if exists matches_source_check;
alter table public.matches add constraint matches_source_check
  check (source in ('manual','tracker'));

alter table public.matches drop constraint if exists matches_review_status_check;
alter table public.matches add constraint matches_review_status_check
  check (review_status in ('pending','approved','rejected'));

-- Aynı Tracker maçı tekrar içeri aktarılamaz.
create unique index if not exists matches_tracker_unique
  on public.matches (tracker_team_id, tracker_match_id)
  where source = 'tracker' and tracker_match_id is not null;

create index if not exists matches_review_status_idx
  on public.matches (review_status, match_date desc);

alter table public.tracker_teams enable row level security;

drop policy if exists "approved read tracker teams" on public.tracker_teams;
create policy "approved read tracker teams"
  on public.tracker_teams for select to authenticated
  using (public.is_approved());

drop policy if exists "manager manage tracker teams" on public.tracker_teams;
create policy "manager manage tracker teams"
  on public.tracker_teams for all to authenticated
  using (public.is_manager())
  with check (public.is_manager());

-- Oyuncular yalnızca onaylanmış maçları görür; kaptan ve yardımcı kaptan
-- inceleme bekleyen kayıtları da görebilir.
drop policy if exists "approved read matches" on public.matches;
create policy "approved read matches"
  on public.matches for select to authenticated
  using (
    public.is_approved()
    and (review_status = 'approved' or public.is_manager())
  );

grant select, insert, update, delete on public.tracker_teams to authenticated;
grant select, insert, update, delete on public.matches to authenticated;
