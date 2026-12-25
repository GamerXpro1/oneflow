# AGENTS.md — rules for AI agents and contributors

## Non-negotiables

1. **Zero dependencies.** Backend and frontend use Node.js built-ins only (`node:http`, `node:sqlite`, `node:crypto`) and plain browser APIs. Do not add npm packages, bundlers or CDNs. The page is served with `script-src 'self'`.
2. **No build step.** Files in `public/` are served as they are.
3. **Real data only.** Every metric, chart, report and AI answer must come from stored database rows. Never invent numbers, never add placeholder metrics.
4. **Money is integer minor units in the database.** Convert at the edge: API payloads use major units (e.g. `1500` XOF, `12.50` EUR). Use `toMinor` / `toMajor` from `server/core/util.js` and the currency decimals from `server/core/catalog.js`. Never hardcode a single currency or 2 decimals.
5. **Tenant isolation.** Every business endpoint goes through `bizRoute(permission, handler)` and queries filter by `ctx.businessId`. Never read a row by id without also checking `business_id`.
6. **Permissions.** Check `ctx.can('...')` on the server and `can('...')` on the frontend. Role permissions live in `server/core/catalog.js` (`ROLE_PERMISSIONS`). Do not widen a role by accident.
7. **Never claim a payment, email or AI provider works without credentials.** Manual invoice confirmation is the default. Document remaining manual steps.
8. **Escape output.** In page templates use the `html` tagged template (auto-escapes). Use `raw()` only for markup you built yourself from escaped data.

## Code layout

- `server/core/` — `catalog.js` (currencies, countries, roles, plans), `db.js` (schema + helpers `q`, `q1`, `run`, `tx`), `util.js` (validation, errors, money, dates, CSV, rate limit), `http.js` (router, body reader), `auth.js` (passwords, sessions, `bizRoute`, `requireAdmin`), `entitlements.js` (trial, plan limits, features).
- `server/routes/` — one file per domain; each exports `registerXxxRoutes(router)` and is called in `server/app.js`.
- `server/services/` — `inventory.js` (stock, movements), `metrics.js` (finance calculations), `series.js` (time series), `assistant.js` (AI + local engine).
- `server/index.js` — entry point (`server/load-env.js` loads `.env` first).
- `public/js/main.js` — router, app shell, boot. `public/js/pages/*.js` — one module per section; default export `render(el, ctx)` with `ctx.reload()` and `ctx.navigate`.
- `public/js/ui.js` — `html`, `raw`, `icon`, formatters (`money`, `num`, `dateShort`, …), components (`openModal`, `confirmDialog`, charts, `emptyState`, `toast`).
- `public/js/i18n.js` — every UI string is inline `L('English', 'Français')` or a dictionary entry returned by `t(group, key, vars)`. Add both languages.

## Frontend patterns

- Start a page with `mount(el, spinner(L(...)))`; fetch with `get/post/patch/del` from `../api.js`.
- After a mutation call `ctx.reload()` (re-renders the route and refreshes `/api/biz/overview`) or refresh locally.
- `openModal({ title, content, size, onClose })` returns `{ el, body, foot, close }`. Close buttons with `[data-modal-close]` are bound automatically.
- Do not call `L()` at module load for text that must follow a language change; use a function or `[en, fr]` pairs (see `team.js` `PERM_SRC`).
- Template literals nested inside `html` must escape single quotes correctly; use double quotes inside nested `${...}` when the text contains `'`.

## Database changes

- Edit the schema in `server/core/db.js` (`CREATE TABLE IF NOT EXISTS`). For existing installations add a small migration in the same file (check `PRAGMA user_version`).
- Stock changes go through `server/services/inventory.js` so that `inventory` and `stock_movements` stay in sync.

## Checks before finishing

```bash
node --test                 # must stay green (21 tests)
npm run seed                # only if you changed the schema or seed
npm start                   # boot the server and load the main pages
```

Write tests in `test/api.test.mjs` for new rules (limits, permissions, money math).
