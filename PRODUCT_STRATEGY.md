# Product strategy

## Problem

Small shops and growing merchants — a boutique in Cotonou, a cosmetics seller in Dakar, a fabric shop in Abidjan — usually run on paper notebooks, WhatsApp messages and memory. They cannot answer simple questions without counting: How much did I sell today? What is my real profit after rent and transport? Which product makes money? Who still owes me? Which stock is about to run out?

Generic tools are either too heavy (full ERP), too foreign (US pricing, card-only payments, English only) or too narrow (a cash register that knows nothing about stock, suppliers or profit).

## Product

1Flow is the operating system of a small retail business:

- **One tool for the counter, the storeroom and the books.** A sale in the POS updates stock, revenue, profit, customer credit and the dashboard at once.
- **Built for the field.** Light enough for a modest laptop or a mid-range phone, works with hand-typed SKUs and barcodes, prints or shares receipts on WhatsApp, and reads prices in local formatting.
- **French first, English available.** The interface opens in French by default; English is one tap away. XOF/XAF with 0 decimals, TND/LYD with 3, EUR/USD with 2; taxes included or added; any timezone.
- **Honest numbers.** Every figure is computed from recorded data. Nothing is estimated except labels that say "est.".

## Target customers

| Segment | Need | Plan |
| --- | --- | --- |
| Single shop owner | Stop losing sales and stock, see daily profit | Free / Starter |
| Growing shop with 1–2 employees | Separate cashier access, reports, exports | Starter / Professional |
| Multi-store merchant | Stock per store, transfers, branding on receipts | Professional / Business |
| Small chain | Many products, many staff, many stores | Business |

## Positioning

> 1Flow — Your Business. Under Control.

Simple enough for a shop owner who has never used software. Complete enough that the accountant and the cashier can both use it.

## Business model

Subscriptions in USD for simplicity of international billing, with local payment by Mobile Money or bank transfer handled manually by an administrator today. Prices are deliberately low for African SMBs and yearly billing gives two months free.

| Plan | Monthly | Yearly | Limits (products / stores / members / AI messages per month) | Features |
| --- | --- | --- | --- | --- |
| Free | $0 | $0 | 100 / 1 / 2 / 10 | Core management |
| Starter | $9 | $90 | 1,000 / 1 / 5 / 100 | Advanced reports, CSV export |
| Professional | $29 | $290 | 10,000 / 5 / 15 / 500 | + stock transfers, logo branding |
| Business | $79 | $790 | 100,000 / 25 / 100 / 3,000 | + API access flag |

Every new business starts a **14-day Professional trial**, no card required. When the trial ends without a paid plan, the business falls back to Free limits; data stays.

## Growth levers

1. **Trial to paid** — the owner reaches the product or member limit or needs CSV export during the trial.
2. **Store count** — a second shop requires Professional (transfers).
3. **Team size** — cashier roles are the reason to move from Free to Starter.
4. **AI assistant** — usage quota scales with the plan.

## Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Merchant has no smartphone or computer | App in a browser, responsive layout, no install |
| Network is slow | Tiny assets, no CDN, no build |
| Merchant distrusts "cloud" | CSV export, backup script, clear data ownership |
| Online payments unavailable | Manual transfer / Mobile Money confirmation by admin |
| AI costs | Local analytics engine by default; provider optional |

## What is deliberately out of scope in v1

- Online storefront / e-commerce checkout.
- Full accounting (ledger, VAT returns).
- Payroll.
- Native mobile apps.
- Email marketing.
