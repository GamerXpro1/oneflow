# Security

## Authentication

- Passwords are hashed with **scrypt** (`N=16384, r=8, p=1`, 16-byte random salt, 64-byte key) and compared with `timingSafeEqual`. Minimum length 8 characters.
- The session token is 32 random bytes (64 hex characters) stored in the `sessions` table with a 30-day expiry and sent in the cookie `bf_session`.
- Cookie flags: `HttpOnly`, `SameSite=Lax`, `Path=/`; `Secure` is added when `NODE_ENV=production` or `COOKIE_SECURE=1`.
- Password reset tokens: 32 random bytes, valid 30 minutes, single use; all other sessions of the user are deleted after a reset.
- Login and register errors do not reveal whether an email exists. "Forgot password" always answers the same way.

## Session and request protections

- **CSRF guard**: every state-changing API request (`POST`, `PATCH`, `DELETE`) must include the header `x-requested-with: 1flow`. It cannot be added by a cross-site HTML form. The browser client sends it automatically. Only the Paystack webhook is exempt (it is verified with an HMAC signature instead).
- **JSON only**: bodies are parsed as JSON; malformed JSON is rejected. Body size is limited to 6 MB (1 MB for webhooks).
- **Rate limits** (in memory): login 30 / 10 min per IP, register 20 / 10 min per IP, forgot and reset 15 / 10 min per IP, password change 10 / 10 min per user, AI chat 40 / 10 min per user, billing checkout 20 / 10 min per user. Exceeding returns `429` with `Retry-After`.
- Sessions expire after 30 days; expired sessions are deleted on use and by an hourly cleanup task.

## Tenant isolation

- Every business endpoint is wrapped in `bizRoute(permission, handler)`:
  - verifies the session (`requireUser`),
  - reads `x-business-id`,
  - checks the user has a membership in that business,
  - attaches `ctx.businessId`, `ctx.role`, `ctx.plan`, `ctx.can()`.
- All queries filter by `business_id`. Ids in URLs are checked together with `business_id` (a row of another business returns 404/403, never data).
- Stores, products, customers, suppliers, categories, variants referenced in a mutation are verified to belong to the active business.
- Tests cover cross-business access attempts (`tenant isolation` test).

## Authorization

- Role permissions are defined in `server/core/catalog.js` (`ROLE_PERMISSIONS`). Each route declares the permission it needs, e.g. `bizRoute('products.manage', ...)`.
- The UI hides actions the role cannot perform, but the server is the authority.
- Roles without `profit.view` (cashier, employee) receive the dashboard with `financial: false` and no monetary aggregates; cash-flow, finance and reports routes are refused.
- Plan features and limits are checked on the server with `assertPlanLimit` / `assertFeature` (e.g. CSV export requires `export.csv`, store transfers require `transfers`).
- Admin routes call `requireAdmin(ctx)`, which checks `users.is_admin = 1`. Admin accounts are granted by listing the email in `ADMIN_EMAILS` before registration.

## Platform admin

- `ADMIN_EMAILS` (comma-separated, case-insensitive) marks those users as platform administrators at registration. Keep this list short and controlled.
- The admin console can see all businesses, users, invoices and confirm pending invoices.

## Input handling and output

- A small validation layer (`text`, `int`, `num`, `oneOf`, `isEmail`, `slug`) validates and normalizes every field; errors return 400 with a field code.
- The frontend escapes all dynamic content through the `html` template or `esc()`. `raw()` is only used for markup built by the app with escaped values.
- Uploads: only `data:image/(png|jpeg|webp);base64` is accepted, max 1.5 MB, and the file signature (magic bytes) is checked. Files are stored under a generated name in `data/uploads` and served with an extension-based content type; path traversal is blocked (`^[A-Za-z0-9._-]+$`, no `..`).
- No SQL string concatenation with user values; all values are bound parameters. Sort/filter fields are whitelisted.

## Security headers

Set on every response (static `index.html` also gets the CSP):

- `Content-Security-Policy`: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'` (HTML documents).
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(self), geolocation=(), microphone=()`

Static files cannot be used for XSS because scripts are served from `self` and no inline scripts are used (`script-src 'self'`).

## Payments webhook

- `POST /api/webhooks/paystack` is exempt from CSRF/JSON requirements, but requires a valid `x-paystack-signature` (HMAC-SHA512 of the raw body with `PAYSTACK_SECRET_KEY`). Invalid or missing signature → 401. Events are processed only when the invoice reference matches.

## Data and operations

- The SQLite file and uploads live in `data/` (gitignored). Restrict filesystem access on the server.
- Backups: `npm run backup` uses `VACUUM INTO` and copies uploads. The backup contains password hashes and customer data — treat it as confidential.
- `.env` is gitignored; never commit keys. `.env.example` lists variable names only.
- Run behind HTTPS in production so the Secure cookie is effective.

## Known limitations

- Rate limit buckets are per process and in memory.
- No 2FA, no audit of admin actions beyond the activity log.
- No email sending, so reset links are logged (or returned in development).
- Session tokens are stored in the database as random opaque values (not hashed); protect the database file.
- Uploaded images are public once the URL is known (unguessable file names, no authentication on `/uploads/*`).
