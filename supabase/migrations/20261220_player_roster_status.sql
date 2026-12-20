-- Player roster lifecycle. Historical match and statistics rows are intentionally untouched.
alter table public.profiles
  add column if not exists roster_status text not null default 'active';

alter table public.profiles
  drop constraint if exists profiles_roster_status_check;

alter table public.profiles
  add constraint profiles_roster_status_check
  check (roster_status in ('active','trial','archived'));

create index if not exists profiles_roster_status_idx
  on public.profiles (roster_status);
