// 1Flow assistant: a provider-independent AI layer.
// When an AI provider is configured (AI_PROVIDER + AI_API_KEY) real business data is sent as context.
// Without a provider, a deterministic local analytics engine answers from the same real data.
import { q, q1 } from '../core/db.js';
import { localDate, addDays, zonedMidnightUtc, toMajor } from '../core/util.js';
const nowIso = () => new Date().toISOString();
import { periodFinance, receivables, payables, percentChange } from './metrics.js';
import { lowStockProducts, stockSummary } from './inventory.js';

export function aiStatus() {
  const requested = String(process.env.AI_PROVIDER || 'none').toLowerCase();
  const key = process.env.AI_API_KEY || '';
  const configured = ['openai', 'anthropic', 'openai-compatible'].includes(requested) && !!key;
  const defaultModel = requested === 'anthropic' ? 'claude-3-5-haiku-latest' : 'gpt-4o-mini';
  return {
    requestedProvider: requested,
    provider: configured ? requested : 'none',
    configured,
    model: configured ? (process.env.AI_MODEL || defaultModel) : null
  };
}

export function rangeDays(biz, days) {
  const tz = biz.timezone;
  const today = localDate(nowIso(), tz);
  const from = addDays(today, -(days - 1));
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(days - 1));
  return {
    from, to: today,
    startIso: zonedMidnightUtc(from, tz), endIso: zonedMidnightUtc(addDays(today, 1), tz),
    prevFrom, prevTo,
    prevStartIso: zonedMidnightUtc(prevFrom, tz), prevEndIso: zonedMidnightUtc(addDays(prevTo, 1), tz)
  };
}

