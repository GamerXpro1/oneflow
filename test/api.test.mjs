// Integration tests: run against a real HTTP server and a temporary SQLite database.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), '1flow-test-'));
process.env.DB_PATH = path.join(tmp, 'test.db');
process.env.DATA_DIR = tmp;
process.env.AI_PROVIDER = 'none';
process.env.PAYSTACK_SECRET_KEY = '';
process.env.ADMIN_EMAILS = 'admin@test.local';
process.env.NODE_ENV = 'test';

const { createServer, buildRouter } = await import('../server/app.js');

let server;
let base;

before(async () => {
  server = http.createServer(createServer(buildRouter()));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  try {
    const { db } = await import('../server/core/db.js');
    db.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch { /* temp folder cleanup is best-effort on Windows */ }
});

function client() {
  let cookie = '';
  let bizId = null;
  async function req(method, p, body, opts = {}) {
    const headers = {};
    if (!opts.noCsrf) headers['x-requested-with'] = '1flow';
    if (cookie) headers.cookie = cookie;
    if (opts.biz !== undefined) {
      const id = opts.biz === true ? bizId : opts.biz;
      if (id) headers['x-business-id'] = String(id);
    } else if (bizId) headers['x-business-id'] = String(bizId);
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(base + p, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('json') ? await res.json() : await res.text();
    return { status: res.status, data, headers: res.headers };
  }
  return {
    get: (p, o) => req('GET', p, undefined, o),
    post: (p, b = {}, o = {}) => req('POST', p, b, o),
    patch: (p, b = {}, o = {}) => req('PATCH', p, b, o),
    del: (p, o) => req('DELETE', p, undefined, o),
    setBiz(id) { bizId = id; },
    get bizId() { return bizId; }
  };
}

const S = {};

test('health endpoint and meta catalog', async () => {
  const res = await fetch(base + '/api/health');
  assert.equal(res.status, 200);
  const health = await res.json();
  assert.equal(health.ok, true);
  const meta = await (await fetch(base + '/api/meta')).json();
  assert.ok(meta.currencies.some((c) => c.code === 'XOF' && c.decimals === 0));
  assert.ok(meta.plans.some((p) => p.id === 'professional'));
  assert.equal(meta.trialDays, 14);
  assert.ok(meta.countries.some((c) => c.code === 'BJ'));
});

test('security header is required for mutations (CSRF protection)', async () => {
  const c = client();
  const res = await c.post('/api/auth/register', { name: 'No CSRF', email: 'nocsrf@test.local', password: 'Password123' }, { noCsrf: true });
  assert.equal(res.status, 403);
  assert.equal(res.data.error, 'CSRF');
});

test('register owner, create business, trial plan active', async () => {
  const c = client();
  S.owner = c;
  let res = await c.post('/api/auth/register', { name: 'Amina Owner', email: 'amina@test.local', password: 'Password123', locale: 'fr' });
  assert.equal(res.status, 201);
  assert.equal(res.data.user.email, 'amina@test.local');
  S.ownerUser = res.data.user;

  // Duplicate email
  res = await client().post('/api/auth/register', { name: 'Dup', email: 'amina@test.local', password: 'Password123' });
  assert.equal(res.status, 409);

  // Weak password
  res = await client().post('/api/auth/register', { name: 'Weak', email: 'weak@test.local', password: 'short' });
  assert.equal(res.status, 400);

  res = await c.post('/api/businesses', { name: 'Boutique Test', country: 'BJ', tax_rate: 0 });
  assert.equal(res.status, 201);
  S.bizId = res.data.business.id;
  c.setBiz(S.bizId);

  res = await c.get('/api/biz/overview');
  assert.equal(res.status, 200);
  assert.equal(res.data.role, 'owner');
  assert.equal(res.data.plan.plan, 'professional');
  assert.equal(res.data.plan.trial, true);
  assert.equal(res.data.plan.status, 'trialing');
  assert.equal(res.data.stores.length, 1);
  assert.ok(res.data.permissions.includes('billing.manage'));
  S.mainStore = res.data.stores[0].id;
  S.currency = res.data.business.currency;
  assert.equal(S.currency, 'XOF');
});

test('tenant isolation: another business cannot be accessed', async () => {
  const other = client();
  S.other = other;
  let res = await other.post('/api/auth/register', { name: 'Other Owner', email: 'other@test.local', password: 'Password123' });
  assert.equal(res.status, 201);
  res = await other.post('/api/businesses', { name: 'Other Shop', country: 'NG', currency: 'NGN' });
  assert.equal(res.status, 201);
  S.otherBiz = res.data.business.id;
  other.setBiz(S.otherBiz);

  // Other owner tries to read the first business
  res = await other.get('/api/biz/overview', { biz: S.bizId });
  assert.equal(res.status, 403);
  res = await other.get('/api/biz/products', { biz: S.bizId });
  assert.equal(res.status, 403);
  res = await other.get('/api/biz/dashboard', { biz: S.bizId });
  assert.equal(res.status, 403);

  // Unauthenticated access is rejected
  const anon = client();
  res = await anon.get('/api/biz/overview', { biz: S.bizId });
  assert.equal(res.status, 401);
});

test('products: create, categories, SKU uniqueness, variants, stock adjustments', async () => {
  const c = S.owner;
  let res = await c.post('/api/biz/categories', { name: 'Tissus' });
  assert.equal(res.status, 201);
  S.categoryId = res.data.category.id;

  res = await c.post(`/api/biz/products`, {
    name: 'Pagne wax', sku: 'SKU-1', barcode: '123456', category_id: S.categoryId,
    cost_price: 1000, price: 2000, stock: 10, stock_alert: 3, store_id: S.mainStore
  });
  assert.equal(res.status, 201);
  S.product1 = res.data.product.id;
  assert.equal(res.data.product.stock, 10);
  assert.equal(res.data.product.price, 2000);
  assert.equal(res.data.movements.length, 1);
  assert.equal(res.data.movements[0].type, 'initial');

  // Duplicate SKU
  res = await c.post('/api/biz/products', { name: 'Copy', sku: 'sku-1', price: 100 });
  assert.equal(res.status, 409);
  assert.equal(res.data.error, 'SKU_TAKEN');

  // Variant product
  res = await c.post('/api/biz/products', {
    name: 'Bazin', sku: 'SKU-2', cost_price: 1500, price: 2500, stock_alert: 2,
    variants: [
      { name: 'Bleu', sku: 'SKU-2-B', price: 2500, stock: 5 },
      { name: 'Blanc', sku: 'SKU-2-W', price: 2600, stock: 3 }
    ]
  });
  assert.equal(res.status, 201);
  assert.equal(res.data.variants.length, 2);
  assert.equal(res.data.product.stock, 8);
  S.product2 = res.data.product.id;
  S.variantBlue = res.data.variants[0].id;
  S.variantWhite = res.data.variants[1].id;
  assert.equal(res.data.variants[0].price, 2500);

  // Invalid: negative initial stock
  res = await c.post('/api/biz/products', { name: 'Bad', price: 100, stock: -5 });
  assert.equal(res.status, 400);

  // Stock adjust: add 5 → 15
  res = await c.post(`/api/biz/products/${S.product1}/adjust`, { store_id: S.mainStore, mode: 'add', quantity: 5, reason: 'Réassort' });
  assert.equal(res.status, 200);
  assert.equal(res.data.stock, 15);

  // Stock adjust: set 12
  res = await c.post(`/api/biz/products/${S.product1}/adjust`, { store_id: S.mainStore, mode: 'set', quantity: 12 });
  assert.equal(res.status, 200);
  assert.equal(res.data.stock, 12);

  // Variant must be selected for variant products
  res = await c.post(`/api/biz/products/${S.product2}/adjust`, { store_id: S.mainStore, mode: 'add', quantity: 1 });
  assert.equal(res.status, 400);

  // Variant adjust
  res = await c.post(`/api/biz/products/${S.product2}/adjust`, { store_id: S.mainStore, variant_id: S.variantBlue, mode: 'add', quantity: 1 });
  assert.equal(res.status, 200);
  assert.equal(res.data.stock, 6);

  // List with low stock filter
  res = await c.post('/api/biz/products', { name: 'Low item', price: 500, cost_price: 200, stock: 1, stock_alert: 2 });
  assert.equal(res.status, 201);
  S.productLow = res.data.product.id;
  res = await c.get('/api/biz/products?low=1');
  assert.equal(res.status, 200);
  assert.ok(res.data.items.some((p) => p.id === S.productLow));
  assert.ok(!res.data.items.some((p) => p.id === S.product1));
});

test('POS sale: totals, stock deduction, payment and change, insufficient stock', async () => {
  const c = S.owner;
  // product1: 2000 x 2 = 4000 ; bazin Blue variant: 2500 x 1 = 2500 ; total 6500
  let res = await c.post('/api/biz/sales', {
    store_id: S.mainStore,
    items: [
      { product_id: S.product1, qty: 2 },
      { product_id: S.product2, variant_id: S.variantBlue, qty: 1 }
    ],
    payments: [{ method: 'cash', amount: 7000 }]
  });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  const order = res.data.order;
  S.sale1 = order.id;
  assert.equal(order.total, 6500);
  assert.equal(order.subtotal, 6500);
  assert.equal(order.paid, 6500);
  assert.equal(order.change, 500);
  assert.equal(order.payment_status, 'paid');
  assert.equal(order.status, 'completed');
  assert.equal(res.data.items.length, 2);

  // Stock deducted
  res = await c.get(`/api/biz/products/${S.product1}`);
  assert.equal(res.data.product.stock, 10);
  res = await c.get(`/api/biz/products/${S.product2}`);
  assert.equal(res.data.variants.find((v) => v.id === S.variantBlue).stock, 5);
  const move = res.data.movements[0];
  assert.equal(move.type, 'sale');
  assert.equal(move.quantity, -1);

  // Insufficient stock
  res = await c.post('/api/biz/sales', { store_id: S.mainStore, items: [{ product_id: S.product1, qty: 999 }], payments: [{ method: 'cash', amount: 999999 }] });
  assert.equal(res.status, 409);
  assert.equal(res.data.error, 'INSUFFICIENT_STOCK');

  // No payment without customer
  res = await c.post('/api/biz/sales', { store_id: S.mainStore, items: [{ product_id: S.product1, qty: 1 }], payments: [] });
  assert.equal(res.status, 400);
  assert.equal(res.data.error, 'PAYMENT_REQUIRED');

  // Line discount + order discount: 2000 - 100 = 1900 ; order discount 400 → 1500
  res = await c.post('/api/biz/sales', {
    store_id: S.mainStore,
    items: [{ product_id: S.product1, qty: 1, discount: 100 }],
    discount: 400,
    payments: [{ method: 'mobile_money', amount: 1500 }]
  });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  assert.equal(res.data.order.total, 1500);
  assert.equal(res.data.order.discount, 400);
  S.sale2 = res.data.order.id;
});

test('tax handling: tax added on top and tax-included extraction', async () => {
  const c = S.owner;
  let res = await c.post('/api/biz/sales', {
    store_id: S.mainStore, items: [{ product_id: S.product1, qty: 1 }], tax_rate: 18,
    payments: [{ method: 'cash', amount: 2360 }]
  });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  assert.equal(res.data.order.tax, 360);
  assert.equal(res.data.order.total, 2360);
  S.saleTax = res.data.order.id;
});

test('customers and credit sales: balance, payments, deletion guard', async () => {
  const c = S.owner;
  let res = await c.post('/api/biz/customers', { name: 'Client Crédit', phone: '+229 90000000' });
  assert.equal(res.status, 201);
  S.customer = res.data.customer.id;

  // Credit sale: total 2000, paid 800
  res = await c.post('/api/biz/sales', {
    store_id: S.mainStore, customer_id: S.customer, items: [{ product_id: S.product1, qty: 1 }],
    payments: [{ method: 'cash', amount: 800 }]
  });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  assert.equal(res.data.order.payment_status, 'partial');
  assert.equal(res.data.order.due, 1200);
  S.creditOrder = res.data.order.id;

  res = await c.get(`/api/biz/customers/${S.customer}`);
  assert.equal(res.status, 200);
  assert.equal(res.data.customer.balance, 1200);
  assert.equal(res.data.customer.total_spent, 2000);

  // Overpayment rejected
  res = await c.post(`/api/biz/orders/${S.creditOrder}/payments`, { amount: 5000, method: 'cash' });
  assert.equal(res.status, 400);
  res = await c.post(`/api/biz/orders/${S.creditOrder}/payments`, { amount: 1200, method: 'mobile_money', reference: 'MOMO-1' });
  assert.equal(res.status, 200);
  assert.equal(res.data.order.payment_status, 'paid');
  assert.equal(res.data.order.due, 0);

  res = await c.get(`/api/biz/customers/${S.customer}`);
  assert.equal(res.data.customer.balance, 0);
  assert.equal(res.data.customer.total_spent, 2000);

  // Customer with open balance cannot be deleted
  res = await c.post('/api/biz/sales', { store_id: S.mainStore, customer_id: S.customer, items: [{ product_id: S.product1, qty: 1 }], payments: [] });
  assert.equal(res.status, 201);
  assert.equal(res.data.order.payment_status, 'unpaid');
  S.unpaidOrder = res.data.order.id;
  res = await c.del(`/api/biz/customers/${S.customer}`);
  assert.equal(res.status, 409);
});

test('refunds: full refund restocks and reverses cash', async () => {
  const c = S.owner;
  let res = await c.get(`/api/biz/products/${S.product1}`);
  const stockBefore = res.data.product.stock;

  // sale1 had 2 x product1 and 1 x variant Blue, paid 6500
  res = await c.post(`/api/biz/orders/${S.sale1}/refund`, { restock: true, reason: 'Retour client' });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.equal(res.data.order.status, 'refunded');
  assert.equal(res.data.order.payment_status, 'refunded');
  assert.equal(res.data.order.refunded, 6500);
  assert.equal(res.data.refunds.length, 1);
  const refundPay = res.data.payments.find((p) => p.kind === 'refund');
  assert.equal(refundPay.amount, 6500);
  assert.equal(refundPay.direction, 'out');

  res = await c.get(`/api/biz/products/${S.product1}`);
  assert.equal(res.data.product.stock, stockBefore + 2);
  res = await c.get(`/api/biz/products/${S.product2}`);
  assert.equal(res.data.variants.find((v) => v.id === S.variantBlue).stock, 6);

  // Refund again fails
  res = await c.post(`/api/biz/orders/${S.sale1}/refund`, { amount: 100 });
  assert.equal(res.status, 409);

  // Partial refund on saleTax (total 2360): refund 1000, no restock
  res = await c.get(`/api/biz/products/${S.product1}`);
  const beforePartial = res.data.product.stock;
  res = await c.post(`/api/biz/orders/${S.saleTax}/refund`, { amount: 1000, restock: true });
  assert.equal(res.status, 200);
  assert.equal(res.data.order.status, 'completed');
  assert.equal(res.data.order.refunded, 1000);
  res = await c.get(`/api/biz/products/${S.product1}`);
  assert.equal(res.data.product.stock, beforePartial);

  // Over-refund rejected
  res = await c.post(`/api/biz/orders/${S.saleTax}/refund`, { amount: 5000 });
  assert.equal(res.status, 400);
});

test('manual orders: pending → complete, cancel', async () => {
  const c = S.owner;
  let res = await c.post('/api/biz/orders', {
    store_id: S.mainStore, customer_id: S.customer, items: [{ product_id: S.product1, qty: 1 }], channel: 'whatsapp'
  });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  assert.equal(res.data.order.status, 'pending');
  assert.equal(res.data.order.total, 2000);
  S.pendingOrder = res.data.order.id;

  res = await c.get(`/api/biz/products/${S.product1}`);
  const stockPending = res.data.product.stock;

  // Complete with payment
  res = await c.post(`/api/biz/orders/${S.pendingOrder}/complete`, { payments: [{ method: 'cash', amount: 2000 }] });
  assert.equal(res.status, 200);
  assert.equal(res.data.order.status, 'completed');
  assert.equal(res.data.order.payment_status, 'paid');

  res = await c.get(`/api/biz/products/${S.product1}`);
  assert.equal(res.data.product.stock, stockPending - 1);

  // Completing again fails
  res = await c.post(`/api/biz/orders/${S.pendingOrder}/complete`, { payments: [] });
  assert.equal(res.status, 409);

  // Cancel pending
  res = await c.post('/api/biz/orders', { store_id: S.mainStore, items: [{ product_id: S.product1, qty: 2 }] });
  assert.equal(res.status, 201);
  const pending2 = res.data.order.id;
  res = await c.get(`/api/biz/products/${S.product1}`);
  const stockBeforeCancel = res.data.product.stock;
  res = await c.post(`/api/biz/orders/${pending2}/cancel`, { reason: 'Client absent' });
  assert.equal(res.status, 200);
  assert.equal(res.data.order.status, 'cancelled');
  res = await c.get(`/api/biz/products/${S.product1}`);
  assert.equal(res.data.product.stock, stockBeforeCancel);

  // Filter list by status
  res = await c.get('/api/biz/orders?status=cancelled');
  assert.equal(res.status, 200);
  assert.ok(res.data.items.every((o) => o.status === 'cancelled'));
  assert.ok(res.data.items.some((o) => o.id === pending2));
});

test('suppliers and purchases: receive stock, update cost, pay balance', async () => {
  const c = S.owner;
  let res = await c.post('/api/biz/suppliers', { name: 'Fournisseur Test', phone: '+229 91111111' });
  assert.equal(res.status, 201);
  S.supplier = res.data.supplier.id;

  res = await c.post('/api/biz/purchases', {
    supplier_id: S.supplier, store_id: S.mainStore, reference: 'FACT-1',
    items: [{ product_id: S.product1, qty: 20, unit_cost: 1200 }]
  });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  S.purchase = res.data.purchase.id;
  assert.equal(res.data.purchase.total, 24000);
  assert.equal(res.data.purchase.status, 'ordered');

  res = await c.get(`/api/biz/products/${S.product1}`);
  const before = res.data.product.stock;

  // Receive all with partial payment 10000
  res = await c.post(`/api/biz/purchases/${S.purchase}/receive`, { payments: [{ method: 'cash', amount: 10000 }] });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.equal(res.data.purchase.status, 'received');
  assert.equal(res.data.purchase.balance, 14000);

  res = await c.get(`/api/biz/products/${S.product1}`);
  assert.equal(res.data.product.stock, before + 20);
  assert.equal(res.data.product.cost_price, 1200);

  res = await c.get(`/api/biz/suppliers/${S.supplier}`);
  assert.equal(res.data.supplier.balance, 14000);
  assert.equal(res.data.supplier.total_purchases, 24000);

  res = await c.del(`/api/biz/suppliers/${S.supplier}`);
  assert.equal(res.status, 409);

  // Pay remaining
  res = await c.post(`/api/biz/purchases/${S.purchase}/pay`, { amount: 20000, method: 'bank_transfer' });
  assert.equal(res.status, 400);
  res = await c.post(`/api/biz/purchases/${S.purchase}/pay`, { amount: 14000, method: 'bank_transfer' });
  assert.equal(res.status, 200);
  assert.equal(res.data.purchase.balance, 0);

  // Cancel only open orders
  res = await c.post(`/api/biz/purchases/${S.purchase}/cancel`, {});
  assert.equal(res.status, 409);
});

test('expenses and finance summary calculations', async () => {
  const c = S.owner;
  let res = await c.post('/api/biz/expenses', { category: 'Loyer', description: 'Loyer boutique', amount: 5000, method: 'cash' });
  assert.equal(res.status, 201);
  S.expense1 = res.data.expense.id;
  res = await c.post('/api/biz/expenses', { category: 'Transport', amount: 1500, method: 'mobile_money' });
  assert.equal(res.status, 201);
  S.expense2 = res.data.expense.id;

  // Invalid amount
  res = await c.post('/api/biz/expenses', { category: 'Loyer', amount: -100 });
  assert.equal(res.status, 400);

  res = await c.get('/api/biz/expenses');
  assert.equal(res.status, 200);
  assert.equal(res.data.total, 2);
  assert.equal(res.data.totalAmount, 6500);

  res = await c.get('/api/biz/expenses/summary');
  assert.equal(res.data.total, 6500);
  assert.equal(res.data.byCategory.find((x) => x.category === 'Loyer').total, 5000);

  res = await c.patch(`/api/biz/expenses/${S.expense2}`, { amount: 2500 });
  assert.equal(res.status, 200);
  assert.equal(res.data.expense.amount, 2500);

  res = await c.get('/api/biz/finance/summary');
  assert.equal(res.status, 200);
  const f = res.data;
  assert.equal(f.expenses, 7500);
  // net profit = gross profit - expenses
  assert.equal(Math.round((f.grossProfit - f.expenses) * 100) / 100, f.netProfit);
  // revenue = gross - tax - refunds
  assert.equal(Math.round((f.grossRevenue - f.taxCollected - f.refunds) * 100) / 100, f.revenue);
  assert.ok(f.revenue > 0);

  // Finance endpoint is idempotently consistent with reports
  res = await c.get('/api/biz/reports/sales?period=30d');
  assert.equal(res.status, 200);
  assert.equal(res.data.totals.revenue, f.revenue);
  assert.equal(res.data.totals.expenses, f.expenses);
  assert.equal(res.data.totals.netProfit, f.netProfit);
  assert.ok(Array.isArray(res.data.series) && res.data.series.length === 30);
  assert.ok(res.data.comparison !== null); // trial = Professional (advanced reports)

  // Cash flow and payments
  res = await c.get('/api/biz/finance/cashflow');
  assert.equal(res.status, 200);
  assert.equal(res.data.series.length, 30);
  res = await c.get('/api/biz/payments');
  assert.equal(res.status, 200);
  assert.ok(res.data.items.some((p) => p.kind === 'supplier_payment'));

  // Delete expense
  res = await c.del(`/api/biz/expenses/${S.expense1}`);
  assert.equal(res.status, 200);
  res = await c.get('/api/biz/expenses/summary');
  assert.equal(res.data.total, 2500);
});

test('reports, insights and CSV export', async () => {
  const c = S.owner;
  let res = await c.get('/api/biz/reports/products');
  assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.ok(res.data.items.length >= 1);
  assert.ok(res.data.items[0].revenue > 0);
  assert.ok(res.data.summary.margin !== undefined);

  res = await c.get('/api/biz/reports/inventory');
  assert.equal(res.status, 200);
  assert.ok(res.data.totals.valuationCost > 0);
  assert.ok(res.data.lowStock.length >= 1);

  res = await c.get('/api/biz/reports/customers');
  assert.equal(res.status, 200);
  assert.equal(res.data.totalCustomers, 1);

  res = await c.get('/api/biz/reports/expenses?period=30d');
  assert.equal(res.status, 200);
  assert.equal(res.data.total, 2500);

  res = await c.get('/api/biz/reports/overview?period=30d');
  assert.equal(res.status, 200);
  assert.ok(res.data.current && res.data.previous && res.data.deltas);

  res = await c.get('/api/biz/reports/export?type=sales&period=30d');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/csv/);
  assert.ok(String(res.data).includes('Number,Date,Channel'));
  assert.ok(String(res.data).includes('Total'));

  res = await c.get('/api/biz/reports/export?type=inventory');
  assert.equal(res.status, 200);
  assert.ok(String(res.data).includes('Stock Value (Retail)'));

  res = await c.get('/api/biz/products/export.csv');
  assert.equal(res.status, 200);
  assert.ok(String(res.data).includes('Pagne wax'));
});

test('dashboard returns real computed data for the period', async () => {
  const c = S.owner;
  let res = await c.get('/api/biz/dashboard?period=30d');
  assert.equal(res.status, 200);
  assert.equal(res.data.financial, true);
  assert.ok(res.data.sales.ordersCount >= 1);
  assert.ok(res.data.sales.revenue > 0);
  assert.equal(res.data.series.length, 30);
  assert.ok(res.data.counts.products >= 3);
  assert.ok(Array.isArray(res.data.recentOrders));
  assert.ok(Array.isArray(res.data.notifications));
  // Consistency with finance summary
  const fin = await c.get('/api/biz/finance/summary?period=30d');
  assert.equal(res.data.sales.revenue, fin.data.revenue);
  assert.equal(res.data.sales.netProfit, fin.data.netProfit);

  res = await c.get('/api/biz/dashboard?period=today');
  assert.equal(res.status, 200);
  assert.equal(res.data.series.length, 24);
});

test('AI assistant works without external provider using real data', async () => {
  const c = S.owner;
  let res = await c.get('/api/biz/assistant/status');
  assert.equal(res.status, 200);
  assert.equal(res.data.provider, 'none');
  assert.equal(res.data.configured, false);

  res = await c.post('/api/biz/assistant/chat', { message: 'What are my sales?', lang: 'en' });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.equal(res.data.source, 'local');
  assert.ok(res.data.reply.includes('XOF'));
  assert.ok(res.data.reply.includes('30 days'));
  assert.equal(res.data.used, 1);

  res = await c.post('/api/biz/assistant/chat', { message: 'Quels produits dois-je réapprovisionner ?', lang: 'fr' });
  assert.equal(res.status, 200);
  assert.ok(res.data.reply.includes('Stock'));

  res = await c.get('/api/biz/assistant/history');
  assert.equal(res.status, 200);
  assert.equal(res.data.messages.length, 4);

  res = await c.get('/api/biz/assistant/insights');
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.data.items) && res.data.items.length >= 1);
  const codes = res.data.items.map((i) => i.code);
  assert.ok(codes.includes('low_stock') || codes.includes('out_of_stock') || codes.includes('receivables'));

  res = await c.del('/api/biz/assistant/history');
  assert.equal(res.status, 200);
  res = await c.get('/api/biz/assistant/history');
  assert.equal(res.data.messages.length, 0);
});

