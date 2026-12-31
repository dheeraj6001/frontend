// Packages, books, documents and categories.
// Backend: packageController.py (/api/admin/packages), ebookController.py (/api/admin/ebooks),
// miscController.py (/api/admin/misc: documents, category, courses, subjects).
import { ArrowDown, ArrowUp, ArrowUpDown, BookOpen, Check, CheckCircle2, ChevronLeft, ChevronRight, Circle, ClipboardList, Eye, EyeOff, FileText, FolderOpen, FolderInput, FolderPlus, GripVertical, Image as ImageIcon, IndianRupee, Package, Pencil, Plus, Send, Settings, Sparkles, Trash2, Upload, UserPlus, Users, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'

import { request } from '../api/client'
import { useApi } from '../api/useApi'
import { BookReader } from '../components/BookReader'
import { BookCover, BookDetails, BookPrice, EmptyShelf, MarkedCover } from '../components/books'
import { CategoryChips, CategoryIndex, CategoryPath } from '../components/categoryBrowse'
import { CategoryModal, DeleteCategoryModal, TreeCategorySelect } from '../components/categoryForms'
import { ConfirmModal, DetailState, FileField, FormModal, LoadError, PageNotice, PickModal } from '../components/dialogs'
import {
  Badge,
  Button,
  Card,
  DropZone,
  EmptyState,
  Field,
  IconButton,
  Input,
  PageHeader,
  Pagination,
  Person,
  SearchInput,
  Segmented,
  Select,
  SidePanel,
  StatusBadge,
  Table,
  Tabs,
  Textarea,
  Toolbar,
  cx,
} from '../components/ui'
import { fmtDate, idOf, money, plural, truthyStatus, withIds, toDate } from '../lib/format'
import { BOOKS_TREE, isWithin, leafOf } from '../lib/categoryTree'
import { useDebounced, usePage, useSelection } from '../lib/hooks'
import Switch from '../../components/Switch'
import { useToast } from '../../components/Toast'
import { useCategoryTree } from '../lib/useCategoryTree'

const PKG = '/api/admin/packages/'
const CAT = '/api/admin/misc/category'
const TREE = '/api/admin/topic-tree/' // Topics page: 1st level (exam) = a package's course, 2nd level = its subject
const COVER_GRADIENTS = ['from-blue-500 to-indigo-600', 'from-emerald-500 to-teal-600', 'from-purple-500 to-fuchsia-600', 'from-amber-500 to-orange-600', 'from-rose-500 to-pink-600', 'from-cyan-500 to-sky-600']
const gradientFor = (id) => COVER_GRADIENTS[[...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0) % COVER_GRADIENTS.length]
const numOrNull = (v) => (v === '' || v == null ? null : Number(v))

/** Rows of one category_type (packages / documents / course / subjects…). */
function useCategories(type) {
  const res = useApi(`${CAT}/`, type ? { category_type: type } : undefined)
  return { res, rows: withIds(res.stale?.results) }
}

/** A <select> of a category type with a "+ New" button that creates one in place. */
function CategorySelect({ type, value, onChange, noneLabel = 'No category' }) {
  const { res, rows } = useCategories(type)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  async function add() {
    if (!name.trim()) return
    try {
      const r = await request(CAT, { method: 'POST', body: { title: name.trim(), category_type: type, status: '1' } })
      res.reload()
      onChange(idOf(r?.data?._id ?? r?.data?.id))
      setAdding(false)
      setName('')
    } catch (err) {
      setError(err.message)
    }
  }
  return (
    <div className="grid gap-1.5">
      {adding ? (
        <div className="flex gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="New category name" autoFocus onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} />
          <Button variant="secondary" onClick={add}>Add</Button>
          <Button variant="ghost" onClick={() => setAdding(false)}>Cancel</Button>
        </div>
      ) : (
        <div className="flex gap-2">
          <Select value={value || ''} onChange={(e) => onChange(e.target.value)} options={[{ value: '', label: noneLabel }, ...rows.filter((c) => truthyStatus(c.status) || c.id === value).map((c) => ({ value: c.id, label: c.title }))]} />
          <Button variant="secondary" icon={Plus} onClick={() => setAdding(true)}>New</Button>
        </div>
      )}
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  )
}

/* ================= Packages ================= */

/** A white card of related fields in the package form. */
const Section = ({ icon: Icon, title, hint, children }) => (
  <section className="rounded-2xl border border-line bg-white p-4 shadow-sm shadow-ink/5">
    <div className="mb-3 flex items-center gap-2.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand"><Icon className="size-4" /></span>
      <div className="min-w-0">
        <h3 className="text-sm font-bold">{title}</h3>
        {hint && <p className="text-xs text-ink-2">{hint}</p>}
      </div>
    </div>
    <div className="grid gap-3">{children}</div>
  </section>
)

const VALIDITY = [['30', '1 month'], ['90', '3 months'], ['180', '6 months'], ['365', '1 year'], ['', 'Lifetime']]

/** Short selling points, one box each; Enter adds the next one. */
function HighlightsField({ value, onChange }) {
  const list = useRef(null)
  const [focusAt, setFocusAt] = useState(null)
  useEffect(() => {
    if (focusAt !== null) list.current.querySelectorAll('input')[focusAt]?.focus()
  }, [focusAt])
  const rows = value.length ? value : ['']
  const add = (after) => { onChange([...rows.slice(0, after + 1), '', ...rows.slice(after + 1)]); setFocusAt(after + 1) }
  return (
    <div ref={list} className="grid gap-2">
      {rows.map((h, i) => (
        <div key={i} className="flex items-center gap-2">
          <Check className="size-4 shrink-0 text-green-600" />
          <Input
            aria-label={`Highlight ${i + 1}`}
            value={h}
            placeholder={i === 0 ? 'e.g. 24 full mock tests' : 'e.g. Detailed solutions'}
            onFocus={() => setFocusAt(null)}
            onChange={(e) => onChange(rows.map((x, j) => (j === i ? e.target.value : x)))}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (h.trim()) add(i) } }}
          />
          <IconButton icon={X} label={`Remove highlight ${i + 1}`} tone="danger" disabled={rows.length === 1 && !h} onClick={() => onChange(rows.filter((_, j) => j !== i))} />
        </div>
      ))}
      <Button size="sm" variant="soft" icon={Plus} className="justify-self-start" onClick={() => add(rows.length - 1)}>Add highlight</Button>
    </div>
  )
}

function PackageFormModal({ pkg, onClose, onSaved }) {
  const editing = !!pkg
  const [f, setF] = useState(() => ({
    name: pkg?.name ?? '',
    description: pkg?.description ?? '',
    status: pkg?.status === 'published' ? 'published' : 'draft',
    free: !(Number(pkg?.price) > 0),
    price: Number(pkg?.price) > 0 ? pkg.price : '',
    mrp: pkg?.mrp ?? '',
    validityDays: String(pkg?.validity_days || ''),
    categoryId: idOf(pkg?.category_id),
    courseId: idOf(pkg?.course_id),
    subjectId: idOf(pkg?.subject_id),
    highlights: pkg?.highlights || [],
    cover_image: pkg?.cover_image ?? '',
  }))
  const courses = useApi(editing ? TREE : null, { level: 'exam' }).stale || []
  const subjectsRes = useApi(editing && f.courseId ? TREE : null, { parentId: f.courseId })
  // Only the chosen course's: the last course's subjects are kept while the new ones load.
  const subjects = (f.courseId && subjectsRes.stale || []).filter((s) => s.parentId === f.courseId)
  const put = (patch) => setF((p) => ({ ...p, ...patch }))
  const set = (k) => (e) => put({ [k]: e.target.value })
  const price = f.free ? 0 : Number(f.price) || 0

  async function submit() {
    if (!f.name.trim()) throw new Error('Enter a package name.')
    if (!f.free && price <= 0) throw new Error('Enter a price, or choose Free.')
    if (f.validityDays && !(Number.isInteger(Number(f.validityDays)) && Number(f.validityDays) > 0)) throw new Error('Validity must be a whole number of days, or Lifetime.')
    const body = {
      name: f.name.trim(),
      description: f.description,
      status: f.status,
      price,
      mrp: numOrNull(f.mrp),
      validityDays: numOrNull(f.validityDays),
      categoryId: f.categoryId || null,
      highlights: f.highlights.map((h) => h.trim()).filter(Boolean),
      cover_image: f.cover_image,
    }
    if (editing) {
      // Sent only when changed, so a course or subject since deleted from Topics doesn't block other edits.
      const moved = f.courseId !== idOf(pkg.course_id) || f.subjectId !== idOf(pkg.subject_id)
      await request(`${PKG}${idOf(pkg._id)}`, { method: 'PUT', body: { ...body, ...(moved && { courseId: f.courseId || null, subjectId: f.subjectId || null }) } })
      onSaved(idOf(pkg._id))
    } else {
      const r = await request(PKG, { method: 'POST', body })
      onSaved(idOf(r?.results?._id))
    }
  }

  const mrp = Number(f.mrp) || 0
  const off = mrp > price && price > 0 ? Math.round(((mrp - price) / mrp) * 100) : 0
  const validityChanged = editing && String(pkg.validity_days || '') !== f.validityDays
  const published = f.status === 'published'
  const rupee = 'pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-ink-2'
  const label = 'text-sm font-semibold text-ink'

  return (
    <FormModal side title={editing ? 'Edit package' : 'Create package'} submitLabel={editing ? 'Save changes' : 'Create package'} onSubmit={submit} onClose={onClose}>
      <div className="grid gap-3">
        {/* how the package looks, updated while typing */}
        <section aria-label="Preview" className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm shadow-ink/5">
          <div className="flex gap-4 p-4">
            <PackageCover p={{ name: f.name, exam_name: pkg?.exam_name, cover_image: f.cover_image }} className="size-20 shrink-0 rounded-xl text-lg" />
            <div className="min-w-0 flex-1">
              <div className={cx('line-clamp-2 leading-snug font-bold', !f.name.trim() && 'text-ink-2')}>{f.name.trim() || 'Package name'}</div>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-sm">
                <PackagePrice p={{ price, mrp }} />
                <span className="text-xs text-ink-2">{accessText({ validity_days: f.validityDays })}</span>
              </div>
              <div className="mt-2"><FileField label="Add cover image" endpoint={`${PKG}upload`} preview={false} value={f.cover_image} onChange={(url) => put({ cover_image: url })} /></div>
            </div>
          </div>
          <div className={cx('flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5', published ? 'border-green-200 bg-green-50' : 'border-line bg-page/60')}>
            <span className="text-xs text-ink-2">{published ? 'Students can find and join this package.' : 'Hidden from students until you publish it.'}</span>
            <Switch checked={published} onChange={(on) => put({ status: on ? 'published' : 'draft' })} label="Publish package" onLabel="Published" offLabel="Draft" />
          </div>
        </section>

        <Section icon={FileText} title="Details">
          <Field label="Package name" required><Input value={f.name} onChange={set('name')} placeholder="e.g. JEE Main 2027 Mock Test Series" autoFocus={!editing} /></Field>
          <Field label="Description"><Textarea rows={3} value={f.description} onChange={set('description')} placeholder="What students get and who it is for" /></Field>
        </Section>

        <Section icon={IndianRupee} title="Price & access">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Segmented options={['Paid', 'Free']} value={f.free ? 'Free' : 'Paid'} onChange={(v) => put({ free: v === 'Free' })} />
            {off > 0 && <span className="rounded-full bg-green-50 px-2.5 py-1 text-xs font-bold text-green-700">{off}% off</span>}
          </div>
          {!f.free && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Selling price" required>
                <div className="relative"><span className={rupee}>₹</span><Input type="number" min="1" value={f.price} onChange={set('price')} placeholder="499" className="pl-7" /></div>
              </Field>
              <Field label="Original price (MRP)" hint={mrp > 0 && mrp <= price ? 'Set it above the selling price to show a discount' : undefined}>
                <div className="relative"><span className={rupee}>₹</span><Input type="number" min="0" value={f.mrp} onChange={set('mrp')} placeholder="Optional" className="pl-7" /></div>
              </Field>
            </div>
          )}
          <div role="group" aria-label="Access after joining" className="grid gap-1.5">
            <span className={label}>Access after joining</span>
            <div className="flex flex-wrap items-center gap-2">
              {VALIDITY.map(([days, text]) => (
                <button key={text} type="button" aria-pressed={f.validityDays === days} onClick={() => put({ validityDays: days })} className={cx('h-9 rounded-lg border px-3 text-sm font-semibold transition', f.validityDays === days ? 'border-brand bg-brand-soft text-brand' : 'border-line text-ink-2 hover:border-brand/40 hover:text-ink')}>{text}</button>
              ))}
              <span className="relative w-28">
                <Input type="number" min="1" aria-label="Access in days" value={f.validityDays} onChange={set('validityDays')} placeholder="Custom" className="h-9! pr-11" />
                <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-ink-2">days</span>
              </span>
            </div>
            {validityChanged && <span className="text-xs font-medium text-amber-700">This also moves the expiry date of students who already have this package.</span>}
          </div>
        </Section>

        <Section icon={FolderOpen} title="Organise" hint="Helps you and your students find the package">
          <div className="grid gap-1.5">
            <span className={label}>Category</span>
            <CategorySelect type="packages" value={f.categoryId} onChange={(v) => put({ categoryId: v })} />
          </div>
          {editing && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Course"><Select value={f.courseId} onChange={(e) => put({ courseId: e.target.value, subjectId: '' })} options={[{ value: '', label: 'No course' }, ...courses.map((c) => ({ value: c._id, label: c.name }))]} /></Field>
              <Field label="Subject"><Select value={f.subjectId} disabled={!f.courseId} onChange={set('subjectId')} options={[{ value: '', label: f.courseId ? 'No subject' : 'Choose a course first' }, ...subjects.map((s) => ({ value: s._id, label: s.name }))]} /></Field>
            </div>
          )}
        </Section>

        <Section icon={Sparkles} title="Highlights" hint="Short points shown to students on the package card">
          <HighlightsField value={f.highlights} onChange={(highlights) => put({ highlights })} />
        </Section>
      </div>
    </FormModal>
  )
}

