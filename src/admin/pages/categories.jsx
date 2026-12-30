// Categories: the names an institute groups its packages, books, videos… by, one tab per kind of content.
// Backend: /api/admin/misc/category (managed lists), the /categories endpoint of the blog
// (names typed on each post) and /api/admin/misc/instructions (test instructions).
import { BookOpen, ClipboardList, CornerDownRight, ExternalLink, FolderOpen, FolderPlus, Info, Megaphone, Package, Pencil, PenSquare, Plus, SearchX, Trash2, Video } from 'lucide-react'
import { useState } from 'react'

import { request } from '../api/client'
import { useApi } from '../api/useApi'
import { useSession } from '../auth/auth'
import { CategoryModal, DeleteCategoryModal } from '../components/categoryForms'
import RichText from '../components/RichText'
import { ConfirmModal, FormModal, LoadError, PageNotice } from '../components/dialogs'
import { Badge, Button, Card, Field, IconButton, Input, PageHeader, SearchInput, cx } from '../components/ui'
import { BOOKS_TREE, VIDEOS_TREE, isWithin } from '../lib/categoryTree'
import { hasFeature } from '../lib/features'
import { idOf, plural, truthyStatus, withIds } from '../lib/format'
import { useCategoryTree } from '../lib/useCategoryTree'

const CAT = '/api/admin/misc/category'
const INSTRUCTIONS = '/api/admin/misc/instructions/'
const SEARCH_FROM = 7 // rows before a list gets its own search box

/*
 * kind 'managed'       rows of the `category` collection (category_type = id): add / rename / on-off / delete here
 * kind 'tree'          the same rows, nested (books, videos): see lib/categoryTree.js
 * kind 'typed'         a free-text field on each item; the list is read from the area's /categories endpoint
 * kind 'instructions'  instruction sets shown before a test
 * page: the section it belongs to; tabs of sections the institute doesn't have are left out.
 */
const TABS = [
  { id: 'packages', kind: 'managed', label: 'Packages', title: 'Package categories', one: 'category', many: 'categories', icon: Package, tone: 'bg-brand-soft text-brand', page: '/admin/packages', hint: 'Group your packages so students can find the right one.', example: 'JEE Main' },
  { id: 'documents', kind: 'managed', label: 'Documents', title: 'Document categories', one: 'category', many: 'categories', icon: FolderOpen, tone: 'bg-amber-50 text-amber-600', page: '/admin/documents', hint: 'Sort notes and PDFs by subject or type.', example: 'Class notes' },
  { id: 'ebooks', kind: 'tree', of: BOOKS_TREE, label: 'Books', title: 'Book categories', one: 'category', many: 'categories', icon: BookOpen, tone: 'bg-purple-50 text-purple-600', page: '/admin/ebooks', hint: 'Shelves for your book library.' },
  { id: 'videos', kind: 'tree', of: VIDEOS_TREE, label: 'Videos', title: 'Video categories', one: 'category', many: 'categories', icon: Video, tone: 'bg-red-50 text-red-600', page: '/admin/videos', hint: 'Group your lectures by subject and chapter.' },
  { id: 'blog', kind: 'typed', label: 'Blog', title: 'Blog categories', one: 'category', many: 'categories', icon: PenSquare, tone: 'bg-green-50 text-green-600', page: '/admin/blog', item: 'blog post', api: '/api/admin/blog/categories' },
  { id: 'news', kind: 'managed', label: 'News', title: 'News', one: 'news item', many: 'news items', icon: Megaphone, tone: 'bg-pink-50 text-pink-600', hint: 'Short news titles for your institute.', example: 'Admissions open' },
  { id: 'instructions', kind: 'instructions', label: 'Instructions', title: 'Test instructions', one: 'instruction set', many: 'instruction sets', icon: ClipboardList, tone: 'bg-sky-50 text-sky-600', page: '/admin/tests' },
]

const norm = (s) => String(s || '').trim().toLowerCase()
const byName = (name) => (a, b) => name(a).localeCompare(name(b), undefined, { numeric: true, sensitivity: 'base' })
const titleOf = (r) => r.title || 'Untitled'

/* ---------- building blocks ---------- */

const ListBox = ({ children }) => <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">{children}</ul>

