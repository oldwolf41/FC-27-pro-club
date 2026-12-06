-- Taktik tahtası: authenticated kullanıcılar için tablo izinleri
-- RLS politikaları erişimi rol ve üyelik durumuna göre sınırlar.
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.team_tactics to authenticated;
