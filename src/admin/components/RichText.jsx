// A small HTML editor (bold / italic / underline / super / subscript / lists, formulas and images)
// for text the backend stores as HTML. Questions use CKEditor (QuestionEditor.jsx) and fall back to this
// when it can't be loaded.
// Formulas are kept in the text as TeX, \(…\), and typeset wherever the text is shown.
import { FlaskConical, ImagePlus, Sigma, Trash2 } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { hasMath, typeset } from '../../utils/mathjax'
import { IMAGE_TYPES, uploadImage } from '../lib/ckeditor'
import { formulaAt, showsFormula } from '../lib/formulas'
import { useDebounced } from '../lib/hooks'
import FormulaDialog from './FormulaDialog'
import { Notice, cx } from './ui'

const TOOLS = [
  ['bold', 'B', 'font-extrabold'],
  ['italic', 'I', 'italic'],
  ['underline', 'U', 'underline'],
  ['superscript', 'x²', ''],
  ['subscript', 'x₂', ''],
  ['insertUnorderedList', '•', ''],
]

const IMAGE_SIZES = [['Small', 160], ['Medium', 320], ['Large', 560]]

const naturalWidth = (file) => createImageBitmap(file).then((b) => b.width, () => 320)
const escapeHtml = (s) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch])

/**
 * value: HTML. onChange(html). The editor is uncontrolled while typing; pass a new `resetKey`
 * to load a different value (eg. after the question has been fetched).
 * media={false} leaves out the formula and image buttons.
 */
