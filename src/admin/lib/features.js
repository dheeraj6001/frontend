// Feature gating. A page's feature id is the first segment of its path ("/admin/idcards/designer" -> "idcards").
// Core pages are always available; everything else needs its module switched on for the institute
// (superadmin → Institutes → modules; backend app/utils/modules.py).
const CORE = new Set(['dashboard', 'students', 'categories', 'notebook', 'settings', 'support'])

// Backend module key -> the pages (feature ids) it opens.
const MODULE_PAGES = {
  tests: ['tests', 'questions', 'passages', 'reports', 'packages'],
  ai: ['ai'],
  attendance: ['attendance'],
  idcards: ['idcards'],
  certificates: ['certificates'],
  offline_exams: ['offline-exams'],
  ebooks: ['ebooks'],
  documents: ['documents'],
  videos: ['videos'],
  fees: ['fees'],
  invoices: ['invoices'],
  enquiry: ['enquiries'],
  meta_ads: ['meta-ads'],
  blog: ['blog'],
  themes: ['themes'],
  team: ['users'],
  livechat: ['chat'],
}

/** The feature ids an institute's enabled modules open. */
export const featuresOfModules = (modules) => modules.flatMap((m) => MODULE_PAGES[m] || [])

// The panel lives under /admin, so that segment is skipped.
export const featureOf = (path) => path.replace(/^\/admin(?=\/|$)/, '').split('/').filter(Boolean)[0] || ''

/** features === null means "not restricted" (backend sent no list), so everything is allowed. */
export const hasFeature = (features, path) => !features || CORE.has(featureOf(path)) || features.includes(featureOf(path))

/** Menu with only allowed items; sections left empty are dropped. */
export function visibleMenu(menu, features) {
  return menu
    .map((g) => ({ ...g, items: g.items.filter((i) => hasFeature(features, i.to)) }))
    .filter((g) => g.items.length)
}

/** Where to land after login: the dashboard if allowed, else the first allowed menu item. */
export function homePath(menu, features) {
  return visibleMenu(menu, features)[0]?.items[0]?.to || '/admin/settings'
}