const LOGO_TONES = ['bg-brand-soft text-brand', 'bg-green-50 text-green-700', 'bg-amber-50 text-amber-700', 'bg-purple-50 text-purple-700', 'bg-red-50 text-red-700']

/** A package's cover image, or its exam's initials on a soft colour. */
function PackageCover({ p, className }) {
  if (p.cover_image) return <img src={p.cover_image} alt="" loading="lazy" className={cx('object-cover', className)} />
  const label = String(p.exam_name || p.name || '?')
  const words = label.split(/[\s/()\-—&,]+/).filter(Boolean)
  const first = words[0] || '?'
  const initials = /^[A-Z0-9]{2,5}$/.test(first) ? first : words.slice(0, 2).map((w) => w[0].toUpperCase()).join('')
  const tone = LOGO_TONES[[...label].reduce((n, c) => n + c.charCodeAt(0), 0) % LOGO_TONES.length]
  return <div aria-hidden="true" className={cx('grid place-items-center font-extrabold tracking-tight', tone, className)}>{initials}</div>
}

const lengthOf = (list) => (Array.isArray(list) ? list.length : 0)
const packageCounts = (p) => [
  { icon: ClipboardList, n: p.test_count ?? lengthOf(p.tests), noun: 'test' },
  { icon: FileText, n: lengthOf(p.documents), noun: 'document' },
  { icon: BookOpen, n: lengthOf(p.books), noun: 'book' },
]
const isEmptyPackage = (p) => packageCounts(p).every((c) => !c.n)
const accessText = (p) => (p.validity_days ? `${p.validity_days} days access` : 'Lifetime access')

function PackagePrice({ p }) {
  const price = Number(p.price) || 0
  if (!price) return <b className="text-green-700">Free</b>
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
      <b>{money(price)}</b>
      {p.mrp > price && <><s className="text-xs text-ink-2">{money(p.mrp)}</s><span className="text-xs font-semibold text-green-700">{Math.round((1 - price / p.mrp) * 100)}% off</span></>}
    </span>
  )
}

/** The number of students in a package; opens the list of them. */
const StudentCount = ({ p, onClick }) => (
  <button type="button" onClick={onClick} aria-haspopup="dialog" title="Show and add students" className="relative z-10 -mx-1.5 -my-0.5 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap text-brand hover:bg-brand-soft hover:underline">
    <Users className="size-3.5" />{plural(p.student_count ?? 0, 'student')}
  </button>
)

function PackageCard({ p, published, saving, onPublish, onEdit, onDelete, onStudents }) {
  return (
    <li className="group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-sm shadow-ink/5 transition hover:border-brand/40 hover:shadow-lg">
      <div className="flex flex-1 gap-3 p-3">
        <PackageCover p={p} className="size-14 shrink-0 rounded-xl text-sm" />
        <div className="min-w-0 flex-1">
          {/* The link covers the whole card; the controls below sit above it. */}
          <Link to={`/admin/packages/${p.id}`} title={p.name} className="line-clamp-2 text-sm leading-snug font-bold group-hover:text-brand after:absolute after:inset-0">{p.name || 'Untitled package'}</Link>
          <p className="truncate text-xs text-ink-2">{[p.course_title, p.category_title].filter(Boolean).join(' · ') || 'No category'}</p>
          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs font-medium text-ink-2">
            {isEmptyPackage(p) ? (
              <span className="font-semibold text-amber-700">Nothing added yet</span>
            ) : (
              packageCounts(p).filter((c) => c.n > 0).map(({ icon: Icon, n, noun }) => <span key={noun} className="inline-flex items-center gap-1"><Icon className="size-3.5" />{plural(n, noun)}</span>)
            )}
            <StudentCount p={p} onClick={onStudents} />
          </div>
          <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            <PackagePrice p={p} />
            <span className="text-xs text-ink-2">{accessText(p)}</span>
          </div>
        </div>
      </div>
      <div className="relative z-10 flex items-center justify-between border-t border-line bg-white py-1 pr-1.5 pl-3">
        <Switch checked={published} disabled={saving} onChange={onPublish} label={`Publish ${p.name}`} onLabel="Published" offLabel="Draft" />
        <div className="flex">
          <Button size="sm" variant="ghost" icon={Pencil} className="px-2!" onClick={onEdit}>Edit</Button>
          <Button size="sm" variant="ghost" icon={Trash2} className="px-2! text-red-600! hover:bg-red-50!" onClick={onDelete}>Delete</Button>
        </div>
      </div>
    </li>
  )
}

export function PackagesPage() {
  const navigate = useNavigate()
  const toast = useToast()
  const [text, setText] = useState('')
  const [status, setStatus] = useState('')
  const [courseId, setCourseId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [view, setView] = useState('Cards')
  const search = useDebounced(text.trim())
  const [page, setPage] = usePage(JSON.stringify([search, status, courseId, categoryId]))
  const [form, setForm] = useState(null) // 'new' | the package being edited
  const [studentsOf, setStudentsOf] = useState(null) // the package whose students are showing
  const [deleting, setDeleting] = useState(null) // the package whose deletion is being confirmed
  const [moved, setMoved] = useState({}) // {id: published?} switched here, shown at once
  const [saving, setSaving] = useState([])
  const courses = useApi(TREE, { level: 'exam' }).stale || []
  const { rows: cats } = useCategories('packages')
  const res = useApi(PKG, { page, size: 12, search, status, course_id: courseId, category_id: categoryId, with_stats: true })
  const shown = res.data ?? res.stale
  const rows = withIds(shown?.data)
  const stats = shown?.stats
  const filtered = !!(search || courseId || categoryId)
  const isPublished = (p) => moved[p.id] ?? p.status === 'published'
  const forget = (id) => setMoved((m) => Object.fromEntries(Object.entries(m).filter(([k]) => k !== id)))

  async function publish(p, to) {
    setMoved((m) => ({ ...m, [p.id]: to }))
    setSaving((s) => [...s, p.id])
    try {
      await request(`${PKG}${p.id}`, { method: 'PUT', body: { status: to ? 'published' : 'draft' } })
      toast(to ? 'Package published. Students can see it now.' : 'Package moved to drafts. Students can’t find it.')
      res.reload()
    } catch (err) {
      forget(p.id)
      toast(err.message, 'bad')
    } finally {
      setSaving((s) => s.filter((x) => x !== p.id))
    }
  }
  const reset = () => { setText(''); setCourseId(''); setCategoryId('') }
  const create = <Button icon={Plus} onClick={() => setForm('new')}>Create package</Button>

  return (
    // `wide-page`: the full width of the window (AdminLayout).
    <div className="wide-page [&>div:first-child]:mb-2!">
      <PageHeader preview={false} title="Packages" subtitle="Bundle tests, documents and books for students to buy or join." actions={create} />
      <div className="mb-3 flex flex-col gap-2.5 xl:flex-row xl:items-center">
        <Tabs
          className="shrink-0 xl:border-b-0!"
          value={status}
          onChange={setStatus}
          tabs={[{ id: '', label: 'All', count: stats?.all }, { id: 'published', label: 'Published', count: stats?.published }, { id: 'draft', label: 'Drafts', count: stats?.draft }]}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <SearchInput placeholder="Search packages" value={text} onChange={(e) => setText(e.target.value)} />
          <Select aria-label="Course" className="sm:w-40" value={courseId} onChange={(e) => setCourseId(e.target.value)} options={[{ value: '', label: 'All courses' }, ...courses.map((c) => ({ value: c._id, label: c.name }))]} />
          <Select aria-label="Category" className="sm:w-40" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} options={[{ value: '', label: 'All categories' }, { value: 'none', label: 'No category' }, ...cats.map((c) => ({ value: c.id, label: c.title }))]} />
          {filtered && <Button variant="ghost" onClick={reset}>Reset</Button>}
          <div className="sm:ml-auto"><Segmented options={['Cards', 'List']} value={view} onChange={setView} /></div>
        </div>
      </div>
      <LoadError res={res} what="packages" />
      {!shown ? (
        res.loading && <Card><div className="grid min-h-40 place-items-center text-sm text-ink-2">Loading packages…</div></Card>
      ) : rows.length === 0 ? (
        filtered || status ? (
          <EmptyState icon={Package} title="No packages found" text="No package matches this tab and these filters." action={<Button variant="secondary" onClick={() => { reset(); setStatus('') }}>Show all packages</Button>} />
        ) : (
          <EmptyState icon={Package} title="No packages yet" text="Create a package and add tests, documents and books to it." action={create} />
        )
      ) : view === 'List' ? (
        <div className="[&_td]:py-1.5! [&_th]:py-2!">
          <Table
            loading={res.loading}
            rows={rows}
            pagination={{ page, pageSize: 12, total: shown.total ?? 0, onPage: setPage }}
            columns={[
              {
                key: 'name',
                label: 'Package',
                render: (p) => (
                  <Link to={`/admin/packages/${p.id}`} className="flex items-center gap-3 hover:text-brand">
                    <PackageCover p={p} className="size-10 shrink-0 rounded-lg text-xs" />
                    <span className="min-w-0"><b className="block">{p.name || 'Untitled package'}</b><span className="block text-xs text-ink-2">{[p.course_title, p.category_title].filter(Boolean).join(' · ') || 'No category'}</span></span>
                  </Link>
                ),
              },
              { key: 'content', label: 'Content', render: (p) => (isEmptyPackage(p) ? <span className="text-xs font-semibold text-amber-700">Nothing added yet</span> : packageCounts(p).filter((c) => c.n > 0).map((c) => plural(c.n, c.noun)).join(', ')) },
              { key: 'students', label: 'Students', render: (p) => <StudentCount p={p} onClick={() => setStudentsOf(p)} /> },
              { key: 'price', label: 'Price', render: (p) => <PackagePrice p={p} /> },
              { key: 'access', label: 'Access', render: (p) => (p.validity_days ? `${p.validity_days} days` : 'Lifetime') },
              { key: 'status', label: 'Status', render: (p) => <Switch checked={isPublished(p)} disabled={saving.includes(p.id)} onChange={(to) => publish(p, to)} label={`Publish ${p.name}`} onLabel="Published" offLabel="Draft" /> },
              { key: 'a', label: '', align: 'right', render: (p) => <div className="flex justify-end"><IconButton icon={Pencil} label="Edit package" tone="brand" onClick={() => setForm(p)} /><IconButton icon={Trash2} label="Delete package" tone="danger" onClick={() => setDeleting(p)} /></div> },
            ]}
          />
        </div>
      ) : (
        <>
          <ul className={cx('grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4', res.loading && 'opacity-60')}>
            {rows.map((p) => <PackageCard key={p.id} p={p} published={isPublished(p)} saving={saving.includes(p.id)} onPublish={(to) => publish(p, to)} onEdit={() => setForm(p)} onDelete={() => setDeleting(p)} onStudents={() => setStudentsOf(p)} />)}
          </ul>
          {(shown.total ?? 0) > 12 && <div className="mt-3 overflow-hidden rounded-2xl border border-line bg-white"><Pagination page={page} pageSize={12} total={shown.total} onPage={setPage} /></div>}
        </>
      )}
      {studentsOf && (
        <SidePanel title="Students" subtitle={`${studentsOf.name || 'Untitled package'} · ${accessText(studentsOf)}`} onClose={() => setStudentsOf(null)}>
          <PackageStudents pkgId={studentsOf.id} validityDays={studentsOf.validity_days} onNotice={(n) => { toast(n.text); res.reload() }} />
        </SidePanel>
      )}
      {deleting && (
        <ConfirmModal
          title="Delete package?"
          message={<><b className="text-ink">{deleting.name || 'Untitled package'}</b> will be deleted{deleting.student_count > 0 && <>, and its {plural(deleting.student_count, 'student')} will lose access</>}. Its tests, documents and books are not deleted. This can&apos;t be undone.</>}
          onConfirm={async () => {
            await request(`${PKG}${deleting.id}`, { method: 'DELETE' })
            setDeleting(null)
            toast('Package deleted.')
            // That was the last one on this page: show the page before it.
            if (rows.length === 1 && page > 1) setPage(page - 1)
            else res.reload()
          }}
          onClose={() => setDeleting(null)}
        />
      )}
      {form && (
        <PackageFormModal
          pkg={form === 'new' ? null : form}
          onClose={() => setForm(null)}
          onSaved={(id) => {
            if (form === 'new') return navigate(`/admin/packages/${id}`)
            forget(id)
            setForm(null)
            toast('Package saved.')
            res.reload()
          }}
        />
      )}
    </div>
  )
}

