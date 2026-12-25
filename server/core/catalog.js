// Static catalog: currencies, countries, plans, roles and permissions.

export const CURRENCIES = [
  { code: 'XOF', name: 'West African CFA franc', symbol: 'FCFA', decimals: 0 },
  { code: 'XAF', name: 'Central African CFA franc', symbol: 'FCFA', decimals: 0 },
  { code: 'NGN', name: 'Nigerian naira', symbol: '₦', decimals: 2 },
  { code: 'GHS', name: 'Ghanaian cedi', symbol: '₵', decimals: 2 },
  { code: 'GMD', name: 'Gambian dalasi', symbol: 'D', decimals: 2 },
  { code: 'GNF', name: 'Guinean franc', symbol: 'FG', decimals: 0 },
  { code: 'SLE', name: 'Sierra Leonean leone', symbol: 'Le', decimals: 2 },
  { code: 'LRD', name: 'Liberian dollar', symbol: '$', decimals: 2 },
  { code: 'CDF', name: 'Congolese franc', symbol: 'FC', decimals: 2 },
  { code: 'RWF', name: 'Rwandan franc', symbol: 'FRw', decimals: 0 },
  { code: 'BIF', name: 'Burundian franc', symbol: 'FBu', decimals: 0 },
  { code: 'KES', name: 'Kenyan shilling', symbol: 'KSh', decimals: 2 },
  { code: 'UGX', name: 'Ugandan shilling', symbol: 'USh', decimals: 0 },
  { code: 'TZS', name: 'Tanzanian shilling', symbol: 'TSh', decimals: 2 },
  { code: 'ETB', name: 'Ethiopian birr', symbol: 'Br', decimals: 2 },
  { code: 'SOS', name: 'Somali shilling', symbol: 'Sh', decimals: 2 },
  { code: 'ZAR', name: 'South African rand', symbol: 'R', decimals: 2 },
  { code: 'NAD', name: 'Namibian dollar', symbol: '$', decimals: 2 },
  { code: 'BWP', name: 'Botswana pula', symbol: 'P', decimals: 2 },
  { code: 'ZMW', name: 'Zambian kwacha', symbol: 'K', decimals: 2 },
  { code: 'MWK', name: 'Malawian kwacha', symbol: 'MK', decimals: 2 },
  { code: 'MZN', name: 'Mozambican metical', symbol: 'MT', decimals: 2 },
  { code: 'AOA', name: 'Angolan kwanza', symbol: 'Kz', decimals: 2 },
  { code: 'MGA', name: 'Malagasy ariary', symbol: 'Ar', decimals: 2 },
  { code: 'MUR', name: 'Mauritian rupee', symbol: '₨', decimals: 2 },
  { code: 'MAD', name: 'Moroccan dirham', symbol: 'DH', decimals: 2 },
  { code: 'DZD', name: 'Algerian dinar', symbol: 'DA', decimals: 2 },
  { code: 'TND', name: 'Tunisian dinar', symbol: 'DT', decimals: 3 },
  { code: 'EGP', name: 'Egyptian pound', symbol: 'E£', decimals: 2 },
  { code: 'LYD', name: 'Libyan dinar', symbol: 'LD', decimals: 3 },
  { code: 'SDG', name: 'Sudanese pound', symbol: '£', decimals: 2 },
  { code: 'EUR', name: 'Euro', symbol: '€', decimals: 2 },
  { code: 'USD', name: 'US dollar', symbol: '$', decimals: 2 },
  { code: 'GBP', name: 'British pound', symbol: '£', decimals: 2 },
  { code: 'CHF', name: 'Swiss franc', symbol: 'CHF', decimals: 2 },
  { code: 'CAD', name: 'Canadian dollar', symbol: 'C$', decimals: 2 },
  { code: 'AED', name: 'UAE dirham', symbol: 'AED', decimals: 2 },
  { code: 'SAR', name: 'Saudi riyal', symbol: 'SAR', decimals: 2 },
  { code: 'INR', name: 'Indian rupee', symbol: '₹', decimals: 2 },
  { code: 'CNY', name: 'Chinese yuan', symbol: '¥', decimals: 2 },
  { code: 'BRL', name: 'Brazilian real', symbol: 'R$', decimals: 2 },
  { code: 'TRY', name: 'Turkish lira', symbol: '₺', decimals: 2 }
];