export function buildSnapshot(biz) {
  const cur = biz.currency;
  const M = (m) => toMajor(m, cur);
  const shape = (days) => {
    const r = rangeDays(biz, days);
    const fin = periodFinance(biz.id, r.from, r.to, r.startIso, r.endIso);
    const prev = periodFinance(biz.id, r.prevFrom, r.prevTo, r.prevStartIso, r.prevEndIso);
    return {
      from: r.from, to: r.to,
      revenue: M(fin.revenue), grossRevenue: M(fin.grossRevenue), refunds: M(fin.refunds), cogs: M(fin.cogs),
      grossProfit: M(fin.grossProfit), grossMargin: fin.revenue > 0 ? Math.round((fin.grossProfit / fin.revenue) * 1000) / 10 : 0,
      expenses: M(fin.expenses), netProfit: M(fin.netProfit), netMargin: fin.revenue > 0 ? Math.round((fin.netProfit / fin.revenue) * 1000) / 10 : 0,
      orders: fin.ordersCount, avgOrder: fin.ordersCount > 0 ? M(Math.round(fin.revenue / fin.ordersCount)) : 0,
      itemsSold: fin.itemsSold, tax: M(fin.tax), discounts: M(fin.discounts),
      expensesByCategory: fin.expensesByCategory.map((c) => ({ category: c.category, total: M(c.total) })),
      previous: { revenue: M(prev.revenue), netProfit: M(prev.netProfit), orders: prev.ordersCount, expenses: M(prev.expenses) },
      changePct: {
        revenue: percentChange(fin.revenue, prev.revenue), netProfit: percentChange(fin.netProfit, prev.netProfit),
        orders: percentChange(fin.ordersCount, prev.ordersCount), expenses: percentChange(fin.expenses, prev.expenses)
      }
    };
  };

  const today = shape(1);
  const last7 = shape(7);
  const last30 = shape(30);
  const r30 = rangeDays(biz, 30);

  const topProducts = q(
    `SELECT oi.product_id, MAX(oi.name) AS name, SUM(oi.qty) AS qty, SUM(oi.total) AS revenue, SUM(oi.unit_cost * oi.qty) AS cogs
     FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.business_id = ? AND o.status IN ('completed', 'refunded') AND o.created_at >= ? AND o.created_at < ?
     GROUP BY oi.product_id ORDER BY revenue DESC LIMIT 5`,
    biz.id, r30.startIso, r30.endIso
  ).map((t) => ({ name: t.name, qty: t.qty, revenue: M(t.revenue), profit: M(t.revenue - t.cogs) }));

  const lowRaw = lowStockProducts(biz.id, 30);
  const lowStock = lowRaw.filter((p) => p.stock > 0).slice(0, 8).map((p) => ({ name: p.name, stock: p.stock, stock_alert: p.stock_alert }));
  const outOfStock = lowRaw.filter((p) => p.stock <= 0).slice(0, 8).map((p) => ({ name: p.name, stock_alert: p.stock_alert }));
  const stock = stockSummary(biz.id);

  const stockRows = q(
    `SELECT p.id, p.name, p.cost_price, p.price, COALESCE(SUM(i.stock), 0) AS stock
     FROM products p LEFT JOIN inventory i ON i.product_id = p.id AND i.business_id = p.business_id
     WHERE p.business_id = ? AND p.is_active = 1 GROUP BY p.id`, biz.id
  );
  const soldIds = new Set(q(
    `SELECT DISTINCT oi.product_id FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.business_id = ? AND o.status IN ('completed', 'refunded') AND o.created_at >= ? AND o.created_at < ?`,
    biz.id, r30.startIso, r30.endIso
  ).map((r) => r.product_id));
  const slow = stockRows.filter((r) => r.stock > 0 && !soldIds.has(r.id))
    .sort((a, b) => b.stock * b.cost_price - a.stock * a.cost_price);
  const stockValueCost = stockRows.reduce((a, r) => a + r.stock * r.cost_price, 0);
  const stockValueRetail = stockRows.reduce((a, r) => a + r.stock * r.price, 0);

  const rec = receivables(biz.id);
  const pay = payables(biz.id);
  const customers = q1(`SELECT COUNT(*) AS c FROM customers WHERE business_id = ?`, biz.id).c;
  const newCustomers30 = q1(
    `SELECT COUNT(*) AS c FROM customers WHERE business_id = ? AND created_at >= ? AND created_at < ?`,
    biz.id, r30.startIso, r30.endIso
  ).c;
  const topCustomers = q(
    `SELECT c.id, c.name, COUNT(o.id) AS orders, SUM(o.total) AS spent
     FROM orders o JOIN customers c ON c.id = o.customer_id
     WHERE o.business_id = ? AND o.status IN ('completed', 'refunded') AND o.created_at >= ? AND o.created_at < ?
     GROUP BY c.id ORDER BY spent DESC LIMIT 3`, biz.id, r30.startIso, r30.endIso
  ).map((c) => ({ name: c.name, orders: c.orders, spent: M(c.spent) }));
  const pendingOrders = q1(`SELECT COUNT(*) AS c FROM orders WHERE business_id = ? AND status = 'pending'`, biz.id).c;
  const storeCount = q1(`SELECT COUNT(*) AS c FROM stores WHERE business_id = ?`, biz.id).c;

  return {
    businessName: biz.name, currency: cur, asOf: nowIso(),
    today, last7, last30, topProducts, lowStock, outOfStock,
    counts: {
      products: stock.products, lowStock: stock.low, outOfStock: stock.out, customers, newCustomers30,
      stores: storeCount, pendingOrders, slowMovers: slow.length
    },
    stockValueCost: M(stockValueCost), stockValueRetail: M(stockValueRetail),
    slowMovers: slow.slice(0, 5).map((p) => ({ name: p.name, stock: p.stock, value: M(p.stock * p.cost_price) })),
    receivables: { total: M(rec.total), count: rec.count, overdue: M(rec.old) },
    payables: { total: M(pay.total), count: pay.count },
    topCustomers
  };
}

/* ----------------------------- Local analytics engine ----------------------------- */

function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function money(s, n) {
  const zero = ['XOF', 'XAF', 'RWF', 'UGX', 'BIF', 'GNF'].includes(s.currency);
  const num = Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: zero ? 0 : 2 });
  return `${num} ${s.currency}`;
}

function pctS(v) {
  if (v === null || v === undefined) return '—';
  return `${v > 0 ? '+' : ''}${v}%`;
}

function listLines(items, empty) {
  if (!items || items.length === 0) return [empty];
  return items.map((x) => `• ${x}`);
}

