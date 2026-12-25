// Client-side application state.
function read(key, fallback) {
  try { return localStorage.getItem(key) || fallback; } catch { return fallback; }
}
function write(key, value) {
  try { localStorage.setItem(key, value); } catch { /* storage may be disabled */ }
}

export const state = {
  meta: null,
  user: null,
  businesses: [],
  current: null,        // { business, role, roleLabel, permissions, plan, stores }
  // French is the default language; English is used only when the user chose it.
  lang: read('bf_lang', 'fr') === 'en' ? 'en' : 'fr',
  theme: read('bf_theme', 'light') === 'dark' ? 'dark' : 'light',
  period: read('bf_period', '30d'),
  route: { name: 'landing' },
  lastRoute: '/'
};

export function saveLang(lang) { state.lang = lang; write('bf_lang', lang); }
export function saveTheme(theme) { state.theme = theme; write('bf_theme', theme); }
export function setPeriod(period) { state.period = period; write('bf_period', period); }

export const can = (perm) => !!state.current && state.current.permissions.includes(perm);
export const biz = () => state.current?.business || null;
export const planInfo = () => state.current?.plan || null;
export const storesList = () => state.current?.stores || [];
export const defaultStoreId = () => {
  const list = storesList();
  return (list.find((s) => s.is_default) || list[0])?.id ?? null;
};
export const currency = () => biz()?.currency || 'USD';
export const role = () => state.current?.role || null;
export const hasFeature = (feature) => !!state.current?.plan?.features?.includes(feature);
export const isAdmin = () => !!state.user?.isAdmin;
