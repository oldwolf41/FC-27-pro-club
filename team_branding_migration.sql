-- Takım adı, ana renk ve logo (küçük görsel olarak metin halinde) için Supabase SQL Editor'de bir kez çalıştır.
alter table public.team_settings add column if not exists team_name text;
alter table public.team_settings add column if not exists accent text;
alter table public.team_settings add column if not exists logo text;
