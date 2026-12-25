# Architecture

## Overview

1Flow is a single Node.js process that serves both a JSON API and a static single-page application.

```
Browser (SPA, ES modules, no build)
  │  fetch JSON  (cookie bf_session, headers x-requested-with, x-business-id)
  ▼
Node.js 24 http server (server/index.js → server/app.js)
  ├─ static files: public/ (index.html fallback for SPA routes, /uploads/*)
  ├─ router: method + path patterns → route handlers
  └─ SQLite file (node:sqlite DatabaseSync, WAL) at data/oneflow.db
```

No npm dependencies, no bundler, no framework on either side.

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| Runtime | Node.js 24 (min 22.5) | Built-in `node:sqlite`, `node:http`, `node:crypto`, `node:test` |
| Database | SQLite via `node:sqlite` | One file, zero setup, fast enough for a shop; easy backup |
| HTTP | Custom router in `server/core/http.js` | ~80 lines, static routes win over `:params` |
| Frontend | Vanilla ES modules + tagged `html` templates | No build step, works on modest machines |
| Charts | Hand-written SVG components in `public/js/ui.js` | No CDN, CSP `script-src 'self'` |
| Styling | One `public/styles.css` with CSS variables | Light/dark themes, responsive |

## Server structure

```
server/
  index.js            entry: loads .env, starts http server, graceful shutdown
  load-env.js         reads .env in project root (existing env wins)
  app.js              builds router, registers routes, serves static + uploads, error handling
  seed.js             demo data
  core/
    catalog.js        currencies (decimals), countries (currency/timezone/locale), payment methods,
                      roles, permissions, plans, limits, features
    db.js             opens SQLite, creates schema, exports q/q1/run/tx/nowIso, DATA_DIR, UPLOAD_DIR
    util.js           HttpError/fail, field validation (text, int, num, oneOf, isEmail), money conversion
                      (toMinor/toMajor), period resolution in a timezone, CSV, rate limit, activity log
    http.js           Router, readBody (size limit), sendJson, security headers
    auth.js           scrypt password hash/verify, sessions (cookie bf_session), requireUser,
                      bizRoute(permission, handler), requireAdmin
    entitlements.js   effectivePlan (trial handling), assertPlanLimit, assertFeature, usage
  routes/             businesses, dashboard, products, inventory, orders, contacts, purchases,
                      finance, reports, stores, team, assistant, billing, admin
  services/
    inventory.js      addStock, stockAt, defaultStore, movements, reservations on sale
    metrics.js        periodFinance, receivables, payables, percentChange, order payment status
    series.js         time series bucketing in business timezone
    assistant.js      aiStatus, context builder, provider calls, local analytics engine, insights
```

### Request flow

1. `app.js` sets baseline security headers.
2. Static files and `/uploads/*` are served for non-API `GET`/`HEAD`. Unknown paths without a file extension get `index.html` (SPA).
3. API calls are matched by the router. Mutations must carry `x-requested-with: 1flow` (CSRF guard) and a JSON body up to 6 MB (1 MB for webhooks).
4. Handlers use `requireUser(ctx)` or `bizRoute(permission, handler)`:
   - `requireUser` reads the session cookie, checks expiry, loads the user.
   - `bizRoute` also reads `x-business-id`, verifies membership, attaches `ctx.businessId`, `ctx.role`, `ctx.plan`, `ctx.can(perm)`.
5. Errors are thrown as `HttpError(status, code, message, details)` and returned as `{ error, message, details? }`.
6. Every business query filters by `business_id`.

### Money and dates

- Database stores integer minor units (e.g. XOF 1,500 → `1500`; EUR 12.50 → `1250`).
- `toMajor` / `toMinor` use the currency decimals from `CURRENCIES` (XOF/XAF 0, TND/LYD 3, most 2).
- API payloads are in major units.
- Timestamps are ISO strings in UTC. Business-day boundaries are computed in the business timezone (`localDate`, `zonedMidnightUtc`, `resolvePeriod`).

## Frontend structure

```
public/
  index.html          shell, boot screen, CSP comes from the server
  styles.css          design tokens, light/dark, components, responsive layout
  favicon.svg
  js/
    main.js           boot (/api/meta, /api/auth/me), History API router, app shell, nav, logout
    store.js          reactive-free state object, localStorage helpers, can(), biz(), planInfo()
    api.js            fetch wrapper (ApiError, 401 handling, CSV download)
    i18n.js           L(en, fr), t(group, key, vars), dictionaries, toggleLang
    ui.js             html/raw/esc, icons (inline SVG), formatters, modal, confirm, toast,
                      lineChart, columnChart, donutChart, hbars, csv helper, file reader
    receipt.js        receipt HTML for print, WhatsApp text, receipt modal
    pages/
      marketing.js    landing, features, pricing, not found
      auth.js         login, register, forgot, reset
      onboarding.js   business creation wizard
      dashboard.js pos.js products.js inventory.js orders.js customers.js suppliers.js
      purchases.js finance.js reports.js stores.js team.js assistant.js settings.js
      billing.js admin.js profile.js
```

### Routing

`main.js` parses `location.pathname`:

| Path | Page |
| --- | --- |
| `/` `/features` `/pricing` | Marketing |
| `/login` `/register` `/forgot` `/reset` | Auth |
| `/app/onboarding` | Onboarding |
| `/app/<section>` | App section (default `dashboard`) |
| `/app/orders/:id` etc. | Section with detail id |

Links to internal paths are intercepted by a global click handler and handled with `history.pushState`. `window.buffyNavigate(path)` navigates; `window.buffyToggleLang()` toggles language and re-renders.

### Page contract

Each page module exports `default async function render(el, ctx)` where `ctx = { section, id, navigate, reload }`. Pages mount a spinner, fetch data, mount markup and bind listeners. Modals go into `#modal-root` via `openModal`; toasts into `#toast-root`.

### Escaping and security in templates

`html` escapes every interpolated value unless it is a `Raw` (`raw()` or `html\`...\`.s`). Charts and receipts build SVG/HTML strings with `esc()` before wrapping in `raw()`.

## Entitlements

`core/entitlements.js` computes the effective plan: an active trial gives Professional features; otherwise the stored subscription plan and status apply. Limits: products, stores, team members, AI messages per month. Features: `reports.advanced`, `export.csv`, `transfers`, `branding`, `api`.

## AI layer

`services/assistant.js`:
- Builds a context object from real aggregates (period finance, top products, low stock, receivables, payables, customers).
- If a provider is configured, sends the question plus context to OpenAI, Anthropic or an OpenAI-compatible endpoint.
- Otherwise answers with a deterministic local engine (intent detection: sales, profit, best products, stock, customers, debts, comparison, summary).
- Insights endpoint returns codes (`insights.*`) with numbers; the frontend translates and formats them.
- Every message is stored in `ai_messages` with its source (`local` or provider).

## Backup and data files

- Database: `data/oneflow.db` (+ `-wal`, `-shm` while running).
- Uploads: `data/uploads/`.
- Backups: `data/backups/` created by `npm run backup` (`VACUUM INTO` plus uploads copy).
- `DATA_DIR` and `DB_PATH` override these locations.
