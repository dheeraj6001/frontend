// The institute's shared notebook: coloured sections that nest, each with pages of notes that save by themselves.
// API: /api/admin/notebook (backend app/controllers/admin/notebookController.py). Everyone on the
// institute's team works in the same notebook; if two people edit one page, the last save wins.
import { ArrowLeft, Check, ChevronDown, CloudAlert, FilePlus2, FolderPlus, LoaderCircle, NotebookPen, Pencil, Plus, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'

import { request } from '../api/client'
import { useApi } from '../api/useApi'
import PostEditor from '../components/PostEditor'
import { ConfirmModal, FormModal, LoadError } from '../components/dialogs'
import { Button, Card, EmptyState, Field, IconButton, Input, Notice, PageHeader, SearchInput, Select, cx } from '../components/ui'
import { useAction } from '../lib/hooks'
import { fmtDateTime, plural } from '../lib/format'

const API = '/api/admin/notebook'
const COLORS = ['#6366f1', '#0441d6', '#0ea5e9', '#10b981', '#f59e0b', '#f97316', '#ef4444', '#ec4899', '#8b5cf6', '#64748b']
const SAVE_DELAY = 800

/** A note's text without tags. Parsed as a separate, inert document, so nothing in the HTML can run or load. */
const plainText = (html) => (html ? (new DOMParser().parseFromString(html, 'text/html').body.textContent || '').replace(/\s+/g, ' ').trim() : '')
/** `page` (or a change to one) marked as edited now. */
const stamped = (page) => ({ ...page, updatedAt: Date.now() })
const titleOf = (page) => page.title.trim() || 'Untitled page'
const newestFirst = (pages) => [...pages].sort((a, b) => b.updatedAt - a.updatedAt)

/**
 * The flat section list as a tree, plus the same nodes in tree order.
 * Each node has its full path (`title`), its `trail` (ids from the top down to
 * itself) and `within`: the ids of itself and everything under it.
 * `count` includes the pages of the sections inside it.
 */
function sectionTree(sections) {
  const all = []
  const placed = new Set()
  const make = (s, above) => {
    placed.add(s.id)
    const node = { id: s.id, name: s.name, color: s.color, title: above ? `${above.title} > ${s.name}` : s.name, trail: [...(above?.trail || []), s.id] }
    all.push(node)
    node.children = sections.filter((c) => c.parent_id === s.id && !placed.has(c.id)).map((c) => make(c, node))
    node.count = s.pages.length + node.children.reduce((sum, c) => sum + c.count, 0)
    node.within = [s.id, ...node.children.flatMap((c) => c.within)]
    return node
  }
  const ids = new Set(sections.map((s) => s.id))
  const tree = sections.filter((s) => !ids.has(s.parent_id)).map((s) => make(s, null))
  // Two people moving sections at once could leave a loop with no top: show those at the top level.
  for (const s of sections) if (!placed.has(s.id)) tree.push(make(s, null))
  return { tree, all }
}

/**
 * Saves page edits shortly after typing stops, one request at a time so an older save can never
 * land after a newer one. Edits that fail stay queued for the next try.
 * status: 'idle' | 'pending' | 'saving' | 'saved' | 'error'
 */
function useAutosave() {
  const queue = useRef(new Map()) // page id -> latest unsaved { title, content, section_id }
  const busy = useRef(false)
  const timer = useRef(0)
  const [state, setState] = useState({ status: 'idle', error: '' })

  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    if (busy.current || !queue.current.size) return
    busy.current = true
    setState({ status: 'saving', error: '' })
    try {
      while (queue.current.size) {
        const [id, draft] = queue.current.entries().next().value
        queue.current.delete(id)
        try {
          await request(`${API}/pages/${id}`, { method: 'PUT', body: draft })
        } catch (err) {
          if (err.status === 404) throw new Error('This page was deleted, so your last change could not be saved.', { cause: err })
          if (!queue.current.has(id)) queue.current.set(id, draft)
          throw err
        }
      }
      setState({ status: 'saved', error: '' })
    } catch (err) {
      setState({ status: 'error', error: err.message })
    } finally {
      busy.current = false
    }
  }, [])

  const save = useCallback(
    (id, draft) => {
      queue.current.set(id, draft)
      clearTimeout(timer.current)
      timer.current = setTimeout(flush, SAVE_DELAY)
      setState((s) => (s.status === 'pending' ? s : { status: 'pending', error: '' }))
    },
    [flush],
  )

  const forget = useCallback((ids) => ids.forEach((id) => queue.current.delete(id)), [])

  useEffect(() => {
    // Closing the tab with unsaved notes asks first; leaving for another page saves them.
    const warn = (e) => {
      if (!queue.current.size && !busy.current) return
      flush()
      e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('beforeunload', warn)
      flush()
    }
  }, [flush])

  return { ...state, save, flush, forget }
}

