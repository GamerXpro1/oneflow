// Public website: landing, features, pricing.
import { state, saveTheme } from '../store.js';
import { L, toggleLang } from '../i18n.js';
import { html, raw, mount, icon, money } from '../ui.js';

const LOGO = raw(`<span class="logo-mark"><svg viewBox="0 0 48 48" width="22" height="22"><path d="M22.5 17.2l6.2-4.2h3v21.5h-5V21.6l-4.2 2.6z" fill="#fff"/><circle cx="37" cy="11" r="4.5" fill="#e4910f"/></svg></span>`);

export function usdPrice(cents) {
  const amt = cents / 100;
  return `$${Number.isInteger(amt) ? amt : amt.toFixed(2)}`;
}

function themeIcon() {
  return html`<span class="only-light">${icon('moon', 16)}</span><span class="only-dark">${icon('sun', 16)}</span>`;
}

function nav(active) {
  const link = (href, label, key) => html`<a href="${href}" class="${active === key ? 'active' : ''}">${label}</a>`;
  return html`<header class="m-nav">
    <div class="m-nav-inner">
      <a class="m-logo" href="/">${LOGO} 1Flow</a>
      <nav class="m-links" aria-label="${L('Primary', 'Principale')}">
        ${link('/features', L('Features', 'Fonctionnalités'), 'features')}
        ${link('/pricing', L('Pricing', 'Tarifs'), 'pricing')}
      </nav>
      <div class="m-actions">
        <button type="button" class="lang-btn" data-lang>${icon('globe', 14)} ${state.lang === 'fr' ? 'FR' : 'EN'}</button>
        <button type="button" class="theme-btn" data-theme-toggle aria-label="${L('Switch theme', 'Changer de thème')}">${themeIcon()}</button>
        ${state.user
          ? html`<a class="btn btn-primary btn-sm" href="/app/dashboard">${L('Open app', 'Ouvrir l\'app')}</a>`
          : html`<a class="link-quiet hide-mobile" href="/login">${L('Sign in', 'Connexion')}</a>
                 <a class="btn btn-primary btn-sm hide-mobile" href="/register">${L('Start free', 'Commencer gratuitement')}</a>`}
        <button type="button" class="m-burger" data-burger aria-label="${L('Menu', 'Menu')}">${icon('menu', 20)}</button>
      </div>
    </div>
    <div class="m-mobile" id="m-mobile">
      <a href="/features">${L('Features', 'Fonctionnalités')}</a>
      <a href="/pricing">${L('Pricing', 'Tarifs')}</a>
      ${state.user
        ? html`<a href="/app/dashboard">${L('Open app', 'Ouvrir l\'app')}</a>`
        : html`<a href="/login">${L('Sign in', 'Connexion')}</a><a href="/register"><strong>${L('Start free', 'Commencer gratuitement')}</strong></a>`}
    </div>
  </header>`;
}

function footer() {
  return html`<footer class="m-footer">
    <div class="m-footer-inner">
      <div class="foot-brand">
        <a class="m-logo" href="/">${LOGO} 1Flow</a>
        <p>${L('Your Business. Under Control. One fast workspace for sales, stock, cash and decisions — made for merchants in Africa and beyond.', 'Votre boutique. Sous contrôle. Un espace rapide pour les ventes, le stock, la trésorerie et vos décisions — pensé pour les commerçants en Afrique et ailleurs.')}</p>
      </div>
      <div>
        <h4>${L('Product', 'Produit')}</h4>
        <a href="/features">${L('Features', 'Fonctionnalités')}</a>
        <a href="/pricing">${L('Pricing', 'Tarifs')}</a>
        <a href="/register">${L('Create an account', 'Créer un compte')}</a>
        <a href="/login">${L('Sign in', 'Connexion')}</a>
      </div>
      <div>
        <h4>${L('Modules', 'Modules')}</h4>
        <a href="/features">${L('Point of Sale', 'Caisse')}</a>
        <a href="/features">${L('Inventory', 'Stock')}</a>
        <a href="/features">${L('Finance & reports', 'Finance et rapports')}</a>
        <a href="/features">${L('AI assistant', 'Assistant IA')}</a>
      </div>
      <div>
        <h4>${L('Good to know', 'Bon à savoir')}</h4>
        <a href="/pricing">${L('14-day free trial', 'Essai gratuit de 14 jours')}</a>
        <a href="/pricing">${L('English & French', 'Anglais et français')}</a>
        <a href="/pricing">${L('40+ currencies', 'Plus de 40 devises')}</a>
        <a href="/pricing">${L('Mobile Money & cards', 'Mobile Money et cartes')}</a>
      </div>
    </div>
    <div class="m-footer-bottom">
      <span>© ${new Date().getFullYear()} 1Flow. ${L('All rights reserved.', 'Tous droits réservés.')}</span>
      <span>${L('Not a certified accounting service. Built for everyday business management.', 'Service de gestion courant, non certifié comptabilité.')}</span>
    </div>
  </footer>`;
}

function mockDashboard() {
  return html`<div class="mock" aria-hidden="true">
    <div class="mock-bar"><i></i><i></i><i></i><span class="mock-url">app.1flow.com</span></div>
    <div class="mock-body">
      <div class="mock-side"><span class="ms-logo"></span><i class="on"></i><i></i><i></i><i></i><i></i><i></i></div>
      <div class="mock-main">
        <div class="mock-title"><b>${L('Boutique Élégance', 'Boutique Élégance')}</b><span>${L('Last 30 days', '30 derniers jours')}</span></div>
        <div class="mock-kpis">
          <div class="mock-kpi"><span>${L('Revenue', 'Chiffre d\'affaires')}</span><b>1 284 500 F</b><em>▲ 14%</em></div>
          <div class="mock-kpi"><span>${L('Gross profit', 'Bénéfice brut')}</span><b>412 000 F</b><em>▲ 9%</em></div>
          <div class="mock-kpi"><span>${L('Sales', 'Ventes')}</span><b>47</b><em>${L('avg 27 300 F', 'panier 27 300 F')}</em></div>
        </div>
        <div class="mock-chart">
          <div class="mock-chart-head"><span>${L('Sales trend', 'Tendance des ventes')}</span><span>FCFA</span></div>
          <svg class="mock-svg" viewBox="0 0 400 110" preserveAspectRatio="none">
            <defs><linearGradient id="mg" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#0c6b54" stop-opacity=".3"/><stop offset="100%" stop-color="#0c6b54" stop-opacity="0"/></linearGradient></defs>
            <path d="M0,88 C30,80 45,62 70,68 C95,74 110,44 140,50 C170,56 185,34 215,40 C245,46 260,26 290,32 C320,38 340,16 370,22 L400,14 L400,110 L0,110 Z" fill="url(#mg)"/>
            <path d="M0,88 C30,80 45,62 70,68 C95,74 110,44 140,50 C170,56 185,34 215,40 C245,46 260,26 290,32 C320,38 340,16 370,22 L400,14" fill="none" stroke="#0c6b54" stroke-width="3" stroke-linecap="round"/>
          </svg>
        </div>
        <div class="mock-rows">
          <div class="mock-row"><span><i></i> ${L('Pagne wax 6 yards', 'Pagne wax 6 yards')} × 2</span><b>36 000 F</b></div>
          <div class="mock-row"><span><i></i> ${L('Tissu bazin riche', 'Tissu bazin riche')} × 1</span><b>20 000 F</b></div>
          <div class="mock-row"><span><i></i> ${L('Sac à main cuir', 'Sac à main cuir')} × 1</span><b>32 000 F</b></div>
        </div>
      </div>
    </div>
  </div>`;
}

