# Changelog

## Nom — 2026-12-25

- Le produit s'appelle maintenant **1Flow** (identifiant technique `oneflow`). Tous les textes, titres, logos, la documentation, les noms de fichiers exportés et le compte de démonstration sont mis à jour.
- Nouveau compte de démonstration : `demo@1flow.app` / `Demo1234!`.
- Base de données : `data/oneflow.db`, sauvegardes `oneflow-<date>.db`.

## Mise en ligne — 2026-12-25

- Nouvelle commande `npm run share` : ouvre un lien public HTTPS temporaire (tunnel SSH localhost.run, sans compte) vers le serveur local. Pour montrer la démo seulement.
- `DEPLOYMENT.md` : nouvelle section « Option 0 — lien temporaire », avant Docker et Render.

## 1.0.0 — 2026-12-25

First complete release.

### Backend

- Zero-dependency Node.js server on `node:http`, `node:sqlite` and `node:crypto`.
- SQLite schema for accounts, sessions, password resets, businesses, stores, subscriptions, invoices, counters, activity log, categories, suppliers, products, variants, inventory, stock movements, customers, orders, order items, payments, refunds, purchases, purchase items, expenses, transfers, transfer items and AI messages.
- Auth: scrypt passwords, 30-day sessions in HttpOnly cookies, password reset flow, profile and password change.
- Business endpoints with membership check (`x-business-id`) and role permission (`ROLE_PERMISSIONS`) on every route.
- Dashboard with real aggregates, period deltas, time series, top products, low stock, receivables/payables and activity.
- POS catalog and immediate sale with stock deduction, payments, change, credit sales and receipt data.
- Products, categories, variants, stock adjustment, CSV import/export, image upload.
- Inventory movements endpoint and per-store stock.
- Orders: list, detail, complete, cancel, additional payments, refunds with restock and COGS reversal.
- Customers and suppliers with balances and guards on delete.
- Purchases: create, receive (stock in, cost update), pay, cancel.
- Finance: expenses, summary, cash flow, payments ledger.
- Reports: sales, products, customers, inventory, expenses, overview, CSV export.
- Stores: CRUD, default store, per-store comparison, stock transfers gated by plan feature.
- Team: list, add by email, role change, remove, limits by plan.
- AI assistant: local analytics engine, optional OpenAI / Anthropic / OpenAI-compatible provider, history, insights, per-plan quota.
- Billing: plans and trial, checkout (Paystack when configured), webhook with HMAC verification, manual invoice confirmation.
- Admin console endpoints: overview, businesses, users, invoices, plans.
- Rate limiting on sensitive routes, security headers, CSRF header requirement.
- Demo seed script with 40 days of realistic activity.

### Frontend

- Single-page app with History API routing and no build step.
- Marketing pages: landing, features, pricing with plan comparison and monthly/yearly toggle.
- Auth pages: sign in, register, forgot password, reset password.
- Onboarding wizard with country, currency, timezone and tax.
- App shell: sidebar with permission-aware navigation, business switcher, plan pill, language and theme buttons, mobile drawer.
- Pages: dashboard, POS, orders, customers, products, inventory, purchases, suppliers, finance, reports, stores, team, AI assistant, settings, billing, admin console, profile.
- Custom SVG charts (line, column, donut, horizontal bars), modal and confirm dialogs, toasts, CSV download, file reader, receipt print and WhatsApp share.
- French is the default language (page, interface, new accounts); English is switchable at any time.
- Mobile and Android improvements: safe-area padding, 16 px inputs, larger touch targets, bottom-sheet modals on phones, fixed POS cart bar with total and "Voir le panier" shortcut, scrollable tabs and category chips, 100dvh heights.

### Tooling and docs

- `scripts/backup.mjs` using `VACUUM INTO` with uploads copy and retention.
- `server/load-env.js` loads `.env` from the project root.
- Dockerfile, `.dockerignore`, `render.yaml`.
- Documentation: README, AGENTS, PROJECT_STATE, PRODUCT_STRATEGY, FEATURES, ARCHITECTURE, DATABASE, SECURITY, TESTS, INSTALLATION, DEPLOYMENT, ENVIRONMENT, ROADMAP, CHANGELOG.
- Test suite: 21 API tests with `node:test`.

### Fixed during end-to-end verification

- Pending order page showed "Reste à payer 0" instead of the full amount still to collect.
- "Nouveau transfert" on the Stores page now opens the transfer form directly (auto-opens on `/app/inventory?tab=transfers&new=1`); the transfer modal no longer depends on a shared object on the page context.
- "Ajouter un fournisseur" from a purchase now opens the supplier form directly (`/app/suppliers?new=1`).
- HTML, JS, CSS and JSON are served with `Cache-Control: no-cache` so a browser never runs an old page with new data after an update.
- Default manual payment instructions are now in French first, with an English summary below.

### Fixed during final verification

- `server/index.js` now creates the HTTP server with `http.createServer(handler)` and ignores an empty or zero `PORT`.
- `server/routes/inventory.js` added `/api/biz/inventory/movements`.
- Dashboard chart peak caption was rendered as escaped text; it is now markup (escaped values inside).
- Team page permission labels follow the language toggle.
- Billing page French trial message syntax error fixed.
- Assistant insight money formatting simplified.

### Known limitations at release

- Online card/Mobile Money checkout needs Paystack credentials; default is manual invoice confirmation.
- No email sending.
- Uploads and SQLite require a persistent local disk (single instance).
