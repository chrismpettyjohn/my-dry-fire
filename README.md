# MyDryFire

Dry fire practice with a shot timer that listens for your shots.

- **Calibrate:** name a weapon, stay quiet for two seconds while MyDryFire measures the room, then dry fire once on each of five beeps. Only the first sound after each beep counts, and it ignores everything for 3 seconds after that while you rack the slide or reset. It saves a loudness threshold and how sharply your shots start.
- **Train:** pick a weapon, choose how many shots (1, 3, 5 or 10) and the random delay before each beep, then press play. Draw and fire when you hear the beep. The microphone times each shot from the beep.
- **History:** every session and the time of each shot, with your average and best time, overall or per weapon.

## How it fits together

```
web (Solid) ◀─ws─▶ api (NestJS + Postgres)
```

All of the listening happens in the browser:

- An `AudioWorklet` reads the microphone in 128-sample blocks (about 3 ms) and reports each block's peak and RMS level, timestamped on the audio clock. Echo cancellation, noise suppression and auto gain are off, so the levels are the room's real levels.
- A shot is a block that is louder than the weapon's threshold **and** rises above the previous 60 ms by at least the weapon's rise. Steady noise like talking or a fan doesn't count, even when it is loud.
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