function planCards(compact = false) {
  const plans = state.meta?.plans || [];
  return plans.map((p) => {
    const featured = p.id === 'professional';
    const limitLine = (label, value) => html`<li>${icon('check', 16)}<span>${label}: <strong>${value}</strong></span></li>`;
    const feat = (f) => html`<li>${icon('check', 16)}<span>${f}</span></li>`;
    return html`<div class="plan-card ${featured ? 'featured' : ''}">
      ${featured ? html`<span class="plan-tag">${L('Most popular', 'Le plus choisi')}</span>` : ''}
      <div class="plan-name">${p.name}</div>
      <div class="plan-tagline">${planTagline(p.id)}</div>
      <div class="plan-price"><b>${usdPrice(p.prices.monthly)}</b><span>${L('/ month', '/ mois')}</span></div>
      <div class="plan-yearly">${p.prices.yearly ? L(`or ${usdPrice(p.prices.yearly)} / year — 2 months free`, `ou ${usdPrice(p.prices.yearly)} / an — 2 mois offerts`) : L('Free forever', 'Gratuit pour toujours')}</div>
      <a class="btn ${featured ? 'btn-primary' : 'btn-secondary'} btn-block" href="/register?plan=${p.id}">${p.id === 'free' ? L('Start free', 'Commencer gratuitement') : L('Start 14-day trial', 'Essai gratuit de 14 jours')}</a>
      <ul class="plan-list">
        ${limitLine(L('Products', 'Produits'), p.limits.products.toLocaleString('en-US'))}
        ${limitLine(L('Stores', 'Boutiques'), p.limits.stores)}
        ${limitLine(L('Team members', 'Membres de l\'équipe'), p.limits.members)}
        ${limitLine(L('AI messages / month', 'Messages IA / mois'), p.limits.ai)}
        ${!compact ? p.features.map((f) => feat(featureLabel(f))) : ''}
        ${p.id === 'free' ? html`<li class="off">${icon('x', 16)}<span>${L('Advanced reports & CSV export', 'Rapports avancés et export CSV')}</span></li>` : ''}
      </ul>
    </div>`;
  });
}

function planTagline(id) {
  return {
    free: L('Start organizing your shop', 'Commencez à organiser votre boutique'),
    starter: L('For a single shop going digital', 'Pour une boutique qui se digitalise'),
    professional: L('For growing shops with a team', 'Pour les boutiques en croissance avec une équipe'),
    business: L('For multi-boutique businesses', 'Pour les entreprises multi-boutiques')
  }[id] || '';
}

function featureLabel(f) {
  return {
    'reports.advanced': L('Advanced reports & period comparisons', 'Rapports avancés et comparaisons de périodes'),
    'export.csv': L('CSV export (sales, stock, customers)', 'Export CSV (ventes, stock, clients)'),
    transfers: L('Stock transfers between stores', 'Transferts de stock entre boutiques'),
    branding: L('Logo & receipt branding', 'Logo et personnalisation des tickets'),
    api: L('Public API access', 'Accès API publique')
  }[f] || f;
}

/* ----------------------------- Landing ----------------------------- */

