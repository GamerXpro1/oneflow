# Database

SQLite, accessed with Node's built-in `node:sqlite` (`DatabaseSync`). The file is created automatically at `data/oneflow.db` (override with `DB_PATH` or `DATA_DIR`). Schema is defined in `server/core/db.js` with `CREATE TABLE IF NOT EXISTS`; `PRAGMA user_version` is set to `1`.

Pragmas on open: `journal_mode = WAL`, `foreign_keys = ON`, `busy_timeout = 5000`.

## Conventions

- **Money** columns end up as integers in minor units (`price`, `total`, `amount`, `cogs`, `unit_cost`…). Convert with `toMinor` / `toMajor` using the currency decimals in `CURRENCIES`.
- **Timestamps** are ISO 8601 UTC strings (`created_at`, `updated_at`).
- **Business dates** (`expense_date`, `order_date`) are `YYYY-MM-DD` in the business timezone.
- Every business-owned table has `business_id` and its indexes start with `business_id`.
- Booleans are `INTEGER` 0/1.
- `variant_id = 0` means "no variant" in inventory, stock movements, order items, purchase items and transfer items.

## Tables

### Accounts and access

| Table | Purpose | Key columns |
| --- | --- | --- |
| `users` | Accounts | `email` UNIQUE, `password_hash` (scrypt), `name`, `locale`, `is_admin` |
| `sessions` | Logged-in sessions | `token` PK (random 64 hex, stored as-is, sent only in HttpOnly cookie), `user_id`, `expires_at` (30 days), `user_agent` |
| `password_resets` | Reset tokens | `token` PK, `user_id`, `expires_at` (30 min), `used` |
| `memberships` | User ↔ business with role | UNIQUE `(business_id, user_id)`, `role` |

### Business

| Table | Purpose | Key columns |
| --- | --- | --- |
| `businesses` | Tenant root | `name`, `country`, `currency`, `timezone`, `locale`, `tax_rate`, `tax_included`, `phone`, `address`, `receipt_footer`, `logo_url`, `ai_enabled` |
| `stores` | Shops/branches | `business_id`, `name`, `address`, `phone`, `is_default` |
| `subscriptions` | One per business | `plan`, `status` (`trialing`, `active`, `past_due`, `cancelled`), `billing_cycle`, `trial_ends_at`, `current_period_end`, `provider`, `provider_ref`, `cancelled_at` |
| `invoices` | Plan invoices | `number` UNIQUE (`INV-…`), `plan`, `billing_cycle`, `amount` (USD cents), `currency`, `status` (`pending`, `paid`, `cancelled`), `provider`, `provider_ref`, `paid_at` |
| `counters` | Per-business document counters | `(business_id, name)` → `value` |
| `activity_log` | Human-readable activity | `type`, `summary`, `meta` (JSON) |

### Catalog and stock

| Table | Purpose | Key columns |
| --- | --- | --- |
| `categories` | Product categories | UNIQUE `(business_id, name)` |
| `suppliers` | Suppliers | `name`, `contact_name`, `phone`, `email`, `address`, `notes` |
| `products` | Catalog | `category_id`, `supplier_id`, `name`, `sku`, `barcode`, `description`, `image_url`, `cost_price`, `price`, `stock_alert`, `is_active` |
| `variants` | Product variants | `product_id`, `name`, `sku`, `barcode`, `price`, `cost_price` |
| `inventory` | Stock per store | PK `(product_id, variant_id, store_id)`, `stock`, `business_id` |
| `stock_movements` | Stock history | `store_id`, `product_id`, `variant_id`, `type`, `quantity` (+ or −), `unit_cost`, `reference_type`, `reference_id`, `note`, `user_id` |

Stock is never stored on `products`: available quantity = `inventory.stock` for the chosen store. All changes go through `server/services/inventory.js`, which updates `inventory` and inserts a `stock_movements` row in the same transaction.

Movement types include sale, sale return, adjustment, purchase receipt, transfer in, transfer out, initial stock (stored as strings, translated in the UI).

### Sales

| Table | Purpose | Key columns |
| --- | --- | --- |
| `customers` | Customers | `name`, `phone`, `email`, `address`, `notes` |
| `orders` | Sales and manual orders | `store_id`, `number` UNIQUE per business (`S-…`), `channel`, `customer_id`, `status` (`pending`, `completed`, `cancelled`), `subtotal`, `discount`, `tax_rate`, `tax`, `total`, `cogs`, `change`, `note`, `created_by`, `completed_at`, `cancelled_at` |
| `order_items` | Lines | `order_id`, `product_id`, `variant_id`, `name`, `sku`, `qty`, `unit_price`, `unit_cost`, `discount`, `total`, `restocked` |
| `payments` | All money movements | `order_id`, `customer_id`, `supplier_id`, `purchase_id`, `store_id`, `direction` (`in`/`out`), `kind`, `amount`, `method`, `reference`, `note`, `user_id` |
| `refunds` | Refunds on orders | `order_id`, `amount`, `cogs` (cost reversed), `reason`, `restock`, `user_id` |

Order payment status is derived: `paid` when payments ≥ total, `partial` when some payment exists, `unpaid` otherwise. Revenue = sum(order total − tax) − refunds.

Customer balance (credit) = sum of their credit sales minus payments.

### Purchases and expenses

| Table | Purpose | Key columns |
| --- | --- | --- |
| `purchases` | Purchase orders | `store_id`, `supplier_id`, `number` UNIQUE per business, `reference`, `status` (`ordered`, `received`, `cancelled`), `total`, `order_date`, `notes`, `received_at`, `cancelled_at` |
| `purchase_items` | Lines | `purchase_id`, `product_id`, `variant_id`, `name`, `qty`, `unit_cost`, `qty_received`, `received` |
| `expenses` | Running costs | `store_id`, `category`, `description`, `amount`, `method`, `expense_date`, `supplier_id`, `user_id` |

Supplier balance = received purchases total − supplier payments.

### Stores and transfers

| Table | Purpose | Key columns |
| --- | --- | --- |
| `transfers` | Stock transfers | `from_store_id`, `to_store_id`, `note`, `created_by` |
| `transfer_items` | Lines | `transfer_id`, `product_id`, `variant_id`, `name`, `qty` |

A transfer deducts stock at the source and adds it at the destination, with one `transfer out` and one `transfer in` movement per line.

### AI

| Table | Purpose | Key columns |
| --- | --- | --- |
| `ai_messages` | Chat history | `user_id`, `role` (`user`/`assistant`), `content`, `source` |

Monthly AI usage is counted from `ai_messages` where `role = 'user'` in the current billing month.

## Derived values (not stored)

- Gross profit = revenue − COGS (COGS from order items at `unit_cost`; refunds reverse their stored `cogs`).
- Net profit = gross profit − expenses in period.
- Receivables = unpaid customer balances; payables = supplier balances.
- Plan effective limits come from `subscriptions` + `businesses` + `PLANS` in code.

## Changing the schema

1. Add or change tables in `SCHEMA` in `server/core/db.js`.
2. For databases already in use, add an `ALTER TABLE` migration guarded by `PRAGMA user_version` and bump the version.
3. Run `node --test` and `npm run seed` on a fresh `data/` folder.