const Row = ({ icon: Icon, tone, title, sub, muted, dashed, children }) => (
  <li className={cx('flex min-h-14 items-center gap-3 px-3 py-2 transition sm:px-4', dashed ? 'bg-page/50' : 'hover:bg-page/60')}>
    <span className={cx('grid size-9 shrink-0 place-items-center rounded-lg', muted ? 'bg-page text-ink-2' : tone)}><Icon className="size-[18px]" /></span>
    <div className="min-w-0 flex-1">
      <div className={cx('flex items-center gap-2 text-sm font-semibold', muted && 'text-ink-2')}><span className="truncate" title={title}>{title}</span>{muted && <Badge>Off</Badge>}</div>
      {sub && <div className="truncate text-xs text-ink-2">{sub}</div>}
    </div>
    {children && <div className="flex shrink-0 items-center gap-1">{children}</div>}
  </li>
)

const Blank = ({ icon: Icon, tone, title, text, action }) => (
  <div className="grid place-items-center gap-1.5 rounded-xl border border-dashed border-line px-6 py-12 text-center">
    <span className={cx('mb-1.5 grid size-14 place-items-center rounded-2xl', tone)}><Icon className="size-7" /></span>
    <div className="font-bold">{title}</div>
    <p className="max-w-sm text-sm text-ink-2">{text}</p>
    {action && <div className="mt-3">{action}</div>}
  </div>
)

const Loading = () => (
  <div role="status" aria-label="Loading" className="grid gap-2">
    {[0, 1, 2].map((i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-page" />)}
  </div>
)

const NoMatch = ({ q }) => <Blank icon={SearchX} tone="bg-page text-ink-2" title="No match" text={`Nothing here matches “${q.trim()}”.`} />

/** On/off switch that shows the saved state; `onChange` is awaited. */
function Switch({ on, label, onChange }) {
  const [busy, setBusy] = useState(false)
  async function go() {
    setBusy(true)
    try {
      await onChange(!on)
    } finally {
      setBusy(false)
    }
  }
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} title={on ? 'On: shown in pick lists' : 'Off: hidden from pick lists'} disabled={busy} onClick={go} className="grid h-8 w-12 place-items-center disabled:opacity-50">
      <span className={cx('relative h-5 w-9 rounded-full transition', on ? 'bg-brand' : 'bg-ink/20')}>
        <span className={cx('absolute top-0.5 size-4 rounded-full bg-white shadow transition-all', on ? 'left-[18px]' : 'left-0.5')} />
      </span>
    </button>
  )
}

/** The heading of the open tab plus its content. */
function Panel({ tab, count, action, children }) {
  return (
    <Card className="p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <span className={cx('grid size-11 shrink-0 place-items-center rounded-xl', tab.tone)}><tab.icon className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg leading-tight font-bold">{tab.title}</h2>
          <p className="text-sm text-ink-2">{count === undefined ? 'Loading…' : plural(count, tab.one, tab.many)}</p>
        </div>
        {action}
      </div>
      {children}
    </Card>
  )
}

const OpenPage = ({ tab }) => <Button size="sm" variant="secondary" icon={ExternalLink} to={tab.page}>Open {tab.label}</Button>

/* ---------- managed lists ---------- */

function AddRow({ label, placeholder, onAdd }) {
  const [v, setV] = useState('')
  const [busy, setBusy] = useState(false)
  async function go(e) {
    e.preventDefault()
    if (!v.trim()) return
    setBusy(true)
    // A failed add keeps the text, so it can be fixed and retried; the page shows the error.
    if (await onAdd(v.trim())) setV('')
    setBusy(false)
  }
  return (
    <form className="flex min-w-0 flex-1 gap-2" onSubmit={go}>
      <Input aria-label={label} value={v} maxLength={120} onChange={(e) => setV(e.target.value)} placeholder={placeholder} />
      <Button icon={Plus} type="submit" disabled={busy || !v.trim()}>{busy ? 'Adding…' : 'Add'}</Button>
    </form>
  )
}

function RenameModal({ row, tab, siblings, onClose, onSaved }) {
  const [title, setTitle] = useState(row.title || '')
  return (
    <FormModal
      title={`Rename ${tab.one}`}
      size="sm"
      onClose={onClose}
      onSubmit={async () => {
        const name = title.trim()
        if (!name) throw new Error('Enter a name.')
        if (siblings.some((r) => r.id !== row.id && norm(r.title) === norm(name))) throw new Error(`"${name}" already exists.`)
        if (name !== row.title) await request(`${CAT}/${row.id}`, { method: 'PUT', body: { title: name } })
        onSaved()
      }}
    >
      <Field label="Name" required><Input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} autoFocus /></Field>
    </FormModal>
  )
}