export function localAnswer(question, s, lang = 'en') {
  const fr = lang === 'fr';
  const qn = norm(question);
  const has = (...words) => words.some((w) => qn.includes(w));
  const L30 = s.last30;
  const noSales = L30.orders === 0;

  // Greeting
  if (/^(bonjour|bonsoir|salut|hello|hi|hey|coucou)\b/.test(qn) && qn.length < 40) {
    return fr
      ? `Bonjour ! Je suis l'assistant 1Flow. Je peux analyser vos ventes, vos bénéfices, vos dépenses, votre stock et vos clients à partir de vos vraies données. Posez-moi une question, par exemple : « Quel est mon chiffre d'affaires ce mois-ci ? » ou « Quels produits dois-je réapprovisionner ? »`
      : `Hello! I am the 1Flow assistant. I can explain your sales, profit, expenses, stock and customers using your real data. Ask me anything, for example: "How are my sales this month?" or "Which products should I restock?"`;
  }

  // Help
  if (has('aide', 'help', 'que peux-tu', 'what can you', 'comment utiliser', 'how do i use', 'commands', 'capacites', 'capabilities')) {
    return (fr
      ? [
          `Voici ce que je peux faire avec vos données réelles :`,
          `• Ventes et chiffre d'affaires : « Combien ai-je vendu aujourd'hui ? »`,
          `• Bénéfice : « Quel est mon bénéfice net ce mois-ci ? »`,
          `• Stock : « Quels produits sont en rupture ou presque ? »`,
          `• Meilleures ventes : « Quels sont mes meilleurs produits ? »`,
          `• Dépenses : « Combien ai-je dépensé ces 30 derniers jours ? »`,
          `• Clients et impayés : « Qui me doit de l'argent ? »`,
          `• Résumé : « Fais-moi un point sur mon entreprise. »`
        ].join('\n')
      : [
          `Here is what I can do with your real business data:`,
          `• Sales and revenue: "How much did I sell today?"`,
          `• Profit: "What is my net profit this month?"`,
          `• Stock: "Which products are out of stock or low?"`,
          `• Best sellers: "What are my best-selling products?"`,
          `• Expenses: "How much did I spend in the last 30 days?"`,
          `• Customers and unpaid balances: "Who owes me money?"`,
          `• Summary: "Give me an overview of my business."`
        ].join('\n'));
  }

  // Stock
  if (has('stock', 'rupture', 'reapprovision', 'reappro', 'restock', 'inventaire', 'inventory', 'out of', 'manque', 'commander')) {
    const lines = [];
    lines.push(fr ? `Stock — état actuel (${s.counts.products} produit(s) actif(s))` : `Stock — current state (${s.counts.products} active product(s))`);
    if (s.outOfStock.length) {
      lines.push(fr ? `• En rupture (${s.counts.outOfStock}) : ${s.outOfStock.map((p) => p.name).join(', ')}` : `• Out of stock (${s.counts.outOfStock}): ${s.outOfStock.map((p) => p.name).join(', ')}`);
    } else lines.push(fr ? `• Aucun produit en rupture de stock.` : `• No product is out of stock.`);
    if (s.lowStock.length) {
      lines.push(fr ? `• Stock bas :` : `• Low stock:`);
      for (const p of s.lowStock) lines.push(`   - ${p.name}: ${p.stock} (${fr ? 'seuil' : 'alert'} ${p.stock_alert})`);
    } else lines.push(fr ? `• Aucun produit sous son seuil d'alerte.` : `• No product is below its alert level.`);
    lines.push(fr ? `• Valeur du stock : ${money(s, s.stockValueCost)} au coût d'achat, ${money(s, s.stockValueRetail)} au prix de vente.` : `• Stock value: ${money(s, s.stockValueCost)} at cost, ${money(s, s.stockValueRetail)} at selling price.`);
    if (s.slowMovers.length) {
      lines.push(fr ? `• Produits qui ne se vendent pas (30 derniers jours) et immobilisent de la trésorerie :` : `• Products with no sales in the last 30 days that tie up cash:`);
      for (const p of s.slowMovers.slice(0, 3)) lines.push(`   - ${p.name}: ${p.stock} ${fr ? 'en stock' : 'in stock'} (${money(s, p.value)})`);
      lines.push(fr ? `Conseil : ne réapprovisionnez pas ces produits en priorité et envisagez une promotion.` : `Tip: do not restock these products first, and consider a promotion.`);
    }
    return lines.join('\n');
  }

  // Unpaid / receivables
  if (has('impaye', 'impayes', 'creance', 'creances', 'dette', 'dettes', 'unpaid', 'receivable', 'owes', 'owe me', 'credit')) {
    if (!s.receivables.count) return fr
      ? `Bonne nouvelle : aucun client ne vous doit d'argent actuellement (0 ${s.currency} impayé).`
      : `Good news: no customer owes you money right now (0 ${s.currency} outstanding).`;
    return (fr
      ? [
          `Créances clients (soldes ouverts) :`,
          `• Total impayé : ${money(s, s.receivables.total)} sur ${s.receivables.count} commande(s).`,
          `• Dont plus de 30 jours : ${money(s, s.receivables.overdue)}.`,
          s.payables.total > 0 ? `• À titre de comparaison, vous devez ${money(s, s.payables.total)} à vos fournisseurs.` : `• Vous ne devez rien à vos fournisseurs.`,
          `Conseil : ouvrez Commandes → filtre « Partiellement payé / Impayé » et relancez les clients par WhatsApp.`
        ].join('\n')
      : [
          `Customer balances (open invoices):`,
          `• Total outstanding: ${money(s, s.receivables.total)} on ${s.receivables.count} order(s).`,
          `• Older than 30 days: ${money(s, s.receivables.overdue)}.`,
          s.payables.total > 0 ? `• For comparison, you owe suppliers ${money(s, s.payables.total)}.` : `• You do not owe anything to suppliers.`,
          `Tip: open Orders → filter "Partially paid / Unpaid" and follow up with customers on WhatsApp.`
        ].join('\n'));
  }

  // Expenses
  if (has('depense', 'depenses', 'charge', 'charges', 'expense', 'expenses', 'cout', 'spending', 'depens')) {
    if (L30.expenses === 0) return fr
      ? `Aucune dépense enregistrée sur les 30 derniers jours. Enregistrez vos loyers, salaires, transport et factures dans Finance → Dépenses pour un bénéfice net fiable.`
      : `No expenses recorded in the last 30 days. Record rent, salaries, transport and bills in Finance → Expenses for a reliable net profit.`;
    const lines = [
      fr ? `Dépenses — 30 derniers jours` : `Expenses — last 30 days`,
      `• Total : ${money(s, L30.expenses)} (${pctS(L30.changePct.expenses)} ${fr ? 'vs les 30 jours précédents' : 'vs the previous 30 days'}).`,
      fr ? `• Principales catégories :` : `• Main categories:`
    ];
    for (const c of L30.expensesByCategory.slice(0, 4)) {
      const share = L30.expenses > 0 ? Math.round((c.total / L30.expenses) * 100) : 0;
      lines.push(`   - ${c.category}: ${money(s, c.total)} (${share}%)`);
    }
    if (L30.changePct.expenses !== null && L30.changePct.expenses > 20) {
      lines.push(fr ? `Attention : vos dépenses augmentent plus vite que vos ventes (${pctS(L30.changePct.revenue)} de chiffre d'affaires). Vérifiez la catégorie la plus élevée.` : `Watch out: your expenses are growing faster than your sales (${pctS(L30.changePct.revenue)} revenue). Review the largest category.`);
    }
    return lines.join('\n');
  }

  // Profit
  if (has('benefice', 'benefice net', 'profit', 'marge', 'rentabilite', 'net profit', 'gain', 'gagne')) {
    if (noSales) return fr
      ? `Aucune vente sur les 30 derniers jours : le bénéfice ne peut pas encore être calculé. Enregistrez d'abord des ventes dans la caisse.`
      : `No sales in the last 30 days, so profit cannot be calculated yet. Record sales in the POS first.`;
    return (fr
      ? [
          `Rentabilité — 30 derniers jours`,
          `• Chiffre d'affaires (hors taxes) : ${money(s, L30.revenue)}`,
          `• Coût des marchandises vendues : ${money(s, L30.cogs)}`,
          `• Bénéfice brut : ${money(s, L30.grossProfit)} (marge ${L30.grossMargin}%)`,
          `• Dépenses : ${money(s, L30.expenses)}`,
          `• Bénéfice net estimé : ${money(s, L30.netProfit)} (marge nette ${L30.netMargin}%)`,
          `• Évolution du bénéfice net vs 30 jours précédents : ${pctS(L30.changePct.netProfit)}`,
          L30.netProfit < 0 ? `Point d'attention : votre bénéfice net est négatif. Réduisez les dépenses les moins rentables ou augmentez vos prix sur les produits à faible marge.` : `Pour améliorer le bénéfice : suivez la marge de vos meilleurs produits et limitez les remises.`
        ].join('\n')
      : [
          `Profitability — last 30 days`,
          `• Revenue (excluding tax): ${money(s, L30.revenue)}`,
          `• Cost of goods sold: ${money(s, L30.cogs)}`,
          `• Gross profit: ${money(s, L30.grossProfit)} (margin ${L30.grossMargin}%)`,
          `• Expenses: ${money(s, L30.expenses)}`,
          `• Estimated net profit: ${money(s, L30.netProfit)} (net margin ${L30.netMargin}%)`,
          `• Net profit change vs previous 30 days: ${pctS(L30.changePct.netProfit)}`,
          L30.netProfit < 0 ? `Attention: your net profit is negative. Cut the least useful expenses or review prices on low-margin products.` : `To improve profit: watch margins on your best sellers and limit discounts.`
        ].join('\n'));
  }

  // Products / best sellers
  if (has('meilleur', 'best', 'top', 'produit', 'product', 'vend', 'sell', 'populaire', 'article')) {
    if (s.topProducts.length === 0) return fr
      ? `Aucun produit vendu sur les 30 derniers jours. Dès que vous enregistrerez des ventes, je pourrai classer vos meilleurs produits.`
      : `No products sold in the last 30 days. Once you record sales, I will rank your best-selling products.`;
    const lines = [fr ? `Meilleurs produits — 30 derniers jours` : `Best-selling products — last 30 days`];
    s.topProducts.forEach((p, i) => {
      lines.push(`${i + 1}. ${p.name}: ${p.qty} ${fr ? 'vendus' : 'sold'}, ${money(s, p.revenue)} ${fr ? 'de ventes' : 'revenue'}, ${money(s, p.profit)} ${fr ? 'de bénéfice brut' : 'gross profit'}`);
    });
    const top = s.topProducts[0];
    if (L30.revenue > 0 && top.revenue / L30.revenue > 0.4) {
      lines.push(fr ? `Point d'attention : « ${top.name} » représente plus de 40% de votre chiffre d'affaires. Diversifiez vos ventes pour réduire le risque.` : `Attention: "${top.name}" generates more than 40% of your revenue. Diversify sales to reduce risk.`);
    }
    return lines.join('\n');
  }

  // Customers
  if (has('client', 'customer', 'fidele', 'loyal', 'acheteur')) {
    const lines = [
      fr ? `Clients` : `Customers`,
      fr ? `• ${s.counts.customers} client(s) enregistré(s), dont ${s.counts.newCustomers30} nouveau(x) sur 30 jours.` : `• ${s.counts.customers} customer(s) recorded, including ${s.counts.newCustomers30} new in the last 30 days.`
    ];
    if (s.topCustomers.length) {
      lines.push(fr ? `• Meilleurs clients (30 derniers jours) :` : `• Top customers (last 30 days):`);
      for (const c of s.topCustomers) lines.push(`   - ${c.name}: ${c.orders} ${fr ? 'commande(s)' : 'order(s)'}, ${money(s, c.spent)}`);
    }
    if (s.receivables.count > 0) lines.push(fr ? `• ${s.receivables.count} client(s) ont un solde impayé pour ${money(s, s.receivables.total)}.` : `• ${s.receivables.count} customer(s) have an unpaid balance totalling ${money(s, s.receivables.total)}.`);
    return lines.join('\n');
  }

  // Sales / revenue
  if (has('vente', 'ventes', 'chiffre', 'affaire', 'sales', 'revenue', 'turnover', 'combien', 'vendu', 'encaisse', 'recette')) {
    if (s.today.orders === 0 && s.last7.orders === 0 && s.last30.orders === 0) {
      return fr
        ? `Aucune vente enregistrée ces 30 derniers jours. Ouvrez la Caisse pour enregistrer votre première vente ; je pourrai ensuite analyser vos tendances.`
        : `No sales recorded in the last 30 days. Open the POS to record your first sale; I will then analyse your trends.`;
    }
    return (fr
      ? [
          `Ventes`,
          `• Aujourd'hui : ${s.today.orders} vente(s), ${money(s, s.today.revenue)}`,
          `• 7 derniers jours : ${s.last7.orders} vente(s), ${money(s, s.last7.revenue)}`,
          `• 30 derniers jours : ${s.last30.orders} vente(s), ${money(s, s.last30.revenue)} (panier moyen ${money(s, s.last30.avgOrder)})`,
          `• Évolution du chiffre d'affaires vs 30 jours précédents : ${pctS(s.last30.changePct.revenue)}`,
          s.last30.refunds > 0 ? `• Remboursements sur la période : ${money(s, s.last30.refunds)}` : `• Aucun remboursement sur la période.`,
          `Conseil : la période est sélectionnable dans Tableau de bord et Rapports.`
        ].join('\n')
      : [
          `Sales`,
          `• Today: ${s.today.orders} sale(s), ${money(s, s.today.revenue)}`,
          `• Last 7 days: ${s.last7.orders} sale(s), ${money(s, s.last7.revenue)}`,
          `• Last 30 days: ${s.last30.orders} sale(s), ${money(s, s.last30.revenue)} (average sale ${money(s, s.last30.avgOrder)})`,
          `• Revenue change vs previous 30 days: ${pctS(s.last30.changePct.revenue)}`,
          s.last30.refunds > 0 ? `• Refunds in the period: ${money(s, s.last30.refunds)}` : `• No refunds in the period.`,
          `Tip: change the reporting period in Dashboard and Reports.`
        ].join('\n'));
  }

  // Summary or anything else
  const lines = [fr ? `Résumé de ${s.businessName} (30 derniers jours)` : `Summary of ${s.businessName} (last 30 days)`];
  if (noSales) {
    lines.push(fr ? `• Aucune vente enregistrée sur les 30 derniers jours.` : `• No sales recorded in the last 30 days.`);
  } else {
    lines.push(fr
      ? `• Chiffre d'affaires : ${money(s, L30.revenue)} sur ${L30.orders} vente(s) (${pctS(L30.changePct.revenue)} vs période précédente).`
      : `• Revenue: ${money(s, L30.revenue)} from ${L30.orders} sale(s) (${pctS(L30.changePct.revenue)} vs previous period).`);
    lines.push(fr
      ? `• Bénéfice brut : ${money(s, L30.grossProfit)} | Dépenses : ${money(s, L30.expenses)} | Bénéfice net estimé : ${money(s, L30.netProfit)}.`
      : `• Gross profit: ${money(s, L30.grossProfit)} | Expenses: ${money(s, L30.expenses)} | Estimated net profit: ${money(s, L30.netProfit)}.`);
  }
  lines.push(fr
    ? `• Stock : ${s.counts.products} produit(s), ${s.counts.outOfStock} en rupture, ${s.counts.lowStock} en stock bas.`
    : `• Stock: ${s.counts.products} product(s), ${s.counts.outOfStock} out of stock, ${s.counts.lowStock} low on stock.`);
  if (s.receivables.count > 0) lines.push(fr ? `• Impayés clients : ${money(s, s.receivables.total)} (${s.receivables.count} commande(s)).` : `• Unpaid customer balances: ${money(s, s.receivables.total)} (${s.receivables.count} order(s)).`);
  if (s.counts.slowMovers > 0) lines.push(fr ? `• ${s.counts.slowMovers} produit(s) sans vente depuis 30 jours immobilisent de la trésorerie.` : `• ${s.counts.slowMovers} product(s) with no sales for 30 days tie up cash.`);
  lines.push(fr ? `Posez-moi une question précise (ventes, bénéfice, stock, dépenses, clients) pour plus de détails.` : `Ask me a specific question (sales, profit, stock, expenses, customers) for more detail.`);
  return lines.join('\n');
}

