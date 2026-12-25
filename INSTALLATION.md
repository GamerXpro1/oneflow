# Installation

## Requirements

- **Node.js 24** recommended (minimum 22.5 for `node:sqlite` without flags).
- Windows 10/11, macOS or Linux. On Windows, Git Bash is convenient but not required.
- About 100 MB of disk for the app and data. No database server, no npm install, no build tools.

Check your version:

```bash
node --version   # v24.x
```

## 1. Get the project

Unzip or copy the project folder, then open a terminal in it:

```bash
cd "C:/Users/Merveil Gamer 01/Desktop/BOUTIK FREEBUFF"
```

## 2. Configure (optional)

The defaults work out of the box: port 3000, database in `data/oneflow.db`, local AI engine, manual billing.

To change something:

```bash
cp .env.example .env
# edit .env: PORT, ADMIN_EMAILS, PAYSTACK_SECRET_KEY, AI_PROVIDER...
```

The server reads `.env` from the project root at startup. Variables already set in the shell take priority over `.env`.

## 3. Start

```bash
npm start
```

Output:

```
1Flow is running at http://127.0.0.1:3000
Data directory: .../data
AI assistant: local analytics engine (no external provider configured)
Payments: manual confirmation mode (no online checkout configured)
```

Open http://127.0.0.1:3000. On first start the database and schema are created in `data/`.

Development mode with auto-restart on file changes:

```bash
npm run dev
```

## 4. Demo data (optional)

```bash
npm run seed
```

Creates the demo business. Run again to reset it: the script removes the previous demo account and its data first; other accounts are kept.

- User: `demo@1flow.app` / `Demo1234!` (owner and platform admin)
- Business: Boutique Élégance, Cotonou, Benin — XOF, French, Africa/Porto-Novo
- 2 stores, 5 categories, 3 suppliers, 11 products (3 with variants), 5 customers, 3 purchases, 47 sales over 40 days, expenses

Running the seed on a database that already contains the demo account replaces that account and its business with fresh data.

## 5. Run the tests

```bash
npm test
```

The tests use a temporary database and do not touch your data.

## 6. Backups (optional)

```bash
npm run backup
```

Writes `data/backups/oneflow-<date>-<time>.db` and a copy of `data/uploads/`. Keeps the last 14 backups (`BACKUP_KEEP`).

## Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| `EADDRINUSE` | Port 3000 is used. Set `PORT=3100` in `.env` or the shell. |
| Page shows "1Flow is not reachable" | The server is not running or the URL/port is wrong. |
| `ERR_UNKNOWN_BUILTIN_MODULE: node:sqlite` | Node is older than 22.5. Install Node 24. |
| Login fails after changing `NODE_ENV=production` over plain HTTP | The cookie gets `Secure`. Use HTTPS or set `COOKIE_SECURE=0` for a local test. |
| Windows: port blocked by firewall | The server binds to `127.0.0.1` by default, which is local only. |
| Environment variables in `.env` ignored | Shell variables win; check `echo $PORT` or start from a clean shell. |

## Reset everything

Stop the server and delete the `data/` folder. The next start creates an empty database; run `npm run seed` to get the demo back.
