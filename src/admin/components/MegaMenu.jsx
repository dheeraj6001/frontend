// Top-bar mega menu: every page the login may open, grouped by section in one wide panel.
// Desktop only; small screens have the slide-out side menu.
import { ChevronDown, LayoutGrid } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { NavLink } from 'react-router-dom'

import { cx } from './ui'

/** menu: the already filtered side menu (lib/features.js visibleMenu). */
export default function MegaMenu({ menu }) {
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  const button = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const outside = (e) => !root.current?.contains(e.target) && setOpen(false)
    const escape = (e) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  // Single-page sections share a block per area (data/menu.js); a section left with one page joins General.
  const groups = []
  menu.forEach((g) => {
    const section = g.items.length > 1 ? g.section : g.area || 'General'
    const block = groups.find((b) => b.section === section)
    if (block) block.items.push(...g.items)
    else groups.push({ section, items: [...g.items] })
  })
  const paths = menu.flatMap((g) => g.items.map((i) => i.to))

  return (
    <div ref={root} className="relative hidden lg:block">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls="mega-menu"
        onClick={() => setOpen((o) => !o)}
        className={cx('inline-flex h-9 items-center gap-2 rounded-xl px-3 text-sm font-semibold transition', open ? 'bg-brand-soft text-brand' : 'text-ink-2 hover:bg-page hover:text-ink')}
      >
        <LayoutGrid className="size-[18px]" />
        All pages
        <ChevronDown className={cx('size-4 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <nav
          id="mega-menu"
          aria-label="All pages"
          className="absolute top-full left-0 mt-3.5 grid max-h-[calc(100vh-5.5rem)] gap-x-4 gap-y-5 overflow-y-auto rounded-2xl border border-line bg-white p-5 shadow-xl shadow-ink/10"
          style={{ gridTemplateColumns: `repeat(${Math.min(groups.length, 3)}, 216px)` }}
        >
          {groups.map((g) => (
            <div key={g.section} className="min-w-0">
              <h2 className="mb-1.5 px-2.5 text-xs font-bold tracking-wide text-ink-2 uppercase">{g.section}</h2>
              <ul className="grid gap-0.5">
                {g.items.map((item) => (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={paths.some((p) => p.startsWith(item.to + '/'))}
                      onClick={() => setOpen(false)}
                      className={({ isActive }) =>
                        cx('group flex h-10 items-center gap-2.5 rounded-xl px-2.5 text-sm font-semibold transition', isActive ? 'bg-brand-soft text-brand' : 'hover:bg-page')
                      }
                    >
                      <item.icon className="size-[18px] shrink-0 text-brand" />
                      <span className="truncate">{item.label}</span>
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      )}
    </div>
  )
}
