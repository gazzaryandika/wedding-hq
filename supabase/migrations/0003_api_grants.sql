-- New Supabase projects can be created without automatic API grants on new tables.
-- Grant them explicitly so the app works either way. Row-level security still decides
-- what each role sees: only the two member accounts get any rows (0001, members_all).
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to anon, authenticated;

-- The migrations bookkeeping table stays out of the API.
revoke all on public._hq_migrations from anon, authenticated;