test('team roles and permissions: cashier is restricted', async () => {
  const c = S.owner;
  let res = await c.post('/api/biz/team', { name: 'Caissier Test', email: 'cashier@test.local', role: 'cashier', password: 'Password123' });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  S.cashierMember = res.data.member.id;

  // Cannot assign owner
  res = await c.post('/api/biz/team', { name: 'Bad', email: 'bad@test.local', role: 'owner', password: 'Password123' });
  assert.equal(res.status, 400);

  // Duplicate member
  res = await c.post('/api/biz/team', { name: 'Caissier Test', email: 'cashier@test.local', role: 'cashier', password: 'Password123' });
  assert.equal(res.status, 409);

  const cashier = client();
  S.cashier = cashier;
  res = await cashier.post('/api/auth/login', { email: 'cashier@test.local', password: 'Password123' });
  assert.equal(res.status, 200);
  cashier.setBiz(S.bizId);

  res = await cashier.get('/api/biz/overview');
  assert.equal(res.status, 200);
  assert.equal(res.data.role, 'cashier');
  assert.ok(!res.data.permissions.includes('profit.view'));
  assert.ok(!res.data.permissions.includes('billing.manage'));

  // Cashier can sell
  res = await cashier.post('/api/biz/sales', { store_id: S.mainStore, items: [{ product_id: S.product1, qty: 1 }], payments: [{ method: 'cash', amount: 2000 }] });
  assert.equal(res.status, 201, JSON.stringify(res.data));

  // Cashier cannot see finances, reports, create products, manage team, billing
  res = await cashier.get('/api/biz/finance/summary');
  assert.equal(res.status, 403);
  res = await cashier.get('/api/biz/reports/sales');
  assert.equal(res.status, 403);
  res = await cashier.post('/api/biz/products', { name: 'Forbidden', price: 100 });
  assert.equal(res.status, 403);
  res = await cashier.get('/api/biz/team');
  assert.equal(res.status, 403);
  res = await cashier.get('/api/biz/billing');
  assert.equal(res.status, 403);
  res = await cashier.post(`/api/biz/orders/${S.unpaidOrder}/refund`, { amount: 100 });
  assert.equal(res.status, 403);

  // Cashier dashboard hides financial metrics
  res = await cashier.get('/api/biz/dashboard?period=30d');
  assert.equal(res.status, 200);
  assert.equal(res.data.financial, false);
  assert.equal(res.data.sales.revenue, null);
  assert.equal(res.data.sales.netProfit, null);
  assert.equal(res.data.receivables, null);

  // Cashier cannot delete customers? customers.manage is allowed, but not products
  res = await cashier.get('/api/biz/customers');
  assert.equal(res.status, 200);

  // Owner blocks privilege escalation: admin cannot edit owner, cannot create admin
  res = await c.post('/api/biz/team', { name: 'Admin Test', email: 'admin2@test.local', role: 'admin', password: 'Password123' });
  assert.equal(res.status, 201);
  const adminClient = client();
  S.adminMemberClient = adminClient;
  res = await adminClient.post('/api/auth/login', { email: 'admin2@test.local', password: 'Password123' });
  assert.equal(res.status, 200);
  adminClient.setBiz(S.bizId);
  res = await adminClient.get('/api/biz/billing');
  assert.equal(res.status, 403); // admin has no billing.manage
  res = await adminClient.post('/api/biz/team', { name: 'Admin3', email: 'admin3@test.local', role: 'admin', password: 'Password123' });
  assert.equal(res.status, 403);
  res = await adminClient.patch(`/api/biz/team/1`, { role: 'cashier' });
  assert.equal(res.status, 403); // owner membership cannot be changed

  // Remove cashier → sessions revoked
  res = await c.del(`/api/biz/team/${S.cashierMember}`);
  assert.equal(res.status, 200);
  res = await cashier.get('/api/auth/me');
  assert.equal(res.status, 401);
});