function ManagedList({ tab, res, rows }) {
  const [q, setQ] = useState('')
  const [notice, setNotice] = useState(null)
  const [modal, setModal] = useState(null) // { rename: row } | { del: row }
  const known = new Set(rows.map((r) => norm(r.title)))
  const shown = rows.filter((r) => norm(r.title).includes(norm(q))).sort(byName(titleOf))
  const fail = (text) => setNotice({ tone: 'error', text })

  /** Resolves to whether it was added. */
  async function add(title) {
    if (known.has(norm(title))) {
      fail(`"${title}" already exists.`)
      return false
    }
    try {
      await request(CAT, { method: 'POST', body: { title, category_type: tab.id, status: '1' } })
      setNotice(null)
      setQ('')
      res.reload()
      return true
    } catch (err) {
      fail(err.message)
      return false
    }
  }
  async function setStatus(row, on) {
    try {
      await request(`${CAT}/${row.id}`, { method: 'PUT', body: { status: on ? '1' : '0' } })
      setNotice(null)
      res.reload()
    } catch (err) {
      fail(err.message)
    }
  }

  return (
    <Panel tab={tab} count={res.stale && rows.length} action={tab.page && <OpenPage tab={tab} />}>
      <PageNotice notice={notice} onClose={() => setNotice(null)} />
      <div className="mb-4 flex flex-col gap-2.5 rounded-xl bg-page p-3 sm:flex-row sm:items-center">
        <AddRow label={`New ${tab.one}`} placeholder={`New ${tab.one}, e.g. ${tab.example}`} onAdd={add} />
        {rows.length >= SEARCH_FROM && <SearchInput placeholder="Search this list" value={q} onChange={(e) => setQ(e.target.value)} className="sm:max-w-60" />}
      </div>
      {!res.stale ? (
        !res.error && <Loading />
      ) : !rows.length ? (
        <Blank icon={tab.icon} tone={tab.tone} title={`No ${tab.many} yet`} text={`${tab.hint} Type a name above and press Add.`} />
      ) : !shown.length ? (
        <NoMatch q={q} />
      ) : (
        <ListBox>
          {shown.map((r) => {
            const on = truthyStatus(r.status)
            return (
              <Row key={r.id} icon={tab.icon} tone={tab.tone} title={titleOf(r)} muted={!on}>
                <Switch on={on} label={`Show ${titleOf(r)} in pick lists`} onChange={(next) => setStatus(r, next)} />
                <IconButton icon={Pencil} label={`Rename ${titleOf(r)}`} tone="brand" onClick={() => setModal({ rename: r })} />
                <IconButton icon={Trash2} label={`Delete ${titleOf(r)}`} tone="danger" onClick={() => setModal({ del: r })} />
              </Row>
            )
          })}
        </ListBox>
      )}
      {modal?.rename && <RenameModal row={modal.rename} tab={tab} siblings={rows} onClose={() => setModal(null)} onSaved={() => { setModal(null); res.reload() }} />}
      {modal?.del && (
        <ConfirmModal
          title={`Delete ${tab.one}?`}
          message={`"${titleOf(modal.del)}" will be deleted.${tab.page ? ` ${tab.label} that use it stay, but lose this label.` : ''} To only hide it from pick lists, switch it off instead.`}
          onConfirm={async () => {
            await request(`${CAT}/${modal.del.id}`, { method: 'DELETE' })
            setModal(null)
            res.reload()
          }}
          onClose={() => setModal(null)}
        />
      )}
    </Panel>
  )
}

/* ---------- book and video categories (a tree) ---------- */