function SaveStatus({ status }) {
  const [Icon, text, cls] = {
    idle: [],
    pending: [LoaderCircle, 'Saving…', 'text-ink-2'],
    saving: [LoaderCircle, 'Saving…', 'text-ink-2'],
    saved: [Check, 'Saved', 'text-green-700'],
    error: [CloudAlert, 'Not saved', 'text-red-600'],
  }[status]
  return (
    <span role="status" className={cx('inline-flex items-center gap-1.5 text-xs font-semibold', cls)}>
      {Icon && <Icon className={cx('size-3.5', Icon === LoaderCircle && 'animate-spin')} />}
      {text}
    </span>
  )
}

const MENU_WIDTH = 272

/**
 * The top-level sections as a row of tabs. A tab with sub-sections opens a menu of them, every level indented;
 * while one of those is open, the tab shows its name too. onAdd(id) adds a sub-section.
 */
function SectionTabs({ tree, open, onChange, onAdd }) {
  const box = useRef(null)
  const [menu, setMenu] = useState(null) // { id, left }
  const top = menu && tree.find((n) => n.id === menu.id)
  useEffect(() => {
    box.current?.querySelector('[data-open]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [open?.id])
  useEffect(() => {
    if (!menu) return
    const away = (e) => !box.current?.contains(e.target) && setMenu(null)
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      setMenu(null)
      box.current?.querySelector('[aria-expanded=true]')?.focus()
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', onKey)
    }
  }, [menu])

  // The row scrolls, so the menu hangs from the box around it, lined up with its tab and kept inside.
  const leftOf = (button) => {
    const area = box.current.getBoundingClientRect()
    return Math.max(0, Math.min(button.getBoundingClientRect().left - area.left, area.width - MENU_WIDTH))
  }
  const follow = () => {
    const button = menu && box.current.querySelector('[aria-expanded=true]')
    if (button) setMenu({ ...menu, left: leftOf(button) })
  }
  function clickTab(e, n) {
    if (menu?.id === n.id) return setMenu(null)
    setMenu(n.children.length ? { id: n.id, left: leftOf(e.currentTarget) } : null)
    if (!open?.trail.includes(n.id)) onChange(n.id)
  }
  const pick = (id) => {
    setMenu(null)
    onChange(id)
  }
  const item = (n, depth) => (
    <li key={n.id}>
      <button type="button" title={n.title} aria-current={n.id === open?.id || undefined} onClick={() => pick(n.id)} style={{ paddingLeft: `${0.75 + depth * 1.1}rem` }} className={cx('flex h-9 w-full items-center gap-2 rounded-lg pr-3 text-left text-sm', depth > 1 ? 'font-medium' : 'font-semibold', n.id === open?.id ? 'bg-brand-soft text-brand' : 'hover:bg-page')}>
        <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: n.color }} />
        <span className="min-w-0 flex-1 truncate">{n.name}</span>
        <span className="text-xs font-medium text-ink-2 tabular-nums">{n.count}</span>
      </button>
      {n.children.length > 0 && <ul>{n.children.map((c) => item(c, depth + 1))}</ul>}
    </li>
  )
  return (
    <nav ref={box} aria-label="Sections" className="relative min-w-0 sm:flex-1">
      <ul className="flex gap-1 overflow-x-auto" onScroll={follow}>
        {tree.map((n) => {
          const on = open?.trail.includes(n.id)
          const inside = on && open.id !== n.id
          return (
            <li key={n.id} className="shrink-0">
              <button type="button" title={n.title} data-open={on || undefined} aria-current={n.id === open?.id || undefined} aria-expanded={n.children.length ? menu?.id === n.id : undefined} onClick={(e) => clickTab(e, n)} className={cx('flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-semibold transition', on ? 'bg-brand-soft text-brand' : 'text-ink hover:bg-page')}>
                <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: n.color }} />
                <span className="max-w-48 truncate">{n.name}</span>
                {inside && <span className="max-w-40 truncate font-medium">› {open.name}</span>}
                <span className={cx('text-xs font-medium tabular-nums', !on && 'text-ink-2')}>{inside ? open.count : n.count}</span>
                {n.children.length > 0 && <ChevronDown className={cx('size-4 shrink-0 transition-transform', menu?.id === n.id && 'rotate-180')} />}
              </button>
            </li>
          )
        })}
      </ul>
      {top && (
        <div style={{ left: menu.left, width: MENU_WIDTH }} className="absolute top-full z-20 mt-2 max-h-[60vh] max-w-full overflow-y-auto rounded-xl border border-line bg-white p-1.5 shadow-xl shadow-ink/10">
          <ul>{item(top, 0)}</ul>
          <button type="button" onClick={() => { setMenu(null); onAdd(top.id) }} className="mt-1 flex h-9 w-full items-center gap-2 rounded-lg border-t border-line px-3 text-sm font-semibold text-brand hover:bg-brand-soft"><Plus className="size-4" /> Add sub-section</button>
        </div>
      )}
    </nav>
  )
}

