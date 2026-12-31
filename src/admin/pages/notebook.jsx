// The institute's shared notebook: coloured sections that nest, each with pages of notes that save by themselves.
// API: /api/admin/notebook (backend app/controllers/admin/notebookController.py). Everyone on the
// institute's team works in the same notebook; if two people edit one page, the last save wins.
import { ArrowLeft, ChevronDown, FilePlus2, FolderPlus, NotebookPen, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { request } from '../api/client'
import { useApi } from '../api/useApi'
import { NotebookDialogs, SaveStatus } from '../components/NotebookParts'
import PostEditor from '../components/PostEditor'
import { LoadError } from '../components/dialogs'
import { Button, Card, EmptyState, IconButton, Notice, PageHeader, SearchInput, Select, cx } from '../components/ui'
import { newestFirst, plainText, titleOf, useNotebook } from '../lib/notebook'
import { fmtDateTime } from '../lib/format'

const API = '/api/admin/notebook'
const sendAdmin = (path, options) => request(API + path, options)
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

/**
 * The notebook as the admin and superadmin panels show it (/notebook has its own design: notebook/Workspace.jsx).
 * send(path, { method, body }): calls the notebook API; must keep the same identity between renders.
 * shared: whether a team works in it. uploadImage(file) → URL: replaces the admin media library upload.
 * extraActions: more buttons for the page header.
 */
export function NotebookView({ initial, send, shared = false, uploadImage, extraActions }) {
  const nb = useNotebook(initial, send)
  const { section, home, page, pageId, nodes, node, tree, q, listed, search, setSearch, setDialog, creating, actionError, setActionError } = nb
  const { status, saveError, flush, pathOf, setPageId, openSection, editPage, movePage, addPage } = nb
  return (
    <>
      <PageHeader
        preview={false}
        title="Notebook"
        subtitle={`${shared ? 'Notes shared with everyone on your team.' : 'Your private notes.'} Changes save automatically.`}
        actions={
          <>
            <SearchInput placeholder="Search all notes…" aria-label="Search all notes" value={search} onChange={(e) => { setSearch(e.target.value); setPageId(null) }} className={cx('sm:w-64', page && 'hidden lg:block')} />
            <Button icon={FilePlus2} onClick={addPage} disabled={creating || !section}>{creating ? 'Adding…' : 'New page'}</Button>
            {extraActions}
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
                    <span className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-2">
                      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: p.section.color }} />
                      <span className="truncate" title={pathOf(p.section.id)}>{pathOf(p.section.id)}</span>
                    </span>
                  )}
                  <span className="mt-0.5 block truncate text-xs text-ink-2">{fmtDateTime(new Date(p.updatedAt))}</span>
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
            <PostEditor key={page.id} value={page.content} onChange={(content) => editPage({ content })} placeholder="Start writing…" uploadImage={uploadImage} />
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

      <NotebookDialogs nb={nb} shared={shared} />
    </>
  )
}

export function NotebookPage() {
  const res = useApi(API)
  if (res.data) return <NotebookView initial={res.data.results} send={sendAdmin} shared />
  return (
    <>
      <PageHeader preview={false} title="Notebook" />
      <LoadError res={res} what="your notebook" />
      {res.loading && <Card><div className="grid min-h-40 place-items-center text-sm text-ink-2">Loading…</div></Card>}
    </>
  )
}