function landing() {
  return html`<div class="marketing">
    ${nav('landing')}
    <section class="hero">
      <div class="hero-inner">
        <div class="hero-copy">
          <span class="eyebrow">${icon('star', 13)}${L('Business management built for African merchants', 'La gestion pensée pour les commerçants africains')}</span>
          <h1>${L('Your business.', 'Votre boutique.')}<br><span class="hl">${L('Under control.', 'Sous contrôle.')}</span></h1>
          <p class="hero-lead">${L('1Flow brings sales, stock, orders, customers, suppliers and cash into one fast workspace. Sell in seconds, know your real profit, and decide with confidence.', '1Flow réunit ventes, stock, commandes, clients, fournisseurs et trésorerie dans un seul espace rapide. Vendez en quelques secondes, connaissez votre vrai bénéfice et décidez sereinement.')}</p>
          <div class="hero-cta">
            <a class="btn btn-primary btn-lg" href="/register">${L('Start free for 14 days', 'Essai gratuit de 14 jours')} ${icon('arrowRight', 17)}</a>
            <a class="btn btn-secondary btn-lg" href="/pricing">${L('See pricing', 'Voir les tarifs')}</a>
          </div>
          <div class="hero-trust">
            <span>${icon('check', 16)} ${L('No card required', 'Sans carte bancaire')}</span>
            <span>${icon('check', 16)} ${L('English & French', 'Français et anglais')}</span>
            <span>${icon('check', 16)} ${L('Cash, Mobile Money, cards', 'Espèces, Mobile Money, cartes')}</span>
            <span>${icon('check', 16)} ${L('FCFA, Naira, Cedi, Euro…', 'FCFA, Naira, Cedi, Euro…')}</span>
          </div>
        </div>
        <div class="hero-visual">
          ${mockDashboard()}
          <div class="mock-float">${icon('alert', 20)}<span>${L('3 products need restocking before the weekend.', '3 produits à réapprovisionner avant le week-end.')}</span></div>
        </div>
      </div>
    </section>

    <section class="section tight">
      <div class="section-head center">
        <span class="eyebrow">${L('Why merchants choose 1Flow', 'Pourquoi les commerçants choisissent 1Flow')}</span>
        <h2>${L('Less admin. More selling.', 'Moins d\'administratif. Plus de ventes.')}</h2>
        <p>${L('Most tools are either too complex or too simple. 1Flow covers daily shop operations end to end — and stays fast enough to use on a busy Saturday.', 'La plupart des outils sont trop complexes ou trop limités. 1Flow couvre toute l\'exploitation quotidienne d\'une boutique — et reste assez rapide pour un samedi chargé.')}</p>
      </div>
      <div class="feature-grid">
        <div class="feature-card">
          <div class="feature-ico">${icon('pos', 21)}</div>
          <h3>${L('Checkout that keeps up', 'Une caisse qui suit le rythme')}</h3>
          <p>${L('A fast POS with barcode search, keyboard shortcuts, discounts, split payments, change calculation and printable receipts. Works on a laptop, tablet or phone.', 'Une caisse rapide avec recherche code-barres, raccourcis clavier, remises, paiements multiples, rendu de monnaie et tickets imprimables. Sur ordinateur, tablette ou téléphone.')}</p>
        </div>
        <div class="feature-card">
          <div class="feature-ico accent">${icon('inventory', 21)}</div>
          <h3>${L('Stock you can trust', 'Un stock fiable')}</h3>
          <p>${L('Every sale, return, purchase and transfer updates stock with a full movement history. Low-stock alerts tell you what to reorder before you run out.', 'Chaque vente, retour, achat et transfert met à jour le stock avec un historique complet. Les alertes vous disent quoi commander avant la rupture.')}</p>
        </div>
        <div class="feature-card">
          <div class="feature-ico info">${icon('wallet', 21)}</div>
          <h3>${L('Profit you can see clearly', 'Un bénéfice enfin clair')}</h3>
          <p>${L('Revenue, cost of goods, gross profit, expenses and estimated net profit are separated and explained. You always know what the shop really earned.', 'Chiffre d\'affaires, coût des marchandises, marge brute, dépenses et bénéfice net estimé sont séparés et expliqués. Vous savez toujours ce que la boutique a vraiment gagné.')}</p>
        </div>
      </div>
    </section>

    <section class="section" id="modules">
      <div class="section-head">
        <span class="eyebrow">${L('One connected platform', 'Une plateforme connectée')}</span>
        <h2>${L('Everything a shop runs on, in one place', 'Tout ce qui fait tourner une boutique, au même endroit')}</h2>
        <p>${L('Each module shares the same products, customers and cash — no double entry, no spreadsheets to reconcile.', 'Chaque module partage les mêmes produits, clients et encaissements — pas de double saisie, pas de tableur à réconcilier.')}</p>
      </div>
      <div class="feature-grid">
        ${moduleCard('dashboard', L('Business dashboard', 'Tableau de bord'), L('Sales, orders, expenses, estimated profit, stock alerts, trends and recent activity for any period — all from your real data.', 'Ventes, commandes, dépenses, bénéfice estimé, alertes de stock, tendances et activité récente sur toute période — à partir de vos vraies données.'), '')}
        ${moduleCard('products', L('Products & inventory', 'Produits et stock'), L('Categories, SKU and barcodes, purchase and selling prices, variants, images, suppliers, stock adjustments and valuation. Import and export in CSV.', 'Catégories, SKU et codes-barres, prix d\'achat et de vente, variantes, images, fournisseurs, ajustements et valorisation du stock. Import et export CSV.'), 'accent')}
        ${moduleCard('orders', L('Sales & orders', 'Ventes et commandes'), L('POS sales, WhatsApp and phone orders, credit sales with customer balances, refunds with automatic restocking, printable invoices and receipts.', 'Ventes en caisse, commandes WhatsApp et téléphone, ventes à crédit avec solde client, remboursements avec retour en stock, factures et tickets imprimables.'), '')}
        ${moduleCard('customers', L('Customers', 'Clients'), L('Profiles, purchase history, total spent, outstanding balances, notes and segments — VIP, new or with a balance. Share receipts on WhatsApp.', 'Fiches, historique d\'achats, total dépensé, soldes impayés, notes et segments — VIP, nouveaux ou avec solde. Partagez les tickets sur WhatsApp.'), 'info')}
        ${moduleCard('purchases', L('Suppliers & purchasing', 'Fournisseurs et achats'), L('Purchase orders, partial or full receiving, average cost updates, supplier balances and payments. Restock from the right supplier at the right cost.', 'Bons de commande, réception partielle ou totale, mise à jour du coût d\'achat, soldes et paiements fournisseurs. Réapprovisionnez au bon prix.'), '')}
        ${moduleCard('reports', L('Finance & reports', 'Finance et rapports'), L('Expenses by category, cash flow, payment records, best sellers, slow movers, product profitability, customer insights, period comparisons and CSV exports.', 'Dépenses par catégorie, trésorerie, paiements, meilleures ventes, produits lents, rentabilité par produit, analyse clients, comparaisons de périodes et exports CSV.'), 'purple')}
        ${moduleCard('stores', L('Multi-boutique & team', 'Multi-boutiques et équipe'), L('Separate stock per store, store comparisons, stock transfers and role-based access for owners, managers, cashiers and inventory staff.', 'Stock séparé par boutique, comparaison des boutiques, transferts de stock et accès par rôle : propriétaire, gérant, caissier, gestionnaire de stock.'), '')}
        ${moduleCard('assistant', L('AI assistant', 'Assistant IA'), L('Ask questions in plain language: sales, profit, stock to reorder, unpaid balances. It uses only your authorized data — and works even without an external AI provider.', 'Posez vos questions en langage naturel : ventes, bénéfice, stock à commander, impayés. Il n\'utilise que vos données autorisées — et fonctionne même sans fournisseur IA externe.'), 'accent')}
        ${moduleCard('lock', L('Security & reliability', 'Sécurité et fiabilité'), L('Hashed passwords, server-side permissions, strict isolation between businesses, validated inputs and daily backup tooling. Your data stays yours.', 'Mots de passe hachés, permissions côté serveur, isolation stricte entre entreprises, entrées validées et sauvegardes quotidiennes. Vos données restent les vôtres.'), 'info')}
      </div>
    </section>

    <section class="section" style="padding-top:10px">
      <div class="split">
        <div class="split-copy">
          <span class="eyebrow">${L('Point of Sale', 'Caisse')}</span>
          <h2>${L('Sell in seconds. Even on a busy day.', 'Vendez en quelques secondes. Même les jours chargés.')}</h2>
          <p>${L('Your cashier searches a product, taps it into the cart and takes payment. Cash, Mobile Money, card or credit — split payments included. Change is calculated automatically and the receipt is ready to print.', 'Le caissier cherche un produit, l\'ajoute au panier et encaisse. Espèces, Mobile Money, carte ou crédit — paiements mixtes inclus. La monnaie est calculée automatiquement et le ticket est prêt à imprimer.')}</p>
          <ul class="check-list">
            <li>${icon('check', 17)}<span>${L('Barcode field ready for USB scanners', 'Champ code-barres prêt pour les lecteurs USB')}</span></li>
            <li>${icon('check', 17)}<span>${L('Line and order discounts, tax added or included', 'Remises ligne et commande, taxe ajoutée ou incluse')}</span></li>
            <li>${icon('check', 17)}<span>${L('Stock checked before every sale — never oversell', 'Stock vérifié avant chaque vente — jamais de survente')}</span></li>
            <li>${icon('check', 17)}<span>${L('Refunds with optional restocking and cash tracking', 'Remboursements avec retour en stock optionnel et suivi de caisse')}</span></li>
          </ul>
          <div class="mt-3"><a class="btn btn-primary" href="/register">${L('Try the POS', 'Essayer la caisse')}</a></div>
        </div>
        <div class="split-visual">
          <div class="panel-visual">
            <div class="ai-demo">
              <div class="ai-bubble bot" style="max-width:100%;background:var(--surface);border:1px solid var(--line);padding:14px">
                <div class="row between" style="margin-bottom:10px"><strong>${L('Cart — 3 items', 'Panier — 3 articles')}</strong><span class="badge tone-brand">${L('Cash', 'Espèces')}</span></div>
                <div class="list-row" style="padding:8px 0"><span class="lr-main"><span class="lr-title">Pagne wax 6 yards</span><span class="lr-sub">× 2 · 18 000 FCFA</span></span><b>36 000 FCFA</b></div>
                <div class="list-row" style="padding:8px 0"><span class="lr-main"><span class="lr-title">Tissu bazin riche</span><span class="lr-sub">× 1 · 20 000 FCFA</span></span><b>20 000 FCFA</b></div>
                <div class="list-row" style="padding:8px 0;border-bottom:0"><span class="lr-main"><span class="lr-title">Savon noir gommant</span><span class="lr-sub">× 3 · 3 500 FCFA</span></span><b>10 500 FCFA</b></div>
                <div class="tot-row total" style="display:flex;justify-content:space-between;margin-top:8px;padding-top:10px;border-top:1px dashed var(--line)"><span>${L('Total', 'Total')}</span><span>66 500 FCFA</span></div>
                <div class="row between" style="margin-top:10px;color:var(--success);font-weight:700"><span>${L('Cash received', 'Reçu')} 70 000 FCFA</span><span>${L('Change', 'Monnaie')} 3 500 FCFA</span></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="section" style="padding-top:20px">
      <div class="split reverse">
        <div class="split-copy">
          <span class="eyebrow">${L('AI Assistant', 'Assistant IA')}</span>
          <h2>${L('Ask your business a question. Get a real answer.', 'Posez une question à votre boutique. Obtenez une vraie réponse.')}</h2>
          <p>${L('The 1Flow assistant reads your actual sales, stock and expenses. Ask in English or French what sold best this month, which products risk a stock-out, or how much customers still owe you.', 'L\'assistant 1Flow lit vos vraies ventes, votre stock et vos dépenses. Demandez en français ou en anglais ce qui s\'est le mieux vendu ce mois-ci, quels produits risquent la rupture, ou combien les clients vous doivent encore.')}</p>
          <ul class="check-list">
            <li>${icon('check', 17)}<span>${L('Answers only from your authorized business data', 'Répond uniquement à partir de vos données autorisées')}</span></li>
            <li>${icon('check', 17)}<span>${L('Automatic insights: low stock, unpaid balances, expense spikes, slow movers', 'Analyses automatiques : stock bas, impayés, hausses de dépenses, produits lents')}</span></li>
            <li>${icon('check', 17)}<span>${L('Bring your own AI provider, or use the built-in analytics engine for free', 'Connectez votre propre fournisseur IA, ou utilisez le moteur d\'analyse intégré gratuitement')}</span></li>
          </ul>
        </div>
        <div class="split-visual">
          <div class="panel-visual">
            <div class="ai-demo">
              <div class="ai-bubble user">${L('Which products should I restock before the weekend?', 'Quels produits dois-je réapprovisionner avant le week-end ?')}</div>
              <div class="ai-bubble bot">${L('Stock — current state (11 active products)\n• Out of stock: Bracelet perles\n• Low stock: Chemise homme lin (3), Huile de coco 250ml (2)\n• Stock value: 1 250 000 FCFA at cost.\nTip: do not restock slow movers first.', 'Stock — état actuel (11 produits actifs)\n• En rupture : Bracelet perles\n• Stock bas : Chemise homme lin (3), Huile de coco 250ml (2)\n• Valeur du stock : 1 250 000 FCFA au coût.\nConseil : ne réapprovisionnez pas d\'abord les produits lents.')}</div>
              <div class="insight"><span class="ico">${icon('alert', 17)}</span><span>${L('2 products are out of stock and 3 are low. Plan a restock this week.', '2 produits sont en rupture et 3 sont en stock bas. Prévoyez un réassort cette semaine.')}</span></div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="band">
      <div class="band-inner">
        <div>
          <h2>${L('Built for the way commerce works here', 'Pensé pour le commerce d\'ici')}</h2>
          <p>${L('Choose your country, currency and time zone at sign-up. Prices in West and Central African CFA, Naira, Cedi, Shilling, Rand, Euro or Dollar. Cash and Mobile Money are first-class payment methods, not afterthoughts.', 'Choisissez votre pays, votre devise et votre fuseau horaire à l\'inscription. Prix en franc CFA, Naira, Cedi, Shilling, Rand, Euro ou Dollar. Espèces et Mobile Money sont des moyens de paiement de premier rang.')}</p>
          <div class="hero-cta mt-3" style="margin-top:22px">
            <a class="btn btn-primary btn-lg" href="/register">${L('Create your business in 2 minutes', 'Créez votre entreprise en 2 minutes')}</a>
            <a class="btn btn-secondary btn-lg" href="/features">${L('Explore all features', 'Toutes les fonctionnalités')}</a>
          </div>
        </div>
        <div class="band-stats">
          <div class="band-stat"><b>14</b><span>${L('days free trial — all Professional features', 'jours d\'essai — toutes les options Professional')}</span></div>
          <div class="band-stat"><b>40+</b><span>${L('currencies supported out of the box', 'devises prises en charge dès le départ')}</span></div>
          <div class="band-stat"><b>2</b><span>${L('languages: English & French', 'langues : français et anglais')}</span></div>
          <div class="band-stat"><b>0</b><span>${L('setup fees. Start on the Free plan.', 'frais d\'installation. Commencez avec le forfait Gratuit.')}</span></div>
        </div>
      </div>
    </section>

    <section class="section" id="pricing">
      <div class="section-head center">
        <span class="eyebrow">${L('Simple pricing', 'Des tarifs simples')}</span>
        <h2>${L('Start free. Upgrade when your shop grows.', 'Commencez gratuitement. Passez à la vitesse supérieure avec votre boutique.')}</h2>
        <p>${L('Every new business gets a 14-day Professional trial. Prices in USD, billed monthly or yearly. No hidden fees.', 'Chaque nouvelle entreprise bénéficie de 14 jours d\'essai Professional. Tarifs en USD, facturés mensuellement ou annuellement. Sans frais cachés.')}</p>
      </div>
      <div class="pricing-grid">${planCards(true)}</div>
      <p class="center small muted mt-3">${L('Need details? ', 'Besoin de détails ? ')}<a href="/pricing">${L('Compare plans', 'Comparer les forfaits')}</a></p>
    </section>

    <section class="section" style="padding-top:8px">
      <div class="section-head center">
        <span class="eyebrow">${L('Getting started', 'Premiers pas')}</span>
        <h2>${L('From opening the site to your first receipt', 'De l\'ouverture du site à votre premier ticket')}</h2>
      </div>
      <div class="step-grid">
        <div class="step"><div class="step-num">1</div><h3>${L('Create your account', 'Créez votre compte')}</h3><p>${L('Email and password. Choose your language. No card required.', 'Email et mot de passe. Choisissez votre langue. Sans carte bancaire.')}</p></div>
        <div class="step"><div class="step-num">2</div><h3>${L('Set up your business', 'Configurez votre entreprise')}</h3><p>${L('Name, country, currency, tax rate and your first store.', 'Nom, pays, devise, taux de taxe et votre première boutique.')}</p></div>
        <div class="step"><div class="step-num">3</div><h3>${L('Add your products', 'Ajoutez vos produits')}</h3><p>${L('Manually or with a CSV import. Set prices, costs and stock alerts.', 'Manuellement ou par import CSV. Définissez prix, coûts et seuils d\'alerte.')}</p></div>
        <div class="step"><div class="step-num">4</div><h3>${L('Sell and follow your cash', 'Vendez et suivez votre caisse')}</h3><p>${L('Open the POS, record sales, track stock and watch your real profit.', 'Ouvrez la caisse, enregistrez vos ventes, suivez le stock et votre vrai bénéfice.')}</p></div>
      </div>
    </section>

    <section class="section" style="padding-top:10px">
      <div class="section-head center">
        <span class="eyebrow">${L('Questions', 'Questions')}</span>
        <h2>${L('Frequently asked questions', 'Questions fréquentes')}</h2>
      </div>
      <div class="faq">
        ${faqItem(L('Does 1Flow work on a phone?', '1Flow fonctionne-t-il sur téléphone ?'), L('Yes. 1Flow runs in any modern browser on a phone, tablet or computer. The interface adapts to small screens and the POS works with touch.', 'Oui. 1Flow fonctionne dans tout navigateur moderne sur téléphone, tablette ou ordinateur. L\'interface s\'adapte aux petits écrans et la caisse fonctionne au tactile.'))}
        ${faqItem(L('Can I manage several shops?', 'Puis-je gérer plusieurs boutiques ?'), L('Yes. Each store has its own stock and sales. Compare store performance and transfer stock between stores on Professional and Business plans.', 'Oui. Chaque boutique a son propre stock et ses ventes. Comparez les performances et transférez du stock entre boutiques avec les forfaits Professional et Business.'))}
        ${faqItem(L('Which currencies and payment methods are supported?', 'Quelles devises et quels moyens de paiement sont pris en charge ?'), L('Over 40 currencies including the West and Central African CFA franc, Naira, Cedi, Shilling, Rand, Euro and Dollar. Sales can be paid by cash, Mobile Money, card, bank transfer or store credit.', 'Plus de 40 devises dont le franc CFA d\'Afrique de l\'Ouest et d\'Afrique centrale, le Naira, le Cedi, le Shilling, le Rand, l\'Euro et le Dollar. Les ventes acceptent espèces, Mobile Money, carte, virement ou crédit boutique.'))}
        ${faqItem(L('Is 1Flow certified accounting software?', '1Flow est-il un logiciel de comptabilité certifié ?'), L('No. 1Flow is a business management platform. It clearly separates revenue, cost of goods, gross profit, expenses and estimated net profit so you can steer your shop, but it does not replace a certified accountant for legal or tax filings.', 'Non. 1Flow est une plateforme de gestion d\'entreprise. Elle distingue clairement chiffre d\'affaires, coût des marchandises, marge brute, dépenses et bénéfice net estimé pour piloter votre boutique, mais ne remplace pas un comptable certifié pour vos obligations légales ou fiscales.'))}
        ${faqItem(L('How does the AI assistant work without an AI provider?', 'Comment fonctionne l\'assistant IA sans fournisseur IA ?'), L('1Flow includes a built-in analytics engine that answers your questions using real calculations on your data. You can connect an external AI provider (OpenAI-compatible or Anthropic) in the server configuration for richer conversation.', '1Flow inclut un moteur d\'analyse intégré qui répond à vos questions à partir de calculs réels sur vos données. Vous pouvez connecter un fournisseur IA externe (compatible OpenAI ou Anthropic) dans la configuration serveur pour une conversation enrichie.'))}
        ${faqItem(L('Can I export my data?', 'Puis-je exporter mes données ?'), L('Yes. Products, sales, inventory, customers and product performance can be exported as CSV for spreadsheets or backups (Starter plan and above for exports; products CSV export requires the same).', 'Oui. Produits, ventes, stock, clients et performances peuvent être exportés en CSV pour tableurs ou sauvegardes (à partir du forfait Starter).'))}
        ${faqItem(L('What happens after the 14-day trial?', 'Que se passe-t-il après l\'essai de 14 jours ?'), L('Your business moves to the Free plan with its limits unless you chose a paid plan. Your data stays intact and you can upgrade at any time.', 'Votre entreprise passe au forfait Gratuit avec ses limites sauf si vous avez choisi un forfait payant. Vos données restent intactes et vous pouvez passer à un forfait supérieur à tout moment.'))}
      </div>
    </section>

    ${footer()}
  </div>`;
}

