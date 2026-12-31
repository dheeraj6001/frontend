import { ArrowLeft, ChevronRight, LogOut, Menu as MenuIcon, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'

import { useAuth } from '../../auth/AuthContext'
import { useApi } from '../api/useApi'
import { logout, useSession } from '../auth/auth'
import { MENU } from '../data/menu'
import { visibleMenu } from '../lib/features'
import BrandMark from './BrandMark'
import GlobalSearch from './GlobalSearch'
import MegaMenu from './MegaMenu'
import NotificationBell from './NotificationBell'

const navClass = ({ isActive }) =>
  'flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-normal transition ' +
  (isActive ? 'bg-brand-soft text-brand' : 'text-ink-2 hover:bg-page hover:text-ink')

const subClass = ({ isActive }) =>
  'flex h-9 items-center rounded-lg px-3 text-sm font-normal transition ' +
  (isActive ? 'bg-brand-soft text-brand' : 'text-ink-2 hover:bg-page hover:text-ink')

const SIDE_KEY = 'admin.sideHidden'

const initials = (name, email) =>
  (name || email || '?')
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0].toUpperCase())
    .join('')

// Is this path on (or under) the menu item's route?
const onRoute = (pathname, to) => pathname === to || pathname.startsWith(to + '/')

// `end` when a sibling sits under this item's path (Question bank /questions vs Topics /questions/topics).
function MenuLink({ item, items, onNavigate, sub }) {
  const end = items.some((o) => o.to !== item.to && o.to.startsWith(item.to + '/'))
  return (
    <NavLink to={item.to} end={end} onClick={onNavigate} className={sub ? subClass : navClass}>
      {!sub && <item.icon className="size-[18px] shrink-0" />}
      <span className="truncate">{item.label}</span>
    </NavLink>
  )
}

// A section as a tree node: click to open/close; opens by itself while one of its pages is showing.
function MenuGroup({ group, pathname, onNavigate }) {
  const active = group.items.some((n) => onRoute(pathname, n.to))
  const [open, setOpen] = useState(active)
  const [seen, setSeen] = useState(pathname)
  if (seen !== pathname) {
    setSeen(pathname)
    if (active && !open) setOpen(true)
  }
  const Icon = group.icon || group.items[0].icon
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={
          'flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm font-normal transition ' +
          (active ? 'text-ink' : 'text-ink-2 hover:bg-page hover:text-ink')
        }
      >
        <Icon className={'size-[18px] shrink-0 ' + (active ? 'text-brand' : '')} />
        <span className="truncate">{group.section}</span>
        <ChevronRight className={'ml-auto size-4 shrink-0 transition-transform ' + (open ? 'rotate-90' : '')} />
      </button>
      {open && (
        <div className="relative mt-0.5 mb-1 ml-[21px] grid gap-0.5 border-l border-line pl-3">
          {group.items.map((n) => (
            <MenuLink key={n.to} item={n} items={group.items} onNavigate={onNavigate} sub />
          ))}
        </div>
      )}
    </div>
  )
}

// Shows `url` as the browser tab icon while the admin panel is open. The default from
// index.html stays when there is no favicon or it fails to load, and returns on leaving.
function useFavicon(url) {
  useEffect(() => {
    const link = document.querySelector('link[rel="icon"]')
    if (!url || !link) return undefined
    const { href, type } = link
    const img = new Image()
    img.onload = () => {
      link.removeAttribute('type') // the default is an SVG, an upload usually isn't
      link.href = url
    }
    img.src = url
    return () => {
      img.onload = null
      link.type = type
      link.href = href
    }
  }, [url])
}

// The institute's uploaded logo (Institute settings > Branding); the psofts mark when there is none.
function Brand() {
  const { stale, reload } = useApi('/api/admin/profile')
  const [broken, setBroken] = useState(null) // a logo URL that failed to load
  // Sent by the settings page after the logo or favicon is replaced or removed.
  useEffect(() => {
    window.addEventListener('admin:branding', reload)
    return () => window.removeEventListener('admin:branding', reload)
  }, [reload])
  useFavicon(stale?.profile?.favicon)
  const logo = stale?.profile?.logo
  const custom = logo && logo !== broken
  return (
    <>
      {custom ? (
        <img src={logo} alt="Institute logo" onError={() => setBroken(logo)} className="h-10 max-w-[110px] shrink-0 object-contain" />
      ) : (
        <BrandMark />
      )}
      <span className="hidden whitespace-nowrap sm:inline">
        {!custom && 'psofts '}
        <b className="text-brand">Admin</b>
      </span>
    </>
  )
}

