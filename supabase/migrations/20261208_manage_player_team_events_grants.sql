-- Allow the server-side service_role key used by /api/manage-player
-- to remove a player's leave/calendar records before deleting the Auth user.
-- This does not grant permissions to anon or authenticated users.
grant usage on schema public to service_role;
grant select, delete on table public.team_events to service_role;