/** When a student's access ends: the enrolment date plus the package's validity, with the days left. */
function AccessEnds({ joined, days }) {
  if (!Number(days)) return 'Lifetime'
  const from = toDate(joined)
  if (!from) return '—'
  const end = new Date(from)
  end.setDate(end.getDate() + Number(days))
  const left = Math.ceil((end - new Date()) / 86400000)
  return (
    <span className="whitespace-nowrap">
      {fmtDate(end)}
      <span className={cx('block text-xs font-semibold', left <= 0 ? 'text-red-600' : left <= 30 ? 'text-amber-700' : 'text-green-700')}>{left <= 0 ? 'Expired' : `${plural(left, 'day')} left`}</span>
    </span>
  )
}

/** Pick students to enroll in a package, by name or by course and subject. */
function EnrollModal({ pkgId, onEnrolled, onClose }) {
  const [courseId, setCourseId] = useState('')
  const [subjectId, setSubjectId] = useState('')
  const courses = withIds(useApi('/api/admin/misc/courses/').stale?.results)
  const allSubjects = withIds(useApi('/api/admin/misc/subjects/').stale?.results)
  const subjects = allSubjects.filter((x) => !courseId || !x.course_id || idOf(x.course_id) === courseId)
  const nameOf = (list, id) => { const x = list.find((c) => c.id === idOf(id)); return x && (x.title || x.name) }
  const options = (all, list) => [{ value: '', label: all }, ...list.map((c) => ({ value: c.id, label: c.title || c.name || 'Untitled' }))]
  return (
    <PickModal
      title="Enroll students"
      path="/api/admin/students/"
      pageSize={50}
      query={(p, q) => ({ page: p, limit: 50, search: q, class_id: courseId, subject_id: subjectId, for_package: pkgId })}
      filterKey={`${courseId}|${subjectId}`}
      filters={
        <>
          <Select aria-label="Course" className="sm:w-40" value={courseId} onChange={(e) => { setCourseId(e.target.value); setSubjectId('') }} options={options('All courses', courses)} />
          <Select aria-label="Subject" className="sm:w-40" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} options={options('All subjects', subjects)} />
        </>
      }
      rows={(d) => withIds(d.results)}
      total={(d) => d.total}
      searchPlaceholder="Name, email or mobile"
      submitLabel="Enroll"
      columns={[
        { key: 'name', label: 'Student', render: (r) => <Person name={[r.firstname, r.lastname].filter(Boolean).join(' ') || r.email} sub={r.email} /> },
        { key: 'course', label: 'Course', render: (r) => <>{nameOf(courses, r.class_id) || '—'}{nameOf(allSubjects, r.subject_id) && <span className="block text-xs text-ink-2">{nameOf(allSubjects, r.subject_id)}</span>}</> },
      ]}
      onSubmit={async (ids) => {
        const r = await request(`${PKG}${pkgId}/students/bulk-enroll`, { method: 'POST', body: { student_ids: ids } })
        onEnrolled(r?.results?.enrolled ?? r?.results?.added ?? ids.length)
      }}
      onClose={onClose}
    />
  )
}

function PackageStudents({ pkgId, validityDays, onNotice }) {
  const [text, setText] = useState('')
  const search = useDebounced(text.trim())
  const [page, setPage] = usePage(search)
  const [selected, setSelected] = useSelection(`${search}|${page}`)
  const [enrolling, setEnrolling] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const res = useApi(`${PKG}${pkgId}/students`, { page, size: 20, search })
  const shown = res.data ?? res.stale
  return (
    <>
      <Toolbar>
        <SearchInput placeholder="Search students…" value={text} onChange={(e) => setText(e.target.value)} />
        {selected.length > 0 && <Button variant="danger" icon={Trash2} onClick={() => setConfirm(selected)}>Remove {selected.length}</Button>}
        <Button icon={UserPlus} onClick={() => setEnrolling(true)}>Enroll students</Button>
      </Toolbar>
      <LoadError res={res} what="enrolled students" />
      <Table
        selectable
        selected={selected}
        onSelect={setSelected}
        loading={res.loading}
        rows={withIds(shown?.data)}
        empty="No students enrolled yet."
        pagination={{ page, pageSize: 20, total: shown?.total ?? 0, onPage: setPage }}
        columns={[
          { key: 'name', label: 'Student', render: (r) => <Link to={`/admin/students/${r.id}`}><Person name={[r.firstname, r.lastname].filter(Boolean).join(' ') || r.email || 'Unnamed'} sub={<>{r.email}{r.mobile && <span className="block">{r.mobile}</span>}</>} /></Link> },
          { key: 'join', label: 'Enrolled', render: (r) => <span className="whitespace-nowrap">{fmtDate(r.join_date)}</span> },
          { key: 'ends', label: 'Expires', render: (r) => <AccessEnds joined={r.join_date} days={validityDays} /> },
          { key: 'a', label: '', align: 'right', render: (r) => <IconButton icon={Trash2} label="Remove" tone="danger" onClick={() => setConfirm([r.id])} /> },
        ]}
      />
      {enrolling && (
        <EnrollModal
          pkgId={pkgId}
          onClose={() => setEnrolling(false)}
          onEnrolled={(added) => {
            setEnrolling(false)
            onNotice({ tone: 'success', text: `${plural(added, 'student')} enrolled.` })
            res.reload()
          }}
        />
      )}
      {confirm && (
        <ConfirmModal
          title="Remove from package?"
          message={`${plural(confirm.length, 'student')} will lose access to this package.`}
          confirmLabel="Remove"
          onConfirm={async () => {
            await request(`${PKG}${pkgId}/students/bulk-remove`, { method: 'POST', body: { student_ids: confirm } })
            setConfirm(null)
            setSelected([])
            onNotice({ tone: 'success', text: `${plural(confirm.length, 'student')} removed.` })
            res.reload()
          }}
          onClose={() => setConfirm(null)}
        />
      )}
    </>
  )
}

/** What the "Add …" button of each content tab picks from, and how it is attached. */
const CONTENT = {
  tests: {
    label: 'Tests',
    noun: 'test',
    path: '/api/admin/tests/',
    query: (page, search) => ({ page, size: 10, search }),
    rows: (d) => withIds(d.data),
    total: (d) => d.total,
    body: (ids) => ({ test_ids: ids }),
    columns: [
      { key: 'test_name', label: 'Test', render: (r) => <b>{r.test_name || 'Untitled test'}</b> },
      { key: 'q', label: 'Questions', render: (r) => r.total_qs ?? 0 },
      { key: 'st', label: 'Status', render: (r) => <StatusBadge status={r.status === 'published' ? 'Published' : 'Draft'} /> },
    ],
  },
  documents: {
    label: 'Documents',
    noun: 'document',
    path: '/api/admin/misc/documents/',
    query: () => undefined,
    rows: (d) => withIds(d.results),
    body: (ids) => ({ document_ids: ids }),
    columns: [{ key: 'title', label: 'Document', render: (r) => <b>{r.title}</b> }, { key: 'cat', label: 'Category', render: (r) => r.category_title || '—' }],
  },
  books: {
    label: 'Books',
    noun: 'book',
    path: '/api/admin/ebooks/',
    query: (page, search) => ({ page, limit: 10, search }),
    rows: (d) => withIds(d.results),
    total: (d) => d.total,
    body: (ids) => ({ book_ids: ids }),
    columns: [{ key: 'title', label: 'Book', render: (r) => <b>{r.title}</b> }, { key: 'author', label: 'Author', render: (r) => r.author || '—' }],
  },
}

/** One row in the package's content list. */
function ContentRow({ icon: Icon, tone, title, to, href, meta, badge, onMove, onRemove }) {
  const Title = to ? Link : href ? 'a' : 'span'
  const linkProps = to ? { to } : href ? { href, target: '_blank', rel: 'noreferrer' } : {}
  return (
    <li className="group flex items-center gap-3 px-4 py-3 transition hover:bg-page/60 sm:px-5">
      <span className={cx('grid size-10 shrink-0 place-items-center rounded-xl', tone)}><Icon className="size-[18px]" /></span>
      <div className="min-w-0 flex-1">
        <Title {...linkProps} className={cx('block truncate font-semibold', (to || href) && 'hover:text-brand')}>{title}</Title>
        {meta && <div className="truncate text-xs text-ink-2">{meta}</div>}
      </div>
      {badge}
      {onMove && <IconButton icon={FolderInput} label="Move to a folder" tone="brand" onClick={onMove} />}
      <IconButton icon={Trash2} label="Remove from package" tone="danger" onClick={onRemove} />
    </li>
  )
}

/** Tests live inside folders (which can nest). Top level only holds folders; tests added before folders existed show as "Not in a folder". */
function FolderTests({ folders, tests, folder, setFolder, totalQuestions, onNewFolder, onAddTests, onRename, onDeleteFolder, onRemoveTest, onArrange, onMoveTest }) {
  const byId = new Map(folders.map((f) => [f._id, f]))
  const current = folder && byId.get(folder) ? folder : null
  const trail = []
  for (let f = current && byId.get(current); f; f = f.parent_id && byId.get(f.parent_id)) trail.unshift(f)
  const subFolders = folders.filter((f) => (f.parent_id || null) === current)
  const here = tests.filter((t) => (t.folder_id && byId.has(t.folder_id) ? t.folder_id : null) === current)
  const inside = (fid) => {
    const ids = new Set([fid])
    let grew = true
    while (grew) {
      grew = false
      folders.forEach((f) => { if (ids.has(f.parent_id) && !ids.has(f._id)) { ids.add(f._id); grew = true } })
    }
    return tests.filter((t) => ids.has(t.folder_id)).length
  }
  const empty = !subFolders.length && !here.length
  return (
    <Card
      padded={false}
      title={`Tests${totalQuestions ? ` · ${plural(totalQuestions, 'question')}` : ''}`}
      actions={
        <div className="flex flex-wrap gap-2">
          {(subFolders.length > 1 || here.length > 1) && <Button size="sm" variant="secondary" icon={ArrowUpDown} onClick={() => onArrange({ folder: current, folders: subFolders, tests: here })}>Arrange</Button>}
          <Button size="sm" variant="secondary" icon={FolderPlus} onClick={onNewFolder}>New folder</Button>
          {current && <Button size="sm" icon={Plus} onClick={onAddTests}>Add tests</Button>}
        </div>
      }
    >
      <nav className="flex flex-wrap items-center gap-1 border-b border-line px-4 py-2.5 text-sm sm:px-5" aria-label="Folder path">
        <button type="button" onClick={() => setFolder(null)} className={cx('font-semibold', current ? 'text-ink-2 hover:text-brand' : 'text-ink')}>All folders</button>
        {trail.map((f, i) => (
          <span key={f._id} className="inline-flex items-center gap-1">
            <ChevronRight className="size-3.5 text-ink-2" />
            <button type="button" onClick={() => setFolder(f._id)} className={cx('font-semibold', i === trail.length - 1 ? 'text-ink' : 'text-ink-2 hover:text-brand')}>{f.name}</button>
          </span>
        ))}
      </nav>
      {empty ? (
        <div className="grid place-items-center gap-2 px-6 py-14 text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand"><FolderOpen className="size-7" /></span>
          <b>{current ? 'This folder is empty' : 'No folders yet'}</b>
          <p className="max-w-sm text-sm text-ink-2">{current ? 'Add tests here, or create a folder inside it to organise further.' : 'Create a folder first, then add tests inside it. Folders can hold other folders.'}</p>
          <div className="mt-2 flex gap-2">
            <Button variant="secondary" icon={FolderPlus} onClick={onNewFolder}>New folder</Button>
            {current && <Button icon={Plus} onClick={onAddTests}>Add tests</Button>}
          </div>
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {subFolders.map((f) => (
            <li key={f._id} className="group flex items-center gap-3 px-4 py-3 transition hover:bg-page/60 sm:px-5">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600"><FolderOpen className="size-[18px]" /></span>
              <button type="button" onClick={() => setFolder(f._id)} className="min-w-0 flex-1 text-left">
                <span className="block truncate font-semibold hover:text-brand">{f.name}</span>
                <span className="block truncate text-xs text-ink-2">{plural(folders.filter((c) => c.parent_id === f._id).length, 'folder')} · {plural(inside(f._id), 'test')}</span>
              </button>
              <IconButton icon={Pencil} label="Rename folder" tone="brand" onClick={() => onRename(f)} />
              <IconButton icon={Trash2} label="Delete folder" tone="danger" onClick={() => onDeleteFolder(f, inside(f._id))} />
            </li>
          ))}
          {here.map((t) => (
            <ContentRow
              key={t.id}
              icon={ClipboardList}
              tone="bg-brand-soft text-brand"
              title={t.test_name || 'Untitled test'}
              to={`/admin/tests/${t.id}`}
              meta={[current ? null : 'Not in a folder', plural(t.total_qs ?? 0, 'question'), t.time_limit ? `${t.time_limit} min` : null].filter(Boolean).join(' · ')}
              badge={<StatusBadge status={t.status === 'published' ? 'Published' : 'Draft'} />}
              onMove={folders.some((f) => f._id !== current) ? () => onMoveTest(t, current) : undefined}
              onRemove={() => onRemoveTest(t)}
            />
          ))}
        </ul>
      )}
    </Card>
  )
}

