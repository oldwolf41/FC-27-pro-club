-- Organizasyona özel kadro ve formasyon ayarları
alter table public.team_competitions
  add column if not exists squad_formation text not null default '4-3-3',
  add column if not exists squad_lineup jsonb not null default '[]'::jsonb,
  add column if not exists squad_substitutes jsonb not null default '[]'::jsonb;

alter table public.team_competitions
  drop constraint if exists team_competitions_squad_formation_check;

alter table public.team_competitions
  add constraint team_competitions_squad_formation_check
  check (squad_formation in ('4-3-3','4-2-3-1','4-4-2','3-5-2'));