function CategoryTreeList({ tab, cats }) {
  const [q, setQ] = useState('')
  const [notice, setNotice] = useState(null)
  const [modal, setModal] = useState(null) // { add: parent path } | { edit: path } | { del: node }
  // A search keeps the parents of a match, so its place in the tree stays visible.
  const hits = cats.flat.filter((n) => norm(n.path).includes(norm(q)))
  const shown = q.trim() ? cats.flat.filter((n) => hits.some((h) => isWithin(h.path, n.path))) : cats.flat
  const done = (_, text) => {
    setModal(null)
    setNotice({ tone: 'success', text })
    cats.reload()
  }
  async function setStatus(row, on) {
    try {
      await request(`${CAT}/${row.id}`, { method: 'PUT', body: { status: on ? '1' : '0' } })
      setNotice(null)
      cats.reload()
    } catch (err) {
      setNotice({ tone: 'error', text: err.message })
    }
  }
  const add = <Button icon={Plus} onClick={() => setModal({ add: '' })}>New category</Button>
  return (
    <Panel tab={tab} count={cats.ready ? cats.flat.length : undefined} action={<><OpenPage tab={tab} />{add}</>}>
      <PageNotice notice={notice} onClose={() => setNotice(null)} />
      {cats.flat.length >= SEARCH_FROM && <div className="mb-4 flex"><SearchInput placeholder="Search this list" value={q} onChange={(e) => setQ(e.target.value)} /></div>}
      {!cats.ready ? (
        !cats.res.error && <Loading />
      ) : !cats.flat.length ? (
        <Blank icon={tab.icon} tone={tab.tone} title="No categories yet" text={`${tab.hint} A category can hold sub-categories, e.g. Physics, then Mechanics.`} action={add} />
      ) : !shown.length ? (
        <NoMatch q={q} />
      ) : (
        <ListBox>
          {shown.map((n) => {
            const row = cats.rows[n.path]
            const on = !row || truthyStatus(row.status)
            return (
              <li key={n.path} className="flex min-h-13 flex-wrap items-center justify-end gap-x-3 px-3 py-1.5 transition hover:bg-page/60 sm:px-4">
                <div className="flex min-w-0 flex-1 basis-40 items-center gap-2.5" style={{ paddingLeft: `${Math.min(n.depth, 6) * 1.4}rem` }}>
                  {n.depth > 0 && <CornerDownRight className="size-4 shrink-0 text-ink-2/60" />}
                  <span className={cx('grid size-8 shrink-0 place-items-center rounded-lg', on && !n.depth ? tab.tone : 'bg-page text-ink-2')}>{n.children.length ? <FolderOpen className="size-4" /> : <tab.icon className="size-4" />}</span>
                  <div className="min-w-0">
                    <div className={cx('flex items-center gap-2 text-sm font-semibold', !on && 'text-ink-2')}><span className="truncate" title={n.path}>{n.name}</span>{!on && <Badge>Off</Badge>}</div>
                    <div className="text-xs text-ink-2">{plural(n.count, tab.of.one)}</div>
                  </div>
                </div>
                {n.path !== 'Other' && (
                  <div className="flex shrink-0 items-center gap-1">
                    {row && <Switch on={on} label={`Show ${n.path} in pick lists`} onChange={(next) => setStatus(row, next)} />}
                    <IconButton icon={FolderPlus} label={`Add sub-category in ${n.path}`} onClick={() => setModal({ add: n.path })} />
                    <IconButton icon={Pencil} label={`Edit ${n.path}`} tone="brand" onClick={() => setModal({ edit: n.path })} />
                    <IconButton icon={Trash2} label={`Delete ${n.path}`} tone="danger" onClick={() => setModal({ del: n })} />
                  </div>
                )}
              </li>
            )
          })}
        </ListBox>
      )}
      {(modal?.add !== undefined || modal?.edit) && <CategoryModal kind={tab.of} names={cats.flat.map((n) => n.path)} parent={modal.add} path={modal.edit} onClose={() => setModal(null)} onSaved={done} />}
      {modal?.del && <DeleteCategoryModal kind={tab.of} node={modal.del} onClose={() => setModal(null)} onDeleted={done} />}
    </Panel>
  )
}

/* ---------- names typed on each video / blog post ---------- */

