# GrowthPilot AI

P00 local foundation. Fictional business profiles, dependency health, disabled publishing and a real queue worker. No login required. Do not expose the fixture server to the internet.

## Windows PowerShell and Linux

Use Node 26.13.0 and Docker with Compose v2 or newer. Start Docker Desktop on Windows or the Docker daemon on Linux. From this directory run the following in either shell. Use pnpm.cmd on Windows if PowerShell blocks the shim.

```sh
npm install --global pnpm@10.34.10
pnpm install --frozen-lockfile
pnpm run setup
pnpm verify
pnpm dev
```

Use **pnpm run setup** because bare pnpm setup invokes pnpm's own environment installer. Setup generates a private .env once, starts containers, applies migrations and inserts missing fixtures. Do not copy blank examples over it. On Windows the browser suite uses installed Chrome. On Linux run `pnpm exec playwright install --with-deps chromium` before verification. Stop any existing preview before rebuilding. Verification deliberately stops and recovers this project's Redis.

Open [workspace](http://127.0.0.1:3000), [liveness](http://127.0.0.1:4000/health), [readiness](http://127.0.0.1:4000/ready) and [Swagger](http://127.0.0.1:4000/docs). Run `pnpm smoke` in another terminal. For a compiled preview use `node infra/start.mjs --preview` after build. Stop the foreground processes with Ctrl+C. `docker compose stop` keeps both volumes. Restart with `docker compose up -d --wait`.

See [status](docs/status.md), [testing](docs/testing.md), [provider limits](docs/providers.md), [architecture](docs/architecture.md), [database](docs/database.md) and [API](docs/api.md).
