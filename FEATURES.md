# Features

## Public site

- Landing page (`/`), features page (`/features`) and pricing page (`/pricing`) with plan comparison and monthly/yearly toggle.
- French by default, language switch (French / English) and light/dark theme, remembered in the browser.
- Sign in, create account (14-day Professional trial), forgot password, reset password.

## Onboarding

- After registration the owner names the business, chooses country, currency, timezone, tax rate and whether prices include tax. The first store is created automatically.
- A second business can be created later from the profile page; the sidebar switches between businesses.

## Dashboard

- Period selector shared across the app: today, yesterday, last 7 days, last 30 days, this month, last month, this year (stored in `bf_period`).
- Revenue (excluding tax), refunds, gross profit, expenses, net profit, margin, order count, average sale, items sold, tax, comparison with the previous period.
- Revenue trend chart and sales by period.
- "At a glance": orders, average sale, items sold, tax, gross sales, unpaid customer balances, supplier balances.
- Low stock list, top products, recent orders, notifications and activity log.
- Cashiers and roles without `profit.view` do not receive financial amounts from the API and see no money figures.

## Point of Sale

- Product grid with search (name, SKU, barcode, variant), category chips, store selector, keyboard shortcut **F2** (or `/`) to focus search.
- Cart with quantity controls, per-sale discount, line stock checks against the selected store.
- Variant picker when a product has variants; out-of-stock tiles are disabled.
- Payment methods: cash, Mobile Money, card, bank transfer, other. Split payment across methods is supported by the API (`payments` array). Change for cash.
- Optional customer, store credit sales (customer balance), receipt view with print and WhatsApp text sharing.
- Sale is recorded immediately: stock deducted, stock movements written, payment recorded, cash flow affected.

## Orders

- List with filters by period and status; detail view with items, payments, refunds and activity.
- Manual orders start as **pending** and can be completed (stock is deducted on completion) or cancelled.
- Record additional payments on an order; order payment status derives from paid vs total.
- Refund (full or partial) with option to restock items; refunds reverse revenue and COGS.
- Cancel a pending order.
- Receipt modal for completed orders.

## Products

- Create, edit, deactivate/delete; name, SKU, barcode, category, supplier, cost price, sale price, stock alert level, description, image.
- Categories: create, rename, delete.
- Variants per product with own SKU, price, cost and stock.
- Initial stock entered when creating a product (per store).
- CSV import and CSV export of the catalog.
- Image upload (PNG, JPG, WebP, max 1.5 MB) stored in `data/uploads`.

## Inventory

- Stock levels per store and per variant, low-stock and out-of-stock indicators, total stock value.
- Stock adjustments (increase or decrease) with a reason, written to stock movements.
- Movements list with filters (store, product, type).
- Stock transfers between stores (requires the `transfers` feature, Professional and above): stock leaves the source store and arrives at the destination store with two movements.
- Adjust button available from the products page (`openAdjustModal`).

## Purchases and suppliers

- Suppliers: create, edit, delete (deletion is blocked when purchases exist or balances remain), profile with purchase history and balance.
- Purchase orders: supplier, destination store, items with quantity and unit cost, status **ordered → received** (or cancelled).
- Receiving adds stock to the store, updates the product cost price and writes stock movements.
- Record supplier payments; payables computed from received purchases minus payments.

## Customers

- Create, edit, delete (blocked when the customer has orders or a non-zero balance).
- Profile: total spent, order count, store credit / outstanding balance, purchase history.
- Record customer payments to reduce credit balance.

## Finance

- Summary for the period: revenue, COGS, gross profit, refunds, expenses, net profit, margins.
- Expenses: record, edit, delete with category, description, amount, method, date and store.
- Cash flow by payment method; payments ledger (in and out); receivables and payables.

## Reports

Tabs (each from real data, most with CSV export for `reports.export` / `export.csv` feature):

- **Sales** — revenue, orders, average basket, trend, by status/channel.
- **Products** — best sellers, revenue, profit per product.
- **Customers** — top customers, spend, balances.
- **Inventory** — stock value, low stock, valuation.
- **Expenses** — totals by category and month.
- **Overview** — combined financial summary.
- Export CSV from `/api/biz/reports/export?type=sales|products|expenses|inventory|customers` (Starter and above).
- Advanced report views require `reports.advanced` (Starter and above); the Free plan sees the basic view and upgrade prompt.

## Stores

- Multiple stores per business, default store flag, address and phone.
- Per-store stock and sales comparison for the period.
- Store limit depends on plan (Free/Starter 1, Professional 5, Business 25).

## Team and access

- Members list with role, joined date and online state (last activity).
- Add a member by email: existing user is added directly; unknown email creates an account with a generated temporary password shown once to the owner.
- Change role, remove member. The owner cannot be removed. Limits: Free 2, Starter 5, Professional 15, Business 100 members.
- Roles:

| Role | Can do |
| --- | --- |
| Owner | Everything, including plan and billing |
| Administrator | Everything except billing |
| Manager | Operations, finance, reports, settings; no billing, no team management |
| Cashier | Dashboard (no financials), POS, orders view, customers, products view, AI |
| Inventory | Products, stock, transfers, suppliers, purchases, stores view, AI |
| Employee | Dashboard (no financials), POS, orders view, customers view, products view, AI |

- Permission labels are listed in `server/core/catalog.js` and rendered in the team page.

## AI assistant

- Chat page with history per business, suggested questions, clear history.
- Default **local analytics engine**: answers about sales, profit, best products, low stock, customers, receivables, payables and comparisons, always from real data. Insight cards are returned as codes and translated in the UI.
- Optional external provider: `AI_PROVIDER=openai|anthropic|openai-compatible` with `AI_API_KEY` (and optional `AI_MODEL`, `AI_BASE_URL`). Real business context is sent to the provider.
- Monthly message quota by plan (Free 10, Starter 100, Professional 500, Business 3,000) and a rate limit of 40 messages per 10 minutes per user.
- Can be disabled per business by the owner in settings.

## Settings

- Business information: name, phone, address, receipt footer, logo (Professional and above for branding).
- Currency, country and timezone can be changed only while the business has no recorded orders (to keep history consistent).
- Tax rate and tax-included mode.
- AI preferences (enable/disable).
- Theme and language.

## Plan and billing

- Current plan, status (trialing, active, past_due, cancelled), trial end date, usage against limits, features.
- Monthly and yearly plans; checkout creates an invoice.
- With `PAYSTACK_SECRET_KEY`: Paystack checkout and webhook activate the plan when payment succeeds.
- Without it: manual mode. The invoice stays **pending** with payment instructions; a platform admin confirms it in the admin console and the plan activates.
- Cancel subscription (remains active until period end).
- Invoice history.

## Admin console

- Only for users with `is_admin` (emails in `ADMIN_EMAILS` at registration).
- Overview: businesses, users, orders, collected amount, recent businesses, businesses by effective plan.
- Businesses, users, invoices and plans lists.
- Confirm a pending invoice (`POST /api/admin/invoices/:id/confirm`).

## Profile

- Change name and locale, change password, view businesses and personal account information (separate from the business workspace).

## Cross-cutting

- **French is the default language**, English is switchable at any time (the choice is saved in the browser). New accounts default to French unless registered in English.
- Light and dark theme.
- Responsive layout with mobile sidebar.
- Accessibility basics: labeled controls, focus states, keyboard-usable modals (Esc closes), reduced-motion rules.
- CSV downloads use the authenticated API (no token in URLs).