function moduleCard(ico, title, text, tone) {
  return html`<div class="feature-card">
    <div class="feature-ico ${tone}">${icon(ico, 21)}</div>
    <h3>${title}</h3>
    <p>${text}</p>
  </div>`;
}
function faqItem(q, a) {
  return html`<details><summary>${q}</summary><p>${a}</p></details>`;
}

/* ----------------------------- Features page ----------------------------- */

function features() {
  return html`<div class="marketing">
    ${nav('features')}
    <section class="hero">
      <div class="hero-inner" style="grid-template-columns:1fr;padding-bottom:22px">
        <div class="hero-copy" style="max-width:760px">
          <span class="eyebrow">${L('Features', 'Fonctionnalités')}</span>
          <h1 style="font-size:clamp(32px,4.4vw,50px)">${L('Everything your shop needs to sell, count and grow.', 'Tout ce dont votre boutique a besoin pour vendre, compter et grandir.')}</h1>
          <p class="hero-lead">${L('1Flow modules are connected: one product catalog, one customer list, one source of truth for cash and stock.', 'Les modules 1Flow sont connectés : un catalogue produit, une liste clients, une seule source de vérité pour la caisse et le stock.')}</p>
          <div class="hero-cta"><a class="btn btn-primary btn-lg" href="/register">${L('Start free trial', 'Démarrer l\'essai gratuit')}</a><a class="btn btn-secondary btn-lg" href="/pricing">${L('See pricing', 'Voir les tarifs')}</a></div>
        </div>
      </div>
    </section>

    <section class="section" style="padding-top:30px">
      <div class="feature-grid">
        <div class="feature-card">
          <div class="feature-ico">${icon('dashboard', 21)}</div>
          <h3>${L('Business dashboard', 'Tableau de bord')}</h3>
          <ul>
            <li>${L('Total sales, revenue, orders and average basket', 'Total des ventes, chiffre d\'affaires, commandes et panier moyen')}</li>
            <li>${L('Cost of goods, gross profit, expenses and estimated net profit', 'Coût des marchandises, marge brute, dépenses et bénéfice net estimé')}</li>
            <li>${L('Sales trend chart for the selected period', 'Courbe des ventes sur la période choisie')}</li>
            <li>${L('Stock alerts, pending orders, unpaid balances and trial reminders', 'Alertes de stock, commandes en attente, impayés et rappels d\'essai')}</li>
            <li>${L('Recent transactions and activity feed', 'Transactions récentes et journal d\'activité')}</li>
          </ul>
        </div>
        <div class="feature-card">
          <div class="feature-ico accent">${icon('pos', 21)}</div>
          <h3>${L('Sales & Point of Sale', 'Ventes et caisse')}</h3>
          <ul>
            <li>${L('Fast search by name, SKU or barcode', 'Recherche rapide par nom, SKU ou code-barres')}</li>
            <li>${L('Product variants (size, colour) with own price and stock', 'Variantes (taille, couleur) avec prix et stock propres')}</li>
            <li>${L('Line discounts, order discount, configurable tax', 'Remises ligne et commande, taxe configurable')}</li>
            <li>${L('Split payments: cash, Mobile Money, card, bank transfer, credit', 'Paiements mixtes : espèces, Mobile Money, carte, virement, crédit')}</li>
            <li>${L('Automatic change, printable receipt, WhatsApp sharing', 'Monnaie automatique, ticket imprimable, partage WhatsApp')}</li>
          </ul>
        </div>
        <div class="feature-card">
          <div class="feature-ico info">${icon('inventory', 21)}</div>
          <h3>${L('Products & inventory', 'Produits et stock')}</h3>
          <ul>
            <li>${L('Categories, SKU, barcode, images, purchase and selling prices', 'Catégories, SKU, code-barres, images, prix d\'achat et de vente')}</li>
            <li>${L('Stock per store, adjustments with reason and full history', 'Stock par boutique, ajustements motivés et historique complet')}</li>
            <li>${L('Low-stock alerts per product', 'Alertes de stock bas par produit')}</li>
            <li>${L('Inventory valuation at cost and retail', 'Valorisation du stock au coût et au prix de vente')}</li>
            <li>${L('CSV product import and export', 'Import et export CSV des produits')}</li>
          </ul>
        </div>
        <div class="feature-card">
          <div class="feature-ico">${icon('orders', 21)}</div>
          <h3>${L('Orders', 'Commandes')}</h3>
          <ul>
            <li>${L('POS sales and manual orders (phone, WhatsApp, online-ready)', 'Ventes caisse et commandes manuelles (téléphone, WhatsApp, prêt pour le online)')}</li>
            <li>${L('Pending → completed → refunded workflow', 'Cycle en attente → terminée → remboursée')}</li>
            <li>${L('Partial payments and credit sales balances', 'Paiements partiels et soldes des ventes à crédit')}</li>
            <li>${L('Refunds with optional restocking', 'Remboursements avec retour en stock optionnel')}</li>
            <li>${L('Print-ready receipt and invoice', 'Ticket et facture prêts à imprimer')}</li>
          </ul>
        </div>
        <div class="feature-card">
          <div class="feature-ico purple">${icon('customers', 21)}</div>
          <h3>${L('Customers & suppliers', 'Clients et fournisseurs')}</h3>
          <ul>
            <li>${L('Customer profiles, notes, purchase history and total spent', 'Fiches clients, notes, historique et total dépensé')}</li>
            <li>${L('Outstanding balance per customer', 'Solde impayé par client')}</li>
            <li>${L('Segments: VIP, new, with balance', 'Segments : VIP, nouveaux, avec solde')}</li>
            <li>${L('Supplier profiles, purchase orders and balances', 'Fiches fournisseurs, bons de commande et soldes')}</li>
            <li>${L('Receive stock fully or partially, pay suppliers over time', 'Réception totale ou partielle, paiement échelonné des fournisseurs')}</li>
          </ul>
        </div>
        <div class="feature-card">
          <div class="feature-ico accent">${icon('wallet', 21)}</div>
          <h3>${L('Finance & reports', 'Finance et rapports')}</h3>
          <ul>
            <li>${L('Revenue, gross profit, expenses, net profit — clearly separated', 'Chiffre d\'affaires, marge brute, dépenses, bénéfice net — clairement séparés')}</li>
            <li>${L('Expense categories, store and payment method', 'Catégories de dépenses, boutique et moyen de paiement')}</li>
            <li>${L('Cash flow and payment records', 'Trésorerie et journal des paiements')}</li>
            <li>${L('Best sellers, slow movers, product profitability, customer insights', 'Meilleures ventes, produits lents, rentabilité produit, analyse clients')}</li>
            <li>${L('Period comparisons and CSV export', 'Comparaisons de périodes et export CSV')}</li>
          </ul>
        </div>
        <div class="feature-card">
          <div class="feature-ico info">${icon('stores', 21)}</div>
          <h3>${L('Multi-store & team', 'Multi-boutiques et équipe')}</h3>
          <ul>
            <li>${L('Independent stock and sales per store', 'Stock et ventes indépendants par boutique')}</li>
            <li>${L('Store performance comparison', 'Comparaison des performances des boutiques')}</li>
            <li>${L('Stock transfers between stores (Professional+)', 'Transferts de stock entre boutiques (Professional+)')}</li>
            <li>${L('Roles: owner, admin, manager, cashier, inventory, employee', 'Rôles : propriétaire, admin, gérant, caissier, stock, employé')}</li>
            <li>${L('Sensitive finance hidden from cashiers', 'Finances sensibles masquées aux caissiers')}</li>
          </ul>
        </div>
        <div class="feature-card">
          <div class="feature-ico accent">${icon('assistant', 21)}</div>
          <h3>${L('AI assistant & insights', 'Assistant IA et analyses')}</h3>
          <ul>
            <li>${L('Natural-language business questions in English or French', 'Questions en langage naturel en français ou en anglais')}</li>
            <li>${L('Automatic insights: stock-outs, receivables, expense spikes', 'Analyses automatiques : ruptures, impayés, hausses de dépenses')}</li>
            <li>${L('Provider-independent: local engine by default, external AI optional', 'Indépendant du fournisseur : moteur local par défaut, IA externe en option')}</li>
            <li>${L('Monthly message allowance per plan', 'Quota mensuel de messages selon le forfait')}</li>
          </ul>
        </div>
        <div class="feature-card">
          <div class="feature-ico">${icon('lock', 21)}</div>
          <h3>${L('Platform & security', 'Plateforme et sécurité')}</h3>
          <ul>
            <li>${L('Secure sessions, hashed passwords, server-side validation', 'Sessions sécurisées, mots de passe hachés, validation côté serveur')}</li>
            <li>${L('Strict tenant isolation between businesses', 'Isolation stricte entre entreprises')}</li>
            <li>${L('Bilingual English / French, 40+ currencies, time zones', 'Bilingue français / anglais, plus de 40 devises, fuseaux horaires')}</li>
            <li>${L('Subscriptions, plan limits, invoices and billing history', 'Abonnements, limites de forfait, factures et historique')}</li>
            <li>${L('Backup tooling and easy self-hosting', 'Outil de sauvegarde et auto-hébergement simple')}</li>
          </ul>
        </div>
      </div>
      <div class="center mt-4"><a class="btn btn-primary btn-lg" href="/register">${L('Create your workspace', 'Créer votre espace')}</a></div>
    </section>
    ${footer()}
  </div>`;
}