function TypedList({ tab, res }) {
  const [q, setQ] = useState('')
  const names = res.stale?.categories ?? []
  const shown = names.filter((n) => norm(n).includes(norm(q)))
  return (
    <Panel tab={tab} count={res.stale && names.length} action={<OpenPage tab={tab} />}>
      <LoadError res={res} what={tab.title.toLowerCase()} />
      {names.length > 0 && (
        <div className="mb-4 flex flex-col gap-2.5 rounded-xl bg-page p-3 sm:flex-row sm:items-center">
          <p className="flex min-w-0 flex-1 items-start gap-2 text-sm text-ink-2"><Info className="mt-0.5 size-4 shrink-0" /> These come from the category typed on each {tab.item}. To add or rename one, edit the {tab.item}.</p>
          {names.length >= SEARCH_FROM && <SearchInput placeholder="Search this list" value={q} onChange={(e) => setQ(e.target.value)} className="sm:max-w-60" />}
        </div>
      )}
      {!res.stale ? (
        !res.error && <Loading />
      ) : !names.length ? (
        <Blank icon={tab.icon} tone={tab.tone} title="No categories yet" text={`Type a category when you add or edit a ${tab.item}, and it will appear here.`} action={<Button to={tab.page}>Go to {tab.label}</Button>} />
      ) : !shown.length ? (
        <NoMatch q={q} />
      ) : (
        <ListBox>{shown.map((n) => <Row key={n} icon={tab.icon} tone={tab.tone} title={n} />)}</ListBox>
      )}
    </Panel>
  )
}

/* ---------- test instructions ---------- */

function InstructionsModal({ row, onClose, onSubmit }) {
  const [title, setTitle] = useState(row?.title || '')
  const [code, setCode] = useState(row?.code || '')
  return (
    <FormModal
      title={`${row ? 'Edit' : 'Add'} instructions`}
      size="lg"
      onClose={onClose}
      onSubmit={async () => {
        if (!title.trim()) throw new Error('Enter a title.')
        await onSubmit({ title: title.trim(), code })
      }}
    >
      <Field label="Title" required><Input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus placeholder="e.g. JEE Main instructions" /></Field>
      <Field label="Instructions"><RichText media={false} resetKey={row?.id || 'new'} value={code} onChange={setCode} minRows={8} placeholder="1. The test has 90 questions…" /></Field>
    </FormModal>
  )
}

function InstructionsList({ tab, res, rows }) {
  const user = useSession()
  const [q, setQ] = useState('')
  const [modal, setModal] = useState(null) // { edit: row | null } | { del: row }
  const shown = rows.filter((r) => norm(titleOf(r)).includes(norm(q))).sort(byName(titleOf))
  const add = <Button icon={Plus} onClick={() => setModal({ edit: null })}>Add instructions</Button>

  async function save(values) {
    const row = modal.edit
    // The PUT route takes the row id as a query parameter too, and writes `created_by` as sent.
    if (row) await request(`${INSTRUCTIONS}${row.id}`, { method: 'PUT', query: { rowId: row.id }, body: { ...values, created_by: user?.id || '' } })
    else await request(INSTRUCTIONS, { method: 'POST', body: values })
    setModal(null)
    res.reload()
  }

  return (
    <Panel tab={tab} count={res.stale && rows.length} action={rows.length > 0 && add}>
      <LoadError res={res} what="test instructions" />
      {rows.length >= SEARCH_FROM && <div className="mb-4 flex"><SearchInput placeholder="Search instructions" value={q} onChange={(e) => setQ(e.target.value)} /></div>}
      {!res.stale ? (
        !res.error && <Loading />
      ) : !rows.length ? (
        <Blank icon={tab.icon} tone={tab.tone} title="No test instructions yet" text="Write what students should read before a test starts, then pick it in the test's settings." action={add} />
      ) : !shown.length ? (
        <NoMatch q={q} />
      ) : (
        <ListBox>
          {shown.map((r) => (
            <Row key={r.id} icon={tab.icon} tone={tab.tone} title={titleOf(r)} sub={(r.code || '').replace(/<[^>]*>|&nbsp;/g, ' ').trim()}>
              <IconButton icon={Pencil} label={`Edit ${titleOf(r)}`} tone="brand" onClick={() => setModal({ edit: r })} />
              <IconButton icon={Trash2} label={`Delete ${titleOf(r)}`} tone="danger" onClick={() => setModal({ del: r })} />
            </Row>
          ))}
        </ListBox>
      )}
      {modal && 'edit' in modal && <InstructionsModal row={modal.edit} onClose={() => setModal(null)} onSubmit={save} />}
      {modal?.del && (
        <ConfirmModal
          title="Delete instructions?"
          message={`"${titleOf(modal.del)}" will be deleted. Tests using it stop showing these instructions.`}
          onConfirm={async () => {
            await request(`${INSTRUCTIONS}${modal.del.id}`, { method: 'DELETE' })
            setModal(null)
            res.reload()
          }}
          onClose={() => setModal(null)}
        />
      )}
    </Panel>
  )
}

/* ---------- page ---------- */