export default function RichText({ value = '', onChange, placeholder, minRows = 3, className, resetKey, compact = false, media = true }) {
  const ref = useRef(null)
  const picker = useRef(null)
  const live = useRef({}) // the latest onChange and resetKey, for an upload that ends after more typing
  const place = useRef(null) // where to insert once the dialog or upload is done
  const [formula, setFormula] = useState(null)
  const [image, setImage] = useState(null) // the clicked <img>
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const preview = useDebounced(value, 400)

  useLayoutEffect(() => { live.current = { onChange, resetKey } })
  useLayoutEffect(() => {
    if (ref.current && ref.current.innerHTML !== value) ref.current.innerHTML = value || ''
    // Only when a new value is loaded from outside, not on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey])

  const emit = () => ref.current && live.current.onChange?.(ref.current.innerHTML === '<br>' ? '' : ref.current.innerHTML)

  /** The cursor or selection, when it is in this editor. */
  const currentRange = () => {
    const sel = window.getSelection()
    return sel.rangeCount && ref.current.contains(sel.getRangeAt(0).commonAncestorContainer) ? sel.getRangeAt(0).cloneRange() : null
  }
  /** Insert at the remembered place, or at the end. */
  function insert(html) {
    const el = ref.current
    let range = place.current
    if (!range || !el.contains(range.commonAncestorContainer)) {
      range = document.createRange()
      range.selectNodeContents(el)
      range.collapse(false)
    }
    el.focus()
    const sel = window.getSelection()
    sel.removeAllRanges()
    sel.addRange(range)
    document.execCommand('insertHTML', false, html) // keeps undo working
    place.current = currentRange()
    emit()
  }

  function openFormula(kind) {
    const range = currentRange()
    const found = formulaAt(range)
    place.current = found?.range ?? range
    setFormula(found ? { ...found, editing: true } : { kind, code: '', block: false })
  }

  async function addImages(files) {
    const into = resetKey
    setUploading(true)
    setError('')
    try {
      for (const file of files) {
        const [url, width] = await Promise.all([uploadImage(file, 'questions'), naturalWidth(file)])
        if (!ref.current) return
        // eg. switched to another language meanwhile: this is no longer the text it was meant for
        if (live.current.resetKey !== into) throw new Error('The image was not added because the text changed while it was uploading. Please add it again.')
        insert(`<img src="${escapeHtml(url)}" alt="Diagram" width="${Math.min(width, compact ? 160 : 320)}">`)
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setUploading(false)
    }
  }
  /** Pasted or dropped image files are uploaded; anything else is left to the browser. */
  function takeFiles(e, data) {
    const files = [...(data?.files || [])].filter((x) => x.type.startsWith('image/'))
    if (!media || !files.length || data.getData('text/plain').trim()) return
    e.preventDefault()
    if (uploading) return
    place.current = currentRange()
    addImages(files)
  }

  const pickedImage = image?.isConnected ? image : null
  const resize = (width) => { pickedImage.setAttribute('width', width); pickedImage.removeAttribute('height'); emit() }

  const tool = 'inline-flex h-7 min-w-7 items-center justify-center gap-1 rounded-md px-1.5 hover:bg-white hover:text-ink disabled:opacity-50'
  // mousedown would take the cursor out of the text
  const hold = (e) => e.preventDefault()
  const mediaTools = media && (
    <>
      <button type="button" title="Maths formula" aria-label="Maths formula" onMouseDown={hold} onClick={() => openFormula('Maths')} className={tool}><Sigma className="size-4" />{!compact && <span className="hidden text-[13px] sm:inline">Formula</span>}</button>
      <button type="button" title="Chemistry" aria-label="Chemistry" onMouseDown={hold} onClick={() => openFormula('Chemistry')} className={tool}><FlaskConical className="size-4" />{!compact && <span className="hidden text-[13px] sm:inline">Chemistry</span>}</button>
      <button type="button" title="Image or diagram (PNG or JPG, up to 5 MB)" aria-label="Image or diagram" disabled={uploading} onMouseDown={hold} onClick={() => { place.current = currentRange(); picker.current.click() }} className={tool}><ImagePlus className="size-4" />{!compact && <span className="hidden text-[13px] sm:inline">Image</span>}</button>
    </>
  )

  return (
    <div className={cx('min-w-0 overflow-hidden rounded-xl border border-line bg-white focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/10', className)}>
      {!compact && (
        <div className="flex flex-wrap items-center gap-1 border-b border-line bg-page/60 px-2 py-1.5 text-sm text-ink-2">
          {TOOLS.map(([cmd, label, cls]) => (
            <button
              key={cmd}
              type="button"
              title={cmd}
              onMouseDown={(e) => {
                e.preventDefault()
                document.execCommand(cmd)
                emit()
              }}
              className={cx('grid h-7 min-w-7 place-items-center rounded-md px-1 hover:bg-white hover:text-ink', cls)}
            >
              {label}
            </button>
          ))}
          {media && <span className="mx-1 h-5 w-px bg-line" />}
          {mediaTools}
        </div>
      )}
      <div className={compact ? 'flex flex-col sm:flex-row' : undefined}>
        <div
          ref={ref}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label={placeholder}
          data-placeholder={placeholder}
          onInput={emit}
          onBlur={emit}
          onClick={(e) => setImage(e.target.tagName === 'IMG' ? e.target : null)}
          onDoubleClick={() => media && formulaAt(currentRange()) && openFormula('Maths')}
          onPaste={(e) => takeFiles(e, e.clipboardData)}
          onDrop={(e) => takeFiles(e, e.dataTransfer)}
          style={{ minHeight: `${minRows * 1.5 + 1.5}rem` }}
          className="prose-sm block w-full min-w-0 p-3 text-sm outline-none empty:before:text-ink-2/60 empty:before:content-[attr(data-placeholder)] [&_img]:inline [&_img]:cursor-pointer [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5"
        />
        {compact && media && <div className="flex shrink-0 items-center gap-0.5 px-2 pb-2 text-ink-2 sm:h-12 sm:pb-0 [&>button]:hover:bg-page">{mediaTools}</div>}
      </div>
      {media && <input ref={picker} type="file" accept={IMAGE_TYPES.join(',')} multiple hidden onChange={(e) => { const files = [...e.target.files]; e.target.value = ''; if (files.length) addImages(files) }} />}
      {uploading && <p role="status" className="px-3 pb-2 text-xs text-ink-2">Uploading image…</p>}
      {error && <Notice tone="error" className="m-2" onClose={() => setError('')}>{error}</Notice>}
      {pickedImage && (
        <div role="group" aria-label="Image size" className="flex flex-wrap items-center gap-1 border-t border-line bg-page/60 px-2 py-1.5 text-[13px] text-ink-2">
          <span className="px-1 font-semibold">Image size</span>
          {IMAGE_SIZES.map(([label, width]) => <button key={label} type="button" onMouseDown={hold} onClick={() => resize(width)} className={tool}>{label}</button>)}
          <button type="button" onMouseDown={hold} onClick={() => { pickedImage.remove(); setImage(null); emit() }} className={cx(tool, 'ml-auto hover:text-red-600')}><Trash2 className="size-3.5" />Remove</button>
        </div>
      )}
      {media && showsFormula(preview) && (
        <div className="border-t border-line bg-page/60 px-3 py-2">
          <div className="mb-1 text-xs text-ink-2">Preview{!compact && ' · double-click a formula above to change it'}</div>
          <Html html={preview} className="overflow-x-auto text-sm" />
        </div>
      )}
      {/* outside this element: the editor can sit inside a <label>, which would react to clicks in the dialog */}
      {formula && createPortal(
        <FormulaDialog
          start={formula}
          editing={formula.editing}
          onClose={() => setFormula(null)}
          onInsert={(tex) => { insert(escapeHtml(tex)); setFormula(null) }}
        />,
        document.body,
      )}
    </div>
  )
}

/** Renders stored question/passage HTML (typesetting any TeX). The HTML comes from this institute's own question bank. */
export function Html({ html, className, as: Tag = 'div' }) {
  const ref = useRef(null)
  useEffect(() => {
    if (ref.current && hasMath(html)) typeset(ref.current).catch(() => {})
  }, [html])
  return (
    <Tag
      ref={ref}
      className={cx('[&_img]:inline [&_img]:max-h-40 [&_img]:object-contain [&_p]:my-0 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5 [&_td]:border [&_td]:border-line [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-line [&_th]:px-2 [&_th]:py-1', className)}
      dangerouslySetInnerHTML={{ __html: html || '' }}
    />
  )
}