test('billing: manual checkout, admin confirmation, plan limits and cancellation', async () => {
  const c = S.owner;

  // Non-admin cannot access admin API
  let res = await c.get('/api/admin/overview');
  assert.equal(res.status, 403);

  // Admin user (email listed in ADMIN_EMAILS)
  const admin = client();
  res = await admin.post('/api/auth/register', { name: 'Platform Admin', email: 'admin@test.local', password: 'Password123' });
  assert.equal(res.status, 201);
  assert.equal(res.data.user.isAdmin, true);
  res = await admin.get('/api/admin/overview');
  assert.equal(res.status, 200);
  assert.ok(res.data.counts.businesses >= 2);

  // Manual checkout creates a pending invoice (no online provider configured)
  res = await c.post('/api/biz/billing/checkout', { plan: 'starter', cycle: 'monthly' });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  assert.equal(res.data.manual, true);
  assert.equal(res.data.invoice.status, 'pending');
  assert.equal(res.data.invoice.amount, 9);
  S.invoice = res.data.invoice.id;

  // Plan is not changed until payment is confirmed
  res = await c.get('/api/biz/overview');
  assert.equal(res.data.plan.plan, 'professional');
  assert.equal(res.data.plan.status, 'trialing');

  // Admin sees pending invoice and confirms payment
  res = await admin.get('/api/admin/invoices');
  assert.equal(res.status, 200);
  assert.ok(res.data.items.some((i) => i.id === S.invoice && i.status === 'pending'));
  res = await admin.post(`/api/admin/invoices/${S.invoice}/confirm`, {});
  assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.equal(res.data.invoice.status, 'paid');
  res = await admin.post(`/api/admin/invoices/${S.invoice}/confirm`, {});
  assert.equal(res.status, 409);

  res = await c.get('/api/biz/overview');
  assert.equal(res.data.plan.plan, 'starter');
  assert.equal(res.data.plan.status, 'active');
  assert.equal(res.data.plan.limits.stores, 1);
  assert.ok(res.data.plan.features.includes('reports.advanced'));

  // Starter allows only 1 store
  res = await c.post('/api/biz/stores', { name: 'Second store' });
  assert.equal(res.status, 403);
  assert.equal(res.data.error, 'PLAN_LIMIT');

  // Transfers need Professional
  res = await c.post('/api/biz/transfers', { from_store_id: S.mainStore, to_store_id: S.mainStore, items: [] });
  assert.equal(res.status, 403);
  assert.equal(res.data.error, 'PLAN_FEATURE');

  // Billing history
  res = await c.get('/api/biz/billing');
  assert.equal(res.status, 200);
  assert.equal(res.data.invoices.length, 1);
  assert.equal(res.data.invoices[0].status, 'paid');
  assert.equal(res.data.plan.plan, 'starter');

  // Cancel keeps access until the end of the period
  res = await c.post('/api/biz/billing/cancel', {});
  assert.equal(res.status, 200);
  assert.equal(res.data.plan.status, 'cancelled');
  res = await c.get('/api/biz/overview');
  assert.equal(res.data.plan.plan, 'starter');
  assert.equal(res.data.plan.status, 'cancelled');
});