export default function AdminLayout() {
  const user = useSession()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  // Opened from the superadmin panel ("Open admin panel"): offer the way back.
  const { returnSession, switchBack } = useAuth()
  const backToSuperadmin = () => {
    navigate('/superadmin/institutes')
    switchBack()
  }
  const menu = visibleMenu(MENU, user?.features)
  const [menuOpen, setMenuOpen] = useState(false) // small screens: drawer
  // Desktop: hide/show the side menu; remembered between visits.
  const [sideHidden, setSideHidden] = useState(() => localStorage.getItem(SIDE_KEY) === '1')
  const toggleSide = () =>
    setSideHidden((h) => {
      localStorage.setItem(SIDE_KEY, h ? '0' : '1')
      return !h
    })

  return (
    <div className="min-h-screen">
      {/* top bar: always across the full width, above the side menu and the page */}
      <header className="[--text-color-ink-2:#333333] fixed inset-x-0 top-0 z-30 flex h-16 items-center gap-2.5 border-b border-line bg-white px-4 sm:gap-3.5 lg:pr-7 lg:pl-5">
        <button
          type="button"
          onClick={() => setMenuOpen((o) => !o)}
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen}
          className="grid size-9 shrink-0 place-items-center rounded-lg text-ink-2 hover:bg-page lg:hidden"
        >
          <MenuIcon className="size-5" />
        </button>
        {/* on desktop as wide as the side menu, so its button sits at the menu's edge */}
        <div className="flex items-center gap-2.5 text-lg font-bold lg:w-[220px]">
          <Brand />
          <button
            type="button"
            onClick={toggleSide}
            aria-label={sideHidden ? 'Show menu' : 'Hide menu'}
            title={sideHidden ? 'Show menu' : 'Hide menu'}
            className="ml-auto hidden size-8 place-items-center rounded-lg text-ink-2 hover:bg-page hover:text-ink lg:grid"
          >
            {sideHidden ? <PanelLeftOpen className="size-[18px]" /> : <PanelLeftClose className="size-[18px]" />}
          </button>
        </div>
        <MegaMenu menu={menu} />
        <GlobalSearch menu={menu} />
        {returnSession?.role === 'superadmin' && (
          <button
            type="button"
            onClick={backToSuperadmin}
            className="inline-flex h-9 items-center gap-2 rounded-xl border border-line bg-white px-2.5 text-sm font-semibold text-ink-2 transition hover:border-brand/40 hover:text-brand sm:px-3.5"
          >
            <ArrowLeft className="size-4" />
            <span className="hidden sm:inline">Back to Superadmin</span>
          </button>
        )}
        <NotificationBell />
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="grid size-9 shrink-0 place-items-center rounded-full bg-linear-135 from-brand-light via-brand to-brand-dark text-sm font-bold text-white">
            {initials(user?.name, user?.email)}
          </div>
          <div className="hidden min-w-0 leading-tight sm:grid">
            <strong className="text-sm">{user?.name || 'Admin'}</strong>
            <small className="truncate text-xs text-ink-2">
              {user?.email}
              {user?.isStaff ? ' · Staff' : ''}
            </small>
          </div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="inline-flex h-9 items-center gap-2 rounded-xl border border-line bg-white px-2.5 text-sm font-semibold text-ink-2 transition hover:border-red-200 hover:text-red-600 sm:px-3.5"
        >
          <LogOut className="size-4" />
          <span className="hidden sm:inline">Log out</span>
        </button>
      </header>

      {menuOpen && <div className="fixed inset-0 z-20 bg-ink/35 lg:hidden" onClick={() => setMenuOpen(false)} />}
      {/* sidebar: slide-out drawer on small screens; on desktop a fixed column that slides away when hidden */}
      <aside
        className={
          '[--text-color-ink:#020202] [--text-color-ink-2:#020202] fixed top-16 bottom-0 left-0 z-20 flex w-68 flex-col border-r border-line bg-white shadow-2xl transition-transform duration-300 ease-in-out ' +
          'lg:w-[260px] lg:shadow-none ' +
          (menuOpen ? 'translate-x-0 ' : '-translate-x-full ') +
          (sideHidden ? 'lg:-translate-x-full' : 'lg:translate-x-0')
        }
      >
        <nav className="flex-1 overflow-y-auto px-3 py-4">
          <div className="grid gap-0.5">
            {menu.map((group) =>
              group.items.length > 1 && group.section ? (
                <MenuGroup key={group.section} group={group} pathname={pathname} onNavigate={() => setMenuOpen(false)} />
              ) : (
                group.items.map((n) => <MenuLink key={n.to} item={n} items={group.items} onNavigate={() => setMenuOpen(false)} />)
              ),
            )}
          </div>
        </nav>
        <div className="border-t border-line p-3">
          <button
            type="button"
            onClick={logout}
            className="flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm font-normal text-ink-2 transition hover:bg-red-50 hover:text-red-600"
          >
            <LogOut className="size-[18px]" />
            Log out
          </button>
        </div>
      </aside>

      <div className={'flex min-w-0 flex-col pt-16 transition-[padding] duration-300 ease-in-out ' + (sideHidden ? 'lg:pl-0' : 'lg:pl-[260px]')}>
        <main className="w-full max-w-7xl p-4 has-[.wide-page]:max-w-none lg:p-7 lg:has-[.wide-page]:px-5 lg:has-[.wide-page]:py-4">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