/* ----------------------------- Optional AI provider ----------------------------- */

function systemPrompt(snapshot, lang) {
  return [
    `You are the 1Flow business assistant for "${snapshot.businessName}".`,
    `Answer in ${lang === 'fr' ? 'French' : 'English'} with short, practical answers and bullet points where useful.`,
    `Use ONLY the verified business data in the JSON context below. Never invent numbers, customers or products.`,
    `All amounts are already expressed in ${snapshot.currency} (major units).`,
    `If the data is not enough to answer, say so clearly. Do not claim certainty on predictions; explain that suggestions are estimates based on past data.`,
    `You are not a certified accountant. For legal or tax questions, recommend a professional.`,
    `JSON business data:`,
    JSON.stringify(snapshot)
  ].join('\n');
}

export async function askProvider({ snapshot, history, message, lang }) {
  const st = aiStatus();
  if (!st.configured) return null;
  const system = systemPrompt(snapshot, lang);
  const base = (process.env.AI_BASE_URL || '').replace(/\/+$/, '');
  const timeout = AbortSignal.timeout(Number(process.env.AI_TIMEOUT_MS || 25000));
  const convo = history.slice(-8).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content).slice(0, 2000) }));

  if (st.provider === 'anthropic') {
    const res = await fetch(`${base || 'https://api.anthropic.com'}/v1/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': process.env.AI_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: st.model, max_tokens: 700, system, messages: [...convo, { role: 'user', content: message }] }),
      signal: timeout
    });
    if (!res.ok) throw new Error(`AI provider error ${res.status}`);
    const data = await res.json();
    const text = (data.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n').trim();
    if (!text) throw new Error('Empty AI response');
    return text;
  }

  const url = `${base || 'https://api.openai.com/v1'}/chat/completions`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.AI_API_KEY}` },
    body: JSON.stringify({
      model: st.model, temperature: 0.2, max_tokens: 700,
      messages: [{ role: 'system', content: system }, ...convo, { role: 'user', content: message }]
    }),
    signal: timeout
  });
  if (!res.ok) throw new Error(`AI provider error ${res.status}`);
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error('Empty AI response');
  return text;
}

