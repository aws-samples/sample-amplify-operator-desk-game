-- scores need a signed in operator
-- From now on only a signed-in (GitHub) operator can add a run, and only as
-- themselves. Anyone can still read the board. Nobody can edit or delete a run
-- through the Data API.

-- Who posted the run. Nullable so any row posted before this migration stays
-- valid; every new row gets the poster's id from the default, and the insert
-- policy below refuses any other value. Deleting a user deletes their runs.
alter table public.leaderboard
  add column owner_id text default auth.uid() references auth."user"(id) on delete cascade;

create index leaderboard_owner_idx on public.leaderboard (owner_id);

-- Signed-out visitors can no longer post.
revoke insert on public.leaderboard from anon;
drop policy "leaderboard_insert_run" on public.leaderboard;

create policy "leaderboard_insert_own" on public.leaderboard for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and char_length(btrim(operator)) between 1 and 16
  );

-- owner_id is not in the column grant, so it always comes from its default.
revoke insert on public.leaderboard from authenticated;
grant insert (operator, knob_turns, run_seconds) on public.leaderboard to authenticated;