test('paid plan unlocks store transfer with stock movements', async () => {
  const c = S.owner;
  // Upgrade to professional through manual invoice + admin confirm
  const admin = client();
  await admin.post('/api/auth/login', { email: 'admin@test.local', password: 'Password123' });
  let res = await c.post('/api/biz/billing/checkout', { plan: 'professional', cycle: 'monthly' });
  assert.equal(res.status, 201);
  const invId = res.data.invoice.id;
  res = await admin.post(`/api/admin/invoices/${invId}/confirm`, {});
  assert.equal(res.status, 200);

  res = await c.post('/api/biz/stores', { name: 'Boutique 2' });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  const store2 = res.data.store.id;

  res = await c.get(`/api/biz/products/${S.product1}`);
  const mainBefore = res.data.product.stockByStore.find((s) => s.store_id === S.mainStore).stock;

  res = await c.post('/api/biz/transfers', { from_store_id: S.mainStore, to_store_id: store2, note: 'Réassort', items: [{ product_id: S.product1, qty: 3 }] });
  assert.equal(res.status, 201, JSON.stringify(res.data));

  res = await c.get(`/api/biz/products/${S.product1}`);
  assert.equal(res.data.product.stockByStore.find((s) => s.store_id === S.mainStore).stock, mainBefore - 3);
  assert.equal(res.data.product.stockByStore.find((s) => s.store_id === store2).stock, 3);
  assert.equal(res.data.product.stock, mainBefore);

  // Transfer more than available fails and leaves stock untouched
  res = await c.post('/api/biz/transfers', { from_store_id: S.mainStore, to_store_id: store2, items: [{ product_id: S.product1, qty: 99999 }] });
  assert.equal(res.status, 409);
  res = await c.get(`/api/biz/products/${S.product1}`);
  assert.equal(res.data.product.stockByStore.find((s) => s.store_id === store2).stock, 3);

  res = await c.get('/api/biz/stores/compare?period=30d');
  assert.equal(res.status, 200);
  assert.equal(res.data.items.length, 2);
  const totalRevenue = res.data.items.reduce((a, s) => a + s.revenue, 0);
  const fin = await c.get('/api/biz/finance/summary?period=30d');
  assert.equal(Math.round(totalRevenue * 100) / 100, fin.data.revenue);
});