/* ----------------------------- Pricing page ----------------------------- */

function pricing() {
  let cycle = 'monthly';
  const render = () => {
    const plans = state.meta?.plans || [];
    return html`<div class="marketing">
      ${nav('pricing')}
      <section class="section" style="padding-top:52px;padding-bottom:30px">
        <div class="section-head center">
          <span class="eyebrow">${L('Pricing', 'Tarifs')}</span>
          <h2>${L('Fair prices for every stage of your business', 'Des prix justes pour chaque étape de votre activité')}</h2>
          <p>${L('Start with a 14-day Professional trial. Then choose the plan that fits your shop. Prices are in US dollars; local payment methods are supported at checkout.', 'Commencez par 14 jours d\'essai Professional. Choisissez ensuite le forfait adapté à votre boutique. Les prix sont en dollars US ; les moyens de paiement locaux sont pris en charge au paiement.')}</p>
        </div>
        <div class="center"><div class="billing-toggle" role="tablist">
          <button type="button" data-cycle="monthly" class="${cycle === 'monthly' ? 'active' : ''}">${L('Monthly', 'Mensuel')}</button>
          <button type="button" data-cycle="yearly" class="${cycle === 'yearly' ? 'active' : ''}">${L('Yearly · 2 months free', 'Annuel · 2 mois offerts')}</button>
        </div></div>
        <div class="pricing-grid" id="plan-grid">
          ${plans.map((p) => {
            const price = cycle === 'yearly' ? p.prices.yearly : p.prices.monthly;
            const featured = p.id === 'professional';
            return html`<div class="plan-card ${featured ? 'featured' : ''}">
              ${featured ? html`<span class="plan-tag">${L('Most popular', 'Le plus choisi')}</span>` : ''}
              <div class="plan-name">${p.name}</div>
              <div class="plan-tagline">${planTagline(p.id)}</div>
              <div class="plan-price"><b>${usdPrice(price)}</b><span>${cycle === 'yearly' ? L('/ year', '/ an') : L('/ month', '/ mois')}</span></div>
              <div class="plan-yearly">${p.prices.monthly ? (cycle === 'monthly' ? L(`Billed monthly · or ${usdPrice(p.prices.yearly)} per year`, `Facturé mensuellement · ou ${usdPrice(p.prices.yearly)} par an`) : L(`Equivalent to ${usdPrice(p.prices.monthly)} / month`, `Soit ${usdPrice(p.prices.monthly)} / mois`)) : L('Free forever', 'Gratuit pour toujours')}</div>
              <a class="btn ${featured ? 'btn-primary' : 'btn-secondary'} btn-block" href="/register?plan=${p.id}">${p.id === 'free' ? L('Start free', 'Commencer gratuitement') : L('Start 14-day trial', 'Essai gratuit de 14 jours')}</a>
              <ul class="plan-list">
                <li>${icon('check', 16)}<span>${L('Up to', 'Jusqu\'à')} <strong>${p.limits.products.toLocaleString('en-US')}</strong> ${L('products', 'produits')}</span></li>
                <li>${icon('check', 16)}<span><strong>${p.limits.stores}</strong> ${L('store(s)', 'boutique(s)')}</span></li>
                <li>${icon('check', 16)}<span><strong>${p.limits.members}</strong> ${L('team member(s)', 'membre(s) d\'équipe')}</span></li>
                <li>${icon('check', 16)}<span><strong>${p.limits.ai}</strong> ${L('AI messages / month', 'messages IA / mois')}</span></li>
                ${p.features.map((f) => html`<li>${icon('check', 16)}<span>${featureLabel(f)}</span></li>`)}
                ${p.id === 'free' ? html`<li class="off">${icon('x', 16)}<span>${L('Advanced reports, comparisons & CSV export', 'Rapports avancés, comparaisons et export CSV')}</span></li>` : ''}
              </ul>
            </div>`;
          })}
        </div>
        <p class="center small muted mt-2">${L('Prices exclude local taxes. Payment: bank transfer or Mobile Money (manual confirmation), or card / Mobile Money checkout when Paystack is enabled on this installation.', 'Prix hors taxes locales. Paiement : virement ou Mobile Money (confirmation manuelle), ou carte / Mobile Money quand Paystack est activé sur cette installation.')}</p>
      </section>

      <section class="section" style="padding-top:16px">
        <div class="section-head center"><h2>${L('Compare plans', 'Comparer les forfaits')}</h2></div>
        <div class="card table-wrap">
          <table class="table compare-table">
            <thead><tr><th>${L('Feature', 'Fonctionnalité')}</th>${plans.map((p) => html`<th>${p.name}</th>`)}</tr></thead>
            <tbody>
              ${compareRow(L('Active products', 'Produits actifs'), plans.map((p) => p.limits.products.toLocaleString('en-US')))}
              ${compareRow(L('Stores', 'Boutiques'), plans.map((p) => String(p.limits.stores)))}
              ${compareRow(L('Team members', 'Membres de l\'équipe'), plans.map((p) => String(p.limits.members)))}
              ${compareRow(L('AI messages / month', 'Messages IA / mois'), plans.map((p) => String(p.limits.ai)))}
              ${compareRow(L('Point of Sale, orders, customers, suppliers', 'Caisse, commandes, clients, fournisseurs'), plans.map(() => '✓'))}
              ${compareRow(L('Finance, expenses & cash flow', 'Finance, dépenses et trésorerie'), plans.map(() => '✓'))}
              ${compareRow(L('Sales, inventory & expense reports', 'Rapports ventes, stock et dépenses'), plans.map(() => '✓'))}
              ${compareRow(L('Advanced reports & period comparisons', 'Rapports avancés et comparaisons'), plans.map((p) => p.features.includes('reports.advanced') ? '✓' : '—'))}
              ${compareRow(L('CSV export', 'Export CSV'), plans.map((p) => p.features.includes('export.csv') ? '✓' : '—'))}
              ${compareRow(L('Stock transfers between stores', 'Transferts de stock entre boutiques'), plans.map((p) => p.features.includes('transfers') ? '✓' : '—'))}
              ${compareRow(L('Custom logo & receipt branding', 'Logo et personnalisation des tickets'), plans.map((p) => p.features.includes('branding') ? '✓' : '—'))}
              ${compareRow(L('Public API access (roadmap connector)', 'Accès API publique (connecteur prévu)'), plans.map((p) => p.features.includes('api') ? '✓' : '—'))}
            </tbody>
          </table>
        </div>
      </section>

      <section class="section" style="padding-top:10px">
        <div class="section-head center"><h2>${L('Billing questions', 'Questions de facturation')}</h2></div>
        <div class="faq">
          ${faqItem(L('How does the 14-day trial work?', 'Comment fonctionne l\'essai de 14 jours ?'), L('Every new business starts on a 14-day Professional trial with all features. No card is required. At the end of the trial, the business moves to the Free plan unless you subscribe.', 'Chaque nouvelle entreprise démarre avec 14 jours d\'essai Professional et toutes les options. Aucune carte n\'est requise. À la fin de l\'essai, l\'entreprise passe au forfait Gratuit sauf abonnement.'))}
          ${faqItem(L('How can I pay?', 'Comment payer ?'), L('With our payment partner Paystack, you can pay by card or Mobile Money where available. If online checkout is not enabled on this installation, choose a plan, receive an invoice, pay by bank transfer or Mobile Money and the 1Flow team activates your plan once payment is confirmed.', 'Avec notre partenaire Paystack, vous pouvez payer par carte ou Mobile Money selon disponibilité. Si le paiement en ligne n\'est pas activé sur cette installation, choisissez un forfait, recevez une facture, payez par virement ou Mobile Money et l\'équipe 1Flow active votre forfait après confirmation.'))}
          ${faqItem(L('Can I change or cancel my plan?', 'Puis-je changer ou annuler mon forfait ?'), L('Yes. You can upgrade at any time. Cancelling keeps your paid features until the end of the current period, then your business returns to the Free plan. Your data is never deleted when you downgrade.', 'Oui. Vous pouvez passer à un forfait supérieur à tout moment. L\'annulation conserve vos options payantes jusqu\'à la fin de la période en cours, puis l\'entreprise revient au forfait Gratuit. Vos données ne sont jamais supprimées.'))}
          ${faqItem(L('What happens if I reach a limit?', 'Que se passe-t-il si j\'atteins une limite ?'), L('1Flow warns you before a limit is reached. You can keep your existing products, stores and data; you just cannot add more until you upgrade.', '1Flow vous prévient avant d\'atteindre une limite. Vos produits, boutiques et données restent accessibles ; vous ne pouvez simplement pas en ajouter avant de passer à un forfait supérieur.'))}
        </div>
      </section>
      ${footer()}
    </div>`;
  };
  return { render, bind(root, nav2) {
    const rebind = () => {
      mark(root);
      root.querySelectorAll('[data-cycle]').forEach((b) => b.addEventListener('click', () => { cycle = b.getAttribute('data-cycle'); const fresh = rebind(); }));
    };
    let current = null;
    const mark = (r) => { const grid = r.querySelector('#plan-grid'); if (!grid) return; const wrapper = document.createElement('div'); wrapper.innerHTML = render().s; const freshGrid = wrapper.querySelector('#plan-grid'); grid.replaceWith(freshGrid); r.querySelectorAll('[data-cycle]').forEach((b) => { b.classList.toggle('active', b.getAttribute('data-cycle') === cycle); }); attach(r); };
    const attach = (r) => { r.querySelectorAll('[data-cycle]').forEach((b) => { const clone = b.cloneNode(true); b.replaceWith(clone); clone.addEventListener('click', () => { cycle = clone.getAttribute('data-cycle'); mark(r); }); }); };
    attach(root);
  } };
}

