// CKEditor for question, option, solution and passage text: a full toolbar, or with `compact`
// (options) one that appears above the box while it is being typed in. Formulas are kept in the
// text as TeX, \(…\), written in FormulaDialog and typeset in the preview below the box.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { loadCKEditor, mediaUploadAdapter, PREMIUM } from '../lib/ckeditor'
import { formulaAt, showsFormula } from '../lib/formulas'
import { useDebounced } from '../lib/hooks'
import FormulaDialog from './FormulaDialog'
import RichText, { Html } from './RichText'
import { cx } from './ui'

const TOOLBAR = [
  'undo', 'redo', '|', 'bold', 'italic', 'underline', 'subscript', 'superscript', 'fontColor', '|',
  'formula', 'chemistry', 'uploadImage', 'insertTable', 'specialCharacters', '|',
  'bulletedList', 'numberedList', 'removeFormat',
]
const COMPACT_TOOLBAR = ['bold', 'italic', 'subscript', 'superscript', '|', 'formula', 'chemistry', 'uploadImage', 'specialCharacters']
// These rewrite what is typed ("1/2" → "½", "->" → "→", "_x_" → italic), which breaks formulas.
const REWRITERS = ['Autoformat', 'TextTransformation']

/** Adds the "formula" and "chemistry" toolbar buttons; open(kind) shows the dialog. */
const formulaButtons = (open) =>
  function FormulaButtons(editor) {
    const add = (name, label, kind) =>
      editor.ui.componentFactory.add(name, (locale) => {
        // The build doesn't export its button class, so take it from one of its own buttons.
        const ButtonView = editor.ui.componentFactory.create('bold').constructor
        const button = new ButtonView(locale)
        button.set({ label, withText: true, tooltip: kind === 'Maths' ? 'Maths formula' : 'Chemical formula or equation' })
        button.on('execute', () => open(kind))
        return button
      })
    add('formula', '∑ Formula', 'Maths')
    add('chemistry', 'Chemistry', 'Chemistry')
  }

// An image still uploading has no address yet; it is reported again once it has.
const withoutPendingImages = (html) => html.replace(/<img(?![^>]*\ssrc=)[^>]*>/g, '')

/**
 * value: HTML. onChange(html). Uncontrolled while typing; pass a new `resetKey` to load a
 * different value (eg. another language of the question).
 */
export default function QuestionEditor(props) {
  const { value = '', onChange, placeholder = '', minRows = 3, className, resetKey, compact = false } = props
  const host = useRef(null)
  const editorRef = useRef(null)
  const loadingValue = useRef(false)
  const latest = useRef({})
  const place = useRef(null) // model range of the formula being edited, or null for the cursor
  const [status, setStatus] = useState('loading') // loading | ready | failed
  const [formula, setFormula] = useState(null)
  const preview = useDebounced(value, 400)

  function openFormula(kind) {
    const editor = editorRef.current
    const sel = window.getSelection()
    const inside = sel.rangeCount && host.current.contains(sel.anchorNode)
    const found = inside ? formulaAt(sel.getRangeAt(0)) : null
    const view = found && editor.editing.view.domConverter.domRangeToView(found.range)
    place.current = view ? editor.editing.mapper.toModelRange(view) : null
    // Never typed in yet: add at the end, not before the text.
    if (!inside) editor.model.change((w) => w.setSelection(editor.model.document.getRoot(), 'end'))
    setFormula(found ? { ...found, editing: true } : { kind, code: '', block: false })
  }
  function insertFormula(tex) {
    const editor = editorRef.current
    editor.model.change((w) => editor.model.insertContent(w.createText(tex), place.current || undefined))
    setFormula(null)
    editor.editing.view.focus()
  }

  useLayoutEffect(() => { latest.current = { value, onChange, placeholder, openFormula } })

  useEffect(() => {
    let cancelled = false
    let instance = null
    const el = document.createElement('div')
    host.current.appendChild(el)
    loadCKEditor()
      .then(({ ClassicEditor, InlineEditor }) => {
        if (cancelled) return null
        return (compact ? InlineEditor : ClassicEditor).create(el, {
          extraPlugins: [mediaUploadAdapter('questions'), formulaButtons((kind) => latest.current.openFormula(kind))],
          removePlugins: [...PREMIUM, ...REWRITERS],
          toolbar: { items: compact ? COMPACT_TOOLBAR : TOOLBAR, shouldNotGroupWhenFull: !compact },
          placeholder: latest.current.placeholder,
          ui: { viewportOffset: { top: 64 } }, // the admin top bar's height
          image: {
            insert: { type: 'inline' },
            resizeUnit: 'px',
            resizeOptions: [
              { name: 'resizeImage:160', value: '160', label: 'Small' },
              { name: 'resizeImage:320', value: '320', label: 'Medium' },
              { name: 'resizeImage:560', value: '560', label: 'Large' },
              { name: 'resizeImage:original', value: null, label: 'Original' },
            ],
            toolbar: ['resizeImage', '|', 'imageStyle:inline', 'imageStyle:block', 'imageStyle:side', '|', 'imageTextAlternative'],
          },
          table: { contentToolbar: ['tableColumn', 'tableRow', 'mergeTableCells'] },
          initialData: latest.current.value || '',
        })
      })
      .then((editor) => {
        if (!editor) return
        if (cancelled) return editor.destroy()
        instance = editor
        editorRef.current = editor
        // Changed while the editor was being made (eg. another language picked).
        if (editor.getData() !== (latest.current.value || '')) editor.setData(latest.current.value || '')
        editor.model.document.on('change:data', () => {
          if (!loadingValue.current) latest.current.onChange?.(withoutPendingImages(editor.getData()))
        })
        setStatus('ready')
      })
      .catch((err) => {
        console.error('CKEditor could not start, using the simple editor:', err)
        if (!cancelled) setStatus('failed')
      })
    return () => {
      cancelled = true
      editorRef.current = null
      if (instance) instance.destroy().catch(() => {}).finally(() => el.remove())
      else el.remove()
    }
    // The editor is created once; the effects below keep its content and label up to date.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const editor = editorRef.current
    if (!editor || editor.getData() === (latest.current.value || '')) return
    loadingValue.current = true
    editor.setData(latest.current.value || '')
    loadingValue.current = false
  }, [resetKey])

  useEffect(() => {
    const view = editorRef.current?.editing.view
    if (!view) return
    const root = view.document.getRoot()
    root.placeholder = placeholder
    view.change((w) => w.setAttribute('aria-label', placeholder, root))
  }, [placeholder, status])

  if (status === 'failed') return <RichText {...props} />
  return (
    <div className={cx('question-editor min-w-0', className)} style={{ '--min-height': `${minRows * 1.5 + (compact ? 1 : 1.25)}rem` }}>
      {status === 'loading' && <div className="grid place-items-center rounded-xl border border-line text-xs text-ink-2" style={{ minHeight: 'var(--min-height)' }}>Loading editor…</div>}
      <div ref={host} onDoubleClick={() => editorRef.current && formulaAt(window.getSelection().rangeCount ? window.getSelection().getRangeAt(0) : null) && openFormula('Maths')} />
      {showsFormula(preview) && (
        <div className="mt-1.5 rounded-lg bg-page px-3 py-2">
          <div className="mb-1 text-xs text-ink-2">Preview{!compact && ' · double-click a formula above to change it'}</div>
          <Html html={preview} className="overflow-x-auto text-sm" />
        </div>
      )}
      {formula && createPortal(<FormulaDialog start={formula} editing={formula.editing} onClose={() => setFormula(null)} onInsert={insertFormula} />, document.body)}
    </div>
  )
}