/* ----------------------------- Deterministic insights ----------------------------- */

export function buildInsights(s) {
  const items = [];
  const L = s.last30;
  if (s.counts.outOfStock > 0) {
    items.push({ code: 'out_of_stock', severity: 'danger', params: { count: s.counts.outOfStock, names: s.outOfStock.slice(0, 3).map((p) => p.name), currency: s.currency } });
  }
  if (s.counts.lowStock > 0) {
    items.push({ code: 'low_stock', severity: 'warning', params: { count: s.counts.lowStock, names: s.lowStock.slice(0, 3).map((p) => p.name) } });
  }
  if (L.orders > 0 && L.previous.revenue > 0 && L.changePct.revenue !== null) {
    if (L.changePct.revenue <= -10) items.push({ code: 'sales_decline', severity: 'warning', params: { pct: L.changePct.revenue, currency: s.currency } });
    else if (L.changePct.revenue >= 10) items.push({ code: 'sales_growth', severity: 'positive', params: { pct: L.changePct.revenue, currency: s.currency } });
  }
  if (L.orders > 0 && L.netProfit < 0) {
    items.push({ code: 'loss_making', severity: 'danger', params: { amount: L.netProfit, currency: s.currency } });
  } else if (L.orders > 0 && L.grossMargin < 15) {
    items.push({ code: 'low_margin', severity: 'warning', params: { margin: L.grossMargin } });
  }
  if (s.receivables.count > 0) {
    items.push({ code: 'receivables', severity: s.receivables.overdue > 0 ? 'warning' : 'info', params: { amount: s.receivables.total, count: s.receivables.count, overdue: s.receivables.overdue, currency: s.currency } });
  }
  if (s.payables.count > 0) {
    items.push({ code: 'payables', severity: 'info', params: { amount: s.payables.total, count: s.payables.count, currency: s.currency } });
  }
  if (L.previous.expenses > 0 && L.changePct.expenses !== null && L.changePct.expenses >= 20 && (L.expenses - L.previous.expenses) > 0) {
    items.push({ code: 'expense_spike', severity: 'warning', params: { pct: L.changePct.expenses, topCategory: L.expensesByCategory[0]?.category || '', currency: s.currency } });
  } else if (L.expenses > 0 && L.expensesByCategory.length > 0) {
    const top = L.expensesByCategory[0];
    const share = Math.round((top.total / L.expenses) * 100);
    items.push({ code: 'top_expense', severity: 'info', params: { category: top.category, amount: top.total, share, currency: s.currency } });
  }
  if (L.revenue > 0 && s.topProducts.length > 0 && s.topProducts[0].revenue / L.revenue > 0.4) {
    items.push({ code: 'concentrated_sales', severity: 'info', params: { product: s.topProducts[0].name, share: Math.round((s.topProducts[0].revenue / L.revenue) * 100) } });
  }
  if (s.counts.slowMovers > 0) {
    items.push({ code: 'slow_movers', severity: 'info', params: { count: s.counts.slowMovers, value: s.slowMovers.reduce((a, p) => a + p.value, 0), names: s.slowMovers.slice(0, 3).map((p) => p.name), currency: s.currency } });
  }
  if (s.counts.products > 0 && L.orders === 0) {
    items.push({ code: 'no_sales', severity: 'info', params: {} });
  }
  if (items.length === 0) {
    items.push({ code: 'healthy', severity: 'positive', params: {} });
  }
  return { items, dataReady: s.counts.products > 0 || s.counts.customers > 0 || L.orders > 0 };
}
