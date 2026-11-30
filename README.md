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

## Get started

These steps deploy your own copy of the game to AWS Amplify Gen 3, with its
database, leaderboard and GitHub sign-in.

### 1. Prerequisites

- An AWS account, and permission to create Amplify apps in it.
- The [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html),
  latest version. Amplify Gen 3 commands are `aws amplifygen3 ...`. If one answers
  `invalid choice`, update the AWS CLI.
- Node.js 22.18 or later, and the [Vite+](https://viteplus.dev) CLI (`vp`). The
  repo uses pnpm, which `vp` runs for you.
- A GitHub account, for the sign-in.

### 2. Get the code

```bash
git clone https://github.com/aws-samples/sample-amplify-operator-desk-game.git
cd sample-amplify-operator-desk-game
vp install
```

### 3. Test locally

Before deploying, check the code and play the game on your machine. None of this
needs AWS.

1. Run the checks:

   ```bash
   vp run ready
   ```

   This runs the format check, lint and type check, then every test, then the
   production build. The tests in `apps/website/tests` play the whole level with
   a scripted operator (it must win in 6 turns) and check each dial's rule, the
   bats, the boss and the high-score table. To run only the tests, use
   `vp test run` in `apps/website`.

2. Play it:

   ```bash
   vp run dev
   ```

   Open http://localhost:5173. With no backend configured, the game runs
   offline: everything works, high scores save in your browser, and there's no
   **Sign in with GitHub** button. Your edits reload in the browser as you save.

3. Try the production build, the same build Amplify runs:

   ```bash
   cd apps/website
   vp run build
   vp run preview     # serves dist/ at http://localhost:4173
   ```

   Both servers listen on your machine only.

The database part (migrations, leaderboard rules, GitHub sign-in) needs a
backend, so the first test of it is the preview environment in step 6.
Preview is a separate environment from production, with its own database, so
it's the place to try backend changes. After that, you can also point your local
dev server at the preview backend: see [Develop locally](#develop-locally).

### 4. Sign in to AWS and pick a Region

```bash
aws login                      # or your usual way of getting AWS credentials
export AWS_REGION=us-east-1    # any Region where Amplify Gen 3 is available
aws amplifygen3 app list       # checks your credentials
```

`app list` prints `No apps found in this account and region.` in a new account.
An app lives in the Region it was created in, so keep using the same Region.

### 5. Choose the app name (optional)

The app is named `operator-desk` in `apps/website/amplify.jsonc` (`"name"`). The
name becomes part of the site's URL and can't be changed later. To use another
one, edit that file and use your name wherever the commands below say
`operator-desk`.

### 6. Deploy to preview

Run every command from the repo root:

```bash
aws amplifygen3 deploy --app operator-desk --filter apps/website
```

The first deploy creates the app, its backend and a Postgres database for the
`preview` environment, applies the migrations in `migrations/`, builds the site
on Amplify and prints its URL on the `Visit:` line. Open it: the game works, and
the leaderboard shows, but sign-in isn't set up yet.

`--filter apps/website` is required on every deploy. It uploads the whole repo
(the pnpm lockfile and workspace catalog live at the root), builds in
`apps/website`, and reads `apps/website/amplify.jsonc`. Without it, the CLI reads
the root `amplify.jsonc`, which declares no backend, so no migrations would be
applied.

### 7. Set up GitHub sign-in

1. Get the backend's URL (`BackendUrl`):

   ```bash
   aws amplifygen3 backend info --app operator-desk -e preview --output json
   ```

   GitHub's callback URL is that address plus `/auth/callback/github`, for
   example `https://<branch>--operator-desk.backend.amplify.app/auth/callback/github`.
   The console's GitHub dialog (next step) shows it too.

2. On GitHub, go to **Settings > Developer settings > OAuth Apps > New OAuth App**:
   - **Homepage URL:** the `Visit:` URL from step 6.
   - **Authorization callback URL** (or **Redirect URI**): the callback URL above.
     Leave wildcard matching and device flow off.

   Register it, copy the **Client ID**, and click **Generate a new client
   secret**. GitHub shows the secret only once.

3. In the Amplify console (the `Monitor:` link `deploy` prints opens it), open the
   app, then the **preview** environment's sign-in settings. Turn on
   **GitHub** and paste the Client ID and secret. The console stores the secret
   as the environment secret `GITHUB_CLIENT_SECRET`.
4. Deploy preview again. Sign-in settings take effect on the next deploy:

   ```bash
   aws amplifygen3 deploy --app operator-desk --filter apps/website
   ```

### 8. Play

Open the preview URL, click **Sign in with GitHub**, authorize the app, and win a
run. The score saves under your GitHub name and appears on the leaderboard.

If GitHub answers `redirect_uri is not associated with this application`, the
callback URL in the OAuth app doesn't exactly match the one from step 7.

## Develop locally

```bash
vp run dev      # dev server at http://localhost:5173
vp test run     # in apps/website: the simulation and high-score tests
```

With no settings, the dev server runs offline: high scores save in your browser
and there is no sign-in. To use the preview leaderboard and GitHub sign-in:

1. `cp apps/website/.env.sample apps/website/.env.local` (git ignores it).
2. Fill in `AMPLIFY_BACKEND_URL` and `AMPLIFY_BACKEND_PUBLISHABLE_KEY` with
   `BackendUrl` and `PublishableKey` from
   `aws amplifygen3 backend info --app operator-desk -e preview --output json`.
3. In the Amplify console, add `http://operator-desk.localhost:5173` as a trusted
   origin in the **preview** environment's sign-in settings (**App integration >
   Add origin**), then deploy preview again.
4. Restart `vp run dev` and open **http://operator-desk.localhost:5173**, not
   `localhost:5173`.

Steps 3 and 4 matter for sign-in. A deployed backend only trusts its own Amplify
URLs, so it needs the local origin listed. And the app's managed firewall (AWS WAF
rule `EC2MetaDataSSRF_BODY`) blocks any sign-in whose return address is
`localhost` or `127.0.0.1`. Browsers send `*.localhost` names to your own
machine. Scores you save this way land on the preview leaderboard, so never
point local development at production.

