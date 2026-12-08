# MyDryFire

Dry fire practice with a shot timer that listens for your shots.

- **Calibrate:** name a weapon, stay quiet for two seconds while MyDryFire measures the room, then dry fire from the ready once on each of five beeps. Only the first sound after each beep counts, and it ignores everything for 3 seconds after that while you rack the slide or reset. Then draw from the holster and fire on five more beeps (or skip this if you don't use a holster). It saves a loudness threshold, how sharply your shots start, what your shot sounds like, what your holster sounds like, and your fastest draw.
- **Train:** pick a weapon, choose how many shots (1, 3, 5 or 10) and the random delay before each beep, then press play. Draw and fire when you hear the beep. The microphone times each shot from the beep.
- **History:** every session and the time of each shot, with your average and best time, overall or per weapon.

## How it fits together

```
web (Solid) ◀─ws─▶ api (NestJS + Postgres)
```

All of the listening happens in the browser:

- An `AudioWorklet` reads the microphone in 128-sample blocks (about 3 ms) and reports each block's peak and RMS level, timestamped on the audio clock. Echo cancellation, noise suppression and auto gain are off, so the levels are the room's real levels.
- The worklet also reports how bright each block is (the level of the sample-to-sample change against the level itself) and how often the signal crosses zero.
- A sound starts with a block that is louder than the weapon's threshold **and** rises above the previous 60 ms by at least the weapon's rise. Steady noise like talking or a fan doesn't count, even when it is loud. Each sound is measured for 50 ms: its peak, how long it rings, how bright it is, and its zero-crossing rate.
- Calibration keeps the average and spread of those four for the shot and for the holster. In a drill, a sound only counts as the shot if it fits the shot better than the holster and comes later than 60% of your fastest calibrated draw. After the first sound that could be the shot, MyDryFire listens for another 0.5 s and takes the one that sounds most like a shot.
- If something else was still taken for the shot, swipe it left on the results or in History to remove it.
- The beep is scheduled on the same audio clock. Each shot is timed from the moment the microphone *hears* the beep, not from when it was scheduled, so speaker and microphone latency cancel out. If the beep isn't heard within 0.5 s (volume too low), MyDryFire uses the browser's latency estimate instead. Nothing counts as a shot until the beep has finished.
- A shot not heard within 5 s of the beep is recorded as missed.

The API stores weapons (their calibration), sessions and individual shots. Browsers get a WebSocket at `/ws` that only says *what* changed, and the page refetches it.

| Path              | What                                        |
| ----------------- | ------------------------------------------- |
| `apps/api`        | NestJS API on Bun, Postgres via drizzle     |
| `apps/web`        | Solid + Vite web app, including the audio   |
| `packages/shared` | Types and zod schemas shared by api and web |

## Run it locally

You need [Bun](https://bun.sh), Docker, and a [Discord application](https://discord.com/developers/applications) for sign-in, with `http://localhost:5175/auth/callback` added as an OAuth2 redirect.

```sh
bun install
cp apps/api/.env.example apps/api/.env   # fill in DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET
cp apps/web/.env.example apps/web/.env
bun run db:up                            # Postgres on 127.0.0.1:5435
bun run dev:start                        # API on :3002 and web on :5175 under pm2
```

Browsers only allow the microphone on `https://` or `localhost`. To try it on a phone, serve the web app over HTTPS.

## Development

```sh
bun run typecheck
bun run lint        # eslint + knip
```

Migrations run automatically when the API starts. `bun run db:create <name>` adds a new one, and `bun run db:revert` undoes the last.