export function CategoriesPage() {
  const features = useSession()?.features
  const tabs = TABS.filter((t) => !t.page || hasFeature(features, t.page))
  const [picked, setPicked] = useState('')
  const tab = tabs.find((t) => t.id === picked) || tabs[0]

  const apiOf = (id) => tabs.find((t) => t.id === id)?.api || null
  const managed = useApi(`${CAT}/`)
  const typed = { blog: useApi(apiOf('blog')) }
  const instructions = useApi(tabs.some((t) => t.id === 'instructions') ? INSTRUCTIONS : null)

  // Asked for only with the module on: the API refuses otherwise.
  const has = (id) => ({ enabled: tabs.some((t) => t.id === id) })
  const trees = { ebooks: useCategoryTree(BOOKS_TREE, has('ebooks')), videos: useCategoryTree(VIDEOS_TREE, has('videos')) }

  const all = withIds(managed.stale?.results)
  const rowsOf = (t) => all.filter((r) => r.category_type === t.id)
  const sets = (Array.isArray(instructions.stale) ? instructions.stale : []).map((r) => ({ ...r, id: idOf(r._id ?? r.id) }))
  const countOf = (t) => {
    if (t.kind === 'managed') return managed.stale && rowsOf(t).length
    if (t.kind === 'tree') return trees[t.id].ready ? trees[t.id].flat.length : undefined
    if (t.kind === 'typed') return typed[t.id].stale?.categories?.length
    return instructions.stale && sets.length
  }

  function onTabKey(e) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const next = tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length]
    setPicked(next.id)
    document.getElementById(`cat-tab-${next.id}`)?.focus()
  }

  return (
    <>
      <PageHeader preview={false} title="Categories" subtitle="Keep your content organised. Choose a type, then add or edit its categories." />
      <LoadError res={managed} what="categories" />

      {/* a vertical menu beside the list; on small screens, cards above it */}
      <div className="grid items-start gap-4 lg:grid-cols-[230px_minmax(0,1fr)]">
        <div role="tablist" aria-label="Category types" aria-orientation="vertical" onKeyDown={onTabKey} className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:sticky lg:top-20 lg:grid-cols-1 lg:gap-1 lg:rounded-2xl lg:border lg:border-line lg:bg-white lg:p-2 lg:shadow-sm lg:shadow-ink/5">
          {tabs.map((t) => {
            const on = t.id === tab.id
            return (
              <button
                key={t.id}
                id={`cat-tab-${t.id}`}
                type="button"
                role="tab"
                aria-selected={on}
                aria-controls="cat-panel"
                tabIndex={on ? 0 : -1}
                onClick={() => setPicked(t.id)}
                className={cx('flex min-w-0 items-center gap-2.5 rounded-2xl border p-3 text-left transition lg:rounded-xl lg:border-transparent lg:p-2 lg:ring-0', on ? 'border-brand bg-white ring-4 ring-brand/10 lg:bg-brand-soft' : 'border-line bg-white hover:border-brand/40 lg:hover:bg-page')}
              >
                <span className={cx('grid size-9 shrink-0 place-items-center rounded-xl', t.tone)}><t.icon className="size-[18px]" /></span>
                <span className="min-w-0 lg:flex lg:flex-1 lg:items-center lg:gap-2">
                  <span className={cx('block truncate text-[13px] lg:flex-1 lg:text-sm font-semibold', on && 'text-brand')}>{t.label}</span>
                  <span className={cx('block text-xs tabular-nums lg:pr-1.5 lg:font-semibold', on ? 'text-ink-2 lg:text-brand' : 'text-ink-2')}>{countOf(t) ?? '–'}</span>
                </span>
              </button>
            )
          })}
        </div>

        <div id="cat-panel" className="min-w-0" role="tabpanel" aria-labelledby={`cat-tab-${tab.id}`}>
          {tab.kind === 'managed' && <ManagedList key={tab.id} tab={tab} res={managed} rows={rowsOf(tab)} />}
          {tab.kind === 'tree' && <CategoryTreeList key={tab.id} tab={tab} cats={trees[tab.id]} />}
          {tab.kind === 'typed' && <TypedList key={tab.id} tab={tab} res={typed[tab.id]} />}
          {tab.kind === 'instructions' && <InstructionsList tab={tab} res={instructions} rows={sets} />}
        </div>
      </div>
    </>
  )
}
