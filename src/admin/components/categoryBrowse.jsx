// Browsing by category (`kind`: BOOKS_TREE or VIDEOS_TREE): the tree beside the items, and above them the path
// of the open category with buttons for its sub-categories.
import { ChevronDown, ChevronRight, FolderPlus, FolderTree, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { SEP, leafOf } from '../lib/categoryTree'
import TreeNav from './TreeNav'
import { plural } from '../lib/format'
import { Button, IconButton, cx } from './ui'

/** The category tree beside the items; on small screens it folds behind a button. onNew(parentPath) adds a category.
 *  `added`: path of the category just created, to unfold its parents. */
export function CategoryIndex({ kind, tree, total, value, added = '', onChange, onNew }) {
  const [open, setOpen] = useState(false) // small screens only
  const pick = (path) => {
    onChange(path)
    setOpen(false)
  }
  return (
    <nav aria-label="Categories" className="min-w-0 rounded-2xl border border-line bg-white p-2.5 shadow-sm shadow-ink/5 lg:sticky lg:top-20">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-1.5 py-1 text-left text-sm font-bold lg:hidden">
        <FolderTree className="size-4 shrink-0 text-ink-2" />
        <span className="min-w-0 flex-1 truncate">{value || kind.all}</span>
        <ChevronDown className={cx('size-4 shrink-0 text-ink-2 transition-transform', open && 'rotate-180')} />
      </button>
      <h2 className="mb-1 hidden items-center gap-2 px-2 py-1 text-sm font-bold lg:flex"><FolderTree className="size-4 text-ink-2" /> Categories</h2>
      <div className={cx('max-h-[60vh] overflow-y-auto lg:block lg:max-h-[calc(100vh-11rem)]', open ? 'mt-1.5' : 'hidden')}>
        <TreeNav nodes={[{ id: '', name: kind.all, title: kind.all, count: total, fixed: true, children: [] }, ...tree]} value={value} added={added} onChange={pick} onAdd={onNew} addLabel="Add sub-category" />
        {onNew && <button type="button" onClick={() => onNew('')} className="mt-1 flex w-full items-center gap-1.5 rounded-lg px-2 py-2 text-sm font-semibold text-brand hover:bg-brand-soft"><Plus className="size-4" /> New category</button>}
      </div>
    </nav>
  )
}

const CHIPS = 24 // sub-categories shown before "Show all"

/** Buttons for the sub-categories of the open category. */
export function CategoryChips({ nodes, onPick }) {
  const [all, setAll] = useState(false)
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      {(all ? nodes : nodes.slice(0, CHIPS)).map((n) => (
        <button key={n.path} type="button" onClick={() => onPick(n.path)} aria-label={`Browse ${n.path}`} className="max-w-full truncate rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold transition hover:border-brand/40 hover:text-brand">
          {n.name} <span className="ml-1 text-xs font-medium text-ink-2 tabular-nums">{n.count.toLocaleString('en-IN')}</span>
        </button>
      ))}
      {!all && nodes.length > CHIPS && <Button size="sm" variant="ghost" onClick={() => setAll(true)}>Show all {nodes.length}</Button>}
    </div>
  )
}

/** Path of the open category, each level a link; the actions are left out when their handler is. */
export function CategoryPath({ kind, category, onPick, onAdd, onEdit, onDelete }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <nav aria-label="Category" className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
        <button type="button" className="font-semibold text-brand hover:underline" onClick={() => onPick('')}>{kind.all}</button>
        {category.split(SEP).map((name, i, all) => (
          <span key={i} className="inline-flex items-center gap-1">
            <ChevronRight className="size-3.5 text-ink-2" />
            {i === all.length - 1 ? <b aria-current="page">{name}</b> : <button type="button" className="font-semibold text-brand hover:underline" onClick={() => onPick(all.slice(0, i + 1).join(SEP))}>{name}</button>}
          </span>
        ))}
      </nav>
      {onEdit && (
        <span className="flex items-center gap-1">
          <Button size="sm" variant="secondary" icon={FolderPlus} onClick={onAdd}>Sub-category</Button>
          <IconButton icon={Pencil} label={`Edit category ${leafOf(category)}`} tone="brand" onClick={onEdit} />
          <IconButton icon={Trash2} label={`Delete category ${leafOf(category)}`} tone="danger" onClick={onDelete} />
        </span>
      )}
    </div>
  )
}

/** Panel above the items: the open category (or "All …") with its count and actions, then `children` (search and
 *  filters) under it. The actions are left out when their handler is. */
export function CategoryHeader({ kind, category, count, onPick, onAdd, onEdit, onDelete, children }) {
  const parents = category ? category.split(SEP).slice(0, -1) : []
  const link = 'rounded font-medium hover:text-brand hover:underline'
  return (
    <section aria-label="Category" className="mb-4 rounded-2xl border border-line bg-white p-4 shadow-sm shadow-ink/5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          {category && (
            <nav aria-label="Parent categories" className="mb-0.5 flex flex-wrap items-center gap-1 text-xs text-ink-2">
              <button type="button" className={link} onClick={() => onPick('')}>{kind.all}</button>
              {parents.map((name, i) => (
                <span key={i} className="inline-flex items-center gap-1">
                  <ChevronRight className="size-3" />
                  <button type="button" className={link} onClick={() => onPick(parents.slice(0, i + 1).join(SEP))}>{name}</button>
                </span>
              ))}
            </nav>
          )}
          <div className="flex flex-wrap items-baseline gap-x-2">
            <h2 className="min-w-0 text-lg font-bold break-words">{category ? leafOf(category) : kind.all}</h2>
            {count !== undefined && <span className="text-sm text-ink-2 tabular-nums">{plural(count, kind.one)}</span>}
          </div>
        </div>
        {onEdit && (
          <div className="flex items-center gap-1">
            <Button size="sm" variant="secondary" className="mr-1" icon={FolderPlus} onClick={onAdd}>Add sub-category</Button>
            <IconButton icon={Pencil} label={`Edit category ${leafOf(category)}`} tone="brand" onClick={onEdit} />
            <IconButton icon={Trash2} label={`Delete category ${leafOf(category)}`} tone="danger" onClick={onDelete} />
          </div>
        )}
      </div>
      <div className="mt-3 flex flex-col gap-2 border-t border-line pt-3 sm:flex-row sm:items-center">{children}</div>
    </section>
  )
}
