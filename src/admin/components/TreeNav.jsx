// A foldable tree of names with counts: book categories, notebook sections.
import { ChevronRight, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { cx } from './ui'

/** Ids from the top of the tree down to `id`, or null when it isn't there. */
function trailTo(nodes, id) {
  for (const n of nodes) {
    if (n.id === id) return [n.id]
    const below = trailTo(n.children, id)
    if (below) return [n.id, ...below]
  }
  return null
}

/**
 * nodes: [{ id, name, title (full path), count, color?, fixed?, children }]
 * Starts folded. A node unfolds, along with the ones above it, when it becomes `value` or `added` (just created).
 * onAdd(id): shows a + on each node that isn't `fixed`; addLabel names it.
 */
export default function TreeNav({ nodes, value, added = '', onChange, onAdd, addLabel }) {
  const [expanded, setExpanded] = useState(() => new Set())
  const [seen, setSeen] = useState({ value, added })
  for (const [key, id] of [['value', value], ['added', added]]) {
    if (seen[key] === id) continue
    const trail = id ? trailTo(nodes, id) : []
    if (!trail) continue // not loaded yet: looked up again on the next render
    setSeen({ ...seen, [key]: id })
    if (trail.length) setExpanded(new Set([...expanded, ...trail]))
    break // the other one is handled by the render this causes
  }
  // In a long list, keep the open node in sight.
  const list = useRef(null)
  useEffect(() => {
    list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [value])
  const toggle = (id) => {
    const next = new Set(expanded)
    if (!next.delete(id)) next.add(id)
    setExpanded(next)
  }
  const branch = (level, depth) => level.map((n) => {
    const on = value === n.id
    const open = expanded.has(n.id)
    const canAdd = onAdd && !n.fixed
    return (
      <li key={n.id}>
        <div className={cx('group flex items-center rounded-lg pr-1 transition', on ? 'bg-brand-soft text-brand' : 'text-ink hover:bg-page')}>
          {n.children.length ? (
            <button type="button" aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${n.name}`} onClick={() => toggle(n.id)} className="grid h-9 w-7 shrink-0 place-items-center rounded-md text-ink-2 hover:text-brand">
              <ChevronRight className={cx('size-4 transition-transform', open && 'rotate-90')} />
            </button>
          ) : (
            <span className="w-7 shrink-0" />
          )}
          <button type="button" aria-current={on ? 'true' : undefined} onClick={() => onChange(n.id)} title={n.title} className={cx('flex min-w-0 flex-1 items-center gap-2 py-2 text-left text-sm', depth ? 'font-medium' : 'font-semibold')}>
            {n.color && <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: n.color }} />}
            <span className="truncate">{n.name}</span>
          </button>
          {/* the + takes the count's place on hover, so long names keep their room */}
          <span className="relative grid h-7 min-w-7 shrink-0 items-center px-1">
            <span className={cx('text-right text-xs tabular-nums', !on && 'text-ink-2', canAdd && 'group-focus-within:opacity-0 group-hover:opacity-0')}>{n.count?.toLocaleString('en-IN') ?? '–'}</span>
            {canAdd && (
              <button type="button" aria-label={`${addLabel} in ${n.name}`} title={addLabel} onClick={() => onAdd(n.id)} className="pointer-events-none absolute inset-y-0 right-0 grid w-7 place-items-center rounded-md text-brand opacity-0 group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100 hover:bg-white"><Plus className="size-4" /></button>
            )}
          </span>
        </div>
        {open && n.children.length > 0 && <ul className="ml-3.5 border-l border-line pl-1.5">{branch(n.children, depth + 1)}</ul>}
      </li>
    )
  })
  return <ul ref={list}>{branch(nodes, 0)}</ul>
}
