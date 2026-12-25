# Project state

Updated: 2026-12-25

## Summary

1Flow v1.0.0 is complete as a self-contained web application: backend, frontend, database, seed, tests, backup script, Docker and Render files, and documentation.

## Verified

- `node --test` → **21 / 21 tests pass** (auth, isolation, products, POS sale, tax, credit, refunds, manual orders, purchases, finance, reports, dashboard, AI local engine, roles, billing and plan limits, transfers, password reset, settings, logout).
- `node --check` passes on every file in `public/js`, `server`, and `scripts`.
- `npm run seed` creates the demo business (1 user, 2 stores, 11 products, 47 sales, 40 days of activity).
- The server starts on `127.0.0.1:3000`; `/api/health` returns `{ ok: true }`.
- All 38 API endpoints used by the pages returned HTTP 200 with the demo account, including the admin endpoints.
- Browser check (Chromium, logged in as the demo owner): all 17 app sections rendered with **no console errors**: dashboard, POS, orders, customers, products, inventory, purchases, suppliers, finance, reports, stores, team, assistant, settings, billing, admin, profile.
- Login form: native submit signs in, posts to `/api/auth/login` (200) and redirects to `/app/dashboard`.
- Dashboard chart caption was escaped as text in the first check; fixed in `public/js/ui.js` and confirmed after reload.
- `npm run backup` writes `data/backups/oneflow-<stamp>.db` (SQLite `VACUUM INTO`) and copies uploads.

## Not verified yet

These parts exist in code and pass API tests, but were not exercised end to end in a browser:

- Completing a POS sale, refund, purchase receive or stock transfer through the UI buttons.
- Creating and editing products, customers, suppliers and team members through modals.
- Receipt printing (`window.print`) and WhatsApp sharing.
- Dark theme and French/English toggle on every page (the app was viewed in French by default and in English on marketing/login pages).
- Mobile and tablet layouts, keyboard navigation and focus states.
- Paystack checkout and webhook with real credentials (no credentials available).
- External AI providers (OpenAI, Anthropic, OpenAI-compatible).
- Password reset email delivery (email sending is not implemented).
- Docker image build and Render deployment.

## Known limits

- Uploaded images are stored on local disk (`data/uploads`), so the app needs a persistent disk or one instance only.
- Rate limiting is in memory (resets on restart, per process).
- No email sender is included.
- Report CSV export and advanced reports require Starter or higher; stock transfers and logo branding require Professional or higher; `api` feature flag exists on Business but no public API keys are issued yet.
- SQLite is a single file: suitable for one server process. Concurrent processes on the same file are not recommended.

## Files of interest

```
server/        API (Node built-ins only)
public/        SPA (HTML, CSS, ES modules)
scripts/       backup.mjs
test/          api.test.mjs
data/          runtime data (gitignored)
```