/** `parents`: sections it can go in, as { id, title }. */
function SectionForm({ section, startParent, parents, onSave, onClose }) {
  const [name, setName] = useState(section?.name || '')
  const [color, setColor] = useState(section?.color || COLORS[0])
  const [parent, setParent] = useState((section ? section.parent_id : startParent) || '')
  const colors = COLORS.includes(color) ? COLORS : [color, ...COLORS]
  return (
    <FormModal title={section ? 'Edit section' : parent ? 'New sub-section' : 'New section'} size="sm" onSubmit={() => onSave({ name, color, parent_id: parent || null })} onClose={onClose}>
      <Field label="Name" required>
        <Input value={name} maxLength={60} autoFocus onChange={(e) => setName(e.target.value)} placeholder="e.g. Staff meetings" />
      </Field>
      <Field label="Inside" hint={section ? 'Its sub-sections and pages move with it.' : 'Pick a section to make this a sub-section.'}>
        <Select value={parent} onChange={(e) => setParent(e.target.value)} options={[{ value: '', label: 'None (top level)' }, ...parents.map((n) => ({ value: n.id, label: n.title }))]} />
      </Field>
      <div role="group" aria-label="Colour" className="grid gap-1.5">
        <span className="text-sm font-semibold">Colour</span>
        <div className="flex flex-wrap gap-2">
          {colors.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Colour ${c}`}
              aria-pressed={c === color}
              onClick={() => setColor(c)}
              className={cx('size-8 rounded-full ring-offset-2 transition', c === color ? 'ring-2 ring-ink' : 'hover:ring-2 hover:ring-line')}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </div>
    </FormModal>
  )
}

function Notebook({ initial }) {
  const [sections, setSections] = useState(initial)
  const [sectionId, setSectionId] = useState(initial[0]?.id)
  const [pageId, setPageId] = useState(null)
  const [search, setSearch] = useState('')
  const [dialog, setDialog] = useState(null) // { type: 'section' | 'deleteSection' | 'deletePage', section?, parent?, page? }
  const [run, creating, actionError, setActionError] = useAction()
  const { status, error: saveError, save, flush, forget } = useAutosave()

  const section = sections.find((s) => s.id === sectionId) || sections[0]
  const home = sections.find((s) => s.pages.some((p) => p.id === pageId)) // the open page's section
  const page = home?.pages.find((p) => p.id === pageId)

  const { tree, all: nodes } = sectionTree(sections)
  const node = nodes.find((n) => n.id === section?.id)
  const pathOf = (id) => nodes.find((n) => n.id === id)?.title

  // A search looks through every section; otherwise the list is the open section's pages, with those of its
  // sub-sections. `section` on a page: shown when it isn't directly in the open section.
  const q = search.trim().toLowerCase()
  const listed = q
    ? sections.flatMap((s) => s.pages.map((p) => ({ ...p, section: s }))).filter((p) => `${p.title} ${plainText(p.content)}`.toLowerCase().includes(q))
    : sections.filter((s) => node?.within.includes(s.id)).flatMap((s) => (s.id === section.id ? s.pages : s.pages.map((p) => ({ ...p, section: s }))))

  const patchSection = (id, change) => setSections((all) => all.map((s) => (s.id === id ? { ...s, ...change(s) } : s)))

  function openSection(id) {
    setSectionId(id)
    setSearch('')
    setPageId(null)
  }

  function editPage(change) {
    const next = { ...page, ...stamped(change) }
    patchSection(home.id, (s) => ({ pages: s.pages.map((p) => (p.id === page.id ? next : p)) }))
    save(page.id, { title: next.title, content: next.content, section_id: home.id })
  }

  function movePage(toId) {
    const moved = stamped(page)
    setSections((all) =>
      all.map((s) => {
        const pages = s.pages.filter((p) => p.id !== page.id)
        return { ...s, pages: s.id === toId ? [moved, ...pages] : pages }
      }),
    )
    setSectionId(toId)
    save(page.id, { title: page.title, content: page.content, section_id: toId })
  }

  const addPage = () =>
    run(async () => {
      const { results } = await request(`${API}/pages`, { method: 'POST', body: { section_id: section.id, title: '', content: '' } })
      patchSection(section.id, (s) => ({ pages: [results, ...s.pages] }))
      setSearch('')
      setPageId(results.id)
    })

  async function saveSection(values) {
    const editing = dialog.section
    const { results } = await request(editing ? `${API}/sections/${editing.id}` : `${API}/sections`, { method: editing ? 'PUT' : 'POST', body: values })
    if (editing) patchSection(editing.id, () => ({ name: results.name, color: results.color, parent_id: results.parent_id }))
    else {
      setSections((all) => [...all, results])
      openSection(results.id)
    }
    setDialog(null)
  }

  async function deleteSection() {
    const { id, pages, parent_id } = dialog.section
    await request(`${API}/sections/${id}`, { method: 'DELETE' })
    forget(pages.map((p) => p.id))
    const left = sections.filter((s) => s.id !== id).map((s) => (s.parent_id === id ? { ...s, parent_id } : s))
    setSections(left)
    openSection(parent_id || left[0]?.id)
    setDialog(null)
  }

  async function deletePage() {
    const { id } = dialog.page
    await request(`${API}/pages/${id}`, { method: 'DELETE' })
    forget([id])
    setSections((all) => all.map((s) => ({ ...s, pages: s.pages.filter((p) => p.id !== id) })))
    setPageId(null)
    setDialog(null)
  }

  return (
    <>
      <PageHeader
        preview={false}
        title="Notebook"
        subtitle="Notes shared with everyone on your team. Changes save automatically."
        actions={
          <>
            <SearchInput placeholder="Search all notes…" aria-label="Search all notes" value={search} onChange={(e) => { setSearch(e.target.value); setPageId(null) }} className={cx('sm:w-64', page && 'hidden lg:block')} />
            <Button icon={FilePlus2} onClick={addPage} disabled={creating || !section}>{creating ? 'Adding…' : 'New page'}</Button>
          </>
        }
      />
      {actionError && <Notice tone="error" className="mb-4" onClose={() => setActionError('')}>{actionError}</Notice>}
      {status === 'error' && (
        <Notice tone="error" className="mb-4">
          {saveError}{' '}
          <button type="button" className="font-semibold underline" onClick={flush}>Try again</button>
        </Notice>
      )}

      {/* on small screens an open page takes the place of the sections and the page list */}
      <Card padded={false} className={cx('mb-4 flex flex-col gap-2 p-2 sm:flex-row sm:items-start', page && 'max-lg:hidden')}>
        <SectionTabs tree={tree} open={q ? undefined : node} onChange={openSection} onAdd={(parent) => setDialog({ type: 'section', parent })} />
        <div className="flex shrink-0 items-center justify-end border-line max-sm:border-t max-sm:pt-1.5 sm:h-10 sm:border-l sm:pl-1.5">
          <IconButton icon={Plus} label="New section" tone="brand" onClick={() => setDialog({ type: 'section' })} />
          {section && !q && (
            <>
              <IconButton icon={FolderPlus} label={`New sub-section in ${section.name}`} onClick={() => setDialog({ type: 'section', parent: section.id })} />
              <IconButton icon={Pencil} label={`Edit section ${section.name}`} onClick={() => setDialog({ type: 'section', section })} />
              <IconButton icon={Trash2} tone="danger" label={`Delete section ${section.name}`} onClick={() => setDialog({ type: 'deleteSection', section })} />
            </>
          )}
        </div>
      </Card>

      <div className="grid items-start gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <Card padded={false} className={cx('p-2 lg:sticky lg:top-20', page && 'max-lg:hidden')}>
          <h2 className="truncate px-3 py-2 text-xs font-bold tracking-wide text-ink-2 uppercase">{q ? 'Search results' : 'Pages'} <span className="font-medium">{listed.length}</span></h2>
          <ul className="grid gap-0.5 lg:max-h-[calc(100vh-9rem)] lg:overflow-y-auto">
            {newestFirst(listed).map((p) => (
              <li key={p.id} className="min-w-0">
                <button type="button" aria-current={p.id === pageId || undefined} onClick={() => setPageId(p.id)} className={cx('block w-full rounded-xl px-3 py-2.5 text-left', p.id === pageId ? 'bg-brand-soft' : 'hover:bg-page')}>
                  <span className={cx('block truncate text-sm font-semibold', p.id === pageId && 'text-brand')}>{titleOf(p)}</span>
                  <span className="block truncate text-xs text-ink-2">{plainText(p.content) || 'No text yet'}</span>
                  {p.section && (
                    <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-2">
                      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: p.section.color }} />
                      <span className="truncate" title={pathOf(p.section.id)}>{pathOf(p.section.id)}</span>
                    </span>
                  )}
                  <span className="mt-0.5 block truncate text-[11px] text-ink-2">{fmtDateTime(new Date(p.updatedAt))}</span>
                </button>
              </li>
            ))}
            {!listed.length && <li className="px-3 py-6 text-center text-sm text-ink-2">{q ? 'No notes match your search.' : 'No pages here yet.'}</li>}
          </ul>
        </Card>

        {page ? (
          <Card className="min-w-0">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setPageId(null)} className="inline-flex min-w-0 max-w-48 items-center gap-1 text-sm font-semibold text-ink-2 hover:text-brand lg:hidden">
                <ArrowLeft className="size-4 shrink-0" /> <span className="truncate">{q ? 'Search results' : section.name}</span>
              </button>
              <SaveStatus status={status} />
              <div className="ml-auto flex items-center gap-1">
                <Select aria-label="Section" value={home.id} onChange={(e) => movePage(e.target.value)} options={nodes.map((n) => ({ value: n.id, label: n.title }))} className="h-9 max-w-44 sm:max-w-72" />
                <IconButton icon={Trash2} tone="danger" label="Delete page" onClick={() => setDialog({ type: 'deletePage', page })} />
              </div>
            </div>
            <input
              key={`title-${page.id}`}
              value={page.title}
              maxLength={200}
              autoFocus={!page.title && !page.content}
              onChange={(e) => editPage({ title: e.target.value })}
              placeholder="Page title"
              aria-label="Page title"
              className="mb-3 w-full bg-transparent text-2xl font-extrabold tracking-tight outline-none placeholder:text-ink-2/50"
            />
            {/* one editor per page: the key gives each page its own undo history */}
            <PostEditor key={page.id} value={page.content} onChange={(content) => editPage({ content })} placeholder="Start writing…" />
          </Card>
        ) : (
          <div className="hidden lg:block">
            <EmptyState
              icon={NotebookPen}
              title={listed.length ? 'Choose a page' : q ? 'No notes match your search' : 'Start your first page'}
              text={listed.length ? 'Pick a page on the left to read or edit it.' : q ? 'Try another word. The search looks through every section.' : 'Keep meeting notes, plans and reminders here.'}
              action={!q && <Button icon={FilePlus2} onClick={addPage} disabled={creating || !section}>New page</Button>}
            />
          </div>
        )}
      </div>

      {dialog?.type === 'section' && <SectionForm section={dialog.section} startParent={dialog.parent} parents={nodes.filter((n) => !dialog.section || !nodes.find((x) => x.id === dialog.section.id).within.includes(n.id))} onSave={saveSection} onClose={() => setDialog(null)} />}
      {dialog?.type === 'deleteSection' && (
        <ConfirmModal
          title="Delete section?"
          message={<>“{dialog.section.name}” and its {plural(dialog.section.pages.length, 'page')} will be deleted for everyone on your team. This can’t be undone.{sections.some((s) => s.parent_id === dialog.section.id) && ' Its sub-sections stay, with their pages, and move up one level.'}</>}
          onConfirm={deleteSection}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === 'deletePage' && (
        <ConfirmModal
          title="Delete page?"
          message={<>“{titleOf(dialog.page)}” will be deleted for everyone on your team. This can’t be undone.</>}
          onConfirm={deletePage}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  )
}

export function NotebookPage() {
  const res = useApi(API)
  if (res.data) return <Notebook initial={res.data.results} />
  return (
    <>
      <PageHeader preview={false} title="Notebook" />
      <LoadError res={res} what="your notebook" />
      {res.loading && <Card><div className="grid min-h-40 place-items-center text-sm text-ink-2">Loading…</div></Card>}
    </>
  )
}
