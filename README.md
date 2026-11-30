# Dungeon Operator

A management sim on a 1980s office desk. A CRT on the desk runs a 2D side-scroller,
and the hero runs right on his own. You can't steer him. You run the dungeon from
the control panel instead, and try to deliver him to the princess in the fewest
knob turns.

Built with three.js and Vite+, hosted on AWS Amplify Gen 3, with a Postgres
leaderboard and GitHub sign-in on the Amplify backend.

## How to play

Start a run with the big red button (or Space). Then drag the knobs and sliders,
and click the switches:

| Control        | What it does                                                                          |
| -------------- | ------------------------------------------------------------------------------------- |
| Gravity        | Low: higher jumps, but slimes float into the hero. Heavy: short jumps.                |
| Time of day    | Skeletons walk at night (19:00-05:00). The sun door opens only at dawn (05:00-07:30). |
| Torch          | Dim light shows secret passages, and brings bats. Brighten it and the bats leave.     |
| Tempo          | Speeds up the music and everything else.                                              |
| Big red button | Starts a run, then drops a boss (20 s cooldown). The boss's crown opens the gate.     |
| Music, CRT FX  | Switches. They don't count as turns.                                                  |

Every drag or press that changes the dungeon is one knob turn. The fax prints the
hero's requests: do what it asks within 12 seconds, or his morale drops. At zero
morale he quits. The best known run takes 6 turns.

The leaderboard ranks runs by fewest turns, then fastest time. Only players signed
in with GitHub can save a score. A signed-out winner gets the winner screen and
nothing is saved.

## Develop

Requirements: Node.js 22.18 or later and the [Vite+](https://viteplus.dev) CLI
(`vp`). The repo uses pnpm, which `vp` runs for you.

```bash
vp install      # install dependencies
vp run dev      # dev server at http://localhost:5173
vp run ready    # format check, lint, type check, tests and build
```

Run one app's tests with `vp test run` in `apps/website`.

### Offline or against the preview backend

With no settings, the dev server runs offline: high scores save in your browser
and there is no sign-in. To use the shared leaderboard and GitHub sign-in, point
the dev server at the **preview** backend:

1. `cp apps/website/.env.sample apps/website/.env.local` (git ignores it).
2. Fill in `AMPLIFY_BACKEND_URL` and `AMPLIFY_BACKEND_PUBLISHABLE_KEY` from
   `amplifygen3 backend info --app operator-desk -e preview --output json`.
3. Restart `vp run dev` and open **http://operator-desk.localhost:5173**, not
   `localhost:5173`.

Step 3 matters for sign-in. The app's managed firewall (AWS WAF rule
`EC2MetaDataSSRF_BODY`) blocks any sign-in whose return address is `localhost` or
`127.0.0.1`, and the preview backend only trusts
`http://operator-desk.localhost:5173` as a local origin. Scores you save this way
land on the preview leaderboard.

You can also run the Amplify local backend in Docker (`amplifygen3 local run`)
instead of pointing at a deployed one.

## Deploy

The app is called `operator-desk` (set in `apps/website/amplify.jsonc`). Use AWS
credentials for your account, set `AWS_REGION` to the Region you deploy to, and
run every command from the repo root. The first deploy creates the app.

```bash
# Preview (the default environment)
amplifygen3 deploy --app operator-desk --filter apps/website

# Production
amplifygen3 deploy --app operator-desk --filter apps/website -e production

# Back to the previous production deployment (does not undo migrations)
amplifygen3 rollback --app operator-desk --env production
```

`--filter apps/website` is required. It uploads the whole repo (the pnpm
lockfile and workspace catalog live at the root), builds in `apps/website`, and
reads `apps/website/amplify.jsonc`. Without it, the CLI reads the root
`amplify.jsonc`, which declares no backend, so no migrations would be applied.

Each deploy builds on Amplify, applies pending migrations, and bakes the
backend's URL and publishable key into the browser bundle.

Other useful commands:

```bash
amplifygen3 app get --app operator-desk                       # environments, URLs, backend status
amplifygen3 env get --app operator-desk --env preview         # settings, including sign-in
amplifygen3 migration list --app operator-desk --env preview  # applied migrations
amplifygen3 logs get --app operator-desk -e preview --since 30m
```

### Before the first production deploy

- Production gets its own, empty database. Its first deploy applies both
  migrations.
- Sign-in settings and secrets are per environment. Turn on GitHub for the
  production environment in the Amplify console, and add production's backend
  callback URL (`<backend URL>/auth/callback/github`) to the GitHub OAuth app.
- Don't add the `operator-desk.localhost` trusted origin to production.

## Backend

- **Migrations** live in `migrations/` at the repo root: a monorepo deploy uploads
  the whole repo, and the service reads migrations from there. Add a schema change
  as a new file; never edit one an environment has applied.
- **Leaderboard rules** (row level security): anyone can read the board; only a
  signed-in user can add a run, as themselves (the database sets `owner_id`);
  nobody can edit or delete a run through the API.
- **Sign-in** is GitHub, configured per environment in the Amplify console. The
  client secret is the environment secret `GITHUB_CLIENT_SECRET`, never a file in
  this repo.
- **Keys**: the publishable key in the browser bundle is meant to be public. It
  only grants signed-out access or the signed-in user, and row level security
  decides the rest.

## Project layout

```
apps/website/
  amplify.jsonc        Amplify app config (build, root directory, backend)
  .env.sample          Template for local backend settings
  src/
    main.ts            Wires the office scene, game, panel, fax and audio
    game/              Simulation (sim.ts), level, dials, sprites, CRT game view
    office/            3D desk scene, CRT shader, control panel, fax, window weather
    scoreboard.ts      Database leaderboard and GitHub sign-in (or browser-only)
    leaderboard.ts     Browser-only high scores
    ui.ts              Intro, toasts, win dialog, leaderboard
  tests/               Simulation and high-score tests
migrations/            Backend schema (SQL)
packages/utils/        Starter library from the template, not used by the game
```

## Notes

- `amplify.jsonc` must have no trailing commas, or Amplify rejects it. The
  `.prettierignore` files keep the formatter away from it.
- The root `amplify.jsonc` is not used by deploys (see Deploy).

## Security

See [CONTRIBUTING](CONTRIBUTING.md#security-issue-notifications) for more information.

## License

This library is licensed under the MIT-0 License. See the [LICENSE](LICENSE) file.
