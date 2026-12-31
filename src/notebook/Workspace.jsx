// The /notebook page's own design: the cover on the left, a tree of sections that drop down to list their pages, and the open
// sheet on the right. On small screens an open sheet takes the place of the cover.
import { ArrowLeft, ChevronRight, FilePlus2, FileText, FolderClosed, FolderOpen, FolderPlus, LayoutDashboard, LogOut, NotebookPen, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { NotebookDialogs, SaveStatus } from '../admin/components/NotebookParts'
import PostEditor from '../admin/components/PostEditor'
import { Button, IconButton, Notice, Select, cx } from '../admin/components/ui'
import { newestFirst, plainText, titleOf, useNotebook } from '../admin/lib/notebook'
import { plural } from '../admin/lib/format'
import { send, uploadImage } from './api'

const shortTime = (t) => {
  const d = new Date(t)
  return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}
const wordCount = (html) => plainText(html).split(' ').filter(Boolean).length

const CoverButton = ({ icon: Icon, label, ...rest }) => (
  <button type="button" aria-label={label} title={label} className="grid size-8 shrink-0 place-items-center rounded-lg text-white/70 transition hover:bg-white/15 hover:text-white" {...rest}>
    <Icon className="size-4" />
  </button>
)

/** A page in the cover's list. The open one looks like part of the sheet beside it. */
function PageRow({ page, on, onOpen, children }) {
  return (
    <button type="button" title={titleOf(page)} aria-current={on || undefined} onClick={() => onOpen(page.id)} className={cx('block w-full rounded-l-lg py-2 pr-4 pl-2 text-left transition', on ? 'bg-white text-ink' : 'text-white/80 hover:bg-white/8 hover:text-white')}>
      <span className="flex items-center gap-2">
        <FileText className={cx('size-4 shrink-0', on ? 'text-brand' : 'text-white/60')} />
        <span className={cx('min-w-0 flex-1 truncate text-sm', on && 'font-semibold')}>{titleOf(page)}</span>
        <span className={cx('shrink-0 text-xs', on ? 'text-ink-2' : 'text-white/60')}>{shortTime(page.updatedAt)}</span>
      </span>
      {children}
    </button>
  )
}

/**
 * A section as a folder of the tree: its heading opens and closes the branch with its pages and the sections inside it.
 * The branch lines are `notebook-tree` in index.css.
 */
function SectionDrop({ node, list }) {
  const { nb, opened, onHeading, onPage, onAdd } = list
  const section = nb.sections.find((s) => s.id === node.id)
  const on = node.id === nb.node?.id
  // The sections around the chosen one stay open, so it can always be seen.
  const open = opened.has(node.id) || (!on && nb.node?.trail.includes(node.id))
  const Folder = open ? FolderOpen : FolderClosed
  return (
    <>
      <button type="button" title={node.title} aria-expanded={open} onClick={() => onHeading(node.id, open && on)} className={cx('flex h-9 w-full items-center gap-2 rounded-l-lg pr-4 pl-1 text-left transition', on ? 'bg-white/10' : 'hover:bg-white/8')}>
        <ChevronRight className={cx('size-4 shrink-0 text-white/60 transition-transform', open && 'rotate-90')} />
        <span className="grid size-6 shrink-0 place-items-center rounded-md text-white" style={{ backgroundColor: node.color }}><Folder className="size-3.5" /></span>
        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white">{node.name}</span>
        <span className="text-xs text-white/60 tabular-nums">{node.count}</span>
      </button>
      {open && (
        <ul className="notebook-tree">
          {on && (
            <li className="flex items-center gap-1 pr-3">
              <button type="button" onClick={onAdd} disabled={nb.creating} className="mr-auto flex h-9 items-center gap-2 rounded-lg px-2 text-sm font-medium text-accent hover:bg-white/10 disabled:opacity-60"><Plus className="size-4" /> Add page</button>
              <CoverButton icon={FolderPlus} label={`New section inside ${node.name}`} onClick={() => nb.setDialog({ type: 'section', parent: node.id })} />
              <CoverButton icon={Pencil} label={`Edit section ${node.name}`} onClick={() => nb.setDialog({ type: 'section', section })} />
              <CoverButton icon={Trash2} label={`Delete section ${node.name}`} onClick={() => nb.setDialog({ type: 'deleteSection', section })} />
            </li>
          )}
          {node.children.map((c) => <li key={c.id}><SectionDrop node={c} list={list} /></li>)}
          {newestFirst(section.pages).map((p) => <li key={p.id}><PageRow page={p} on={p.id === nb.pageId} onOpen={onPage} /></li>)}
          {!section.pages.length && !node.children.length && !on && <li className="px-2 py-2 text-sm text-white/60">No pages yet</li>}
        </ul>
      )}
    </>
  )
}

export default function Workspace({ initial, shared, name, dashboard, onLogout }) {
  const nb = useNotebook(initial, send)
  const { sections, section, home, page, pageId, nodes, tree, q, listed, search, setSearch, setDialog, status } = nb
  const [opened, setOpened] = useState(() => new Set(initial.slice(0, 1).map((s) => s.id))) // sections dropped down
  const hasPages = sections.some((s) => s.pages.length)

  const unfold = (id) => setOpened((old) => new Set(old).add(id))
  // The heading of the chosen section closes it again; any other becomes the chosen one. The open page stays open.
  function onHeading(id, close) {
    nb.setSectionId(id)
    if (!close) return unfold(id)
    setOpened((old) => new Set([...old].filter((x) => x !== id)))
  }
  function openPage(id) {
    const owner = sections.find((s) => s.pages.some((p) => p.id === id))
    nb.setSectionId(owner.id)
    unfold(owner.id)
    nb.setPageId(id)
  }
  function addPage() {
    unfold(section.id)
    nb.addPage()
  }
  async function leave() {
    // The session is needed to save, so the last edits go first.
    if ((await nb.settle()) || window.confirm('Your last changes could not be saved. Log out anyway?')) onLogout()
  }

  return (
    <div className="flex h-dvh overflow-hidden bg-page text-ink">
      {/* the cover */}
      <aside className={cx('flex w-full flex-col bg-ink text-white md:w-80 md:shrink-0', page && 'max-md:hidden')}>
        <div className="flex items-center gap-3 px-4 pt-5 pb-4">
          <NotebookPen className="size-6 shrink-0 text-accent" />
          <h1 className="min-w-0 flex-1 text-lg font-bold">Notebook</h1>
          <Button size="sm" icon={Plus} onClick={addPage} disabled={nb.creating || !section}>{nb.creating ? 'Adding…' : 'New page'}</Button>
        </div>
        <label className="mx-4 mb-3 flex h-10 items-center gap-2 rounded-xl bg-white/10 px-3 focus-within:ring-2 focus-within:ring-white/40">
          <Search className="size-4 shrink-0 text-white/60" />
          <input type="search" aria-label="Search all notes" placeholder="Search all notes" value={search} onChange={(e) => setSearch(e.target.value)} className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-white/60" />
        </label>
        {nb.actionError && <Notice tone="error" className="mx-4 mb-3" onClose={() => nb.setActionError('')}>{nb.actionError}</Notice>}
        <nav aria-label="Sections and pages" className="flex-1 overflow-y-auto pb-4">
          <div className="flex items-center justify-between px-4 pb-1">
            <h2 className="text-xs font-semibold text-white/60">{q ? `${plural(listed.length, 'page')} found` : 'Sections'}</h2>
            {!q && <CoverButton icon={Plus} label="New section" onClick={() => setDialog({ type: 'section' })} />}
          </div>
          {q ? (
            <ul className="pl-2">
              {newestFirst(listed).map((p) => (
                <li key={p.id}>
                <PageRow page={p} on={p.id === pageId} onOpen={openPage}>
                  <span className={cx('block truncate text-xs', p.id === pageId ? 'text-ink-2' : 'text-white/60')}>{plainText(p.content).slice(0, 120) || 'No text yet'}</span>
                  <span className={cx('mt-0.5 flex items-center gap-1.5 text-xs', p.id === pageId ? 'text-ink-2' : 'text-white/60')}>
                    <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: p.section.color }} /> <span className="truncate">{nb.pathOf(p.section.id)}</span>
                  </span>
                </PageRow>
                </li>
              ))}
              {!listed.length && <li className="px-4 py-3 text-sm text-white/60">No notes match. Try another word.</li>}
            </ul>
          ) : (
            <ul className="grid gap-0.5 pl-2">{tree.map((n) => <li key={n.id} className="min-w-0"><SectionDrop node={n} list={{ nb, opened, onHeading, onPage: openPage, onAdd: addPage }} /></li>)}</ul>
          )}
        </nav>
        <div className="flex items-center gap-2 border-t border-white/10 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold" title={name}>{name}</p>
            <p className="text-xs text-white/60">{shared ? 'Shared with your team' : 'Private notes'}</p>
          </div>
          <Link to={dashboard} aria-label="Dashboard" title="Dashboard" className="grid size-8 place-items-center rounded-lg text-white/70 hover:bg-white/15 hover:text-white"><LayoutDashboard className="size-4" /></Link>
          <CoverButton icon={LogOut} label="Log out" onClick={leave} />
        </div>
      </aside>

      {/* the sheet */}
      <main className={cx('min-w-0 flex-1 flex-col bg-white', page ? 'flex' : 'hidden md:flex')}>
        {status === 'error' && (
          <Notice tone="error" className="m-3">
            {nb.saveError} <button type="button" className="font-semibold underline" onClick={nb.flush}>Try again</button>
          </Notice>
        )}
        {page ? (
          <>
            <div className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-3 sm:px-5">
              <button type="button" aria-label="Back to pages" onClick={() => nb.setPageId(null)} className="grid size-9 shrink-0 place-items-center rounded-lg hover:bg-page md:hidden"><ArrowLeft className="size-5" /></button>
              <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: home.color }} />
              <Select aria-label="Section" value={home.id} onChange={(e) => { nb.movePage(e.target.value); unfold(e.target.value) }} options={nodes.map((n) => ({ value: n.id, label: n.title }))} className="h-9 min-w-0 max-w-40 sm:max-w-64" />
              <span className="ml-auto shrink-0"><SaveStatus status={status} /></span>
              <IconButton icon={Trash2} tone="danger" label="Delete page" onClick={() => setDialog({ type: 'deletePage', page })} />
            </div>
            <div key={page.id} className="notebook-sheet flex-1 overflow-y-auto">
              <div className="px-4 pt-6 sm:px-6">
                <div className="border-l-4 pl-4" style={{ borderColor: home.color }}>
                  <input
                    value={page.title}
                    maxLength={200}
                    autoFocus={!page.title && !page.content}
                    onChange={(e) => nb.editPage({ title: e.target.value })}
                    placeholder="Page title"
                    aria-label="Page title"
                    className="w-full bg-transparent text-3xl font-bold tracking-tight outline-none placeholder:text-ink-2/50"
                  />
                  <p className="mt-1 text-xs text-ink-2">Edited {new Date(page.updatedAt).toLocaleString(undefined, { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })}, {plural(wordCount(page.content), 'word')}</p>
                </div>
                <div className="mt-4">
                  <PostEditor value={page.content} onChange={(content) => nb.editPage({ content })} placeholder="Start writing…" uploadImage={uploadImage} topOffset={0} />
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="m-auto max-w-sm p-8 text-center">
            <NotebookPen className="mx-auto size-10" style={{ color: section?.color }} />
            <h2 className="mt-4 text-lg font-bold">{hasPages ? 'Pick a page to read' : 'A blank sheet'}</h2>
            <p className="mt-1 mb-5 text-sm text-ink-2">{hasPages ? 'Open a section and choose a page, or start a new one.' : 'Write class notes, plans and reminders. They save while you type.'}</p>
            {section
              ? <Button icon={FilePlus2} onClick={addPage} disabled={nb.creating}>New page</Button>
              : <Button icon={FolderPlus} onClick={() => setDialog({ type: 'section' })}>New section</Button>}
          </div>
        )}
      </main>

      <NotebookDialogs nb={nb} shared={shared} />
    </div>
  )
}
