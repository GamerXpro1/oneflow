# Tests

The test suite uses the built-in Node test runner (`node:test` + `node:assert/strict`). No dependencies.

## Run

```bash
npm test
# or
node --test
```

Do not pass a folder (`node --test test/` is not supported by Node 24). On Windows Git Bash, run `node --test` from the project root.

Expected result: **21 tests, 21 pass, 0 fail** (about 4 seconds).

## How the suite works

`test/api.test.mjs`:

- Creates a temporary data folder and database (`DB_PATH`, `DATA_DIR` in `os.tmpdir()`), sets `NODE_ENV=test`, `AI_PROVIDER=none`, `PAYSTACK_SECRET_KEY=''`, `ADMIN_EMAILS='admin@test.local'`.
- Starts the app on an ephemeral port (`127.0.0.1:0`) with `createServer(buildRouter())`.
- Uses a small HTTP client that keeps the session cookie and adds `x-requested-with: 1flow` and `x-business-id`.
- Closes the server and database and removes the temporary folder in the `after` hook.
- Never touches `data/oneflow.db`.

## What is covered

| # | Test | Checks |
| --- | --- | --- |
| 1 | health endpoint and meta catalog | `/api/health`, `/api/meta` shape, currencies, plans |
| 2 | security header is required for mutations | POST without `x-requested-with` → 403 |
| 3 | register owner, create business, trial plan active | registration, onboarding, Professional trial, stores, limits |
| 4 | tenant isolation | a second business cannot read or change the first business's data |
| 5 | products | create, categories, SKU uniqueness, variants, stock adjustments, movements |
| 6 | POS sale | totals, stock deduction, payment and change, insufficient stock refused |
| 7 | tax handling | tax added on top and tax-included extraction |
| 8 | customers and credit sales | balance, customer payments, deletion guard |
| 9 | refunds | full refund restocks and reverses cash, COGS reversal |
| 10 | manual orders | pending → complete, cancel |
| 11 | suppliers and purchases | receive stock, update cost price, pay balance |
| 12 | expenses and finance summary | profit math, cash flow by method |
| 13 | reports, insights and CSV export | report endpoints and CSV download |
| 14 | dashboard | real computed data, financial flag, period filter |
| 15 | AI assistant | local engine without provider, real data, history |
| 16 | team roles and permissions | cashier restriction, manager limits, role changes |
| 17 | billing | manual checkout, admin confirmation, plan limits, cancellation |
| 18 | paid plan unlocks store transfer | transfer feature gate, stock moved out of source store and into destination store, movements recorded |
| 19 | password reset and profile | forgot → reset token → new password, profile update |
| 20 | business settings | settings update and currency lock after sales exist |
| 21 | logout | session cookie cleared and token rejected |

## Manual checks after changes

```bash
npm run seed && npm start
```

Then in the browser (http://127.0.0.1:3000):

1. `/` marketing pages load, language and theme buttons work.
2. Login with `demo@1flow.app` / `Demo1234!`.
3. Dashboard shows figures and charts for the period.
4. POS: add a product, take payment, receipt opens.
5. Products / inventory: create a product, adjust stock, see the movement.
6. Orders: open an order, view receipt, record a payment.
7. Admin console opens for the demo admin.

## Adding a test

Add a `test('...', async () => { ... })` block in `test/api.test.mjs`. Use unique emails and business names (the database is shared by all tests in the file). Assert on status codes and on real computed values, not on snapshots.
