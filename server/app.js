// HTTP application: API router + static files + SPA fallback.
import fs from 'node:fs';
import path from 'node:path';
import { Router, readBody, sendJson, applySecurityHeaders } from './core/http.js';
import { HttpError } from './core/util.js';
import { ROOT_DIR, UPLOAD_DIR } from './core/db.js';
import { parseCookies, registerAuthRoutes } from './core/auth.js';
import { registerBusinessRoutes } from './routes/businesses.js';
import { registerProductRoutes } from './routes/products.js';
import { registerOrderRoutes } from './routes/orders.js';
import { registerContactRoutes } from './routes/contacts.js';
import { registerPurchaseRoutes } from './routes/purchases.js';
import { registerFinanceRoutes } from './routes/finance.js';
import { registerReportRoutes } from './routes/reports.js';
import { registerStoreRoutes } from './routes/stores.js';
import { registerTeamRoutes } from './routes/team.js';
import { registerAssistantRoutes } from './routes/assistant.js';
import { registerBillingRoutes } from './routes/billing.js';
import { registerAdminRoutes } from './routes/admin.js';
import { registerDashboardRoutes } from './routes/dashboard.js';
import { registerInventoryRoutes } from './routes/inventory.js';

const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.csv': 'text/csv; charset=utf-8'
};

export function buildRouter() {
  const router = new Router();
  router.get('/api/health', async (ctx) => {
    ctx.json({ ok: true, app: '1Flow', version: '1.0.0', time: new Date().toISOString() });
  });
  registerAuthRoutes(router);
  registerBusinessRoutes(router);
  registerDashboardRoutes(router);
  registerProductRoutes(router);
  registerInventoryRoutes(router);
  registerOrderRoutes(router);
  registerContactRoutes(router);
  registerPurchaseRoutes(router);
  registerFinanceRoutes(router);
  registerReportRoutes(router);
  registerStoreRoutes(router);
  registerTeamRoutes(router);
  registerAssistantRoutes(router);
  registerBillingRoutes(router);
  registerAdminRoutes(router);
  return router;
}

function serveFile(req, res, filePath, ext, cacheControl) {
  let stat;
  try { stat = fs.statSync(filePath); } catch { return false; }
  if (!stat.isFile()) return false;
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': cacheControl || 'public, max-age=300'
  };
  if (ext === '.html') {
    headers['Content-Security-Policy'] =
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
  }
  res.writeHead(200, headers);
  if (req.method === 'HEAD') { res.end(); return true; }
  fs.createReadStream(filePath).pipe(res);
  return true;
}

function serveStatic(req, res, pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { return false; }
  if (decoded.includes('\0')) return false;
  const rel = decoded === '/' ? '/index.html' : decoded;
  let filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!filePath.startsWith(PUBLIC_DIR)) return false;
  let stat = null;
  try { stat = fs.statSync(filePath); } catch { /* not found */ }
  if (!stat || !stat.isFile()) {
    if (path.extname(decoded)) return false;
    filePath = path.join(PUBLIC_DIR, 'index.html');
    try { stat = fs.statSync(filePath); } catch { return false; }
  }
  const ext = path.extname(filePath).toLowerCase();
  // HTML, JS, CSS and JSON are revalidated on every load so an update is never mixed with cached code.
  const fresh = ['.html', '.js', '.mjs', '.css', '.json'].includes(ext);
  return serveFile(req, res, filePath, ext, fresh ? 'no-cache' : 'public, max-age=3600');
}

function serveUpload(req, res, pathname) {
  const name = pathname.slice('/uploads/'.length);
  if (!/^[A-Za-z0-9._-]+$/.test(name) || name.includes('..')) return false;
  const filePath = path.join(UPLOAD_DIR, name);
  if (!filePath.startsWith(UPLOAD_DIR)) return false;
  const ext = path.extname(name).toLowerCase();
  return serveFile(req, res, filePath, ext, 'public, max-age=86400');
}

export function createServer(router) {
  return async function handler(req, res) {
    applySecurityHeaders(res);
    let url;
    try { url = new URL(req.url, 'http://localhost'); } catch {
      sendJson(res, 400, { error: 'BAD_REQUEST', message: 'Invalid URL' });
      return;
    }
    const pathname = url.pathname;

    try {
      // Static assets and uploads
      if ((req.method === 'GET' || req.method === 'HEAD') && !pathname.startsWith('/api/')) {
        if (pathname.startsWith('/uploads/')) {
          if (serveUpload(req, res, pathname)) return;
          sendJson(res, 404, { error: 'NOT_FOUND', message: 'File not found' });
          return;
        }
        if (serveStatic(req, res, pathname)) return;
        sendJson(res, 404, { error: 'NOT_FOUND', message: 'Not found' });
        return;
      }

      const match = router.match(req.method, pathname);
      if (!match) {
        sendJson(res, 404, { error: 'NOT_FOUND', message: 'Endpoint not found' });
        return;
      }

      const isWebhook = pathname.startsWith('/api/webhooks/');
      const hasBody = !['GET', 'HEAD'].includes(req.method);
      if (hasBody && !isWebhook && req.headers['x-requested-with'] !== '1flow') {
        throw new HttpError(403, 'CSRF', 'Request blocked: missing application header');
      }

      let rawBody = '';
      let body = {};
      if (hasBody) {
        rawBody = await readBody(req, isWebhook ? 1_000_000 : 6_000_000);
        if (!isWebhook && rawBody.trim() !== '') {
          try { body = JSON.parse(rawBody); } catch { throw new HttpError(400, 'INVALID_JSON', 'Invalid JSON body'); }
          if (body === null || typeof body !== 'object' || Array.isArray(body)) body = {};
        }
      }

      const ctx = {
        req, res, url, params: match.params, query: Object.fromEntries(url.searchParams), body, rawBody,
        ip: String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim(),
        cookies: parseCookies(req),
        json(data, status = 200) { sendJson(res, status, data); },
        csv(filename, content) {
          if (res.headersSent) return;
          const buf = Buffer.from(content, 'utf8');
          res.writeHead(200, {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Length': buf.length,
            'Content-Disposition': `attachment; filename="${filename.replace(/[^a-zA-Z0-9._-]/g, '_')}"`,
            'Cache-Control': 'no-store'
          });
          res.end(buf);
        }
      };

      await match.route.handler(ctx);
      if (!res.writableEnded && !res.headersSent) {
        sendJson(res, 200, { ok: true });
      }
    } catch (err) {
      if (res.headersSent) { try { res.end(); } catch { /* ignore */ } return; }
      if (err instanceof HttpError) {
        if (err.status === 429 && err.details?.retryAfter) res.setHeader('Retry-After', String(err.details.retryAfter));
        sendJson(res, err.status, { error: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) });
      } else {
        console.error(`[error] ${req.method} ${pathname}:`, err);
        sendJson(res, 500, { error: 'INTERNAL', message: 'Something went wrong. Please try again.' });
      }
    }
  };
}
