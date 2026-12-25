# 1Flow

**Your Business. Under Control.**

1Flow is an all-in-one business management platform for retail shops, merchants and growing businesses. It is built for African shops first (XOF, Mobile Money, **French by default** with English one tap away) and works for any country and currency. The interface is made for Android phones and tablets as well as desktop computers.

One workspace covers the daily work of a shop:

- **Point of Sale** — search or scan, cart, discount, cash / Mobile Money / card / credit, change, receipt, print and WhatsApp share.
- **Products and stock** — categories, variants, barcodes, images, stock per store, adjustments with reasons, stock alerts.
- **Orders** — POS sales and manual orders, pending → completed, payments, refunds, cancellations.
- **Customers** — profiles, purchase history, store credit balances, contact details.
- **Suppliers and purchases** — purchase orders, receiving stock, updating cost price, supplier balances and payments.
- **Finance** — revenue, expenses, profit, cash flow by method, receivables and payables.
- **Reports** — sales, products, customers, inventory and expenses, with CSV export on paid plans.
- **Stores** — multi-store stock, per-store comparison, stock transfers (Professional and above).
- **Team and roles** — owner, admin, manager, cashier, inventory, employee, with explicit permissions.
- **AI assistant** — answers questions from your real stored data. No external provider is required.
- **Subscriptions and admin** — Free, Starter, Professional and Business plans, 14-day Professional trial, invoices, manual confirmation or Paystack checkout, platform admin console.

## Quick start

Requirements: **Node.js 24** (minimum 22.5). No `npm install` step: the project has zero dependencies.

```bash
# 1. Start the server (creates data/oneflow.db on first run)
npm start
# open http://127.0.0.1:3000

# 2. Optional: load the demo shop
npm run seed
```

Demo account after seeding: `demo@1flow.app` / `Demo1234!` (owner of "Boutique Élégance", Cotonou, XOF, French, 2 stores, 47 sales over 40 days).

Other commands:

| Command | Purpose |
| --- | --- |
| `npm start` | Run the production server on `HOST`:`PORT` (default `127.0.0.1:3000`) |
| `npm run dev` | Same with `node --watch` |
| `npm run seed` | Create the demo business and user |
| `npm test` | Run the API test suite (`node --test`, 21 tests) |
| `npm run backup` | Online backup of the SQLite database to `data/backups/` |

## Documentation

| File | Content |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Rules for AI agents and contributors working on this code |
| [PROJECT_STATE.md](PROJECT_STATE.md) | What exists today, what was verified, what is not done |
| [PRODUCT_STRATEGY.md](PRODUCT_STRATEGY.md) | Market, positioning, pricing, roadmap logic |
| [FEATURES.md](FEATURES.md) | Full feature list and behaviour |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Stack, folders, request flow, frontend router |
| [DATABASE.md](DATABASE.md) | Tables, money storage, stock model |
| [SECURITY.md](SECURITY.md) | Auth, CSRF, tenant isolation, headers, limits |
| [TESTS.md](TESTS.md) | How to run tests and what they cover |
| [INSTALLATION.md](INSTALLATION.md) | Local install for Windows, macOS and Linux |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Docker, Render, manual VPS, backups, restore |
| [ENVIRONMENT.md](ENVIRONMENT.md) | Every environment variable |
| [ROADMAP.md](ROADMAP.md) | Next releases |
| [CHANGELOG.md](CHANGELOG.md) | Version history |

## What is not configured by default

- **Online card and Mobile Money checkout** needs a Paystack secret key (`PAYSTACK_SECRET_KEY`). Without it, a plan upgrade creates a pending invoice and a platform admin confirms the payment.
- **Password reset emails** are not sent. In development the reset link is returned by the API and shown on the page; in production the token is logged on the server unless `EXPOSE_RESET_TOKEN=1`.
- **External AI providers** need `AI_PROVIDER` and `AI_API_KEY`. Without them, the built-in local analytics engine answers.

See [DEPLOYMENT.md](DEPLOYMENT.md) for the manual steps that remain for a public launch.
