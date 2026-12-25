// Internationalisation: English and French.
// L(en, fr) picks inline copy; t(group, key, vars) resolves shared enums and messages.
import { state, saveLang } from './store.js';

export function setLang(lang) {
  saveLang(lang === 'fr' ? 'fr' : 'en');
  document.documentElement.lang = state.lang;
}
export function toggleLang() {
  setLang(state.lang === 'fr' ? 'en' : 'fr');
}

// Inline copy helper: L('English text', 'Texte français')
export function L(en, fr) {
  return state.lang === 'fr' ? fr : en;
}

const e = (en, fr) => ({ en, fr });

const dict = {
  periods: {
    today: e('Today', "Aujourd'hui"),
    yesterday: e('Yesterday', 'Hier'),
    '7d': e('Last 7 days', '7 derniers jours'),
    '30d': e('Last 30 days', '30 derniers jours'),
    month: e('This month', 'Ce mois-ci'),
    last_month: e('Last month', 'Mois dernier'),
    year: e('This year', 'Cette année')
  },
  orderStatus: {
    pending: e('Pending', 'En attente'), completed: e('Completed', 'Terminée'),
    cancelled: e('Cancelled', 'Annulée'), refunded: e('Refunded', 'Remboursée')
  },
  paymentStatus: {
    paid: e('Paid', 'Payée'), partial: e('Partially paid', 'Partiellement payée'), unpaid: e('Unpaid', 'Impayée'),
    refunded: e('Refunded', 'Remboursée'), cancelled: e('Cancelled', 'Annulée')
  },
  methods: {
    cash: e('Cash', 'Espèces'), mobile_money: e('Mobile Money', 'Mobile Money'), card: e('Card', 'Carte bancaire'),
    bank_transfer: e('Bank transfer', 'Virement bancaire'), credit: e('Store credit', 'Crédit boutique'), other: e('Other', 'Autre')
  },
  roles: {
    owner: e('Owner', 'Propriétaire'), admin: e('Administrator', 'Administrateur'), manager: e('Manager', 'Gérant'),
    cashier: e('Cashier', 'Caissier'), inventory: e('Inventory manager', 'Gestionnaire de stock'), employee: e('Employee', 'Employé')
  },
  channels: {
    pos: e('POS', 'Caisse'), order: e('Order', 'Commande'), phone: e('Phone', 'Téléphone'),
    whatsapp: e('WhatsApp', 'WhatsApp'), online: e('Online', 'En ligne')
  },
  movements: {
    initial: e('Initial stock', 'Stock initial'), sale: e('Sale', 'Vente'), return: e('Return', 'Retour'),
    purchase: e('Purchase', 'Achat'), adjustment: e('Adjustment', 'Ajustement'),
    transfer_in: e('Transfer in', 'Transfert entrant'), transfer_out: e('Transfer out', 'Transfert sortant')
  },
  purchaseStatus: {
    ordered: e('Ordered', 'Commandée'), received: e('Received', 'Reçue'), cancelled: e('Cancelled', 'Annulée')
  },
  plans: {
    free: e('Free', 'Gratuit'), starter: e('Starter', 'Starter'), professional: e('Professional', 'Professional'), business: e('Business', 'Business')
  },
  planStatus: {
    trialing: e('Free trial', 'Essai gratuit'), active: e('Active', 'Actif'), cancelled: e('Cancelled', 'Annulé'),
    expired: e('Expired', 'Expiré'), trial_expired: e('Trial ended', 'Essai terminé'), free: e('Free plan', 'Forfait gratuit')
  },
  features: {
    'reports.advanced': e('Advanced reports & comparisons', 'Rapports avancés et comparaisons'),
    'export.csv': e('CSV export', 'Export CSV'),
    transfers: e('Store-to-store transfers', 'Transferts entre boutiques'),
    branding: e('Custom logo & receipt branding', 'Logo personnalisé et pied de ticket'),
    api: e('Public API access', 'Accès API publique')
  },
  notifications: {
    out_of_stock: e('{count} product(s) are out of stock.', '{count} produit(s) en rupture de stock.'),
    low_stock: e('{count} product(s) are below their stock alert level.', '{count} produit(s) sous le seuil d\'alerte.'),
    pending_orders: e('{count} order(s) are waiting to be completed.', '{count} commande(s) en attente de finalisation.'),
    unpaid_orders: e('{count} order(s) have an unpaid balance of {amount}.', '{count} commande(s) ont un solde impayé de {amount}.'),
    trial_ending: e('Your free trial ends in {days} day(s). Choose a plan to keep all features.', 'Votre essai gratuit se termine dans {days} jour(s). Choisissez un forfait pour garder toutes les fonctionnalités.'),
    product_limit: e('You have reached your plan limit of {limit} products.', 'Vous avez atteint la limite de {limit} produits de votre forfait.'),
    product_limit_near: e('You are using {used} of {limit} products included in your plan.', 'Vous utilisez {used} produits sur {limit} inclus dans votre forfait.'),
    ai_limit: e('You have used all {limit} assistant messages included this month.', 'Vous avez utilisé tous les {limit} messages assistant inclus ce mois-ci.')
  },
  insights: {
    out_of_stock: e('{count} product(s) out of stock: {names}. Restock them to avoid lost sales.', '{count} produit(s) en rupture : {names}. Réapprovisionnez-les pour éviter des ventes perdues.'),
    low_stock: e('{count} product(s) are low on stock: {names}. Plan a restock soon.', '{count} produit(s) ont un stock bas : {names}. Prévoyez un réapprovisionnement.'),
    sales_decline: e('Revenue is down {pct} vs the previous 30 days. Check your best sellers and consider a promotion.', 'Le chiffre d\'affaires baisse de {pct} par rapport aux 30 jours précédents. Vérifiez vos meilleures ventes et envisagez une promotion.'),
    sales_growth: e('Revenue is up {pct} vs the previous 30 days. Keep your best sellers in stock.', 'Le chiffre d\'affaires progresse de {pct} par rapport aux 30 jours précédents. Gardez vos meilleures ventes en stock.'),
    loss_making: e('Your estimated net profit over 30 days is negative ({amount}). Review expenses and low-margin prices.', 'Votre bénéfice net estimé sur 30 jours est négatif ({amount}). Revoyez vos dépenses et les prix à faible marge.'),
    low_margin: e('Your gross margin is low ({margin}%). Check purchase prices and discounts.', 'Votre marge brute est faible ({margin}%). Vérifiez vos prix d\'achat et vos remises.'),
    receivables: e('{count} order(s) have {amount} unpaid. {overdue} is older than 30 days.', '{count} commande(s) ont {amount} impayés. {overdue} datent de plus de 30 jours.'),
    payables: e('You owe suppliers {amount} on {count} open purchase(s).', 'Vous devez {amount} à vos fournisseurs sur {count} achat(s) en cours.'),
    expense_spike: e('Expenses increased {pct} vs the previous 30 days. Largest category: {category}.', 'Les dépenses ont augmenté de {pct} par rapport aux 30 jours précédents. Principale catégorie : {category}.'),
    top_expense: e('Largest expense category: {category} ({amount}, {share}% of expenses).', 'Principale catégorie de dépenses : {category} ({amount}, {share}% des dépenses).'),
    concentrated_sales: e('{product} generates {share}% of your revenue. Diversify sales to reduce risk.', '{product} représente {share}% de votre chiffre d\'affaires. Diversifiez vos ventes pour réduire le risque.'),
    slow_movers: e('{count} product(s) had no sales in 30 days, tying up about {value} in stock.', '{count} produit(s) sans vente depuis 30 jours immobilisent environ {value} de stock.'),
    no_sales: e('No sales recorded in the last 30 days. Open the POS to record your first sale.', 'Aucune vente enregistrée sur les 30 derniers jours. Ouvrez la Caisse pour enregistrer votre première vente.'),
    healthy: e('No alerts. Your stock, cash and profit indicators look steady — keep recording your sales and expenses.', 'Aucune alerte. Stock, trésorerie et bénéfice semblent stables — continuez à enregistrer ventes et dépenses.')
  },
  errors: {
    NETWORK: e('Network error. Check your connection and try again.', 'Erreur réseau. Vérifiez votre connexion et réessayez.'),
    VALIDATION: e('Please check the highlighted fields.', 'Veuillez vérifier les champs indiqués.'),
    INVALID_AMOUNT: e('Please enter a valid amount.', 'Veuillez saisir un montant valide.'),
    INVALID_QUANTITY: e('Quantity must be a whole number.', 'La quantité doit être un nombre entier.'),
    WEAK_PASSWORD: e('Password must have at least 8 characters.', 'Le mot de passe doit contenir au moins 8 caractères.'),
    EMAIL_TAKEN: e('An account already exists with this email.', 'Un compte existe déjà avec cet email.'),
    INVALID_CREDENTIALS: e('Email or password is incorrect.', 'Email ou mot de passe incorrect.'),
    UNAUTHENTICATED: e('Please sign in to continue.', 'Veuillez vous connecter pour continuer.'),
    FORBIDDEN: e('Your role does not allow this action.', 'Votre rôle ne permet pas cette action.'),
    NOT_FOUND: e('The requested item was not found.', 'L\'élément demandé est introuvable.'),
    CSRF: e('Request blocked for security reasons. Reload the page and try again.', 'Requête bloquée pour des raisons de sécurité. Rechargez la page et réessayez.'),
    RATE_LIMITED: e('Too many attempts. Wait a few minutes and try again.', 'Trop de tentatives. Patientez quelques minutes puis réessayez.'),
    BUSINESS_REQUIRED: e('Select a business first.', 'Sélectionnez d\'abord une entreprise.'),
    PLAN_LIMIT: e('You have reached the limit of your current plan. Upgrade to add more.', 'Vous avez atteint la limite de votre forfait. Passez à un forfait supérieur.'),
    PLAN_FEATURE: e('This feature is not included in your plan. Upgrade to unlock it.', 'Cette fonctionnalité n\'est pas incluse dans votre forfait. Passez à un forfait supérieur.'),
    AI_LIMIT: e('You have used all assistant messages included in your plan this month.', 'Vous avez utilisé tous les messages assistant inclus dans votre forfait ce mois-ci.'),
    AI_DISABLED: e('The assistant is turned off for this business.', 'L\'assistant est désactivé pour cette entreprise.'),
    SKU_TAKEN: e('This SKU is already used by another product.', 'Ce SKU est déjà utilisé par un autre produit.'),
    BARCODE_TAKEN: e('This barcode is already used by another product.', 'Ce code-barres est déjà utilisé par un autre produit.'),
    DUPLICATE: e('This item already exists.', 'Cet élément existe déjà.'),
    PRODUCT_INACTIVE: e('This product is archived and cannot be sold.', 'Ce produit est archivé et ne peut pas être vendu.'),
    INSUFFICIENT_STOCK: e('Not enough stock (available: {available}).', 'Stock insuffisant (disponible : {available}).'),
    PAYMENT_REQUIRED: e('The payment does not cover the total. Select a customer to record a credit sale.', 'Le paiement ne couvre pas le total. Sélectionnez un client pour enregistrer une vente à crédit.'),
    INVALID_DISCOUNT: e('The discount is larger than the amount it applies to.', 'La remise dépasse le montant auquel elle s\'applique.'),
    INVALID_STATUS: e('This action is not possible for the current status.', 'Cette action est impossible pour le statut actuel.'),
    NOTHING_DUE: e('There is no balance left to pay.', 'Il n\'y a plus de solde à payer.'),
    OVERPAYMENT: e('The amount is larger than the balance due ({due}).', 'Le montant dépasse le solde dû ({due}).'),
    INVALID_REFUND: e('The refund amount is larger than the refundable balance.', 'Le montant du remboursement dépasse le solde remboursable.'),
    INVALID_STORE: e('This store was not found.', 'Cette boutique est introuvable.'),
    STORE_IN_USE: e('This store cannot be deleted because it is the default store or still holds stock or history.', 'Cette boutique ne peut pas être supprimée car c\'est la boutique par défaut ou elle contient encore du stock ou un historique.'),
    CUSTOMER_HAS_BALANCE: e('This customer has an outstanding balance. Settle it before deleting.', 'Ce client a un solde impayé. Réglez-le avant de le supprimer.'),
    SUPPLIER_HAS_BALANCE: e('This supplier has an outstanding balance. Settle it before deleting.', 'Ce fournisseur a un solde à payer. Réglez-le avant de le supprimer.'),
    PRODUCT_IN_USE: e('This product has sales or stock history. Archive it instead.', 'Ce produit a des ventes ou un historique de stock. Archivez-le plutôt.'),
    VARIANT_HAS_STOCK: e('A variant still has stock. Adjust it to zero before removing it.', 'Une variante a encore du stock. Ramenez-la à zéro avant de la supprimer.'),
    STOCK_MIGRATION: e('Set stock to zero before adding variants to this product.', 'Ramenez le stock à zéro avant d\'ajouter des variantes à ce produit.'),
    CURRENCY_LOCKED: e('Currency cannot be changed after products or transactions exist.', 'La devise ne peut plus être changée une fois des produits ou transactions enregistrés.'),
    INVALID_PERIOD: e('The selected period is not valid.', 'La période sélectionnée n\'est pas valide.'),
    ALREADY_MEMBER: e('This person is already a member of the business.', 'Cette personne est déjà membre de l\'entreprise.'),
    ALREADY_PAID: e('This invoice is already paid.', 'Cette facture est déjà payée.'),
    PAYMENT_PROVIDER_ERROR: e('The payment provider could not start the payment. Try again or use bank transfer.', 'Le prestataire de paiement n\'a pas pu démarrer le paiement. Réessayez ou utilisez le virement.'),
    INVALID_TOKEN: e('This link is invalid or has expired.', 'Ce lien est invalide ou expiré.'),
    INVALID_PASSWORD: e('The current password is incorrect.', 'Le mot de passe actuel est incorrect.'),
    PAYMENT_EXISTS: e('This purchase order already has payments recorded.', 'Cet achat a déjà des paiements enregistrés.'),
    NO_CHANGE: e('The stock quantity is already this value.', 'La quantité en stock a déjà cette valeur.'),
    INTERNAL: e('Something went wrong on our side. Please try again.', 'Une erreur est survenue de notre côté. Veuillez réessayer.')
  }
};

export function t(group, key, vars = {}) {
  const entry = dict[group]?.[key];
  if (!entry) return key;
  let s = entry[state.lang] || entry.en;
  for (const [k, v] of Object.entries(vars)) {
    if (v === undefined || v === null) continue;
    s = s.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
  }
  return s;
}

export function hasKey(group, key) {
  return !!dict[group]?.[key];
}