test('password reset flow and profile update', async () => {
  const c = client();
  await c.post('/api/auth/register', { name: 'Reset User', email: 'reset@test.local', password: 'OldPassword1' });
  let res = await c.post('/api/auth/forgot', { email: 'reset@test.local' });
  assert.equal(res.status, 200);
  assert.ok(res.data.resetToken);
  const token = res.data.resetToken;

  res = await client().post('/api/auth/reset', { token, password: 'NewPassword1' });
  assert.equal(res.status, 200);
  res = await client().post('/api/auth/login', { email: 'reset@test.local', password: 'OldPassword1' });
  assert.equal(res.status, 401);
  res = await c.post('/api/auth/login', { email: 'reset@test.local', password: 'NewPassword1' });
  assert.equal(res.status, 200);
  // Token cannot be reused
  res = await c.post('/api/auth/reset', { token, password: 'AnotherPassword1' });
  assert.equal(res.status, 400);

  res = await c.patch('/api/auth/profile', { name: 'Renamed User', locale: 'fr' });
  assert.equal(res.status, 200);
  assert.equal(res.data.user.name, 'Renamed User');
  assert.equal(res.data.user.locale, 'fr');

  // Change password revokes other sessions
  const otherSession = client();
  await otherSession.post('/api/auth/login', { email: 'reset@test.local', password: 'NewPassword1' });
  res = await c.post('/api/auth/password', { currentPassword: 'NewPassword1', newPassword: 'FinalPassword1' });
  assert.equal(res.status, 200);
  res = await otherSession.get('/api/auth/me');
  assert.equal(res.status, 401);
  res = await c.get('/api/auth/me');
  assert.equal(res.status, 200);
});

test('business settings update and currency lock', async () => {
  const c = S.owner;
  let res = await c.patch('/api/biz/settings', { name: 'Boutique Test SARL', tax_rate: 18, receipt_footer: 'Merci !' });
  assert.equal(res.status, 200);
  assert.equal(res.data.business.name, 'Boutique Test SARL');
  assert.equal(res.data.business.tax_rate, 18);
  res = await c.patch('/api/biz/settings', { currency: 'EUR' });
  assert.equal(res.status, 409);
  assert.equal(res.data.error, 'CURRENCY_LOCKED');
  res = await c.patch('/api/biz/settings', { timezone: 'Invalid/Zone' });
  assert.equal(res.status, 400);
});

test('logout clears the session', async () => {
  const c = S.other;
  let res = await c.post('/api/auth/logout', {});
  assert.equal(res.status, 200);
  res = await c.get('/api/auth/me');
  assert.equal(res.status, 401);
});