export const COUNTRIES = [
  { code: 'BJ', name: 'Benin', currency: 'XOF', timezone: 'Africa/Porto-Novo', locale: 'fr' },
  { code: 'BF', name: 'Burkina Faso', currency: 'XOF', timezone: 'Africa/Ouagadougou', locale: 'fr' },
  { code: 'CI', name: "Côte d'Ivoire", currency: 'XOF', timezone: 'Africa/Abidjan', locale: 'fr' },
  { code: 'SN', name: 'Senegal', currency: 'XOF', timezone: 'Africa/Dakar', locale: 'fr' },
  { code: 'ML', name: 'Mali', currency: 'XOF', timezone: 'Africa/Bamako', locale: 'fr' },
  { code: 'TG', name: 'Togo', currency: 'XOF', timezone: 'Africa/Lome', locale: 'fr' },
  { code: 'NE', name: 'Niger', currency: 'XOF', timezone: 'Africa/Niamey', locale: 'fr' },
  { code: 'GW', name: 'Guinea-Bissau', currency: 'XOF', timezone: 'Africa/Bissau', locale: 'pt' },
  { code: 'NG', name: 'Nigeria', currency: 'NGN', timezone: 'Africa/Lagos', locale: 'en' },
  { code: 'GH', name: 'Ghana', currency: 'GHS', timezone: 'Africa/Accra', locale: 'en' },
  { code: 'GM', name: 'Gambia', currency: 'GMD', timezone: 'Africa/Banjul', locale: 'en' },
  { code: 'GN', name: 'Guinea', currency: 'GNF', timezone: 'Africa/Conakry', locale: 'fr' },
  { code: 'SL', name: 'Sierra Leone', currency: 'SLE', timezone: 'Africa/Freetown', locale: 'en' },
  { code: 'LR', name: 'Liberia', currency: 'LRD', timezone: 'Africa/Monrovia', locale: 'en' },
  { code: 'CM', name: 'Cameroon', currency: 'XAF', timezone: 'Africa/Douala', locale: 'fr' },
  { code: 'GA', name: 'Gabon', currency: 'XAF', timezone: 'Africa/Libreville', locale: 'fr' },
  { code: 'CG', name: 'Congo', currency: 'XAF', timezone: 'Africa/Brazzaville', locale: 'fr' },
  { code: 'TD', name: 'Chad', currency: 'XAF', timezone: 'Africa/Ndjamena', locale: 'fr' },
  { code: 'CF', name: 'Central African Republic', currency: 'XAF', timezone: 'Africa/Bangui', locale: 'fr' },
  { code: 'CD', name: 'DR Congo', currency: 'CDF', timezone: 'Africa/Kinshasa', locale: 'fr' },
  { code: 'RW', name: 'Rwanda', currency: 'RWF', timezone: 'Africa/Kigali', locale: 'en' },
  { code: 'BI', name: 'Burundi', currency: 'BIF', timezone: 'Africa/Bujumbura', locale: 'fr' },
  { code: 'KE', name: 'Kenya', currency: 'KES', timezone: 'Africa/Nairobi', locale: 'en' },
  { code: 'UG', name: 'Uganda', currency: 'UGX', timezone: 'Africa/Kampala', locale: 'en' },
  { code: 'TZ', name: 'Tanzania', currency: 'TZS', timezone: 'Africa/Dar_es_Salaam', locale: 'en' },
  { code: 'ET', name: 'Ethiopia', currency: 'ETB', timezone: 'Africa/Addis_Ababa', locale: 'en' },
  { code: 'ZA', name: 'South Africa', currency: 'ZAR', timezone: 'Africa/Johannesburg', locale: 'en' },
  { code: 'NA', name: 'Namibia', currency: 'NAD', timezone: 'Africa/Windhoek', locale: 'en' },
  { code: 'BW', name: 'Botswana', currency: 'BWP', timezone: 'Africa/Gaborone', locale: 'en' },
  { code: 'ZM', name: 'Zambia', currency: 'ZMW', timezone: 'Africa/Lusaka', locale: 'en' },
  { code: 'MW', name: 'Malawi', currency: 'MWK', timezone: 'Africa/Blantyre', locale: 'en' },
  { code: 'MZ', name: 'Mozambique', currency: 'MZN', timezone: 'Africa/Maputo', locale: 'pt' },
  { code: 'AO', name: 'Angola', currency: 'AOA', timezone: 'Africa/Luanda', locale: 'pt' },
  { code: 'MG', name: 'Madagascar', currency: 'MGA', timezone: 'Africa/Antananarivo', locale: 'fr' },
  { code: 'MU', name: 'Mauritius', currency: 'MUR', timezone: 'Indian/Mauritius', locale: 'en' },
  { code: 'MA', name: 'Morocco', currency: 'MAD', timezone: 'Africa/Casablanca', locale: 'fr' },
  { code: 'DZ', name: 'Algeria', currency: 'DZD', timezone: 'Africa/Algiers', locale: 'fr' },
  { code: 'TN', name: 'Tunisia', currency: 'TND', timezone: 'Africa/Tunis', locale: 'fr' },
  { code: 'EG', name: 'Egypt', currency: 'EGP', timezone: 'Africa/Cairo', locale: 'en' },
  { code: 'FR', name: 'France', currency: 'EUR', timezone: 'Europe/Paris', locale: 'fr' },
  { code: 'BE', name: 'Belgium', currency: 'EUR', timezone: 'Europe/Brussels', locale: 'fr' },
  { code: 'CH', name: 'Switzerland', currency: 'CHF', timezone: 'Europe/Zurich', locale: 'fr' },
  { code: 'CA', name: 'Canada', currency: 'CAD', timezone: 'America/Toronto', locale: 'en' },
  { code: 'US', name: 'United States', currency: 'USD', timezone: 'America/New_York', locale: 'en' },
  { code: 'GB', name: 'United Kingdom', currency: 'GBP', timezone: 'Europe/London', locale: 'en' },
  { code: 'DE', name: 'Germany', currency: 'EUR', timezone: 'Europe/Berlin', locale: 'en' },
  { code: 'ES', name: 'Spain', currency: 'EUR', timezone: 'Europe/Madrid', locale: 'en' },
  { code: 'PT', name: 'Portugal', currency: 'EUR', timezone: 'Europe/Lisbon', locale: 'en' },
  { code: 'AE', name: 'United Arab Emirates', currency: 'AED', timezone: 'Asia/Dubai', locale: 'en' },
  { code: 'SA', name: 'Saudi Arabia', currency: 'SAR', timezone: 'Asia/Riyadh', locale: 'en' },
  { code: 'IN', name: 'India', currency: 'INR', timezone: 'Asia/Kolkata', locale: 'en' },
  { code: 'CN', name: 'China', currency: 'CNY', timezone: 'Asia/Shanghai', locale: 'en' },
  { code: 'BR', name: 'Brazil', currency: 'BRL', timezone: 'America/Sao_Paulo', locale: 'en' },
  { code: 'TR', name: 'Turkey', currency: 'TRY', timezone: 'Europe/Istanbul', locale: 'en' }
];

