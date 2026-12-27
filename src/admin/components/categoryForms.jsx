// Forms for a category tree (`kind`: BOOKS_TREE or VIDEOS_TREE): the picker in an item's form, and the
// add / edit / delete dialogs.
import { Plus } from 'lucide-react'
import { useState } from 'react'

import { request } from '../api/client'
import { cleanName, isWithin, joinPath, leafOf, parentOf } from '../lib/categoryTree'
import { ConfirmModal, FormModal } from './dialogs'
import { Button, Field, Input, Select } from './ui'

const CAT = '/api/admin/misc/category'
const same = (a, b) => a.toLowerCase() === b.toLowerCase()

/** Creates `name` under `parent` ('' = top level) and resolves to its path. */
async function createCategory(kind, name, parent, existing) {
  const path = joinPath(parent, cleanName(name))
  if (existing.some((n) => same(n, path))) throw new Error(`"${path}" already exists.`)
  await request(CAT, { method: 'POST', body: { title: path, category_type: kind.type, status: '1' } })
  return path
}

const ParentSelect = ({ names, value, onChange, ...p }) => (
  <Select value={value} onChange={(e) => onChange(e.target.value)} options={[{ value: '', label: 'None (top level)' }, ...names.filter((n) => n !== 'Other').map((n) => ({ value: n, label: n }))]} {...p} />
)

/** Category of an item, with a "New" button that creates one in place. */
export function TreeCategorySelect({ kind, names, value, onChange, onCreated }) {
  const [adding, setAdding] = useState(null) // { name, parent }
  const [error, setError] = useState('')
  const options = (value && !names.includes(value) ? [value, ...names] : names).filter((n) => n !== 'Other')
  async function add() {
    try {
      const path = await createCategory(kind, adding.name, adding.parent, names)
      onCreated?.()
      onChange(path)
      setAdding(null)
      setError('')
    } catch (err) {
      setError(err.message)
    }
  }
  return (
    <div className="grid gap-1.5">
      {adding ? (
        <div className="grid gap-2 rounded-xl border border-line bg-page p-3">
          <Input aria-label="New category name" value={adding.name} onChange={(e) => setAdding({ ...adding, name: e.target.value })} placeholder="New category name" autoFocus onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} />
          <ParentSelect aria-label="Parent category" names={options} value={adding.parent} onChange={(parent) => setAdding({ ...adding, parent })} />
          <div className="flex gap-2">
            <Button size="sm" onClick={add}>Add category</Button>
            <Button size="sm" variant="ghost" onClick={() => { setAdding(null); setError('') }}>Cancel</Button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <Select aria-label="Category" value={value} onChange={(e) => onChange(e.target.value)} options={[{ value: '', label: 'Other (no category)' }, ...options.map((c) => ({ value: c, label: c }))]} />
          <Button variant="secondary" icon={Plus} onClick={() => setAdding({ name: '', parent: value })}>New</Button>
        </div>
      )}
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  )
}

/** Add a category (`parent` preselected), or rename / move the one at `path`. onSaved(path, message) */
export function CategoryModal({ kind, names, path, parent: startParent = '', onClose, onSaved }) {
  const [name, setName] = useState(path ? leafOf(path) : '')
  const [parent, setParent] = useState(path ? parentOf(path) : startParent)
  return (
    <FormModal
      title={path ? 'Edit category' : parent ? 'New sub-category' : 'New category'}
      submitLabel={path ? 'Save' : 'Create category'}
      size="sm"
      onClose={onClose}
      onSubmit={async () => {
        if (!path) {
          const made = await createCategory(kind, name, parent, names)
          return onSaved(made, `Category "${made}" created.`)
        }
        const to = joinPath(parent, cleanName(name))
        if (to !== path) await request(`${kind.api}/categories`, { method: 'PUT', body: { path, new_path: to } })
        onSaved(to, 'Category saved.')
      }}
    >
      <Field label="Category name" required><Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="e.g. Mechanics" autoFocus /></Field>
      <Field label="Parent category" hint={path ? `Its sub-categories and ${kind.one}s move with it.` : 'Pick one to make this a sub-category.'}>
        <ParentSelect names={path ? names.filter((n) => !isWithin(n, path)) : names} value={parent} onChange={setParent} />
      </Field>
    </FormModal>
  )
}

export function DeleteCategoryModal({ kind, node, onClose, onDeleted }) {
  const to = parentOf(node.path)
  return (
    <ConfirmModal
      title="Delete category?"
      message={
        <>
          &ldquo;{node.path}&rdquo; {node.children.length > 0 && 'and its sub-categories '}will be deleted.
          {node.count > 0 && ` No ${kind.one} is deleted: ${node.count === 1 ? `its ${kind.one} moves` : `its ${node.count} ${kind.one}s move`} to ${to ? `"${to}"` : '"Other" (no category)'}.`}
        </>
      }
      onConfirm={async () => {
        await request(`${kind.api}/categories`, { method: 'DELETE', query: { path: node.path } })
        onDeleted(to, 'Category deleted.')
      }}
      onClose={onClose}
    />
  )
}