## Deploy to production and manage the app

```bash
# Production
aws amplifygen3 deploy --app operator-desk --filter apps/website -e production

# Back to the previous production deployment (does not undo migrations)
aws amplifygen3 rollback --app operator-desk --env production
```

Before the first production deploy:

- Production gets its own, empty database. Its first deploy applies both
  migrations.
- Sign-in settings and secrets are per environment. After the first production
  deploy, turn on GitHub for the **production** environment in the console (the
  same Client ID and secret work), add production's callback URL to the GitHub
  OAuth app's callback/redirect URIs, and deploy production again.
- Don't add the `operator-desk.localhost` trusted origin to production.

Useful commands:

```bash
aws amplifygen3 app get --app operator-desk                       # environments, URLs, backend status
aws amplifygen3 env get --app operator-desk --env preview         # settings, including sign-in
aws amplifygen3 migration list --app operator-desk --env preview  # applied migrations
aws amplifygen3 logs get --app operator-desk -e preview --since 30m
```

### Clean up

Each environment's database keeps running until you delete it. To remove
everything this sample created:

```bash
aws amplifygen3 app delete --app operator-desk --yes
```

This deletes the app, its environments and their databases with no backup. Its
CloudWatch log groups (`/aws/amplifygen3/operator-desk/...`) stay; delete them
with `aws logs delete-log-group` if you don't need them. Also delete the GitHub
OAuth app.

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
- The root `amplify.jsonc` is not used by deploys (see step 6).

## Security

See [CONTRIBUTING](CONTRIBUTING.md#security-issue-notifications) for more information.

## License

This library is licensed under the MIT-0 License. See the [LICENSE](LICENSE) file.