export const PAYMENT_METHODS = [
  { id: 'cash', name: 'Cash' },
  { id: 'mobile_money', name: 'Mobile Money' },
  { id: 'card', name: 'Card' },
  { id: 'bank_transfer', name: 'Bank Transfer' },
  { id: 'credit', name: 'Store Credit' },
  { id: 'other', name: 'Other' }
];

export const ROLES = ['owner', 'admin', 'manager', 'cashier', 'inventory', 'employee'];

export const ROLE_LABELS = {
  owner: 'Owner',
  admin: 'Administrator',
  manager: 'Manager',
  cashier: 'Cashier',
  inventory: 'Inventory Manager',
  employee: 'Employee'
};

export const ROLE_RANK = { owner: 100, admin: 80, manager: 60, cashier: 30, inventory: 30, employee: 20 };

const ALL = [
  'dashboard.view', 'profit.view', 'pos.sell',
  'orders.view', 'orders.manage',
  'products.view', 'products.manage',
  'inventory.view', 'inventory.adjust', 'stock.transfer',
  'suppliers.view', 'suppliers.manage',
  'purchases.view', 'purchases.manage',
  'customers.view', 'customers.manage',
  'finance.view', 'expenses.manage',
  'reports.view', 'reports.export',
  'stores.view', 'stores.manage',
  'team.view', 'team.manage',
  'settings.view', 'settings.manage',
  'billing.manage', 'ai.use'
];