/** Rows to put in order: drag them, or use the arrows. */
function OrderList({ title, icon: Icon, tone, items, nameOf: name, onChange }) {
  const [drag, setDrag] = useState(null)
  const move = (from, to) => {
    if (from === null || from === to || to < 0 || to >= items.length) return
    const out = [...items]
    out.splice(to, 0, out.splice(from, 1)[0])
    onChange(out)
  }
  return (
    <section aria-label={title}>
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      <ol className="grid gap-2">
        {items.map((x, i) => (
          <li
            key={x._id}
            draggable
            onDragStart={(e) => { e.dataTransfer.setData('text/plain', ''); setDrag(i) }}
            onDragOver={(e) => { if (drag !== null) e.preventDefault() }}
            onDrop={(e) => { e.preventDefault(); move(drag, i); setDrag(null) }}
            onDragEnd={() => setDrag(null)}
            className={cx('flex cursor-grab items-center gap-3 rounded-xl border bg-white p-2.5', drag === i ? 'border-brand opacity-60' : 'border-line')}
          >
            <GripVertical className="size-4 shrink-0 text-ink-2" />
            <span className={cx('grid size-8 shrink-0 place-items-center rounded-lg', tone)}><Icon className="size-4" /></span>
            <span className="min-w-0 flex-1 text-sm font-semibold break-words">{name(x)}</span>
            <IconButton icon={ArrowUp} label={`Move ${name(x)} up`} disabled={i === 0} onClick={() => move(i, i - 1)} />
            <IconButton icon={ArrowDown} label={`Move ${name(x)} down`} disabled={i === items.length - 1} onClick={() => move(i, i + 1)} />
          </li>
        ))}
      </ol>
    </section>
  )
}

/** Order of the folders and tests directly inside one folder of a package (folder null = top level). */
function ArrangeModal({ pkgId, folder, folders, tests, onClose, onSaved }) {
  const [f, setF] = useState(folders)
  const [t, setT] = useState(tests)
  const ids = (rows) => rows.map((x) => x._id)
  return (
    <FormModal
      side
      title="Arrange folders and tests"
      submitLabel="Save order"
      onClose={onClose}
      onSubmit={async () => {
        await request(`${PKG}${pkgId}/arrange`, { method: 'PUT', body: { folder_id: folder, folders: ids(f), tests: ids(t) } })
        onSaved()
      }}
    >
      <p className="text-sm text-ink-2">Drag a row, or use the arrows. Students see the tests in this order.</p>
      {f.length > 0 && <OrderList title="Folders" icon={FolderOpen} tone="bg-amber-50 text-amber-600" items={f} nameOf={(x) => x.name} onChange={setF} />}
      {t.length > 0 && <OrderList title="Tests" icon={ClipboardList} tone="bg-brand-soft text-brand" items={t} nameOf={(x) => x.test_name || 'Untitled test'} onChange={setT} />}
    </FormModal>
  )
}

/** Move a test to another folder of its package. `from`: the folder it is in (null = none). */
function MoveTestModal({ pkgId, test, from, folders, onClose, onSaved }) {
  const [to, setTo] = useState('')
  const byId = new Map(folders.map((f) => [f._id, f]))
  const pathOf = (f) => (f.parent_id && byId.has(f.parent_id) ? `${pathOf(byId.get(f.parent_id))} › ` : '') + f.name
  return (
    <FormModal
      title="Move to a folder"
      submitLabel="Move"
      onClose={onClose}
      onSubmit={async () => {
        if (!to) throw new Error('Choose a folder.')
        await request(`${PKG}${pkgId}/tests/${test._id}/folder`, { method: 'PUT', body: { folder_id: to } })
        onSaved(`Test moved to “${byId.get(to).name}”.`)
      }}
    >
      <p className="text-sm text-ink-2">{test.test_name || 'Untitled test'}</p>
      <Field label="Folder" required>
        <Select value={to} onChange={(e) => setTo(e.target.value)} options={[{ value: '', label: 'Choose…' }, ...folders.filter((f) => f._id !== from).map((f) => ({ value: f._id, label: pathOf(f) }))]} />
      </Field>
    </FormModal>
  )
}

function FolderFormModal({ folder, onSubmit, onClose }) {
  const [name, setName] = useState(folder?.name ?? '')
  return (
    <FormModal title={folder?.rename ? 'Rename folder' : 'New folder'} submitLabel={folder?.rename ? 'Save' : 'Create'} onClose={onClose} onSubmit={() => onSubmit(name.trim())}>
      <Field label="Folder name" required><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Physics" autoFocus /></Field>
    </FormModal>
  )
}

