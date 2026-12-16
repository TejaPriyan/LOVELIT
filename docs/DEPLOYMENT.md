# Deployment

How to run LOVELIT on a server that other people can reach.

**Read this first.** LOVELIT has been built and tested on a development machine only. It has not been deployed to any real host, served over real TLS behind a real proxy, or load tested. The configuration examples below are starting points that were written from the application's own behaviour; they were not run. Everything about money is further limited by [PAYMENTS.md](PAYMENTS.md): checkout is off in production until you switch it on, and the Razorpay connection has never been run against Razorpay.

## What you are deploying

- One Node.js process (`node server/index.ts`).
- One data folder (`DATA_DIR`) holding a SQLite database, uploaded pictures, share previews and finished videos.
- The built web app in `dist/` (made by `npm run build`).
- Optionally ffmpeg and Chromium, only for MP4 export.

There is no database server, queue, cache or object store to set up. That also means **one server only**: no load balancer in front of several copies, no serverless platform, no host whose disk is wiped on every deploy. See "Limits" in [DATABASE.md](DATABASE.md).

## Choose a host

Any Linux machine you control (a small virtual server is enough to start) that has:

- Node.js 22.18 or newer;
- a disk that survives restarts, with room for pictures and backups;
- a domain name pointing at it, and HTTPS in front of the app (see "Reverse proxy");
- for video export: ffmpeg with libx264, Playwright's Chromium and some spare memory and CPU (a render takes one browser and one ffmpeg for the length of the video).

Platforms that restart containers from a clean disk lose uploads and the database unless a persistent volume is mounted at `DATA_DIR`.

## Steps on a server

These assume a dedicated user, `lovelit`, the code in `/srv/lovelit/app` and data in `/srv/lovelit/data`. Change the paths to suit.

1. **Create the user and folders.** Run the app as an ordinary user, never as root. (Chromium refuses to start as root with its sandbox on, so LOVELIT passes `--no-sandbox` when it finds itself running as root. That keeps video export working in a throwaway container, but it is the wrong way to run a public service.)
2. **Put the code there** and run `npm install` and `npm run build` as that user. The build writes `dist/`. Nothing in `scripts/`, `tests/` or the build tools is needed while the server runs.
3. **Write the settings file**, for example `/etc/lovelit/lovelit.env`, readable only by the service user (`chmod 600`). Start from `.env.example`; the production values are below.
4. **Make a secret.** `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` prints one; put it in `SESSION_SECRET`.
5. **Start the app under a process manager** (the systemd example below) and **put a reverse proxy in front** for HTTPS.
6. **Create the first administrator** on the server, with the same settings the service uses:
   `cd /srv/lovelit/app && set -a && . /etc/lovelit/lovelit.env && set +a && npm run create-admin -- you@example.com`
7. **Check it.** `GET /api/health` answers `{"ok":true,...,"environment":"production"}`. Open the site over https, create a wish as a guest, publish it, open the link in a private window, then sign in as the administrator and open `/admin`.
8. **Set up backups** and try a restore (see "Backups").

## Settings that matter in production

The full list, with comments, is in `.env.example`. These are the ones to get right.

| Variable | Production value |
| --- | --- |
| `NODE_ENV` | `production` |
| `PUBLIC_BASE_URL` | The real address with `https://` and no trailing slash. It is written into share links, QR codes, social previews and payment redirects, and the server refuses to start without it or without https. |
| `SESSION_SECRET` | At least 32 random characters. Required. |
| `HOST` | `127.0.0.1` when a proxy on the same machine forwards to the app; `0.0.0.0` only inside a container whose port is not published to the internet. |
| `PORT` | Any free port. The proxy forwards to it. |
| `TRUST_PROXY` | `true` only when every request reaches the app through a proxy you control that puts the visitor's address last in `X-Forwarded-For`. Leave it `false` otherwise: with it on and no proxy, anyone can lie about their address and dodge the rate limits. |
| `DATA_DIR` | A folder on persistent storage, owned by the service user. |
| `PAYMENTS_PROVIDER` | Leave unset or `none` until you have completed the checklist in [PAYMENTS.md](PAYMENTS.md). Then `razorpay`. `simulator` is refused in production. |
| `MERCHANT_NAME`, `MERCHANT_ADDRESS`, `MERCHANT_TAX_ID` | Your real details; they print on receipts. Administration warns while they are still the placeholders. |
| `RENDER_ENABLED` | `false` if you do not install ffmpeg and Chromium or the machine is small. |

## Start-up safety checks

In production the server refuses to start, and says why, when any of these is true:

- `SESSION_SECRET` is missing or shorter than 32 characters.
- `PUBLIC_BASE_URL` is missing or does not start with `https://`.
- `PAYMENTS_PROVIDER=simulator`.
- `PAYMENTS_PROVIDER=razorpay` and `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` or `RAZORPAY_WEBHOOK_SECRET` is missing (nothing is simulated in their place), or the test-only `RAZORPAY_API_BASE` is set. With a key that does not start with `rzp_live_` it starts but prints a warning that payments will run in Razorpay's test mode.
- The database was created by a development server, or holds any simulated payment or access grant.

These are covered by `tests/integration/config.test.ts`.

## Reverse proxy and HTTPS