export const ROLE_PERMISSIONS = {
  owner: ALL,
  admin: ALL.filter((p) => p !== 'billing.manage'),
  manager: [
    'dashboard.view', 'profit.view', 'pos.sell', 'orders.view', 'orders.manage',
    'products.view', 'products.manage', 'inventory.view', 'inventory.adjust', 'stock.transfer',
    'suppliers.view', 'suppliers.manage', 'purchases.view', 'purchases.manage',
    'customers.view', 'customers.manage', 'finance.view', 'expenses.manage',
    'reports.view', 'reports.export', 'stores.view', 'team.view',
    'settings.view', 'settings.manage', 'ai.use'
  ],
  cashier: [
    'dashboard.view', 'pos.sell', 'orders.view', 'customers.view', 'customers.manage',
    'products.view', 'ai.use'
  ],
  inventory: [
    'dashboard.view', 'products.view', 'products.manage', 'inventory.view', 'inventory.adjust',
    'stock.transfer', 'suppliers.view', 'suppliers.manage', 'purchases.view', 'purchases.manage',
    'stores.view', 'ai.use'
  ],
  employee: ['dashboard.view', 'pos.sell', 'orders.view', 'customers.view', 'products.view', 'ai.use']
};

export function can(role, permission) {
  const list = ROLE_PERMISSIONS[role];
  return !!list && list.includes(permission);
}

export function permissionsFor(role) {
  return ROLE_PERMISSIONS[role] || [];
}

// Plan prices are stored in USD cents. `features` are capability flags.
export const PLAN_ORDER = ['free', 'starter', 'professional', 'business'];

export const ALL_FEATURES = ['reports.advanced', 'export.csv', 'transfers', 'branding', 'api'];

export const PLANS = {
  free: {
    id: 'free', name: 'Free', tagline: 'Start organizing your shop',
    prices: { monthly: 0, yearly: 0 },
    limits: { products: 100, stores: 1, members: 2, ai: 10 },
    features: []
  },
  starter: {
    id: 'starter', name: 'Starter', tagline: 'For a single shop going digital',
    prices: { monthly: 900, yearly: 9000 },
    limits: { products: 1000, stores: 1, members: 5, ai: 100 },
    features: ['reports.advanced', 'export.csv']
  },
  professional: {
    id: 'professional', name: 'Professional', tagline: 'For growing shops with a team',
    prices: { monthly: 2900, yearly: 29000 },
    limits: { products: 10000, stores: 5, members: 15, ai: 500 },
    features: ['reports.advanced', 'export.csv', 'transfers', 'branding']
  },
  business: {
    id: 'business', name: 'Business', tagline: 'For multi-boutique businesses',
    prices: { monthly: 7900, yearly: 79000 },
    limits: { products: 100000, stores: 25, members: 100, ai: 3000 },
    features: ['reports.advanced', 'export.csv', 'transfers', 'branding', 'api']
  }
};

export const TRIAL_DAYS = 14;
export const TRIAL_PLAN = 'professional';
export const BILLING_CURRENCY = 'USD';

export function planFeature(planInfo, feature) {
  const def = PLANS[planInfo.plan] || PLANS.free;
  return def.features.includes(feature);
}

// Public-facing plan list (no internal limits hidden; limits are shown on pricing).
export function publicPlans() {
  return PLAN_ORDER.map((id) => {
    const p = PLANS[id];
    return {
      id: p.id,
      name: p.name,
      tagline: p.tagline,
      prices: p.prices,
      limits: p.limits,
      features: p.features,
      currency: BILLING_CURRENCY
    };
  });
}