export function PackageDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const res = useApi(`${PKG}${id}`)
  const enrolled = useApi(`${PKG}${id}/students`, { size: 1 })
  const [tab, setTab] = useState('tests')
  const [modal, setModal] = useState(null) // settings | delete | pick | {remove: {kind, item}}
  const [notice, setNotice] = useState(null)
  const [publishing, setPublishing] = useState(false)
  const [folder, setFolder] = useState(null) // folder open in the Tests tab (null = top level)
  const p = res.data?.results ?? res.stale?.results
  if (!p) return <DetailState res={res} back={{ to: '/admin/packages', label: 'Packages' }} what="this package" icon={Package} />

  const studentsTotal = enrolled.stale?.total
  const published = p.status === 'published'
  const price = Number(p.price) || 0
  const discount = p.mrp > price && price > 0 ? Math.round((1 - price / p.mrp) * 100) : 0
  const done = (text) => {
    setModal(null)
    setNotice({ tone: 'success', text })
    res.reload()
  }
  const missing = p.missing || {}
  const missingCount = (missing.tests?.length || 0) + (missing.documents?.length || 0) + (missing.books?.length || 0)
  const contentRows = (kind) => withIds(p[kind])
  const counts = { tests: (p.tests || []).length, documents: (p.documents || []).length, books: (p.books || []).length }
  const totalQuestions = (p.tests || []).reduce((a, t) => a + (Number(t.total_qs) || 0), 0)

  async function togglePublish() {
    setPublishing(true)
    try {
      await request(`${PKG}${id}`, { method: 'PUT', body: { status: published ? 'draft' : 'published' } })
      done(published ? 'Package moved back to drafts. Students can no longer find it.' : 'Package published. Students can now find and join it.')
    } catch (err) {
      setNotice({ tone: 'error', text: err.message })
    } finally {
      setPublishing(false)
    }
  }

  // What still needs doing before the package is worth selling.
  const checklist = [
    ['Cover image', !!p.cover_image],
    ['Description', !!(p.description || '').trim()],
    ['At least one test, document or book', counts.tests + counts.documents + counts.books > 0],
    ['Highlights for the package card', (p.highlights || []).length > 0],
    ['Published', published],
  ]
  const ready = checklist.filter(([, ok]) => ok).length

  const NAV = [
    { id: 'tests', label: 'Tests', icon: ClipboardList, count: counts.tests, tone: 'bg-brand-soft text-brand' },
    { id: 'documents', label: 'Documents', icon: FileText, count: counts.documents, tone: 'bg-red-50 text-red-600' },
    { id: 'books', label: 'Books', icon: BookOpen, count: counts.books, tone: 'bg-amber-50 text-amber-600' },
    { id: 'students', label: 'Students', icon: Users, count: studentsTotal ?? '…', tone: 'bg-green-50 text-green-600' },
  ]

  return (
    <>
      {/* ---------- hero ---------- */}
      <section className="relative mb-5 overflow-hidden rounded-[22px] text-white shadow-xl shadow-ink/10">
        <div className="absolute inset-0">
          {p.cover_image ? <img src={p.cover_image} alt="" className="size-full object-cover" /> : <div className={cx('size-full bg-linear-135', gradientFor(id))} />}
          <div className="absolute inset-0 bg-linear-to-r from-ink/90 via-ink/70 to-ink/30" />
        </div>
        <div className="relative grid gap-6 p-5 sm:p-7 lg:grid-cols-[1fr_auto] lg:items-end">
          <div className="min-w-0">
            <Link to="/admin/packages" className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-white/75 hover:text-white"><ChevronLeft className="size-4" /> Packages</Link>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold', published ? 'bg-green-400/20 text-green-200 ring-1 ring-green-300/40' : 'bg-white/15 text-white/85 ring-1 ring-white/25')}>
                <span className="size-1.5 rounded-full bg-current" />{published ? 'Published' : 'Draft'}
              </span>
              {p.category_title && <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold ring-1 ring-white/25">{p.category_title}</span>}
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold ring-1 ring-white/25">{p.validity_days ? `${p.validity_days}-day access` : 'Lifetime access'}</span>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{p.name || 'Untitled package'}</h1>
            <p className="mt-2 line-clamp-2 max-w-2xl text-sm text-white/80">{p.description || 'No description yet — add one so students know what they get.'}</p>
          </div>
          <div className="flex flex-col gap-3 lg:items-end">
            <div className="flex items-baseline gap-2">
              {price ? <span className="text-3xl font-extrabold">{money(price)}</span> : <span className="text-3xl font-extrabold text-green-300">Free</span>}
              {p.mrp > price && <s className="text-white/60">{money(p.mrp)}</s>}
              {discount > 0 && <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-bold text-ink">{discount}% off</span>}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={togglePublish} disabled={publishing} className={cx('inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold transition disabled:opacity-60', published ? 'bg-white/15 text-white ring-1 ring-white/30 hover:bg-white/25' : 'bg-accent text-ink hover:brightness-105')}>
                {published ? <EyeOff className="size-4" /> : <Send className="size-4" />}
                {publishing ? 'Saving…' : published ? 'Unpublish' : 'Publish'}
              </button>
              <button type="button" onClick={() => setModal('settings')} className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-bold text-ink transition hover:bg-white/90">
                <Settings className="size-4" /> Edit package
              </button>
              <button type="button" onClick={() => setModal('delete')} aria-label="Delete package" title="Delete package" className="grid size-10 place-items-center rounded-xl bg-white/10 text-white/80 ring-1 ring-white/25 transition hover:bg-red-500 hover:text-white">
                <Trash2 className="size-4" />
              </button>
            </div>
          </div>
        </div>
      </section>

      <PageNotice notice={notice} onClose={() => setNotice(null)} />
      {missingCount > 0 && <PageNotice notice={{ tone: 'info', text: `${plural(missingCount, 'item')} in this package no longer exist${missingCount === 1 ? 's' : ''} (deleted elsewhere). They are hidden from students.` }} />}

      {/* ---------- section tiles (act as tabs) ---------- */}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4" role="tablist" aria-label="Package contents">
        {NAV.map((n) => (
          <button
            key={n.id}
            type="button"
            role="tab"
            aria-selected={tab === n.id}
            onClick={() => setTab(n.id)}
            className={cx('flex items-center gap-3 rounded-2xl border bg-white p-3 text-left shadow-sm shadow-ink/5 transition sm:p-4', tab === n.id ? 'border-brand ring-2 ring-brand/15' : 'border-line hover:border-brand/40')}
          >
            <span className={cx('grid size-10 shrink-0 place-items-center rounded-xl sm:size-11', n.tone)}><n.icon className="size-5" /></span>
            <span className="min-w-0">
              <span className="block text-xl font-extrabold tabular-nums">{n.count}</span>
              <span className="block truncate text-xs font-semibold text-ink-2">{n.label}</span>
            </span>
          </button>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        {/* ---------- main panel ---------- */}
        <div className="min-w-0">
          {tab === 'students' ? (
            <Card title="Enrolled students">
              <PackageStudents pkgId={id} validityDays={p.validity_days} onNotice={(n) => { setNotice(n); enrolled.reload() }} />
            </Card>
          ) : tab === 'tests' ? (
            <FolderTests
              folders={p.folders || []}
              tests={contentRows('tests')}
              folder={folder}
              setFolder={setFolder}
              totalQuestions={totalQuestions}
              onNewFolder={() => setModal({ folderForm: { parent_id: folder } })}
              onAddTests={() => setModal('pick')}
              onRename={(f) => setModal({ folderForm: { ...f, rename: true } })}
              onDeleteFolder={(f, n) => setModal({ delFolder: { f, n } })}
              onRemoveTest={(t) => setModal({ remove: { kind: 'tests', item: t } })}
              onArrange={(arrange) => setModal({ arrange })}
              onMoveTest={(test, from) => setModal({ move: { test, from } })}
            />
          ) : (
            <Card
              padded={false}
              title={`${CONTENT[tab].label}${tab === 'tests' && totalQuestions ? ` · ${plural(totalQuestions, 'question')}` : ''}`}
              actions={
                <div className="flex gap-2">
                  {tab === 'documents' && <Button size="sm" variant="secondary" icon={Upload} onClick={() => setModal('upload')}>Upload file</Button>}
                  <Button size="sm" icon={Plus} onClick={() => setModal('pick')}>{tab === 'documents' ? 'Add from library' : `Add ${CONTENT[tab].label.toLowerCase()}`}</Button>
                </div>
              }
            >
              {contentRows(tab).length === 0 ? (
                <div className="grid place-items-center gap-2 px-6 py-14 text-center">
                  <span className={cx('grid size-14 place-items-center rounded-2xl', NAV.find((n) => n.id === tab).tone)}>{(() => { const I = NAV.find((n) => n.id === tab).icon; return <I className="size-7" /> })()}</span>
                  <b>No {CONTENT[tab].label.toLowerCase()} yet</b>
                  <p className="max-w-sm text-sm text-ink-2">{tab === 'tests' ? 'Add tests from your test library. Students who join get every test in the package.' : tab === 'documents' ? 'Upload a PDF, image or text file, or add one from your documents library.' : 'Add e-books from your library or the store.'}</p>
                  <div className="mt-2 flex gap-2">
                    {tab === 'documents' && <Button variant="secondary" icon={Upload} onClick={() => setModal('upload')}>Upload file</Button>}
                    <Button icon={Plus} onClick={() => setModal('pick')}>{tab === 'documents' ? 'Add from library' : `Add ${CONTENT[tab].label.toLowerCase()}`}</Button>
                  </div>
                </div>
              ) : tab === 'books' ? (
                <div className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-3 sm:p-5 lg:grid-cols-4">
                  {contentRows('books').map((b) => (
                    <div key={b.id} className="group relative">
                      <div className={cx('relative grid aspect-[3/4] place-items-center overflow-hidden rounded-xl p-3 text-center shadow-md', !b.cover_image && `bg-linear-135 ${gradientFor(b.id)}`)}>
                        {b.cover_image ? <img src={b.cover_image} alt="" className="absolute inset-0 size-full object-cover" /> : <span className="text-sm font-bold text-white drop-shadow">{b.title}</span>}
                        <span className="absolute top-2 right-2 rounded-lg bg-white/95 opacity-0 shadow transition group-hover:opacity-100 focus-within:opacity-100"><IconButton icon={Trash2} label="Remove from package" tone="danger" onClick={() => setModal({ remove: { kind: 'books', item: b } })} /></span>
                      </div>
                      <div className="mt-2 truncate text-sm font-semibold">{b.title || 'Untitled'}</div>
                      <div className="flex items-center gap-1.5 truncate text-xs text-ink-2">{b.author || '—'}{b.shared && <Badge tone="purple">Store</Badge>}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <ul className="divide-y divide-line">
                  {tab === 'tests'
                    ? contentRows('tests').map((t) => (
                        <ContentRow
                          key={t.id}
                          icon={ClipboardList}
                          tone="bg-brand-soft text-brand"
                          title={t.test_name || 'Untitled test'}
                          to={`/admin/tests/${t.id}`}
                          meta={[plural(t.total_qs ?? 0, 'question'), t.time_limit ? `${t.time_limit} min` : null].filter(Boolean).join(' · ')}
                          badge={<StatusBadge status={t.status === 'published' ? 'Published' : 'Draft'} />}
                          onRemove={() => setModal({ remove: { kind: 'tests', item: t } })}
                        />
                      ))
                    : contentRows('documents').map((d) => (
                        <ContentRow
                          key={d.id}
                          icon={d.type === 'image' ? ImageIcon : FileText}
                          tone={d.type === 'image' ? 'bg-purple-50 text-purple-600' : d.type === 'txt' ? 'bg-slate-100 text-slate-600' : 'bg-red-50 text-red-600'}
                          title={d.title || 'Untitled'}
                          href={d.file_url}
                          meta={d.file_url ? `${d.type === 'image' ? 'Image' : d.type === 'txt' ? 'Text file' : 'PDF'} · opens in a new tab` : 'No file'}
                          onRemove={() => setModal({ remove: { kind: 'documents', item: d } })}
                        />
                      ))}
                </ul>
              )}
            </Card>
          )}
        </div>

        {/* ---------- sidebar ---------- */}
        <aside className="grid content-start gap-4">
          <Card title="Pricing & access" actions={<IconButton icon={Pencil} label="Edit price & validity" tone="brand" onClick={() => setModal('settings')} />}>
            <dl className="grid gap-2.5 text-sm">
              {[
                ['Price', price ? money(price) : 'Free'],
                ['Original price', p.mrp ? money(p.mrp) : '—'],
                ['Access', p.validity_days ? `${p.validity_days} days from joining` : 'Lifetime'],
                ['Enrolled students', studentsTotal ?? '…'],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 border-b border-line pb-2.5 last:border-0 last:pb-0"><dt className="text-ink-2">{k}</dt><dd className="font-semibold">{v}</dd></div>
              ))}
            </dl>
          </Card>

          <Card title="Highlights" actions={<IconButton icon={Pencil} label="Edit highlights" tone="brand" onClick={() => setModal('settings')} />}>
            {(p.highlights || []).length ? (
              <ul className="grid gap-2 text-sm">
                {p.highlights.map((h) => <li key={h} className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-green-600" />{h}</li>)}
              </ul>
            ) : (
              <p className="text-sm text-ink-2">Short selling points shown on the package card, eg. “24 full mock tests”. <button type="button" className="font-semibold text-brand hover:underline" onClick={() => setModal('settings')}>Add highlights</button></p>
            )}
          </Card>

          <Card title="Ready to sell" actions={<span className="text-xs font-bold text-ink-2 tabular-nums">{ready}/{checklist.length}</span>}>
            <div className="mb-3 h-2 overflow-hidden rounded-full bg-page"><div className={cx('h-full rounded-full transition-all', ready === checklist.length ? 'bg-green-500' : 'bg-brand')} style={{ width: `${(ready / checklist.length) * 100}%` }} /></div>
            <ul className="grid gap-2 text-sm">
              {checklist.map(([label, ok]) => (
                <li key={label} className={cx('flex items-center gap-2', ok ? 'text-ink' : 'text-ink-2')}>
                  {ok ? <CheckCircle2 className="size-4 shrink-0 text-green-600" /> : <Circle className="size-4 shrink-0 text-line" />}
                  <span className={cx(ok && 'line-through decoration-ink-2/40')}>{label}</span>
                </li>
              ))}
            </ul>
          </Card>
        </aside>
      </div>

      {modal === 'settings' && <PackageFormModal pkg={p} onClose={() => setModal(null)} onSaved={() => done('Package saved.')} />}
      {modal === 'delete' && (
        <ConfirmModal
          title="Delete package?"
          message="The package is deleted and enrolled students lose access to it. Its tests, documents and books are not deleted."
          onConfirm={async () => {
            await request(`${PKG}${id}`, { method: 'DELETE' })
            navigate('/admin/packages', { replace: true })
          }}
          onClose={() => setModal(null)}
        />
      )}
      {modal === 'pick' && (
        <PickModal
          title={`Add ${CONTENT[tab].label.toLowerCase()}`}
          {...CONTENT[tab]}
          taken={new Set(contentRows(tab).map((r) => r.id))}
          onSubmit={async (ids) => {
            const body = CONTENT[tab].body(ids)
            if (tab === 'tests') body.folder_id = folder // tests are only ever added inside a folder
            await request(`${PKG}${id}/${tab}`, { method: 'POST', body })
            done(`${plural(ids.length, CONTENT[tab].noun)} added.`)
          }}
          onClose={() => setModal(null)}
        />
      )}
      {modal === 'upload' && (
        <UploadDocumentModal
          onClose={() => setModal(null)}
          onUploaded={async (docId) => {
            if (!docId) throw new Error('Uploaded, but the server did not return the file id. Add it from the library.')
            await request(`${PKG}${id}/documents`, { method: 'POST', body: { document_ids: [docId] } })
          }}
          onSaved={() => done('File uploaded and added to this package.')}
        />
      )}
      {modal?.move && <MoveTestModal pkgId={id} {...modal.move} folders={p.folders || []} onClose={() => setModal(null)} onSaved={done} />}
      {modal?.arrange && <ArrangeModal pkgId={id} {...modal.arrange} onClose={() => setModal(null)} onSaved={() => done('Order saved.')} />}
      {modal?.folderForm && (
        <FolderFormModal
          folder={modal.folderForm}
          onClose={() => setModal(null)}
          onSubmit={async (name) => {
            const f = modal.folderForm
            if (!name) throw new Error('Enter a folder name.')
            if (f.rename) await request(`${PKG}${id}/folders/${f._id}`, { method: 'PUT', body: { name } })
            else await request(`${PKG}${id}/folders`, { method: 'POST', body: { name, parent_id: f.parent_id || null } })
            done(f.rename ? 'Folder renamed.' : 'Folder created.')
          }}
        />
      )}
      {modal?.delFolder && (
        <ConfirmModal
          title="Delete folder?"
          message={`"${modal.delFolder.f.name}" and every folder inside it will be deleted${modal.delFolder.n ? `, and its ${plural(modal.delFolder.n, 'test')} will be removed from this package` : ''}. The tests themselves are not deleted.`}
          confirmLabel="Delete"
          onConfirm={async () => {
            await request(`${PKG}${id}/folders/${modal.delFolder.f._id}`, { method: 'DELETE' })
            if (folder === modal.delFolder.f._id) setFolder(null)
            done('Folder deleted.')
          }}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.remove && (
        <ConfirmModal
          title={`Remove ${CONTENT[modal.remove.kind].noun}?`}
          message={`"${modal.remove.item.test_name || modal.remove.item.title || 'This item'}" will be removed from this package. It is not deleted.`}
          confirmLabel="Remove"
          onConfirm={async () => {
            await request(`${PKG}${id}/${modal.remove.kind}/${modal.remove.item.id}`, { method: 'DELETE' })
            done(`${cap(CONTENT[modal.remove.kind].noun)} removed.`)
          }}
          onClose={() => setModal(null)}
        />
      )}
    </>
  )
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)

/* ================= Books ================= */
const BOOKS = '/api/admin/ebooks/'

const blankBook = {
  title: '', subtitle: '', author: '', category: '', status: 'draft', slug: '', description: '', cover_image: '', file_url: '',
  // book-store details
  isbn: '', publisher: '', edition: '', language: '', published_year: '', pages: '', tags: [], table_of_contents: '',
  sample_url: '', price: '', mrp: '', featured: false, badge: '', meta_title: '', meta_description: '',
}
const BOOK_NUMBERS = ['published_year', 'pages', 'price', 'mrp']
const BOOK_LANGUAGES = ['English', 'Hindi', 'Bengali', 'Marathi', 'Tamil', 'Telugu', 'Gujarati', 'Kannada', 'Malayalam', 'Punjabi', 'Odia', 'Urdu']
const BOOK_BADGES = [{ value: '', label: 'No badge' }, { value: 'New', label: 'New' }, { value: 'Bestseller', label: 'Bestseller' }, { value: 'Popular', label: 'Popular' }, { value: 'Limited offer', label: 'Limited offer' }]
const rupeeCls = 'pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-ink-2'

/** Book from the API -> form values (numbers as strings for the inputs). */
const bookForm = (b) => ({
  ...Object.fromEntries(Object.keys(blankBook).map((k) => [k, b?.[k] ?? blankBook[k]])),
  ...Object.fromEntries(BOOK_NUMBERS.map((k) => [k, b?.[k] == null ? '' : String(b[k])])),
  tags: Array.isArray(b?.tags) ? b.tags : [],
  featured: !!b?.featured,
  status: b?.status === 'published' ? 'published' : 'draft',
  category: b?.category === 'Other' ? '' : b?.category ?? '',
})

function EditorCard({ title, sub, children }) {
  return (
    <Card>
      <div className="mb-4">
        <h2 className="text-xs font-bold tracking-wide text-ink-2 uppercase">{title}</h2>
        {sub && <p className="mt-0.5 text-xs text-ink-2">{sub}</p>}
      </div>
      {children}
    </Card>
  )
}

/** Type a tag and press Enter or comma; click × to remove. */
function TagsInput({ value, onChange, placeholder }) {
  const [text, setText] = useState('')
  const add = () => {
    const parts = text.split(',').map((t) => t.trim()).filter(Boolean)
    const next = [...value]
    for (const t of parts) if (!next.some((o) => o.toLowerCase() === t.toLowerCase())) next.push(t)
    onChange(next)
    setText('')
  }
  return (
    <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-xl border border-line bg-white px-2 py-1.5 focus-within:border-brand">
      {value.map((t) => (
        <span key={t} className="inline-flex items-center gap-1 rounded-md bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand">
          {t}
          <button type="button" aria-label={`Remove ${t}`} onClick={() => onChange(value.filter((o) => o !== t))} className="text-brand/70 hover:text-brand">×</button>
        </span>
      ))}
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault()
            add()
          } else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1))
        }}
        onBlur={() => text.trim() && add()}
        placeholder={value.length ? '' : placeholder}
        className="min-w-24 flex-1 bg-transparent px-1 text-sm outline-none"
      />
    </div>
  )
}

const Counter = ({ value, max }) => <span className={cx('tabular-nums', value.length > max && 'text-amber-600')}>{value.length}/{max}</span>

const BOOK_TABS = [['basics', 'Basics'], ['files', 'Cover & sample'], ['price', 'Price & publish'], ['more', 'More details'], ['seo', 'Google listing']]

/** Tab row under a side panel's title. */
function PanelTabs({ tabs, value, onChange }) {
  function onKey(e) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const [next] = tabs[(tabs.findIndex(([id]) => id === value) + step + tabs.length) % tabs.length]
    onChange(next)
    document.getElementById(`panel-tab-${next}`)?.focus()
  }
  return (
    <div role="tablist" aria-label="Book form" onKeyDown={onKey} className="flex shrink-0 gap-5 overflow-x-auto border-b border-line bg-white px-4 sm:px-5">
      {tabs.map(([id, label]) => (
        <button key={id} id={`panel-tab-${id}`} type="button" role="tab" aria-selected={value === id} aria-controls={`panel-${id}`} tabIndex={value === id ? 0 : -1} onClick={() => onChange(id)} className={cx('shrink-0 border-b-2 py-3 text-sm font-semibold transition', value === id ? 'border-brand text-brand' : 'border-transparent text-ink-2 hover:text-ink')}>
          {label}
        </button>
      ))}
    </div>
  )
}

const PanelTab = ({ id, value, children }) => <div role="tabpanel" id={`panel-${id}`} aria-labelledby={`panel-tab-${id}`} hidden={value !== id} className="space-y-4">{children}</div>

/** Add / edit one book on its own page: /ebooks/new and /ebooks/:id */
export function BookEditorPage() {
  const { id } = useParams()
  return <BookEditor id={id} />
}

/** The book form. With `panel` it opens in a side panel: {onClose, onSaved(message)}. */
function BookEditor({ id, panel }) {
  const navigate = useNavigate()
  const res = useApi(id ? `${BOOKS}${id}` : null)
  const loaded = id ? res.data?.results ?? res.stale?.results : null
  const { names: categories, reload: reloadCategories } = useCategoryTree(BOOKS_TREE)
  const [edit, setEdit] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const [confirm, setConfirm] = useState(false) // delete (page) or discard (panel)
  const [tab, setTab] = useState('basics') // panel only
  if (id && !loaded && panel) {
    return (
      <>
        <SidePanel title="Edit book" onClose={panel.onClose}>
          {res.error ? <LoadError res={res} what="this book" /> : <p role="status" className="py-16 text-center text-sm text-ink-2">Loading book…</p>}
        </SidePanel>
        {null}
      </>
    )
  }
  if (id && !loaded) return <DetailState res={res} back={{ to: '/admin/ebooks', label: 'Books' }} what="this book" />
  const f = edit ?? bookForm(loaded)
  // From the latest values, not `f`: an upload can finish after other fields were edited.
  const setVal = (k, v) => setEdit((cur) => ({ ...(cur ?? bookForm(loaded)), [k]: v }))
  const set = (k) => (e) => setVal(k, e.target.value)

  const price = f.price === '' ? null : Number(f.price)
  const mrp = f.mrp === '' ? null : Number(f.mrp)
  const off = price != null && mrp && mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0
  const slugPreview = f.slug.trim() || f.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'book'

  async function save(e) {
    e?.preventDefault()
    const fail = (tab, text) => {
      setTab(tab)
      setNotice({ tone: 'error', text })
    }
    const bad = (k, min, max) => f[k] !== '' && !(Number(f[k]) >= min && Number(f[k]) <= max)
    if (!f.file_url) return fail('basics', 'Upload the book file.')
    if (!f.title.trim()) return fail('basics', 'Enter a title.')
    if (bad('price', 0, Infinity) || bad('mrp', 0, Infinity)) return fail('price', "A price can't be below 0.")
    if (mrp != null && price != null && mrp < price) return fail('price', "MRP can't be lower than the selling price.")
    if (f.isbn && !/^[0-9Xx-]{10,17}$/.test(f.isbn.trim())) return fail('more', 'ISBN should be 10 or 13 digits (dashes allowed).')
    if (bad('published_year', 1900, 2100)) return fail('more', 'Year published should be between 1900 and 2100.')
    if (bad('pages', 0, Infinity) || !Number.isInteger(Number(f.pages))) return fail('more', 'Pages should be a whole number.')
    setBusy(true)
    setNotice(null)
    const body = {
      ...f,
      ...Object.fromEntries(BOOK_NUMBERS.map((k) => [k, f[k] === '' ? null : Number(f[k])])),
      title: f.title.trim(),
      isbn: f.isbn.trim(),
      category: f.category.trim() || 'Other',
    }
    try {
      if (id) {
        await request(`${BOOKS}${id}`, { method: 'PUT', body })
        if (panel) return panel.onSaved('Book saved.')
        setEdit(null)
        res.reload()
        setNotice({ tone: 'success', text: 'Book saved.' })
      } else {
        await request(BOOKS, { method: 'POST', body })
        const text = f.status === 'published' ? 'Book added.' : 'Book added as a draft. Publish it when students should see it.'
        if (panel) return panel.onSaved(text)
        navigate('/admin/ebooks', { replace: true, state: { notice: text } })
      }
    } catch (err) {
      setNotice({ tone: 'error', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  const titleField = <Field label="Title" required className="sm:col-span-2"><Input value={f.title} onChange={set('title')} placeholder="Book title" /></Field>
  const subtitleField = <Field label="Subtitle" className="sm:col-span-2"><Input value={f.subtitle} onChange={set('subtitle')} placeholder="e.g. Complete theory with 2000+ solved problems" /></Field>
  const authorField = <Field label="Author"><Input value={f.author} onChange={set('author')} placeholder="e.g. Jane Doe" /></Field>
  const categoryField = <Field label="Category"><TreeCategorySelect kind={BOOKS_TREE} names={categories} value={f.category} onChange={(v) => setVal('category', v)} onCreated={reloadCategories} /></Field>
  const tagsField = <Field label="Tags" hint="Help students find it in search. Press Enter after each." className="sm:col-span-2"><TagsInput value={f.tags} onChange={(v) => setVal('tags', v)} placeholder="e.g. JEE, Physics, Mechanics" /></Field>
  const fileField = <Field label="Book file" required hint="PDF, up to 5 MB"><FileField endpoint={`${BOOKS}upload`} accept=".pdf,application/pdf" image={false} value={f.file_url} onChange={(url) => setVal('file_url', url)} label="Upload file" /></Field>
  const sampleField = <Field label="Free sample" hint="A few pages anyone can read before buying (PDF, up to 5 MB)"><FileField endpoint={`${BOOKS}upload`} accept=".pdf,application/pdf" image={false} value={f.sample_url} onChange={(url) => setVal('sample_url', url)} label="Upload sample" /></Field>
  const coverField = <Field label="Cover image" hint="JPG or PNG, 3:4, up to 5 MB"><FileField endpoint={`${BOOKS}upload`} accept="image/png,image/jpeg" value={f.cover_image} onChange={(url) => setVal('cover_image', url)} /></Field>
  const publicationFields = (
    <div className="grid gap-4 sm:grid-cols-3">
      <Field label="ISBN"><Input value={f.isbn} onChange={set('isbn')} placeholder="978-93-xxxx-xxx-x" /></Field>
      <Field label="Publisher"><Input value={f.publisher} onChange={set('publisher')} placeholder="Publisher name" /></Field>
      <Field label="Edition"><Input value={f.edition} onChange={set('edition')} placeholder="e.g. 3rd edition" /></Field>
      <Field label="Language">
        <Input list="book-languages" value={f.language} onChange={set('language')} placeholder="e.g. English" />
        <datalist id="book-languages">{BOOK_LANGUAGES.map((l) => <option key={l} value={l} />)}</datalist>
      </Field>
      <Field label="Year published"><Input type="number" min="1900" max="2100" value={f.published_year} onChange={set('published_year')} placeholder="e.g. 2026" /></Field>
      <Field label="Pages"><Input type="number" min="0" value={f.pages} onChange={set('pages')} placeholder="e.g. 420" /></Field>
    </div>
  )
  const description = (rows) => <Field label="Description" hint="Shown on the book page" className="sm:col-span-2"><Textarea rows={rows} value={f.description} onChange={set('description')} placeholder="What the book covers and who it is for" /></Field>
  const contents = (rows) => <Field label="Table of contents" hint="One chapter per line" className="sm:col-span-2"><Textarea rows={rows} value={f.table_of_contents} onChange={set('table_of_contents')} placeholder={'1. Units and measurement\n2. Kinematics\n3. Laws of motion'} /></Field>
  const detailsCard = (
    <EditorCard title="Book details">
      <div className="grid gap-4 sm:grid-cols-2">
        {titleField}
        {subtitleField}
        {authorField}
        {categoryField}
        {description(6)}
        {tagsField}
        {contents(6)}
      </div>
    </EditorCard>
  )
  const publicationCard = (
    <EditorCard title="Publication details">
      {publicationFields}
    </EditorCard>
  )
  const seoCard = (
    <EditorCard title="Search engine listing" sub="How the book page looks on Google. Left blank, the title and description are used.">
      <div className="mb-4 rounded-xl border border-line bg-page px-4 py-3">
        <div className="truncate text-xs text-emerald-700">…/books/{slugPreview}</div>
        <div className="truncate text-base font-semibold text-blue-700">{f.meta_title || f.title || 'Book title'}</div>
        <div className="line-clamp-2 text-xs text-ink-2">{f.meta_description || f.description || 'Book description shows here.'}</div>
      </div>
      <div className="grid gap-4">
        <Field label="Page URL (slug)" hint="Auto-generated from the title if left blank"><Input value={f.slug} onChange={set('slug')} placeholder={slugPreview} /></Field>
        <Field label={<span className="flex justify-between">Meta title <Counter value={f.meta_title} max={60} /></span>}><Input value={f.meta_title} onChange={set('meta_title')} placeholder={f.title || 'Book title'} /></Field>
        <Field label={<span className="flex justify-between">Meta description <Counter value={f.meta_description} max={160} /></span>}><Textarea rows={3} value={f.meta_description} onChange={set('meta_description')} placeholder="One or two sentences for search results" /></Field>
      </div>
    </EditorCard>
  )
  const previewCard = (
    <EditorCard title="Store preview">
      <div className="flex gap-3">
        <div className={cx('relative grid aspect-[3/4] w-24 shrink-0 place-items-center overflow-hidden rounded-lg p-2 text-center shadow', !f.cover_image && `bg-linear-135 ${gradientFor(id || 'new')}`)}>
          {f.cover_image ? <img src={f.cover_image} alt="" className="absolute inset-0 size-full object-cover" /> : <span className="text-xs font-bold text-white">{f.title || 'Cover'}</span>}
          {f.badge && <span className="absolute top-1 left-1 rounded bg-amber-400 px-1.5 py-0.5 text-xs font-bold text-ink">{f.badge}</span>}
        </div>
        <div className="min-w-0 text-sm">
          <div className="line-clamp-2 font-bold">{f.title || 'Book title'}</div>
          {f.author && <div className="truncate text-xs text-ink-2">by {f.author}</div>}
          <div className="mt-2 flex flex-wrap items-baseline gap-1.5">
            {price ? <b className="text-base">₹{price}</b> : <b className="text-base text-emerald-600">Free</b>}
            {off > 0 && <><s className="text-xs text-ink-2">₹{mrp}</s><span className="text-xs font-semibold text-emerald-600">{off}% off</span></>}
          </div>
          <div className="mt-1 text-xs text-ink-2">{[f.language, f.pages && `${f.pages} pages`, f.edition].filter(Boolean).join(' · ')}</div>
        </div>
      </div>
    </EditorCard>
  )
  const publishCard = (
    <EditorCard title="Publish">
      <div className="grid gap-4">
        <Field label="Status"><Select value={f.status} onChange={set('status')} options={[{ value: 'draft', label: 'Draft (hidden from the store)' }, { value: 'published', label: 'Published' }]} /></Field>
        <Field label="Badge" hint="Ribbon on the book cover"><Select value={f.badge} onChange={set('badge')} options={BOOK_BADGES} /></Field>
        <label className="flex items-start gap-2.5 text-sm">
          <input type="checkbox" checked={f.featured} onChange={(e) => setVal('featured', e.target.checked)} className="mt-0.5 size-4 accent-brand" />
          <span><b>Featured book</b><br /><span className="text-xs text-ink-2">Show it first on the store home page.</span></span>
        </label>
      </div>
    </EditorCard>
  )
  const pricingCard = (
    <EditorCard title="Pricing" sub="Leave the price empty for a free book.">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Selling price"><div className="relative"><span className={rupeeCls}>₹</span><Input type="number" min="0" step="any" value={f.price} onChange={set('price')} placeholder="Free" className="pl-7" /></div></Field>
        <Field label="MRP"><div className="relative"><span className={rupeeCls}>₹</span><Input type="number" min="0" step="any" value={f.mrp} onChange={set('mrp')} placeholder="Optional" className="pl-7" /></div></Field>
      </div>
      {off > 0 && <p className="mt-2 text-xs font-semibold text-emerald-600">Students see {off}% off.</p>}
      {mrp != null && price != null && mrp < price && <p className="mt-2 text-xs font-semibold text-red-600">MRP is lower than the selling price.</p>}
    </EditorCard>
  )
  const filesCard = (
    <EditorCard title="Files">
      <div className="grid gap-4">
        {fileField}
        {sampleField}
        {coverField}
      </div>
    </EditorCard>
  )

  if (panel) {
    const dirty = JSON.stringify(f) !== JSON.stringify(bookForm(loaded))
    const close = () => !busy && (dirty ? setConfirm(true) : panel.onClose())
    return (
      <>
        <SidePanel
          title={id ? 'Edit book' : 'Add book'}
          subtitle={id ? loaded.title : 'Upload a book and fill in what the store shows.'}
          onClose={close}
          top={
            <>
              <PanelTabs tabs={BOOK_TABS} value={tab} onChange={setTab} />
              {notice && <div className="px-4 pt-4 sm:px-5 [&>*]:mb-0"><PageNotice notice={notice} onClose={() => setNotice(null)} /></div>}
            </>
          }
          footer={
            <>
              <Button variant="secondary" onClick={close} disabled={busy}>Cancel</Button>
              <Button type="submit" form="book-form" disabled={busy}>{busy ? 'Saving…' : id ? 'Save changes' : 'Add book'}</Button>
            </>
          }
        >
          {/* Every tab stays mounted, so an upload or half-typed tag survives switching. */}
          <form id="book-form" onSubmit={save} noValidate>
            <PanelTab id="basics" value={tab}>
              <Card><div className="grid gap-4 sm:grid-cols-2"><div className="sm:col-span-2">{fileField}</div>{titleField}{authorField}{categoryField}{description(4)}</div></Card>
            </PanelTab>
            <PanelTab id="files" value={tab}>
              <Card><div className="grid gap-5">{coverField}{sampleField}</div></Card>
            </PanelTab>
            <PanelTab id="price" value={tab}>{pricingCard}{publishCard}</PanelTab>
            <PanelTab id="more" value={tab}>
              <Card><div className="grid gap-4 sm:grid-cols-2 sm:[&>*]:col-span-2">{subtitleField}{publicationFields}{tagsField}{contents(3)}</div></Card>
            </PanelTab>
            <PanelTab id="seo" value={tab}>{seoCard}</PanelTab>
          </form>
        </SidePanel>
        {confirm && (
          <ConfirmModal title={id ? 'Discard your changes?' : 'Discard this book?'} message={id ? 'The book stays as it was.' : 'What you filled in will be lost.'} confirmLabel="Discard" onConfirm={panel.onClose} onClose={() => setConfirm(false)} />
        )}
      </>
    )
  }

  return (
    <form onSubmit={save}>
      <PageHeader
        preview={false}
        back={{ to: '/admin/ebooks', label: 'Books' }}
        title={id ? loaded.title || 'Edit book' : 'Add book'}
        subtitle={id ? 'Everything the store shows for this book.' : 'Upload a book and fill in what the store shows.'}
        actions={
          <>
            {id && <Button variant="ghost" icon={Trash2} onClick={() => setConfirm(true)}>Delete</Button>}
            <Button variant="secondary" to="/admin/ebooks">Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? 'Saving…' : id ? 'Save changes' : 'Add book'}</Button>
          </>
        }
      />
      <PageNotice notice={notice} onClose={() => setNotice(null)} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_330px]">
        <div className="grid content-start gap-5">
          {detailsCard}
          {publicationCard}
          {seoCard}
        </div>

        <div className="grid content-start gap-5">
          {previewCard}
          {publishCard}
          {pricingCard}
          {filesCard}
        </div>
      </div>
      {confirm && (
        <ConfirmModal
          title="Delete book?"
          message={`"${loaded.title}" will be deleted and removed from any package it is in.`}
          onConfirm={async () => {
            await request(`${BOOKS}${id}`, { method: 'DELETE' })
            navigate('/admin/ebooks', { replace: true, state: { notice: 'Book deleted.' } })
          }}
          onClose={() => setConfirm(false)}
        />
      )}
    </form>
  )
}

const BOOK_PAGE_SIZES = [10, 20, 50, 100]
const BOOK_VIEW_KEY = 'admin.booksLayout'

const bookMeta = (b) => [b.pages && `${b.pages} pages`, b.language].filter(Boolean).join(' · ')


export function EbooksPage() {
  const location = useLocation()
  const [src, setSrc] = useState('My books')
  const source = src === 'My books' ? 'mine' : 'shared'
  const mine = source === 'mine'
  const [text, setText] = useState('')
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('')
  const [pageSize, setPageSize] = useState(10)
  const [view, setView] = useState(() => (localStorage.getItem(BOOK_VIEW_KEY) === 'List' ? 'List' : 'Grid'))
  const search = useDebounced(text.trim())
  const [page, setPage] = usePage(JSON.stringify([source, search, category, status, pageSize]))
  const [modal, setModal] = useState(null) // {add: true} | {edit: book id} | {newCat: parent path} | {editCat: path} | {delCat: node} | {book} | {del: book}
  const [notice, setNotice] = useState(() => (location.state?.notice ? { tone: 'success', text: location.state.notice } : null))
  const { tree, flat, reload: reloadCategories } = useCategoryTree(BOOKS_TREE, { source })
  const [added, setAdded] = useState('') // category just created
  const filtered = !!(search || category || status)
  // Newest first, one page at a time: a library can hold thousands of books.
  const res = useApi(BOOKS, { page, limit: pageSize, search, category, status, source })
  const shown = res.data ?? res.stale
  const rows = withIds(shown?.results)
  const total = shown?.total ?? 0
  // Counts for the stat cards (one-row queries; only the total is used).
  const allRes = useApi(BOOKS, { limit: 1, source: 'mine' })
  const pubRes = useApi(BOOKS, { limit: 1, source: 'mine', status: 'published' })
  const draftRes = useApi(BOOKS, { limit: 1, source: 'mine', status: 'draft' })
  const storeRes = useApi(BOOKS, { limit: 1, source: 'shared' })
  const count = (r) => (r.stale ? (r.stale.total ?? 0).toLocaleString('en-IN') : '—')
  const reloadAll = () => {
    ;[res, allRes, pubRes, draftRes].forEach((r) => r.reload())
    reloadCategories()
  }
  const clearFilters = () => { setText(''); setCategory(''); setStatus('') }
  const current = category ? flat.find((n) => n.path === category) : undefined
  const savedCategory = (path, text) => {
    setModal(null)
    if (modal.newCat !== undefined) setAdded(path)
    setNotice({ tone: 'success', text })
    // Follow the open category (or one above it) to its new place.
    if (modal.editCat && category && isWithin(category, modal.editCat)) setCategory(path + category.slice(modal.editCat.length))
    if (modal.delCat && category && isWithin(category, modal.delCat.path)) setCategory(path)
    reloadAll()
  }

  // The book open in the reader, which takes the place of the list. Kept in the browser history,
  // so Back (or "Books" in the menu) returns to the list, just as it was.
  const navigate = useNavigate()
  const reading = location.state?.reading
  const listScroll = useRef(0)
  const read = (b) => {
    listScroll.current = window.scrollY
    navigate(location, { state: { reading: { id: b.id, title: b.title, author: b.author } } })
  }
  useLayoutEffect(() => {
    if (!reading) window.scrollTo(0, listScroll.current)
  }, [reading])
  const actions = (b) => (
    <span className="flex justify-end gap-0.5">
      <IconButton icon={Eye} label="Read" onClick={() => read(b)} />
      {mine && <IconButton icon={Pencil} label="Edit" tone="brand" onClick={() => setModal({ edit: b.id })} />}
      {mine && <IconButton icon={Trash2} label="Delete" tone="danger" onClick={() => setModal({ del: b })} />}
    </span>
  )

  const columns = [
    {
      key: 'title',
      label: 'Book',
      render: (b) => (
        <div className="flex min-w-0 items-center gap-3">
          <BookCover b={b} mini className="w-10 shrink-0 shadow-sm" />
          <div className="min-w-0">
            <button type="button" onClick={() => setModal({ book: b })} className="block max-w-72 truncate text-left font-semibold hover:text-brand">{b.title}</button>
            <div className="truncate text-xs text-ink-2">{[b.author && `by ${b.author}`, b.publisher].filter(Boolean).join(' · ') || '—'}</div>
            {bookMeta(b) && <div className="truncate text-xs text-ink-2">{bookMeta(b)}</div>}
          </div>
        </div>
      ),
    },
    { key: 'category', label: 'Category', render: (b) => (b.category ? <Badge tone="blue">{b.category}</Badge> : '—') },
    { key: 'price', label: 'Price', render: (b) => <BookPrice b={b} /> },
    ...(mine
      ? [
          {
            key: 'status',
            label: 'Status',
            render: (b) => (
              <span className="flex flex-wrap items-center gap-1">
                <StatusBadge status={b.status === 'published' ? 'Published' : 'Draft'} />
                {b.featured && <Badge tone="amber">Featured</Badge>}
                {b.badge && <Badge tone="purple">{b.badge}</Badge>}
              </span>
            ),
          },
          { key: 'updated', label: 'Updated', render: (b) => <span className="text-xs text-ink-2">{fmtDate(b.updated_at || b.created_at)}</span> },
        ]
      : []),
    { key: 'actions', label: '', render: actions },
  ]

  return (
    <>
      <div hidden={!!reading}>
        <PageHeader
          preview={false}
          title="Books"
          subtitle="E-books for your store and for students in their packages."
          actions={<Button icon={Plus} onClick={() => setModal({ add: true })}>Add book</Button>}
        />
        <div className="mb-5 flex gap-6 border-b border-line" role="tablist" aria-label="Library">
          {[['My books', count(allRes)], ['Store books', count(storeRes)]].map(([name, n]) => (
            <button key={name} type="button" role="tab" aria-selected={src === name} onClick={() => { setSrc(name); clearFilters() }} className={cx('-mb-px border-b-2 pb-2.5 text-sm font-semibold transition', src === name ? 'border-brand text-brand' : 'border-transparent text-ink-2 hover:text-ink')}>
              {name} <span className="ml-1 font-medium tabular-nums">{n}</span>
            </button>
          ))}
        </div>
        <PageNotice notice={notice} onClose={() => setNotice(null)} />
        <LoadError res={res} what="books" />
        <div className="grid items-start gap-5 grid-cols-[minmax(0,1fr)] lg:grid-cols-[220px_minmax(0,1fr)]">
          <CategoryIndex kind={BOOKS_TREE} tree={tree} added={added} total={(mine ? allRes : storeRes).stale?.total} value={category} onChange={setCategory} onNew={mine ? (parent) => setModal({ newCat: parent }) : undefined} />
          <div className="min-w-0">
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <div className="w-full sm:w-auto sm:min-w-56 sm:flex-1"><SearchInput placeholder="Search by title or author…" value={text} onChange={(e) => setText(e.target.value)} /></div>
              {mine && (
                <Select
                  className="w-auto min-w-0 flex-1 sm:w-44 sm:flex-none"
                  aria-label="Status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  options={[{ value: '', label: 'All statuses' }, { value: 'published', label: `Published (${count(pubRes)})` }, { value: 'draft', label: `Drafts (${count(draftRes)})` }]}
                />
              )}
              <Segmented options={['Grid', 'List']} value={view} onChange={(v) => { setView(v); localStorage.setItem(BOOK_VIEW_KEY, v) }} />
            </div>
            {category && (
              <CategoryPath
                kind={BOOKS_TREE}
                category={category}
                onPick={setCategory}
                {...(mine && current && category !== 'Other' && {
                  onAdd: () => setModal({ newCat: category }),
                  onEdit: () => setModal({ editCat: category }),
                  onDelete: () => setModal({ delCat: current }),
                })}
              />
            )}
            {current?.children.length > 0 && !search && !status && <CategoryChips nodes={current.children} onPick={setCategory} />}
            {shown && filtered && (
              <p className="mb-3 text-sm text-ink-2">
                {plural(total, 'book')}{category ? ` in ${leafOf(category)}${current?.children.length ? ' and its sub-categories' : ''}` : ''}{search ? ` for “${search}”` : ''}. <button type="button" className="font-semibold text-brand hover:underline" onClick={clearFilters}>Clear</button>
              </p>
            )}
            {!shown ? (
              res.loading && <Card><div className="grid min-h-60 place-items-center text-sm text-ink-2">Loading books…</div></Card>
            ) : rows.length === 0 ? (
              filtered ? (
                <EmptyShelf title="No books on this shelf" text={search ? 'Try another title or author.' : 'Books appear here once they match this category and status.'} />
              ) : (
                <EmptyShelf
                  title={mine ? 'Your library is empty' : 'No store books yet'}
                  text={mine ? 'Add your first book as a PDF. Set a price to sell it, or leave it free.' : 'Books shared by the platform will appear here, ready to add to your packages.'}
                  onAdd={mine ? () => setModal({ add: true }) : undefined}
                />
              )
            ) : (
              <>
                {view === 'List' ? (
                  <Card padded={false} className={cx(res.loading && 'opacity-60')}>
                    <Table columns={columns} rows={rows} pagination={{ page, pageSize, total, onPage: setPage }} />
                  </Card>
                ) : (
                  <div className={cx('grid grid-cols-2 gap-x-4 gap-y-6 rounded-2xl border border-line bg-white p-4 shadow-sm shadow-ink/5 sm:grid-cols-3 sm:gap-x-6 sm:p-5 xl:grid-cols-5', res.loading && 'opacity-60')}>
                    {rows.map((b) => (
                      <div key={b.id} className="flex min-w-0 flex-col">
                        <button type="button" onClick={() => setModal({ book: b })} aria-label={`Open ${b.title}`} className="group text-left">
                          <MarkedCover b={b} className="transition-transform duration-200 group-hover:-translate-y-1" />
                          <span className="mt-3 line-clamp-2 text-sm leading-snug font-semibold group-hover:text-brand" title={b.title}>{b.title}</span>
                          <span className="mt-0.5 block truncate text-xs text-ink-2">{b.author || 'Author not set'}</span>
                        </button>
                        <div className="mt-auto grid justify-items-start gap-1 pt-1.5">
                          <BookPrice b={b} />
                          {actions(b)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  {total > BOOK_PAGE_SIZES[0] && <div className="w-32"><Select aria-label="Books per page" value={String(pageSize)} onChange={(e) => setPageSize(Number(e.target.value))} options={BOOK_PAGE_SIZES.map((n) => ({ value: String(n), label: `Show ${n}` }))} /></div>}
                  {view === 'Grid' && total > pageSize && <div className="min-w-0 flex-1 overflow-hidden rounded-2xl border border-line bg-white"><Pagination page={page} pageSize={pageSize} total={total} onPage={setPage} /></div>}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
      {modal?.book && !reading && (
        <BookDetails
          b={modal.book}
          onClose={() => setModal(null)}
          onRead={() => read(modal.book)}
          onEdit={mine ? () => setModal({ edit: modal.book.id }) : undefined}
          onDelete={mine ? () => setModal({ del: modal.book }) : undefined}
        />
      )}
      {reading && <BookReader key={reading.id} title={reading.title} author={reading.author} path={`${BOOKS}${reading.id}/stream`} onClose={() => navigate(-1)} />}
      {(modal?.add || modal?.edit) && (
        <BookEditor
          id={modal.edit}
          panel={{
            onClose: () => {
              setModal(null)
              reloadCategories() // one may have been added from the form
            },
            onSaved: (text) => {
              setModal(null)
              setNotice({ tone: 'success', text })
              if (modal.edit) return reloadAll() // stay on the same page and filters
              // Show My books without filters: the newest book comes first.
              setSrc('My books')
              clearFilters()
              reloadAll()
            },
          }}
        />
      )}
      {(modal?.newCat !== undefined || modal?.editCat) && <CategoryModal kind={BOOKS_TREE} names={flat.map((n) => n.path)} parent={modal.newCat} path={modal.editCat} onClose={() => setModal(null)} onSaved={savedCategory} />}
      {modal?.delCat && <DeleteCategoryModal kind={BOOKS_TREE} node={modal.delCat} onClose={() => setModal(null)} onDeleted={savedCategory} />}
      {modal?.del && (
        <ConfirmModal
          title="Delete book?"
          message={`"${modal.del.title}" will be deleted and removed from any package it is in.`}
          onConfirm={async () => {
            await request(`${BOOKS}${modal.del.id}`, { method: 'DELETE' })
            setModal(null)
            setNotice({ tone: 'success', text: 'Book deleted.' })
            reloadAll()
          }}
          onClose={() => setModal(null)}
        />
      )}
    </>
  )
}

/* ================= Documents ================= */
const DOCS = '/api/admin/misc/documents/'

// What the media upload API takes (apibackend app/utils/upload.py).
const FILE_ACCEPT = 'application/pdf,.pdf,image/jpeg,image/png,.jpg,.jpeg,.png'

/** Uploads a PDF or image (PNG/JPG, up to 5 MB) to the documents library. `onUploaded(id)` runs before `onSaved` (eg. to attach it to a package). */
function UploadDocumentModal({ onClose, onSaved, onUploaded, folderId }) {
  const [title, setTitle] = useState('')
  const [pdf, setPdf] = useState(null)
  const [cover, setCover] = useState(null)
  const [categoryId, setCategoryId] = useState('')
  return (
    <FormModal
      title="Upload document"
      submitLabel="Upload"
      onClose={onClose}
      onSubmit={async () => {
        if (!title.trim()) throw new Error('Enter a document title.')
        if (!pdf) throw new Error('Choose a PDF, image or text file.')
        const body = new FormData()
        body.append('title', title.trim())
        body.append('pdf', pdf)
        if (cover) body.append('cover', cover)
        if (categoryId) body.append('category_id', categoryId)
        if (folderId) body.append('folder_id', folderId)
        const out = await request(`${DOCS}upload`, { method: 'POST', body })
        if (onUploaded) await onUploaded(out?.id)
        onSaved()
      }}
    >
      <Field label="Document title" required><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Enter document title" autoFocus /></Field>
      <label className="block cursor-pointer">
        <input type="file" accept={FILE_ACCEPT} className="sr-only" onChange={(e) => { const f = e.target.files?.[0] || null; setPdf(f); if (f && !title.trim()) setTitle(f.name.replace(/\.[^.]+$/, '')); e.target.value = '' }} />
        <DropZone icon={FileText} title={pdf ? pdf.name : 'PDF or image'} hint={pdf ? `${(pdf.size / 1048576).toFixed(1)} MB · click to change` : '.pdf, .jpg or .png · up to 5 MB'} />
      </label>
      <Field label="Cover photo (optional)" hint="JPG or PNG, up to 5 MB"><Input type="file" accept="image/png,image/jpeg" className="pt-2" onChange={(e) => setCover(e.target.files?.[0] || null)} /></Field>
      <Field label="Category"><CategorySelect type="documents" value={categoryId} onChange={setCategoryId} noneLabel="— No category —" /></Field>
    </FormModal>
  )
}

export function DocumentsPage() {
  const [text, setText] = useState('')
  const q = useDebounced(text.trim().toLowerCase())
  const [folder, setFolder] = useState(null) // folder open now (null = top level)
  const [page, setPage] = usePage(`${q}|${folder}`)
  const [modal, setModal] = useState(null)
  const [notice, setNotice] = useState(null)
  const res = useApi(DOCS)
  const fres = useApi(`${DOCS}folders/`)
  const folders = fres.stale?.results || []
  const byId = new Map(folders.map((f) => [f._id, f]))
  const current = folder && byId.get(folder) ? folder : null
  const trail = []
  for (let f = current && byId.get(current); f; f = f.parent_id && byId.get(f.parent_id)) trail.unshift(f)
  const docs = withIds(res.stale?.results)
  const folderOf = (d) => (d.folder_id && byId.has(d.folder_id) ? d.folder_id : null)
  const subFolders = folders.filter((f) => (f.parent_id || null) === current && (!q || f.name.toLowerCase().includes(q)))
  const here = docs.filter((d) => folderOf(d) === current && (!q || (d.title || '').toLowerCase().includes(q)))
  const rows = here.slice((page - 1) * 20, page * 20)
  const inside = (fid) => {
    const ids = new Set([fid])
    let grew = true
    while (grew) {
      grew = false
      folders.forEach((f) => { if (ids.has(f.parent_id) && !ids.has(f._id)) { ids.add(f._id); grew = true } })
    }
    return docs.filter((d) => ids.has(d.folder_id)).length
  }
  const reload = () => { res.reload(); fres.reload() }

  async function toggle(d) {
    try {
      await request(`${DOCS.replace(/\/$/, '')}/${d.id}/status`, { method: 'PUT', body: { status: d.status === 'inactive' ? 'active' : 'inactive' } })
      res.reload()
    } catch (err) {
      setNotice({ tone: 'error', text: err.message })
    }
  }

  return (
    <>
      <PageHeader
        preview={false}
        title="Documents"
        subtitle="Create a folder, then add PDF, image and text files inside it."
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" icon={FolderPlus} onClick={() => setModal({ folderForm: { parent_id: current } })}>New folder</Button>
            {current && <Button icon={Upload} onClick={() => setModal('upload')}>Upload file</Button>}
          </div>
        }
      />
      <PageNotice notice={notice} onClose={() => setNotice(null)} />
      <LoadError res={res} what="documents" />
      <Toolbar>
        <SearchInput placeholder="Search in this folder…" value={text} onChange={(e) => setText(e.target.value)} />
      </Toolbar>
      <nav className="mb-3 flex flex-wrap items-center gap-1 text-sm" aria-label="Folder path">
        <button type="button" onClick={() => setFolder(null)} className={cx('font-semibold', current ? 'text-ink-2 hover:text-brand' : 'text-ink')}>All folders</button>
        {trail.map((f, i) => (
          <span key={f._id} className="inline-flex items-center gap-1">
            <ChevronRight className="size-3.5 text-ink-2" />
            <button type="button" onClick={() => setFolder(f._id)} className={cx('font-semibold', i === trail.length - 1 ? 'text-ink' : 'text-ink-2 hover:text-brand')}>{f.name}</button>
          </span>
        ))}
      </nav>

      {subFolders.length > 0 && (
        <Card padded={false} className="mb-4">
          <ul className="divide-y divide-line">
            {subFolders.map((f) => (
              <li key={f._id} className="flex items-center gap-3 px-4 py-3 transition hover:bg-page/60 sm:px-5">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600"><FolderOpen className="size-[18px]" /></span>
                <button type="button" onClick={() => setFolder(f._id)} className="min-w-0 flex-1 text-left">
                  <span className="block truncate font-semibold hover:text-brand">{f.name}</span>
                  <span className="block truncate text-xs text-ink-2">{plural(folders.filter((c) => c.parent_id === f._id).length, 'folder')} · {plural(inside(f._id), 'file')}</span>
                </button>
                <IconButton icon={Pencil} label="Rename folder" tone="brand" onClick={() => setModal({ folderForm: { ...f, rename: true } })} />
                <IconButton icon={Trash2} label="Delete folder" tone="danger" onClick={() => setModal({ delFolder: { f, n: inside(f._id) } })} />
              </li>
            ))}
          </ul>
        </Card>
      )}

      {!subFolders.length && !here.length && !(res.loading && !res.stale) ? (
        <Card>
          <div className="grid place-items-center gap-2 px-6 py-12 text-center">
            <span className="grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand"><FolderOpen className="size-7" /></span>
            <b>{q ? 'Nothing matches.' : current ? 'This folder is empty' : 'No folders yet'}</b>
            {!q && <p className="max-w-sm text-sm text-ink-2">{current ? 'Upload files here, or create a folder inside it.' : 'Create a folder first, then upload files inside it. Folders can hold other folders.'}</p>}
          </div>
        </Card>
      ) : (
        here.length > 0 && (
          <Table
            loading={res.loading && !res.stale}
            rows={rows}
            pagination={{ page, pageSize: 20, total: here.length, onPage: setPage }}
            columns={[
              {
                key: 'title',
                label: 'Title',
                render: (r) => (
                  <div className="flex items-center gap-3">
                    {r.cover_image ? <img src={r.cover_image} alt="" className="size-9 rounded-lg object-cover" /> : <div className="grid size-9 place-items-center rounded-lg bg-red-50 text-red-600">{r.type === 'image' ? <ImageIcon className="size-4" /> : <FileText className="size-4" />}</div>}
                    <span className="font-semibold">{r.title}</span>
                    {!current && <Badge>Not in a folder</Badge>}
                  </div>
                ),
              },
              { key: 'type', label: 'Type', render: (r) => (r.type === 'image' ? 'Image' : r.type === 'txt' ? 'Text' : 'PDF') },
              { key: 'date', label: 'Added', render: (r) => fmtDate(r.created_at) },
              { key: 'status', label: 'Status', render: (r) => <button type="button" onClick={() => toggle(r)} title="Click to switch"><StatusBadge status={r.status === 'inactive' ? 'Inactive' : 'Active'} /></button> },
              {
                key: 'a',
                label: 'Action',
                align: 'right',
                render: (r) => (
                  <div className="flex justify-end">
                    <a href={r.file_url} target="_blank" rel="noreferrer" aria-label="Open" title="Open" className="grid size-8 place-items-center rounded-lg text-ink-2 hover:bg-brand-soft hover:text-brand"><Eye className="size-4" /></a>
                    <IconButton icon={Trash2} label="Delete" tone="danger" onClick={() => setModal({ del: r })} />
                  </div>
                ),
              },
            ]}
          />
        )
      )}

      {modal === 'upload' && <UploadDocumentModal folderId={current} onClose={() => setModal(null)} onSaved={() => { setModal(null); setNotice({ tone: 'success', text: 'File uploaded.' }); reload() }} />}
      {modal?.folderForm && (
        <FolderFormModal
          folder={modal.folderForm}
          onClose={() => setModal(null)}
          onSubmit={async (name) => {
            const f = modal.folderForm
            if (!name) throw new Error('Enter a folder name.')
            if (f.rename) await request(`${DOCS}folders/${f._id}`, { method: 'PUT', body: { name } })
            else await request(`${DOCS}folders/`, { method: 'POST', body: { name, parent_id: f.parent_id || null } })
            setModal(null)
            setNotice({ tone: 'success', text: f.rename ? 'Folder renamed.' : 'Folder created.' })
            reload()
          }}
        />
      )}
      {modal?.delFolder && (
        <ConfirmModal
          title="Delete folder?"
          message={`"${modal.delFolder.f.name}" and every folder inside it will be deleted${modal.delFolder.n ? `, along with its ${plural(modal.delFolder.n, 'file')} (they are also removed from any package)` : ''}.`}
          confirmLabel="Delete"
          onConfirm={async () => {
            await request(`${DOCS}folders/${modal.delFolder.f._id}`, { method: 'DELETE' })
            if (folder === modal.delFolder.f._id) setFolder(null)
            setModal(null)
            setNotice({ tone: 'success', text: 'Folder deleted.' })
            reload()
          }}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.del && (
        <ConfirmModal
          title="Delete document?"
          message={`"${modal.del.title}" will be deleted and removed from any package it is in.`}
          onConfirm={async () => {
            await request(`${DOCS}${modal.del.id}`, { method: 'DELETE' })
            setModal(null)
            setNotice({ tone: 'success', text: 'Document deleted.' })
            reload()
          }}
          onClose={() => setModal(null)}
        />
      )}
    </>
  )
}
