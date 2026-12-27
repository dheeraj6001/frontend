// Top-bar search: jumps to any page, student, test, video, book or package, or searches just one of those.
// Wide screens show the box in the bar; smaller ones a button that opens it over the bar.
import { BookOpen, FileText, Package, Search, Users, Video, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { useApi } from '../api/useApi'
import { idOf } from '../lib/format'
import { useDebounced } from '../lib/hooks'
import { cx } from './ui'

const MIN_CHARS = 2 // before asking the server
const LIMIT = 5 // results per kind when searching everything
const LIMIT_ONE = 12 // ...and when searching one kind

const studentName = (s) => [s.firstname, s.lastname].filter(Boolean).join(' ').trim() || s.name || s.email || 'Unnamed student'

/**
 * Server-searched kinds. `to` is also the page a login must be allowed to open for its kind to be searched.
 * A result opens `to`/id, or what `open` returns for kinds without a page per record.
 */
const KINDS = [
  { label: 'Students', to: '/admin/students', path: '/api/admin/students/', size: 'limit', rows: (d) => d.results, icon: Users, title: studentName, sub: (s) => [s.email, s.mobile].filter(Boolean).join(' · ') },
  { label: 'Tests', to: '/admin/tests', path: '/api/admin/tests/', size: 'size', rows: (d) => d.data, icon: FileText, title: (t) => t.test_name || 'Untitled test' },
  { label: 'Videos', to: '/admin/videos', path: '/api/admin/videos/', size: 'limit', rows: (d) => d.results, icon: Video, title: (v) => v.title || 'Untitled video', sub: (v) => [v.category, v.duration].filter(Boolean).join(' · '), open: (v) => ({ to: '/admin/videos', state: { play: v } }) },
  { label: 'Books', to: '/admin/ebooks', path: '/api/admin/ebooks/', size: 'limit', rows: (d) => d.results, icon: BookOpen, title: (b) => b.title || 'Untitled book', sub: (b) => [b.author, b.category].filter(Boolean).join(' · ') },
  { label: 'Packages', to: '/admin/packages', path: '/api/admin/packages/', size: 'size', rows: (d) => d.data, icon: Package, title: (p) => p.name || 'Untitled package' },
]

/** One kind's matches as a result group. Calls nothing until there is something to search for. */
function useKind(kind, q, allowed, scope) {
  const wanted = allowed && (!scope || scope === kind.label)
  const res = useApi(wanted && q.length >= MIN_CHARS ? kind.path : null, { search: q, page: 1, [kind.size]: scope ? LIMIT_ONE : LIMIT })
  const items = (res.data ? kind.rows(res.data) || [] : []).map((r) => {
    const id = idOf(r._id ?? r.id)
    return { key: `${kind.label}-${id}`, icon: kind.icon, title: kind.title(r), sub: kind.sub?.(r), ...(kind.open ? kind.open(r) : { to: `${kind.to}/${id}` }) }
  })
  // A 403 means this login (or institute) doesn't have the section: nothing to report.
  return { label: kind.label, items, loading: res.loading, failed: !!res.error && res.error.status !== 403 }
}

/** menu: the already filtered side menu (lib/features.js visibleMenu). */
export default function GlobalSearch({ menu }) {
  const navigate = useNavigate()
  const root = useRef(null)
  const input = useRef(null)
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(0)
  const [scope, setScope] = useState('') // a kind's label, or '' for everything

  const typed = text.trim()
  const q = useDebounced(typed, 250)
  const pages = menu.flatMap((g) => g.items.map((i) => ({ key: i.to, to: i.to, icon: i.icon, title: i.label, sub: g.items.length > 1 ? g.section : '' })))
  const can = (kind) => pages.some((p) => p.to === kind.to)
  const students = useKind(KINDS[0], q, can(KINDS[0]), scope)
  const tests = useKind(KINDS[1], q, can(KINDS[1]), scope)
  const videos = useKind(KINDS[2], q, can(KINDS[2]), scope)
  const books = useKind(KINDS[3], q, can(KINDS[3]), scope)
  const packages = useKind(KINDS[4], q, can(KINDS[4]), scope)
  const scopes = ['', ...KINDS.filter(can).map((k) => k.label)]
  const examples = [...scopes.slice(2), ...scopes.slice(1, 2)].slice(0, 3).join(', ').toLowerCase() || 'pages' // the institute's own sections before students

  const needle = typed.toLowerCase()
  const found = [students, tests, videos, books, packages]
  const settled = q === typed // the server results are for what is in the box now
  const groups = [
    { label: 'Pages', items: needle && !scope ? pages.filter((p) => `${p.title} ${p.sub}`.toLowerCase().includes(needle)).slice(0, 6) : [] },
    ...(settled ? found : []),
  ].filter((g) => g.items.length)
  const flat = groups.flatMap((g) => g.items)
  const active = Math.min(cursor, flat.length - 1)
  const searching = typed.length >= MIN_CHARS && (!settled || found.some((g) => g.loading))
  const failed = settled ? found.filter((g) => g.failed).map((g) => g.label.toLowerCase()) : []

  function show() {
    setOpen(true)
    // The box may only become visible with this render.
    requestAnimationFrame(() => input.current?.focus())
  }
  function close() {
    setOpen(false)
    input.current?.blur()
  }
  function go(item) {
    setText('')
    setScope('')
    setCursor(0)
    close()
    navigate(item.to, { state: item.state })
  }

  useEffect(() => {
    // Ctrl/Cmd+K anywhere, or "/" when not typing in a field.
    const hotkey = (e) => {
      const typing = e.target.closest?.('input, textarea, select, [contenteditable=true]')
      const combo = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k'
      // In a text editor Ctrl+K inserts a link: leave it alone there.
      if ((combo && !e.target.closest?.('[contenteditable=true]')) || (e.key === '/' && !typing)) {
        e.preventDefault()
        show()
      }
    }
    document.addEventListener('keydown', hotkey)
    return () => document.removeEventListener('keydown', hotkey)
  }, [])

  useEffect(() => {
    if (!open) return undefined
    const outside = (e) => !root.current?.contains(e.target) && setOpen(false)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [open])

  function onKeyDown(e) {
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && flat.length) {
      e.preventDefault()
      const next = (active + (e.key === 'ArrowDown' ? 1 : -1) + flat.length) % flat.length
      setCursor(next)
      document.getElementById(`global-search-${next}`)?.scrollIntoView({ block: 'nearest' })
    } else if (e.key === 'Enter' && !e.nativeEvent.isComposing && flat[active]) {
      e.preventDefault()
      go(flat[active])
    }
  }

  function pickScope(next) {
    setScope(next)
    setCursor(0)
    input.current?.focus()
  }

  return (
    <div ref={root} className="flex min-w-0 flex-1 justify-end xl:justify-start">
      <button type="button" aria-label="Search" title="Search" onClick={show} className="grid size-9 shrink-0 place-items-center rounded-lg text-ink-2 hover:bg-page hover:text-ink xl:hidden">
        <Search className="size-5" />
      </button>
      <div className={cx('items-center gap-2 xl:relative xl:flex xl:w-full xl:max-w-md xl:p-0', open ? 'absolute inset-0 z-10 flex bg-white px-4 xl:inset-auto xl:z-auto' : 'hidden')}>
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-2" />
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-label={scope ? `Search ${scope.toLowerCase()}` : 'Search everything'}
            aria-expanded={open}
            aria-controls="global-search-results"
            aria-autocomplete="list"
            aria-activedescendant={open && flat.length ? `global-search-${active}` : undefined}
            autoComplete="off"
            placeholder={scope ? `Search ${scope.toLowerCase()}…` : `Search ${examples}…`}
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setCursor(0)
              setOpen(true)
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
            className="h-10 w-full rounded-xl border border-line bg-page pr-10 pl-9 text-sm outline-none placeholder:text-ink-2/80 focus:border-brand focus:bg-white focus:ring-4 focus:ring-brand/10"
          />
          {text ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setText('')
                input.current?.focus()
              }}
              className="absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-ink-2 hover:bg-page hover:text-ink"
            >
              <X className="size-4" />
            </button>
          ) : (
            <kbd className="pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded-md border border-line bg-white px-1.5 text-xs font-semibold text-ink-2 xl:block">/</kbd>
          )}
        </div>
        <button type="button" onClick={close} className="shrink-0 px-1 text-sm font-semibold text-ink-2 hover:text-brand xl:hidden">Cancel</button>

        {open && (
          <div className="absolute inset-x-2 top-full mt-2 max-h-[min(30rem,calc(100dvh-5.5rem))] overflow-y-auto rounded-2xl border border-line bg-white p-2 shadow-xl shadow-ink/10 xl:inset-x-0">
            <div role="group" aria-label="Search in" className="flex gap-1 overflow-x-auto border-b border-line px-1 pb-2">
              {scopes.map((label) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={scope === label}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pickScope(label)}
                  className={cx('h-8 shrink-0 rounded-lg px-2.5 text-[13px] font-semibold transition', scope === label ? 'bg-brand text-white' : 'text-ink-2 hover:bg-page hover:text-ink')}
                >
                  {label || 'All'}
                </button>
              ))}
            </div>
            <div id="global-search-results" role="listbox" aria-label="Search results">
              {groups.map((g) => (
                <div key={g.label} role="group" aria-label={g.label}>
                  <div className="px-3 pt-2 pb-1 text-xs font-bold tracking-wide text-ink-2 uppercase">{g.label}</div>
                  {g.items.map((item) => {
                    const i = flat.indexOf(item)
                    return (
                      <div
                        key={item.key}
                        id={`global-search-${i}`}
                        role="option"
                        aria-selected={i === active}
                        onMouseMove={() => i !== active && setCursor(i)}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => go(item)}
                        className={cx('flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2', i === active && 'bg-brand-soft')}
                      >
                        <item.icon className="size-[18px] shrink-0 text-brand" />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold">{item.title}</span>
                          {item.sub && item.sub !== item.title && <span className="block truncate text-xs text-ink-2">{item.sub}</span>}
                        </span>
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
            <div role="status" className="text-sm text-ink-2">
              {searching && <p className="px-3 py-2">Searching…</p>}
              {!searching && !flat.length && !failed.length && <p className="px-3 py-4 text-center">{!typed ? `Type to search ${scope ? scope.toLowerCase() : 'everything'}.` : typed.length < MIN_CHARS ? 'Keep typing to search.' : `Nothing found for “${typed}”${scope ? ` in ${scope.toLowerCase()}` : ''}.`}</p>}
              {!searching && failed.length > 0 && <p className="px-3 py-2 text-red-600">Could not search {failed.join(', ')}. Please try again.</p>}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
