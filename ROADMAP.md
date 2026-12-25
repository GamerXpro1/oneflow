# Roadmap

Version 1.0 ships the complete daily management loop: sell, stock, buy, track customers and suppliers, see profit, report, manage a team and pay for a plan.

## v1.1 — Polish and operations

- Email delivery (password reset, invoice and payment notifications) through an SMTP or API provider.
- Print-friendly receipt layouts per business and thermal printer width setting.
- Browser end-to-end tests for POS checkout, refunds and purchasing.
- Scheduled backups integrated in the app with a status indicator.
- Dark-theme review on every page and more mobile checks.

## v1.2 — Payments and billing

- Paystack live verification checklist in the admin console.
- Additional local payment providers (Mobile Money aggregators) behind the same checkout interface.
- Proration and plan change without losing the current period.
- Invoice PDF download.

## v1.3 — Deeper shop operations

- Product CSV import mapping screen and duplicate handling.
- Partial purchase receiving and backorders.
- Price lists and customer-specific prices.
- Barcode label printing.
- Layaway / deposits on manual orders.

## v1.4 — Insights

- More assistant intents and month-over-month narrative summaries.
- Weekly business digest (once email exists).
- Restock suggestions based on sales velocity.
- Store-level goal tracking.

## v2.0 — Platform

- Public API keys and webhooks for the Business plan (`api` feature flag already exists).
- Multiple devices syncing with conflict-free sales (requires moving from single-file SQLite to a client/server database).
- Native mobile wrapper for the POS.
- Online storefront and WhatsApp catalog link.
- Translations beyond English and French (PT, ES, AR).

## Not planned

- Full double-entry accounting.
- Payroll.
- Marketplace of third-party apps.
