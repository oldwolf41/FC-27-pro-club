create extension if not exists pgcrypto;
create table if not exists public.team_tactics (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null default 'Hücum',
  formation text not null default 'Serbest',
  players jsonb not null default '[]'::jsonb,
  arrows jsonb not null default '[]'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.team_tactics enable row level security;
drop policy if exists "Approved members can view team tactics" on public.team_tactics;
create policy "Approved members can view team tactics" on public.team_tactics
for select to authenticated using (
  exists (select 1 from public.profiles p where p.id=auth.uid() and p.status='approved')
);
drop policy if exists "Managers can insert team tactics" on public.team_tactics;
create policy "Managers can insert team tactics" on public.team_tactics
for insert to authenticated with check (
  exists (select 1 from public.profiles p where p.id=auth.uid() and p.status='approved' and p.role in ('captain','assistant'))
);
drop policy if exists "Managers can update team tactics" on public.team_tactics;
create policy "Managers can update team tactics" on public.team_tactics
for update to authenticated using (
  exists (select 1 from public.profiles p where p.id=auth.uid() and p.status='approved' and p.role in ('captain','assistant'))
) with check (
  exists (select 1 from public.profiles p where p.id=auth.uid() and p.status='approved' and p.role in ('captain','assistant'))
);
drop policy if exists "Managers can delete team tactics" on public.team_tactics;
create policy "Managers can delete team tactics" on public.team_tactics
for delete to authenticated using (
  exists (select 1 from public.profiles p where p.id=auth.uid() and p.status='approved' and p.role in ('captain','assistant'))
);
