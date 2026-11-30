-- create leaderboard
-- "Hero delivered to the princess in the fewest knob turns."
-- A public board with no sign-in: anyone can read it and add a run.
-- Nobody can edit or delete a run through the Data API (no grants for it).
create table public.leaderboard (
  id           bigint generated always as identity primary key,
  operator     text not null check (char_length(btrim(operator)) between 1 and 16),
  knob_turns   integer not null check (knob_turns between 1 and 1000),
  run_seconds  numeric(8, 2) not null check (run_seconds >= 5 and run_seconds < 86400),
  created_at   timestamptz not null default now()
);

-- Ranking order: fewest turns, then fastest run.
create index leaderboard_rank_idx on public.leaderboard (knob_turns, run_seconds);

alter table public.leaderboard enable row level security;

-- Every column here is meant to be on the board.
create policy "leaderboard_read_all" on public.leaderboard for select
  to anon, authenticated using (true);

create policy "leaderboard_insert_run" on public.leaderboard for insert
  to anon, authenticated
  with check (char_length(btrim(operator)) between 1 and 16);

grant select on public.leaderboard to anon, authenticated;
-- Only these three columns: id and created_at always come from their defaults.
grant insert (operator, knob_turns, run_seconds) on public.leaderboard to anon, authenticated;
