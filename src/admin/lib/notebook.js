// What a notebook does, whichever design shows it: admin/pages/notebook.jsx (the panels) and
// notebook/Workspace.jsx (the /notebook page).
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAction } from './hooks'

export const COLORS = ['#6366f1', '#0441d6', '#0ea5e9', '#10b981', '#f59e0b', '#f97316', '#ef4444', '#ec4899', '#8b5cf6', '#64748b']
const SAVE_DELAY = 800

/** A note's text without tags, with a space where a line ends. Parsed as a separate, inert document, so nothing in the HTML can run or load. */
export const plainText = (html) => (html ? (new DOMParser().parseFromString(html.replace(/<(?=\/(?:p|h\d|li|td|th|blockquote|pre|figcaption)>|br)/gi, ' <'), 'text/html').body.textContent || '').replace(/\s+/g, ' ').trim() : '')
/** `page` (or a change to one) marked as edited now. */
const stamped = (page) => ({ ...page, updatedAt: Date.now() })
export const titleOf = (page) => page.title.trim() || 'Untitled page'
export const newestFirst = (pages) => [...pages].sort((a, b) => b.updatedAt - a.updatedAt)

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
export function useAutosave(send) {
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
          await send(`/pages/${id}`, { method: 'PUT', body: draft })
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
  }, [send])

  /** Saves what is waiting, now. Resolves with whether everything is saved. */
  const settle = useCallback(async () => {
    while (busy.current) await new Promise((r) => setTimeout(r, 50))
    await flush()
    return !queue.current.size
  }, [flush])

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

  return { ...state, save, flush, settle, forget }
}

/**
 * The open notebook's state and actions.
 * send(path, { method, body }): calls the notebook API; must keep the same identity between renders.
 */
export function useNotebook(initial, send) {
  const [sections, setSections] = useState(initial)
  const [sectionId, setSectionId] = useState(initial[0]?.id)
  const [pageId, setPageId] = useState(null)
  const [search, setSearch] = useState('')
  const [dialog, setDialog] = useState(null) // { type: 'section' | 'deleteSection' | 'deletePage', section?, parent?, page? }
  const [run, creating, actionError, setActionError] = useAction()
  const { status, error: saveError, save, flush, settle, forget } = useAutosave(send)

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
      const { results } = await send('/pages', { method: 'POST', body: { section_id: section.id, title: '', content: '' } })
      patchSection(section.id, (s) => ({ pages: [results, ...s.pages] }))
      setSearch('')
      setPageId(results.id)
    })

  async function saveSection(values) {
    const editing = dialog.section
    const { results } = await send(editing ? `/sections/${editing.id}` : '/sections', { method: editing ? 'PUT' : 'POST', body: values })
    if (editing) patchSection(editing.id, () => ({ name: results.name, color: results.color, parent_id: results.parent_id }))
    else {
      setSections((all) => [...all, results])
      openSection(results.id)
    }
    setDialog(null)
  }

  async function deleteSection() {
    const { id, pages, parent_id } = dialog.section
    await send(`/sections/${id}`, { method: 'DELETE' })
    forget(pages.map((p) => p.id))
    const left = sections.filter((s) => s.id !== id).map((s) => (s.parent_id === id ? { ...s, parent_id } : s))
    setSections(left)
    openSection(parent_id || left[0]?.id)
    setDialog(null)
  }

  async function deletePage() {
    const { id } = dialog.page
    await send(`/pages/${id}`, { method: 'DELETE' })
    forget([id])
    setSections((all) => all.map((s) => ({ ...s, pages: s.pages.filter((p) => p.id !== id) })))
    setPageId(null)
    setDialog(null)
  }

  return { sections, section, home, page, pageId, nodes, node, tree, q, listed, search, setSearch, dialog, setDialog, creating, actionError, setActionError, status, saveError, flush, settle, pathOf, setPageId, setSectionId, openSection, editPage, movePage, addPage, saveSection, deleteSection, deletePage }
}
