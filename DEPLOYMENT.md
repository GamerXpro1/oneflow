# Deployment

1Flow is one Node.js process with a SQLite file and an uploads folder. Any host that can run Node 24 with a persistent disk works.

## What you need in production

| Item | Value |
| --- | --- |
| Runtime | Node.js 24 |
| Start command | `node server/index.js` (or `npm start`) |
| Health check | `GET /api/health` |
| Persistent storage | `DATA_DIR` (for example `/data`) holding `oneflow.db` and `uploads/` |
| Environment | `NODE_ENV=production`, `HOST=0.0.0.0` (in containers), `PORT`, `APP_URL`, `ADMIN_EMAILS` |
| HTTPS | Terminate TLS at the proxy or platform so the `Secure` cookie works |

## Option 0 — Temporary public HTTPS link (demo only)

To show 1Flow to someone before a real deployment, keep `npm start` running and open a second terminal:

```bash
npm run share
```

The command opens an SSH tunnel through localhost.run (free, no account) and prints a `https://….lhr.life` link. It needs the OpenSSH client (`ssh`).

Limits: the link stops when the terminal or the PC stops, the address changes on each start, the free relay is often slow or throttled, and traffic goes through a third party. Use it only for a quick check, never for real customer data. It is not a replacement for Option A, B or C.

## Option A — Docker

```bash
docker build -t oneflow .
docker run -d --name oneflow \
  -p 3000:3000 \
  -v oneflow-data:/data \
  -e APP_URL=https://your-domain.example \
  -e ADMIN_EMAILS=you@example.com \
  oneflow
```

The image (see `Dockerfile`) runs as the non-root `node` user, stores everything in `/data`, and has a `HEALTHCHECK` against `/api/health`. `.dockerignore` keeps `data/`, `.env`, logs and tests out of the image.

Put a reverse proxy (Caddy, Nginx, Traefik) in front for HTTPS and forward `X-Forwarded-For`, `Host` and `X-Forwarded-Proto`. Set `APP_URL` to the public HTTPS URL (used for Paystack callbacks).

Seed the demo only if you want it: `docker exec oneflow node server/seed.js`.

## Option B — Render.com

`render.yaml` describes a Docker web service with a 1 GB disk mounted at `/data`:

1. Push the repository to GitHub/GitLab.
2. In Render choose **New → Blueprint** and pick the repository.
3. Fill the secret variables marked `sync: false`:
   - `APP_URL` — e.g. `https://oneflow.onrender.com`
   - `ADMIN_EMAILS` — your email
   - `PAYSTACK_SECRET_KEY` — optional
   - `AI_PROVIDER` / `AI_API_KEY` / `AI_MODEL` — optional
4. Deploy. Render checks `/api/health`.

The disk is required: without it the SQLite file disappears on each deploy.

## Option C — Any VPS with systemd

```bash
# on the server, as a deploy user
git clone <repo> /opt/oneflow && cd /opt/oneflow
cp .env.example .env    # then edit
```

`/etc/systemd/system/oneflow.service`:

```ini
[Unit]
Description=1Flow
After=network.target

[Service]
WorkingDirectory=/opt/oneflow
ExecStart=/usr/bin/node server/index.js
Environment=NODE_ENV=production
Environment=HOST=127.0.0.1
Environment=PORT=3000
Environment=DATA_DIR=/var/lib/oneflow
Restart=on-failure
User=oneflow

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now oneflow
```

Nginx in front:

```nginx
server {
  listen 443 ssl http2;
  server_name your-domain.example;
  # ssl_certificate ...

  client_max_body_size 8m;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

Run `npm run seed` only on a demo or staging server.

## Environment in production

- `NODE_ENV=production` makes the session cookie `Secure` and hides password-reset tokens from API responses (they are logged instead; set `EXPOSE_RESET_TOKEN=1` only for a controlled test).
- `APP_URL` must be the public HTTPS URL, otherwise Paystack returns users to the wrong place.
- Restrict permissions on `DATA_DIR` (contains the database with password hashes).

## Payments: what still needs manual setup

1Flow ships with a **manual billing mode**:

1. The owner clicks "Choose plan". An invoice is created with status `pending` and payment instructions (set `PAYMENT_INSTRUCTIONS` to your bank / Mobile Money details).
2. The owner pays by transfer or Mobile Money and keeps the invoice number as reference.
3. A platform administrator opens **Admin console → Invoices** and confirms the payment.
4. The subscription becomes `active` and the plan applies immediately.

To enable online checkout with **Paystack**:

1. Create a Paystack account and get the **secret key** (test key first).
2. Set `PAYSTACK_SECRET_KEY` (and `APP_URL`) and restart.
3. In the Paystack dashboard, set the webhook URL to `https://your-domain/api/webhooks/paystack`.
4. Test with a test transaction: checkout → Paystack page → return URL → webhook `charge.success` → invoice paid and plan active.
5. Switch to the live secret key.

Without these steps, card and Mobile Money checkout on the site are **not** active. Do not announce online payment until step 4 passes with real keys.

## AI assistant

Default is the built-in local analytics engine — no key, no external calls. To use an external model, set `AI_PROVIDER` (`openai`, `anthropic` or `openai-compatible`) and `AI_API_KEY`; optional `AI_MODEL` (defaults: `gpt-4o-mini`, `claude-3-5-haiku-latest`) and `AI_BASE_URL` for compatible endpoints. If the provider call fails, the assistant answers with the local engine. The assistant can be turned off per business in settings.

## Email

No email sender is included. Password-reset links are shown in development and logged in production. Until an email service is added, give the link to the user manually or set `EXPOSE_RESET_TOKEN=1` briefly.

## Backups and restore

### Automatic backup

Run `npm run backup` on a schedule (cron, Task Scheduler, Render cron job):

```bash
BACKUP_KEEP=30 node scripts/backup.mjs
```

- Uses `VACUUM INTO`, safe while the server is running (consistent copy).
- Writes `oneflow-YYYYMMDD-HHMMSS.db` into `$BACKUP_DIR` (default `data/backups`).
- Copies `uploads/` to `uploads-<stamp>/` when files exist.
- Keeps the newest `BACKUP_KEEP` database files (default 14).
- Copy backups off the machine (S3, Backblaze, another server). A backup on the same disk is not a backup.

### Restore

1. Stop the server.
2. Replace `data/oneflow.db` with the chosen backup file (remove `oneflow.db-wal` and `oneflow.db-shm` if present).
3. Copy the matching `uploads-<stamp>/*` back into `data/uploads/`.
4. Start the server and check `/api/health` and the dashboard.

### Upgrade

Replace the code, keep `data/` (and `.env`). Schema changes are applied automatically on start through `server/core/db.js`.

## Scaling notes

- SQLite in WAL mode handles a shop's workload easily. Do not run several Node processes against the same database file.
- Uploads are local: use one instance with a persistent disk, or move uploads to object storage before running multiple instances.
- Rate limits are in memory per process.

## Go-live checklist

- [ ] `NODE_ENV=production`, HTTPS, `APP_URL` set
- [ ] `ADMIN_EMAILS` contains only the real administrators
- [ ] Demo data not present (or clearly labelled if kept)
- [ ] Backups scheduled and a restore was tested once
- [ ] `PAYSTACK_SECRET_KEY` set and a test payment passed, **or** billing stays manual and the site says so
- [ ] `DATA_DIR` on a persistent disk with restricted permissions
- [ ] `npm test` green on the deployed version