function compareRow(label, values) {
  return html`<tr><td>${label}</td>${values.map((v) => html`<td>${v === '✓' ? html`<span style="color:var(--success);font-weight:800">✓</span>` : v}</td>`)}</tr>`;
}

/* ----------------------------- Exports ----------------------------- */

export function render(page) {
  if (page === 'features') return features();
  if (page === 'pricing') return pricing().render();
  return landing();
}

export function bind(root, navFn) {
  const langBtn = root.querySelector('[data-lang]');
  if (langBtn) langBtn.addEventListener('click', () => { toggleLang(); window.buffyNavigate ? window.buffyNavigate(location.pathname) : location.reload(); });
  const themeBtn = root.querySelector('[data-theme-toggle]');
  if (themeBtn) themeBtn.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    saveTheme(state.theme);
    document.documentElement.dataset.theme = state.theme;
  });
  const burger = root.querySelector('[data-burger]');
  if (burger) burger.addEventListener('click', () => { const m = root.querySelector('#m-mobile'); if (m) m.classList.toggle('open'); });
  // Pricing monthly/yearly toggle
  const grid = root.querySelector('#plan-grid');
  if (grid) {
    let cycle = 'monthly';
    const plans = state.meta?.plans || [];
    const update = () => {
      root.querySelectorAll('[data-cycle]').forEach((b) => b.classList.toggle('active', b.getAttribute('data-cycle') === cycle));
      const current = root.querySelector('#plan-grid');
      if (!current) return;
      const wrapper = document.createElement('div');
      wrapper.innerHTML = pricing().render().s;
      const newGrid = wrapper.querySelector('#plan-grid');
      current.replaceWith(newGrid);
      newGrid.querySelectorAll('[data-cycle]').forEach((b) => b.addEventListener('click', () => { cycle = b.getAttribute('data-cycle'); update(); }));
    };
    root.querySelectorAll('[data-cycle]').forEach((b) => b.addEventListener('click', () => { cycle = b.getAttribute('data-cycle'); update(); }));
  }
}

export function renderNotFound() {
  return html`<div class="marketing">
    ${nav('')}
    <div class="not-found">
      <b>404</b>
      <h1>${L('This page wandered off.', 'Cette page s\'est égarée.')}</h1>
      <p class="muted">${L('The link may be old, or the page may have moved.', 'Le lien est peut-être ancien, ou la page a été déplacée.')}</p>
      <a class="btn btn-primary mt-2" href="/">${L('Back to home', 'Retour à l\'accueil')}</a>
    </div>
    ${footer()}
  </div>`;
}