The app speaks plain HTTP and expects a proxy to provide HTTPS. Once `PUBLIC_BASE_URL` is https the app marks its session cookie `Secure` with the `__Host-` prefix and sends `Strict-Transport-Security`. It also sets a strict content policy, `X-Frame-Options: DENY`, `nosniff` and a restrictive permissions policy itself, so the proxy does not need to.

What the proxy must do:

- terminate TLS with a valid certificate;
- forward `Host` and put the visitor's address last in `X-Forwarded-For` (with `TRUST_PROXY=true`);
- allow request bodies of at least 13 MB (pictures up to 12 MB are accepted, and a wish being published can be about 3.7 MB);
- pass `Range` requests through (videos are served with byte ranges);
- be the only way to reach the app: keep `HOST=127.0.0.1`, or firewall the port.

Examples, not run in this project:

```
# Caddy: automatic certificates
lovelit.example.com {
    request_body {
        max_size 13MB
    }
    reverse_proxy 127.0.0.1:3000
}
```

```
# nginx: inside a server block that already has TLS configured
client_max_body_size 13m;
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

After setting this up, confirm that a request with a made-up `X-Forwarded-For: 1.2.3.4` header does not change which address the limits count. The tests prove the app handles the header correctly (`security.test.ts`, "behind a trusted proxy the address that proxy added counts, and anything before it is ignored"); they cannot prove your proxy sends it.

## Keeping it running (systemd example, not run in this project)

```
[Unit]
Description=LOVELIT
After=network.target

[Service]
User=lovelit
Group=lovelit
WorkingDirectory=/srv/lovelit/app
EnvironmentFile=/etc/lovelit/lovelit.env
ExecStart=/usr/bin/node server/index.ts
Restart=on-failure
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

Use the path `which node` prints. Stopping the service sends SIGTERM; the server finishes in-flight requests and exits (it forces an exit after 10 seconds). Extra hardening lines such as `ProtectSystem=strict` need `ReadWritePaths=/srv/lovelit/data` and may interfere with Chromium; if video stops working after adding them, relax them first.

## Video export on a server

MP4 export needs ffmpeg with libx264, ffprobe, the `playwright` package (installed with `npm install`) and its Chromium (`npx playwright install chromium`, plus the operating system libraries Chromium needs; `npx playwright install-deps chromium` installs them and needs root). If anything is missing the studio says so and keeps offering pictures and links. Finished videos are deleted after `RENDER_RETENTION_HOURS` (default 24). Each person is limited to 10 render requests per 10 minutes.

What was verified: real MP4 files were rendered and checked with ffprobe and by extracting frames, in this project's development environment. What was not: playing those files in a browser (the Chromium used here cannot decode H.264), rendering under load, and rendering on any other machine.

## Backups

Back up `DATA_DIR` with the built-in command, on a schedule, to a different disk or machine:

```
cd /srv/lovelit/app && set -a && . /etc/lovelit/lovelit.env && set +a && npm run backup -- /srv/lovelit/backups
```

Copy the resulting folder off the machine. Keep the settings file and secrets in a secret store, not in the backup. A backup holds personal data, so protect it like the live site. Restore steps, and what was tested, are in [DATABASE.md](DATABASE.md). Rehearse a restore before you need one.

## Watching it

- `GET /api/health` for an uptime check. It does not test the database or the disk.
- Logs go to standard output and standard error (`LOG_LEVEL`: `silent`, `error`, `info`, `debug`). Collect them with your process manager.
- Administration has a summary, the activity log (sign-ins, publishing, takedowns, price changes, grants, payment events) and the list of payment events, including events that were refused and why.
- Watch free disk space. Pictures are re-encoded as WebP, but a busy site grows.

## Updating

Take a backup, update the code, `npm install`, `npm run build`, restart. The server applies new migrations on start. Rolling back means restoring the backup and starting the old code. See [MIGRATIONS.md](MIGRATIONS.md).

## Turning on payments

Do not do this on launch day. Follow the checklist in [PAYMENTS.md](PAYMENTS.md): create Razorpay test keys, set `PAYMENTS_PROVIDER=razorpay` on a staging copy, register the webhook at `PUBLIC_BASE_URL/api/webhooks/razorpay`, run test-mode purchases, failures, a refund and a repeated webhook, keep the results, and only then move to live keys. Until you have done that, the Razorpay connection is unproven. Also before live payments: add the pages a payment provider and the law ask for (terms, a refund and cancellation policy, contact details). LOVELIT ships a privacy page only.

## Things that are not part of this deployment

Email (the site sends none), a CDN, object storage, several servers, a managed database, automatic scaling, error tracking and an uptime monitor. They are listed so nobody assumes they are there. See [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

## A container, as a starting point (not built or run in this project)

```
FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json ./
RUN npm install
COPY . .
RUN npm run build && npm prune --omit=dev
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATA_DIR=/data RENDER_ENABLED=false
VOLUME /data
USER node
EXPOSE 3000
CMD ["node", "server/index.ts"]
```

Add a `.dockerignore` that leaves out `node_modules`, `data`, `dist` and `tests/e2e/output`. The volume at `/data` must be writable by the `node` user. Pass `SESSION_SECRET` and `PUBLIC_BASE_URL` at run time, not in the image. This image has no ffmpeg or Chromium, so video is switched off; adding them is a separate piece of work. Publish the port to your proxy only.
