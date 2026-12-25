# Environment variables

Copy `.env.example` to `.env` in the project root and edit it. The server loads `.env` at startup (`server/load-env.js`); variables already set in the shell or process environment take priority. All variables are optional.

## Server

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port. Values ≤ 0 or empty fall back to 3000. |
| `HOST` | `127.0.0.1` | Bind address. Use `0.0.0.0` inside Docker/Render. |
| `NODE_ENV` | `development` | `production` adds the `Secure` flag to the session cookie and hides reset tokens from API responses. |
| `APP_URL` | from request `Host` | Public URL used for payment callbacks (e.g. `https://1flow.example`). |
| `COOKIE_SECURE` | `0` | Set to `1` to force the `Secure` cookie flag when `NODE_ENV` is not `production`. |

## Data

| Variable | Default | Description |
| --- | --- | --- |
| `DATA_DIR` | `./data` | Folder for the database, uploads and default backups. |
| `DB_PATH` | `$DATA_DIR/oneflow.db` | Full path of the SQLite file. Overrides `DATA_DIR` for the database. |
| `BACKUP_DIR` | `$DATA_DIR/backups` | Output folder for `scripts/backup.mjs`. |
| `BACKUP_KEEP` | `14` | Number of database backups kept by the backup script. |

## Administration

| Variable | Default | Description |
| --- | --- | --- |
| `ADMIN_EMAILS` | empty | Comma-separated emails. A user who registers with one of these emails gets `is_admin = 1` and can open the admin console. Changing the list later does not change existing users. |

## AI assistant

| Variable | Default | Description |
| --- | --- | --- |
| `AI_PROVIDER` | `none` | `none`, `openai`, `anthropic` or `openai-compatible`. Any other value is treated as `none`. |
| `AI_API_KEY` | empty | Key for the chosen provider. Without it the local analytics engine is used. |
| `AI_MODEL` | `gpt-4o-mini` (OpenAI / compatible), `claude-3-5-haiku-latest` (Anthropic) | Model name sent to the provider. |
| `AI_BASE_URL` | provider default | Base URL for `openai-compatible` endpoints (e.g. `http://localhost:11434/v1`). |
| `AI_TIMEOUT_MS` | `25000` | Timeout for a provider request. On timeout or error the assistant falls back to the local engine. |

## Payments

| Variable | Default | Description |
| --- | --- | --- |
| `PAYSTACK_SECRET_KEY` | empty | Enables Paystack checkout (`/api/biz/billing/checkout` returns an authorization URL) and verifies the webhook `/api/webhooks/paystack`. Empty = manual invoice confirmation by an admin. |
| `PAYMENT_INSTRUCTIONS` | built-in text | Text shown to owners on a pending invoice (bank / Mobile Money details, reference instructions). |

## Password reset

| Variable | Default | Description |
| --- | --- | --- |
| `EXPOSE_RESET_TOKEN` | `0` | In development the reset token is returned by `/api/auth/forgot`. In production (`NODE_ENV=production`) it is only logged on the server unless this is set to `1`. |

## Notes

- Never commit `.env` (it is in `.gitignore`). `.env.example` lists names only.
- Values with spaces or `#` should be quoted in `.env`.
- Changing plan prices or limits is done in `server/core/catalog.js`, not through environment variables.
