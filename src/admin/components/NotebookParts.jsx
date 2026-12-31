// Pieces both notebook designs use: the save status and the section / delete dialogs.
import { Check, CloudAlert, LoaderCircle } from 'lucide-react'
import { useState } from 'react'

import { plural } from '../lib/format'
import { COLORS, titleOf } from '../lib/notebook'
import { ConfirmModal, FormModal } from './dialogs'
import { Field, Input, Select, cx } from './ui'

export function SaveStatus({ status }) {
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

/** `parents`: sections it can go in, as { id, title }. */
function SectionForm({ section, startParent, startColor, parents, onSave, onClose }) {
  const [name, setName] = useState(section?.name || '')
  const [color, setColor] = useState(section?.color || startColor)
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

/** The dialog that is open, if any. nb: useNotebook(). shared: whether a team works in the notebook. */
export function NotebookDialogs({ nb, shared }) {
  const { dialog, setDialog, nodes, sections } = nb
  const forWhom = shared ? ' for everyone on your team' : ''
  return (
    <>
      {dialog?.type === 'section' && <SectionForm section={dialog.section} startParent={dialog.parent} startColor={COLORS.find((c) => !sections.some((s) => s.color === c)) || COLORS[sections.length % COLORS.length]} parents={nodes.filter((n) => !dialog.section || !nodes.find((x) => x.id === dialog.section.id).within.includes(n.id))} onSave={nb.saveSection} onClose={() => setDialog(null)} />}
      {dialog?.type === 'deleteSection' && (
        <ConfirmModal
          title="Delete section?"
          message={<>“{dialog.section.name}” and its {plural(dialog.section.pages.length, 'page')} will be deleted{forWhom}. This can’t be undone.{sections.some((s) => s.parent_id === dialog.section.id) && ' Its sub-sections stay, with their pages, and move up one level.'}</>}
          onConfirm={nb.deleteSection}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === 'deletePage' && (
        <ConfirmModal
          title="Delete page?"
          message={<>“{titleOf(dialog.page)}” will be deleted{forWhom}. This can’t be undone.</>}
          onConfirm={nb.deletePage}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  )
}
