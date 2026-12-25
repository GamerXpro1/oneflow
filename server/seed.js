// Demo data seeder. Creates a realistic business with 40 days of activity.
// Usage: npm run seed
import './load-env.js';
import { q, q1, run, tx, nowIso } from './core/db.js';
import { hashPassword } from './core/auth.js';
import { addStock, stockAt, defaultStore } from './services/inventory.js';
import { createTrialSubscription } from './core/entitlements.js';
import { nextNumber } from './core/util.js';

const EMAIL = 'demo@1flow.app';
const PASSWORD = 'Demo1234!';
const TZ = 'Africa/Porto-Novo';
const CURRENCY = 'XOF';

const pad = (n) => String(n).padStart(2, '0');
function localToday() {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const o = {}; for (const x of p) if (x.type !== 'literal') o[x.type] = x.value;
  return `${o.year}-${o.month}-${o.day}`;
}
function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
// Cotonou is UTC+1 all year. Returns an ISO instant for a local date + hour/minute.
function at(dateStr, hour, minute = 0) {
  return new Date(Date.parse(`${dateStr}T00:00:00+01:00`) + (hour * 60 + minute) * 60000).toISOString();
}

let seedState = 20261225;
function rnd() {
  seedState |= 0; seedState = (seedState + 0x6d2b79f5) | 0;
  let t = Math.imul(seedState ^ (seedState >>> 15), 1 | seedState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const ri = (min, max) => Math.floor(rnd() * (max - min + 1)) + min;
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

const today = localToday();
const now = nowIso();

console.log('Seeding 1Flow demo data...');

// Remove a previous demo account and its data.
const existing = q1(`SELECT * FROM users WHERE email = ?`, EMAIL);
if (existing) {
  for (const m of q(`SELECT business_id FROM memberships WHERE user_id = ? AND role = 'owner'`, existing.id)) {
    run(`DELETE FROM businesses WHERE id = ?`, m.business_id);
  }
  run(`DELETE FROM users WHERE id = ?`, existing.id);
}

const result = tx(() => {
  const userInfo = run(
    `INSERT INTO users (email, password_hash, name, locale, is_admin, created_at, updated_at) VALUES (?, ?, ?, 'fr', 1, ?, ?)`,
    EMAIL, hashPassword(PASSWORD), 'Awa Dossou', now, now
  );
  const userId = userInfo.lastId;
  const bizInfo = run(
    `INSERT INTO businesses (name, country, currency, timezone, locale, tax_rate, tax_included, phone, address, receipt_footer, created_at, updated_at)
     VALUES (?, 'BJ', ?, ?, 'fr', 0, 0, '+229 97 00 00 00', 'Carré 112, Cotonou, Bénin', 'Merci de votre visite et à bientôt !', ?, ?)`,
    'Boutique Élégance', CURRENCY, TZ, now, now
  );
  const bizId = bizInfo.lastId;
  run(`INSERT INTO stores (business_id, name, is_default, address, phone, created_at) VALUES (?, ?, 1, ?, ?, ?)`,
    bizId, 'Boutique principale', 'Carré 112, Cotonou', '+229 97 00 00 00', now);
  const mainStore = q1(`SELECT * FROM stores WHERE business_id = ? ORDER BY id LIMIT 1`, bizId);
  run(`INSERT INTO stores (business_id, name, is_default, address, phone, created_at) VALUES (?, ?, 0, ?, ?, ?)`,
    bizId, 'Boutique Akpakpa', 'Carrefour Akpakpa, Cotonou', '+229 97 00 00 01', now);
  const secondStore = q1(`SELECT * FROM stores WHERE business_id = ? ORDER BY id DESC LIMIT 1`, bizId);
  run(`INSERT INTO memberships (business_id, user_id, role, created_at) VALUES (?, ?, 'owner', ?)`, bizId, userId, now);
  createTrialSubscription(bizId);

  // Categories
  const catNames = ['Pagnes & Tissus', 'Prêt-à-porter', 'Cosmétiques', 'Accessoires', 'Chaussures'];
  const catId = {};
  for (const name of catNames) {
    catId[name] = run(`INSERT INTO categories (business_id, name, created_at) VALUES (?, ?, ?)`, bizId, name, now).lastId;
  }

  // Suppliers
  const supId = {};
  const suppliers = [
    ['Marché Dantokpa — Gros Tissus', 'Mama Chantal', '+229 96 11 22 33', 'chantal@dantokpa-gros.bj', 'Allée des pagnes, Dantokpa'],
    ['Import Beauté Cotonou', 'Jean-Pierre K.', '+229 95 44 55 66', 'contact@importbeaute.bj', 'Zone des ambassades, Cotonou'],
    ['Wholesale Accessoires', 'Sylvie A.', '+229 94 77 88 99', 'sylvie@wholesale-acc.bj', 'Porto-Novo']
  ];
  for (const s of suppliers) {
    supId[s[0]] = run(`INSERT INTO suppliers (business_id, name, contact_name, phone, email, address, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, bizId, ...s, now, now).lastId;
  }

  // Products (prices in integer XOF)
  const P = [
    { name: 'Pagne wax 6 yards', sku: 'PAG-001', barcode: '6901234500011', cat: 'Pagnes & Tissus', sup: 'Marché Dantokpa — Gros Tissus', price: 18000, cost: 12000, stock: 24, alert: 6, stock2: 6 },
    { name: 'Ensemble femme brodé', sku: 'PRE-001', cat: 'Prêt-à-porter', sup: 'Marché Dantokpa — Gros Tissus', price: 25000, cost: 16500, stock: 12, alert: 4, stock2: 3 },
    { name: 'Robe fluide imprimée', sku: 'PRE-002', cat: 'Prêt-à-porter', sup: 'Marché Dantokpa — Gros Tissus', price: 22000, cost: 14000, stock: 9, alert: 3, stock2: 0 },
    { name: 'Chemise homme lin', sku: 'PRE-003', cat: 'Prêt-à-porter', sup: 'Marché Dantokpa — Gros Tissus', price: 15000, cost: 9500, stock: 3, alert: 4, stock2: 0 },
    { name: 'Sac à main cuir', sku: 'ACC-001', cat: 'Accessoires', sup: 'Wholesale Accessoires', price: 32000, cost: 21000, stock: 6, alert: 2, stock2: 2 },
    { name: 'Sandales tressées', sku: 'CHA-001', cat: 'Chaussures', sup: 'Wholesale Accessoires', price: 12000, cost: 7000, stock: 8, alert: 3, stock2: 4 },
    { name: 'Savon noir gommant', sku: 'COS-001', cat: 'Cosmétiques', sup: 'Import Beauté Cotonou', price: 3500, cost: 1800, stock: 40, alert: 10, stock2: 10 },
    { name: 'Huile de coco 250ml', sku: 'COS-002', cat: 'Cosmétiques', sup: 'Import Beauté Cotonou', price: 4500, cost: 2400, stock: 2, alert: 6, stock2: 0 },
    { name: 'Bracelet perles', sku: 'ACC-002', cat: 'Accessoires', sup: 'Wholesale Accessoires', price: 6500, cost: 3200, stock: 0, alert: 5, stock2: 0 },
    { name: 'Foulard imprimé', sku: 'ACC-003', cat: 'Accessoires', sup: 'Wholesale Accessoires', price: 8000, cost: 4200, stock: 14, alert: 4, stock2: 0 }
  ];
  const prod = {};
  for (const p of P) {
    const info = run(
      `INSERT INTO products (business_id, category_id, supplier_id, name, sku, barcode, description, cost_price, price, stock_alert, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      bizId, catId[p.cat], supId[p.sup], p.name, p.sku, p.barcode || null, '', p.cost, p.price, p.alert, now, now
    );
    prod[p.name] = { id: info.lastId, ...p };
    if (p.stock > 0) addStock({ businessId: bizId, storeId: mainStore.id, productId: info.lastId, delta: p.stock, type: 'initial', unitCost: p.cost, referenceType: 'product', referenceId: info.lastId, note: 'Stock initial', userId });
    if (p.stock2 > 0) addStock({ businessId: bizId, storeId: secondStore.id, productId: info.lastId, delta: p.stock2, type: 'initial', unitCost: p.cost, referenceType: 'product', referenceId: info.lastId, note: 'Stock initial', userId });
  }

  // Variant product
  const bazin = run(
    `INSERT INTO products (business_id, category_id, supplier_id, name, sku, description, cost_price, price, stock_alert, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 5, 1, ?, ?)`,
    bizId, catId['Pagnes & Tissus'], supId['Marché Dantokpa — Gros Tissus'], 'Tissu bazin riche', 'PAG-002', 'Bazin riche en trois coloris', 13000, 20000, now, now
  );
  const bazinProductId = bazin.lastId;
  const variantDefs = [['Bleu roi', 'BAZ-BLEU', 20000, 13000, 10], ['Blanc', 'BAZ-BLANC', 20000, 13000, 7], ['Rouge', 'BAZ-ROUGE', 21000, 13500, 1]];
  const variants = variantDefs.map(([name, sku, price, cost, stock]) => {
    const v = run(`INSERT INTO variants (business_id, product_id, name, sku, price, cost_price, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`, bizId, bazinProductId, name, sku, price, cost, now).lastId;
    if (stock > 0) addStock({ businessId: bizId, storeId: mainStore.id, productId: bazinProductId, variantId: v, delta: stock, type: 'initial', unitCost: cost, referenceType: 'product', referenceId: bazinProductId, note: 'Stock initial', userId });
    return { id: v, product_id: bazinProductId, name: `Tissu bazin riche — ${name}`, sku, price, cost, variant_id: v };
  });

  // Customers
  const customerDefs = [
    ['Adjoa Mensah', '+229 97 12 34 56', 'adjoa.mensah@example.bj', 'Cotonou — Fidjrossè', 'Cliente fidèle, préfère les pagnes wax.'],
    ['Fatou Touré', '+229 96 23 45 67', '', 'Cotonou — Akpakpa', ''],
    ['Kofi Adjovi', '+229 95 34 56 78', 'kofi.adjovi@example.bj', 'Cotonou — Ganhi', 'Achète pour sa boutique.'],
    ['Rita Soglo', '+229 94 45 67 89', '', 'Abomey-Calavi', 'Solde en cours sur une commande.'],
    ['Client comptoir', '', '', '', 'Ventes sans compte client.']
  ];
  const customers = customerDefs.map(([name, phone, email, address, notes]) =>
    run(`INSERT INTO customers (business_id, name, phone, email, address, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, bizId, name, phone || null, email || null, address || null, notes || null, now, now).lastId
  );

  // Catalog for sales
  const catalog = [];
  for (const p of Object.values(prod)) {
    if (p.stock + p.stock2 > 0) catalog.push({ product_id: p.id, variant_id: 0, name: p.name, sku: p.sku, price: p.price, cost: p.cost, stock: p.stock + p.stock2 });
  }
  for (const v of variants) catalog.push({ ...v, cost: v.cost, stock: 18 });

  // Sales across the last 40 days
  let refundCandidate = null;
  let totalOrders = 0;
  for (let d = 39; d >= 0; d--) {
    const date = addDays(today, -d);
    const dow = new Date(date + 'T00:00:00Z').getUTCDay();
    let count = ri(0, 3) + (d <= 4 ? 1 : 0);
    if (dow === 0) count = Math.min(count, 1);
    if (d === 0) count = 2;
    for (let s = 0; s < count; s++) {
      const createdAt = at(date, ri(8, 19), ri(0, 59));
      const lines = [];
      const used = new Set();
      const lineCount = ri(1, Math.min(3, 1 + Math.floor(rnd() * 3)));
      for (let l = 0; l < lineCount; l++) {
        const item = pick(catalog);
        const key = `${item.product_id}:${item.variant_id}`;
        if (used.has(key)) continue;
        const qty = rnd() < 0.2 ? ri(2, 3) : 1;
        if (stockAt(bizId, mainStore.id, item.product_id, item.variant_id) < qty) continue;
        used.add(key);
        lines.push({ ...item, qty, total: item.price * qty });
      }
      if (lines.length === 0) continue;
      let subtotal = lines.reduce((a, l) => a + l.total, 0);
      let discount = 0;
      if (subtotal >= 15000 && rnd() < 0.18) discount = 1000;
      const total = subtotal - discount;
      const cogs = lines.reduce((a, l) => a + l.cost * l.qty, 0);
      const credit = rnd() < 0.07;
      const customerId = credit || rnd() < 0.35 ? pick(customers.slice(0, 4)) : null;
      let method = credit ? 'credit' : (rnd() < 0.45 ? 'cash' : rnd() < 0.78 ? 'mobile_money' : 'card');
      if (credit && !customerId) method = 'cash';
      let paid = total;
      if (credit) {
        paid = Math.round((total * (rnd() < 0.5 ? 0.4 : 0.6)) / 500) * 500;
        if (paid >= total) paid = Math.max(0, total - 1000);
      }
      let change = 0;
      let tender = paid;
      if (method === 'cash' && !credit) {
        tender = Math.ceil(paid / 500) * 500;
        change = tender - paid;
      }
      const number = nextNumber(bizId, 'order', 'BF-', 6);
      const oi = run(
        `INSERT INTO orders (business_id, store_id, number, channel, customer_id, status, subtotal, discount, tax_rate, tax, total, cogs, change, created_by, created_at, updated_at, completed_at)
         VALUES (?, ?, ?, 'pos', ?, 'completed', ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?)`,
        bizId, mainStore.id, number, customerId, subtotal, discount, total, cogs, change, userId, createdAt, createdAt, createdAt
      );
      const orderId = oi.lastId;
      for (const l of lines) {
        run(`INSERT INTO order_items (order_id, business_id, product_id, variant_id, name, sku, qty, unit_price, unit_cost, discount, total) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
          orderId, bizId, l.product_id, l.variant_id, l.name, l.sku, l.qty, l.price, l.cost, l.total);
        addStock({ businessId: bizId, storeId: mainStore.id, productId: l.product_id, variantId: l.variant_id, delta: -l.qty, type: 'sale', unitCost: l.cost, referenceType: 'order', referenceId: orderId, note: number, userId });
      }
      if (paid > 0) {
        run(`INSERT INTO payments (business_id, store_id, order_id, customer_id, direction, kind, amount, method, reference, user_id, created_at VALUES (?, ?, ?, ?, 'in', 'sale', ?, ?, NULL, ?, ?)`.replace('created_at VALUES', 'created_at) VALUES'),
          bizId, mainStore.id, orderId, customerId, paid, method, userId, createdAt);
      }
      totalOrders += 1;
      if (!refundCandidate && d >= 6 && d <= 9 && !credit && paid === total && lines.length === 1 && total >= 12000) {
        refundCandidate = { orderId, number, total, lines, createdAt, date, customerId };
      }
    }
  }

  // One full refund with restock, 5 days ago
  if (refundCandidate) {
    const rc = refundCandidate;
    const refundAt = at(addDays(today, -5), 11, 30);
    run(`INSERT INTO refunds (business_id, order_id, amount, cogs, reason, restock, user_id, created_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
      bizId, rc.orderId, rc.total, rc.lines.reduce((a, l) => a + l.cost * l.qty, 0), 'Article retourné par la cliente', userId, refundAt);
    for (const l of rc.lines) {
      addStock({ businessId: bizId, storeId: mainStore.id, productId: l.product_id, variantId: l.variant_id, delta: l.qty, type: 'return', unitCost: l.cost, referenceType: 'refund', referenceId: rc.orderId, note: `Remboursement ${rc.number}`, userId });
    }
    run(`UPDATE order_items SET restocked = 1 WHERE order_id = ?`, rc.orderId);
    run(`INSERT INTO payments (business_id, store_id, order_id, customer_id, direction, kind, amount, method, user_id, created_at) VALUES (?, ?, ?, ?, 'out', 'refund', ?, 'cash', ?, ?)`,
      bizId, mainStore.id, rc.orderId, rc.customerId, rc.total, userId, refundAt);
    run(`UPDATE orders SET status = 'refunded', updated_at = ? WHERE id = ?`, refundAt, rc.orderId);
  }

  // One pending manual order (WhatsApp) created yesterday
  {
    const createdAt = at(addDays(today, -1), 16, 20);
    const line = { product_id: prod['Pagne wax 6 yards'].id, variant_id: 0, name: 'Pagne wax 6 yards', sku: 'PAG-001', price: 18000, cost: 12000, qty: 2, total: 36000 };
    const number = nextNumber(bizId, 'order', 'BF-', 6);
    const oi = run(
      `INSERT INTO orders (business_id, store_id, number, channel, customer_id, status, subtotal, discount, tax_rate, tax, total, cogs, note, created_by, created_at, updated_at)
       VALUES (?, ?, ?, 'whatsapp', ?, 'pending', 36000, 0, 0, 0, 36000, ?, 'Commande reçue par WhatsApp, à retirer samedi.', ?, ?, ?)`,
      bizId, mainStore.id, number, customers[3], 24000, userId, createdAt, createdAt
    );
    run(`INSERT INTO order_items (order_id, business_id, product_id, variant_id, name, sku, qty, unit_price, unit_cost, discount, total) VALUES (?, ?, ?, 0, ?, 'PAG-001', 2, 18000, 12000, 0, 36000)`,
      oi.lastId, bizId, line.product_id, line.name);
  }

  // Purchase orders
  {
    const orderDate = addDays(today, -12);
    const createdAt = at(orderDate, 9, 15);
    const receivedAt = at(addDays(today, -11), 10, 0);
    const items = [
      { product: prod['Pagne wax 6 yards'], qty: 20, cost: 12000 },
      { product: prod['Foulard imprimé'], qty: 15, cost: 4200 }
    ];
    const total = items.reduce((a, i) => a + i.qty * i.cost, 0);
    const number = nextNumber(bizId, 'purchase', 'PO-', 6);
    const pi = run(
      `INSERT INTO purchases (business_id, store_id, supplier_id, number, reference, status, total, order_date, notes, created_by, created_at, received_at)
       VALUES (?, ?, ?, ?, ?, 'received', ?, ?, 'Réassort pagnes et foulards', ?, ?, ?)`,
      bizId, mainStore.id, supId['Marché Dantokpa — Gros Tissus'], number, 'FACT-DTK-2214', total, orderDate, userId, createdAt, receivedAt
    );
    for (const it of items) {
      run(`INSERT INTO purchase_items (purchase_id, business_id, product_id, variant_id, name, qty, unit_cost, qty_received, received) VALUES (?, ?, ?, 0, ?, ?, ?, ?, 1)`,
        pi.lastId, bizId, it.product.id, it.product.name, it.qty, it.cost, it.qty);
      addStock({ businessId: bizId, storeId: mainStore.id, productId: it.product.id, variantId: 0, delta: it.qty, type: 'purchase', unitCost: it.cost, referenceType: 'purchase', referenceId: pi.lastId, note: number, userId });
    }
    // Partial supplier payment
    run(`INSERT INTO payments (business_id, store_id, purchase_id, supplier_id, direction, kind, amount, method, reference, user_id, created_at) VALUES (?, ?, ?, ?, 'out', 'supplier_payment', 150000, 'mobile_money', 'MOMO-88213', ?, ?)`,
      bizId, mainStore.id, pi.lastId, supId['Marché Dantokpa — Gros Tissus'], userId, receivedAt);
  }
  {
    // Open purchase order (not yet received)
    const orderDate = addDays(today, -3);
    const createdAt = at(orderDate, 14, 5);
    const items = [
      { product: prod['Savon noir gommant'], qty: 50, cost: 1800 },
      { product: prod['Huile de coco 250ml'], qty: 24, cost: 2400 }
    ];
    const total = items.reduce((a, i) => a + i.qty * i.cost, 0);
    const number = nextNumber(bizId, 'purchase', 'PO-', 6);
    const pi = run(
      `INSERT INTO purchases (business_id, store_id, supplier_id, number, reference, status, total, order_date, notes, created_by, created_at)
       VALUES (?, ?, ?, ?, NULL, 'ordered', ?, ?, 'Commande cosmétiques à réceptionner', ?, ?)`,
      bizId, mainStore.id, supId['Import Beauté Cotonou'], number, total, orderDate, userId, createdAt
    );
    for (const it of items) {
      run(`INSERT INTO purchase_items (purchase_id, business_id, product_id, variant_id, name, qty, unit_cost, qty_received, received) VALUES (?, ?, ?, 0, ?, ?, ?, 0, 0)`,
        pi.lastId, bizId, it.product.id, it.product.name, it.qty, it.cost);
    }
  }

  // Expenses
  const firstOfMonth = today.slice(0, 8) + '01';
  const firstOfPrevMonth = addDays(firstOfMonth, -1).slice(0, 8) + '01';
  const expenses = [
    ['Loyer', 'Loyer de la boutique principale', 60000, firstOfMonth, 'cash'],
    ['Salaires', 'Salaire vendeuse — Awa', 45000, addDays(today, -5), 'mobile_money'],
    ['Loyer', 'Loyer de la boutique principale (mois précédent)', 60000, firstOfPrevMonth, 'cash'],
    ['Salaires', 'Salaire vendeuse — mois précédent', 45000, addDays(firstOfPrevMonth, 27), 'mobile_money'],
    ['Électricité', 'Facture SBEE', 12500, addDays(today, -9), 'cash'],
    ['Transport', 'Transport marchandises Dantokpa', 8000, addDays(today, -14), 'cash'],
    ['Emballages', 'Sacs et pochettes Boutique Élégance', 6500, addDays(today, -3), 'cash'],
    ['Publicité', 'Publicité Facebook et Instagram', 15000, addDays(today, -2), 'mobile_money'],
    ['Internet', 'Forfait internet mobile', 10000, addDays(today, -20), 'mobile_money']
  ];
  for (const [category, description, amount, date, method] of expenses) {
    run(`INSERT INTO expenses (business_id, store_id, category, description, amount, method, expense_date, user_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      bizId, mainStore.id, category, description, amount, method, date, userId, now, now);
  }

  // Activity feed entries
  const acts = [
    ['business.created', 'Business "Boutique Élégance" created', addDays(today, -40)],
    ['purchase.created', 'Purchase order created for Pagne wax 6 yards', addDays(today, -12)],
    ['purchase.received', 'Stock received for Pagne wax 6 yards and Foulard imprimé', addDays(today, -11)],
    ['product.created', 'Product "Boutique Élégance" catalog imported', addDays(today, -40)]
  ];
  for (const [type, summary, date] of acts) {
    run(`INSERT INTO activity_log (business_id, user_id, type, summary, created_at) VALUES (?, ?, ?, ?, ?)`, bizId, userId, type, summary, at(date, 8, 0));
  }

  return { bizId, totalOrders };
});

console.log(`Done. Business #${result.bizId} created with ${result.totalOrders} sales.`);
console.log(`Demo login: ${EMAIL} / ${PASSWORD} (platform admin: yes)`);
console.log('Try the app: npm start → http://127.0.0.1:3000');
