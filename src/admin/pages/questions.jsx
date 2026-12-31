// Question bank, question editor, imports, passages and the AI generator.
// Backend: controllers/admin/questionsController.py (/api/admin/questions), passagesController.py,
// geminiController.py (/api/admin/gemini), testsController.py (subjects, attach).
import { BarChart3, Check, ChevronDown, CircleCheck, CircleX, Copy, FileStack, FileText, FileUp, Pencil, Plus, Save, Sparkles, Trash2, Upload, X } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { apiUrl, getToken, request } from '../api/client'
import { useApi } from '../api/useApi'
import { ConfirmModal, DetailState, FormModal, LoadError, PageNotice } from '../components/dialogs'
import QuestionEditor from '../components/QuestionEditor'
import { Html } from '../components/RichText'
import {
  Badge,
  Button,
  Card,
  DropZone,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  Notice,
  PageHeader,
  Pagination,
  SearchInput,
  Segmented,
  Select,
  SidePanel,
  StatCard,
  StatGrid,
  StatusBadge,
  Table,
  Tabs,
  Textarea,
  Toolbar,
  cx,
} from '../components/ui'
import { idOf, plainText, plural, withIds } from '../lib/format'
import { useDebounced, usePage, useSelection } from '../lib/hooks'
import { cap, contentOf, contentsOf, correctIndexes, DIFFICULTIES, langLabel, LANGS, marksOf, Q_TYPES, subjectRows, TYPE_TONE, typeOf } from '../lib/questions'

const QAPI = '/api/admin/questions/'
const PAGE_SIZE = 20

const useSubjects = () => subjectRows(useApi('/api/admin/tests/getsubjects').stale)
/** Topics (Library → Categories → Topics); GET /misc/topics/ answers a bare list of {_id, topic}. */
const useTopics = () => {
  const d = useApi('/api/admin/misc/topics/').stale
  return (Array.isArray(d) ? d : []).map((t) => ({ id: idOf(t._id ?? t.id), title: t.topic || 'Untitled' }))
}

/* ================= Question bank ================= */

/** Attach the selected questions to an existing test, under one of its subjects. */
function AddToTestModal({ ids, onClose, onDone }) {
  const [text, setText] = useState('')
  const search = useDebounced(text.trim())
  const tests = useApi('/api/admin/tests/', { page: 1, size: 50, search })
  const [testId, setTestId] = useState('')
  const detail = useApi(testId ? `/api/admin/tests/getTestDetail/${testId}` : null)
  const subjects = detail.data?.results?.subjects ?? []
  const [subjectId, setSubjectId] = useState('')
  const sid = subjects.some((s) => s.subject_id === subjectId) ? subjectId : subjects[0]?.subject_id || ''
  return (
    <FormModal
      title="Add questions to a test"
      submitLabel={`Add ${plural(ids.length, 'question')}`}
      onClose={onClose}
      onSubmit={async () => {
        if (!testId) throw new Error('Choose a test.')
        if (!sid) throw new Error('That test has no subjects yet. Open it and add a subject first.')
        await request(`/api/admin/tests/attachquestion/${testId}`, { method: 'POST', body: { subject_id: sid, question_ids: ids } })
        onDone(testId)
      }}
    >
      <Field label="Find a test"><SearchInput placeholder="Search tests…" value={text} onChange={(e) => setText(e.target.value)} className="sm:max-w-none" /></Field>
      <Field label="Test" required>
        <Select value={testId} onChange={(e) => setTestId(e.target.value)} options={[{ value: '', label: tests.stale ? 'Choose a test…' : 'Loading…' }, ...withIds(tests.stale?.data).map((t) => ({ value: t.id, label: t.test_name || 'Untitled test' }))]} />
      </Field>
      {testId && (
        <Field label="Subject (section)" required hint={detail.loading ? 'Loading…' : detail.error ? detail.error.message : !subjects.length ? <>This test has no subjects yet. <Link to={`/admin/tests/${testId}`} className="text-brand underline">Open it to add one</Link>.</> : undefined}>
          <Select value={sid} onChange={(e) => setSubjectId(e.target.value)} options={subjects.map((s) => ({ value: s.subject_id, label: s.subject_name || 'Untitled' }))} />
        </Field>
      )}
      <p className="text-xs text-ink-2">Only approved questions can be added to a test. <Link to="/admin/tests" className="text-brand underline">Create a new test</Link> first if you need one.</p>
    </FormModal>
  )
}

function Bars({ rows, label }) {
  const max = Math.max(1, ...rows.map((r) => r.count))
  return (
    <div>
      <h3 className="mb-2 text-sm font-bold">{label}</h3>
      <div className="grid gap-1.5">
        {rows.map((r) => (
          <div key={r.name} className="grid grid-cols-[120px_1fr_44px] items-center gap-2 text-sm">
            <span className="truncate text-ink-2">{r.name}</span>
            <span className="h-2 overflow-hidden rounded-full bg-page"><span className="block h-full rounded-full bg-brand" style={{ width: `${(r.count / max) * 100}%` }} /></span>
            <span className="text-right tabular-nums">{r.count}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function OverviewModal({ onClose }) {
  const res = useApi(`${QAPI}stats`)
  const s = res.data?.results
  return (
    <Modal open onClose={onClose} title="Question bank overview" size="lg">
      <LoadError res={res} what="the overview" />
      {!s ? (
        <div className="grid min-h-32 place-items-center text-sm text-ink-2">Loading…</div>
      ) : (
        <div className="grid gap-6">
          <StatGrid>
            <StatCard icon={FileStack} label="Questions" value={s.total.toLocaleString()} />
            <StatCard icon={CircleX} label="Unapproved" value={s.unapproved.toLocaleString()} tone="amber" />
          </StatGrid>
          <div className="grid gap-6 md:grid-cols-2">
            <Bars label="By subject" rows={s.subjects.map((r) => ({ name: r.name, count: r.count }))} />
            <div className="grid content-start gap-6">
              <Bars label="By type" rows={s.types.map((r) => ({ name: typeOf({ type: r.type }).label, count: r.count }))} />
              <Bars label="By difficulty" rows={s.difficulty.map((r) => ({ name: cap(r.difficulty) || 'Not set', count: r.count }))} />
            </div>
          </div>
        </div>
      )}
    </Modal>
  )
}

/** One question of the list. `number`: its place in the whole list. */
function QuestionRow({ q, number, subject, mine, showOptions, selected, onSelect, onDuplicate, onDelete }) {
  const c = contentOf(q)
  const [pos, neg] = marksOf(q)
  const correct = correctIndexes(q)
  const langs = Object.keys(q.questionData || {})
  // Four short options fit on one line; pictures and long text need the room.
  const short = c.options.every((o) => !/<img|<table/i.test(o || '') && plainText(o).length <= 16)
  const facts = [subject, typeOf(q).label, q.difficulty && cap(String(q.difficulty).toLowerCase()), `+${pos} / −${neg}`, langs.length > 1 && langs.map(langLabel).join(' + ')].filter(Boolean)
  return (
    <li className={cx('flex gap-3 px-4 py-4 transition sm:px-5', selected ? 'bg-brand-soft/50' : 'hover:bg-page/50')}>
      <input type="checkbox" checked={selected} onChange={(e) => onSelect(e.target.checked)} className="mt-0.5 size-4 shrink-0 cursor-pointer accent-brand" aria-label={`Select question ${number}`} />
      <span className="hidden w-8 shrink-0 text-right text-sm text-ink-2 tabular-nums sm:block">{number}.</span>
      <div className="min-w-0 flex-1">
        {c.passage && <p className="mb-1.5 line-clamp-2 border-l-2 border-line pl-3 text-xs text-ink-2">{plainText(c.passage)}</p>}
        <Html html={c.question} className="text-sm font-semibold" />
        {showOptions && c.options.length > 0 && (
          <ol className={cx('mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2', short && 'xl:grid-cols-4')}>
            {c.options.map((o, j) => {
              const right = correct.includes(j)
              return (
                <li key={j} className={cx('flex min-w-0 items-start gap-1.5', right && 'font-semibold text-green-700')}>
                  <span className={cx('shrink-0', !right && 'text-ink-2')}>{String.fromCharCode(65 + j)}.</span>
                  <Html as="span" html={o} className="min-w-0 [&_p]:inline" />
                  {right && <><Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span className="sr-only">Correct answer</span></>}
                </li>
              )
            })}
          </ol>
        )}
        {showOptions && q.answer?.value != null && <p className="mt-2 text-sm font-semibold text-green-700">Answer: {String(q.answer.value)}</p>}
        <div className={cx('mt-2.5 flex min-h-9 items-center justify-between gap-3 rounded-lg py-0.5 pr-1 pl-3', selected ? 'bg-white' : 'bg-brand-soft/70')}>
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-2">
            <span>{facts.join(' · ')}</span>
            {mine && q.approved === false && <Badge tone="amber" dot>Unapproved</Badge>}
          </div>
          {mine && (
            <div className="flex shrink-0">
              <Link to={`/admin/questions/${q.id}/edit`} aria-label={`Edit question ${number}`} title="Edit" className="grid size-8 place-items-center rounded-lg text-ink-2 hover:bg-white hover:text-brand"><Pencil className="size-4" /></Link>
              <IconButton icon={Copy} label="Duplicate" onClick={onDuplicate} />
              <IconButton icon={Trash2} label="Delete" tone="danger" onClick={onDelete} />
            </div>
          )}
        </div>
      </div>
    </li>
  )
}

export function QuestionsPage() {
  const navigate = useNavigate()
  const [source, setSource] = useState('My questions')
  const mine = source === 'My questions'
  const [showOptions, setShowOptions] = useState(true)
  const [text, setText] = useState('')
  const [subjectId, setSubjectId] = useState('')
  const [qType, setQType] = useState('')
  const [difficulty, setDifficulty] = useState('')
  const [approval, setApproval] = useState('')
  const [topicId, setTopicId] = useState('')
  const topics = useTopics()
  const search = useDebounced(text.trim())
  const key = JSON.stringify([source, search, subjectId, qType, difficulty, approval, topicId])
  const [page, setPage] = usePage(key)
  const [selected, setSelected] = useSelection(key)
  const [modal, setModal] = useState(null) // 'toTest' | 'overview' | {del: ids}
  const [notice, setNotice] = useState(null)

  const mySubjects = useSubjects()
  const shared = useApi(mine ? null : '/api/admin/tests/shared-subjects')
  const sharedInfo = shared.stale?.results
  const subjects = mine ? mySubjects : (sharedInfo?.subjects ?? []).map((s) => ({ id: s._id, title: `${s.title} (${s.count})` }))
  const subjectName = Object.fromEntries([...mySubjects, ...subjects].map((s) => [s.id, s.title]))

  const res = useApi(QAPI, { page, size: PAGE_SIZE, search, subject_id: subjectId, q_type: qType, difficulty, approval: mine ? approval : '', topic_id: topicId, source: mine ? 'mine' : 'shared' })
  const shown = res.data ?? res.stale
  const rows = withIds(shown?.results)
  const total = shown?.total ?? 0
  const firstNumber = ((shown?.page ?? page) - 1) * PAGE_SIZE + 1
  const filtered = !!(text || subjectId || qType || difficulty || topicId || approval)
  const picked = [subjectId, qType, difficulty, topicId, approval].filter(Boolean).length
  const [filtersOpen, setFiltersOpen] = useState(false) // small screens only
  const resetFilters = () => { setText(''); setSubjectId(''); setQType(''); setDifficulty(''); setTopicId(''); setApproval('') }
  const pageOn = rows.length > 0 && rows.every((r) => selected.includes(r.id))
  const pageSome = !pageOn && rows.some((r) => selected.includes(r.id))

  async function setApproved(approved) {
    try {
      const r = await request(`${QAPI}approval`, { method: 'POST', body: { ids: selected, approved } })
      const blocked = r?.blocked?.length ?? 0
      const changed = r?.updated ?? r?.modified ?? selected.length - blocked
      setNotice({
        tone: blocked ? 'error' : 'success',
        text: `${approved ? 'Approved' : 'Unapproved'} ${plural(changed, 'question')}.${blocked ? ` ${plural(blocked, 'question')} could not be approved because ${blocked === 1 ? 'it is' : 'they are'} incomplete (open and finish ${blocked === 1 ? 'it' : 'them'} first).` : ''}`,
      })
      setSelected([])
      res.reload()
    } catch (err) {
      setNotice({ tone: 'error', text: err.message })
    }
  }

  async function duplicate(q) {
    try {
      const r = await request(`${QAPI}${q.id}/duplicate`, { method: 'POST' })
      navigate(`/admin/questions/${idOf(r?.data?._id)}/edit`)
    } catch (err) {
      setNotice({ tone: 'error', text: err.message })
    }
  }

  return (
    <>
      <PageHeader
        preview={false}
        title="Question bank"
        subtitle="Your questions and the shared QBank."
        actions={
          <>
            <Button variant="secondary" icon={BarChart3} onClick={() => setModal('overview')}>Overview</Button>
            <Button variant="secondary" icon={FileUp} to="/admin/questions/import">Import</Button>
            <Button icon={Plus} to="/admin/questions/new">Add question</Button>
          </>
        }
      />
      {!mine && sharedInfo && !sharedInfo.available && <Notice tone="info" className="mb-4">The shared QBank isn't available for your institute yet.</Notice>}
      <PageNotice notice={notice} onClose={() => setNotice(null)} />
      <LoadError res={res} what="questions" />

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-5">
        <aside aria-label="Find questions" className="rounded-2xl border border-line bg-white shadow-sm shadow-ink/5 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
          <Tabs className="mx-0! px-2!" tabs={['My questions', 'QBank']} value={source} onChange={(v) => { setSource(v); setSubjectId(''); setTopicId(''); setApproval('') }} />
          <div className="grid gap-3 p-4">
            <SearchInput className="sm:max-w-none!" placeholder="Search question text" value={text} onChange={(e) => setText(e.target.value)} />
            <button type="button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)} className="flex items-center justify-between text-sm font-semibold lg:hidden">
              {picked ? `Filters (${picked})` : 'Filters'} <ChevronDown className={cx('size-4 text-ink-2 transition-transform', filtersOpen && 'rotate-180')} />
            </button>
            <div className={cx('gap-3 sm:grid-cols-2 lg:grid lg:grid-cols-1', filtersOpen ? 'grid' : 'hidden')}>
              <Field label="Subject"><Select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} options={[{ value: '', label: 'All subjects' }, ...subjects.map((s) => ({ value: s.id, label: s.title }))]} /></Field>
              {mine && topics.length > 0 && <Field label="Topic"><Select value={topicId} onChange={(e) => setTopicId(e.target.value)} options={[{ value: '', label: 'All topics' }, ...topics.map((t) => ({ value: t.id, label: t.title }))]} /></Field>}
              <Field label="Type"><Select value={qType} onChange={(e) => setQType(e.target.value)} options={[{ value: '', label: 'All types' }, ...Q_TYPES.map((t) => ({ value: t.value, label: t.label }))]} /></Field>
              <Field label="Difficulty"><Select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} options={[{ value: '', label: 'Any difficulty' }, ...DIFFICULTIES.map((d) => ({ value: d, label: cap(d) }))]} /></Field>
              {mine && <Field label="Status"><Select value={approval} onChange={(e) => setApproval(e.target.value)} options={[{ value: '', label: 'Any status' }, { value: 'approved', label: 'Approved' }, { value: 'unapproved', label: 'Unapproved' }]} /></Field>}
            </div>
            {filtered && <Button variant="secondary" onClick={resetFilters}>Clear filters</Button>}
          </div>
        </aside>
        <div className="min-w-0">
          {!shown ? (
            res.loading && <Card><div className="grid min-h-40 place-items-center text-sm text-ink-2">Loading questions…</div></Card>
          ) : rows.length === 0 ? (
            <EmptyState
              icon={FileStack}
              title={filtered ? 'No questions match these filters' : 'No questions yet'}
              text={filtered ? 'Try another search, or clear the filters.' : mine ? 'Add a question, import a file, or use the AI generator.' : 'The QBank has no questions yet.'}
              action={filtered ? <Button variant="secondary" onClick={resetFilters}>Clear filters</Button> : mine && <Button icon={Plus} to="/admin/questions/new">Add question</Button>}
            />
          ) : (
            <section aria-label="Questions" className="rounded-2xl border border-line bg-white shadow-sm shadow-ink/5">
              {/* stays under the top bar while scrolling, so the actions are at hand wherever a question is ticked */}
              <div className={cx('sticky top-16 z-10 flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 rounded-t-2xl border-b border-line px-4 py-2.5 text-sm sm:px-5', selected.length ? 'bg-brand-soft' : 'bg-white')}>
                <label className="inline-flex cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    className="size-4 accent-brand"
                    aria-label="Select all on this page"
                    checked={pageOn}
                    ref={(el) => { if (el) el.indeterminate = pageSome }}
                    onChange={(e) => setSelected(e.target.checked ? [...new Set([...selected, ...rows.map((r) => r.id)])] : selected.filter((id) => !rows.some((r) => r.id === id)))}
                  />
                  <b className="tabular-nums">{selected.length ? `${selected.length} selected` : plural(total, 'question')}</b>
                </label>
                {selected.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" onClick={() => setModal('toTest')}>Add to a test</Button>
                    {mine && (
                      <>
                        <Button size="sm" variant="secondary" icon={CircleCheck} onClick={() => setApproved(true)}>Approve</Button>
                        <Button size="sm" variant="secondary" icon={CircleX} onClick={() => setApproved(false)}>Unapprove</Button>
                        <Button size="sm" variant="danger" icon={Trash2} onClick={() => setModal({ del: selected })}>Delete</Button>
                      </>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => setSelected([])}>Clear</Button>
                  </div>
                ) : (
                  <label className="ml-auto inline-flex cursor-pointer items-center gap-2">
                    <input type="checkbox" className="size-4 accent-brand" checked={showOptions} onChange={(e) => setShowOptions(e.target.checked)} /> Show answers
                  </label>
                )}
              </div>
              <ul className={cx('divide-y divide-line', res.loading && 'opacity-60')}>
                {rows.map((q, i) => (
                  <QuestionRow
                    key={q.id}
                    q={q}
                    number={firstNumber + i}
                    subject={subjectName[idOf(q.subject_id)]}
                    mine={mine}
                    showOptions={showOptions}
                    selected={selected.includes(q.id)}
                    onSelect={(on) => setSelected(on ? [...selected, q.id] : selected.filter((x) => x !== q.id))}
                    onDuplicate={() => duplicate(q)}
                    onDelete={() => setModal({ del: [q.id] })}
                  />
                ))}
              </ul>
              {total > PAGE_SIZE && <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPage={setPage} />}
            </section>
          )}
        </div>
      </div>

      {modal === 'overview' && <OverviewModal onClose={() => setModal(null)} />}
      {modal === 'toTest' && (
        <AddToTestModal
          ids={selected}
          onClose={() => setModal(null)}
          onDone={(testId) => {
            setModal(null)
            setSelected([])
            setNotice({ tone: 'success', text: <>Questions added. <Link className="font-semibold underline" to={`/admin/tests/${testId}`}>Open the test</Link></> })
          }}
        />
      )}
      {modal?.del && (
        <ConfirmModal
          title={modal.del.length === 1 ? 'Delete question?' : `Delete ${modal.del.length} questions?`}
          message="Deleted questions are also removed from the tests they were in. This can't be undone."
          onConfirm={async () => {
            if (modal.del.length === 1) await request(`${QAPI}${modal.del[0]}`, { method: 'DELETE' })
            else await request(`${QAPI}bulk-delete`, { method: 'POST', body: { ids: modal.del } })
            setModal(null)
            setSelected((s) => s.filter((id) => !modal.del.includes(id)))
            setNotice({ tone: 'success', text: `${plural(modal.del.length, 'question')} deleted.` })
            res.reload()
          }}
          onClose={() => setModal(null)}
        />
      )}
    </>
  )
}

/* ================= Question editor ================= */

const KEYS = 'ABCDEFGHIJ'
const blankOptions = (n) => Array.from({ length: n }, () => '')

const TRUE_FALSE = { en: ['True', 'False'], hi: ['सही', 'गलत'], gn: ['Richtig', 'Falsch'] }
const trueFalse = (lang) => TRUE_FALSE[lang] || TRUE_FALSE.en
const blankContent = (options) => ({ question: '', options, solution: '', instruction: '', passage: '' })
/** Apply fn(block, lang) to every language of a form's content. */
const eachLang = (content, fn) => Object.fromEntries(Object.entries(content).map(([lang, c]) => [lang, fn(c, lang)]))

/** Form state from a stored question (or a blank one). `content` has one block per language; `lang` is the one being edited. */
function formFrom(doc) {
  const t = typeOf(doc || {})
  const [pos, neg] = marksOf(doc || {})
  const stored = contentsOf(doc || {})
  // The answer is shared, so every language has the same number of options.
  const count = Math.max(...Object.values(stored).map((c) => c.options.length)) || 4
  const content = eachLang(stored, (c, lang) => ({
    ...c,
    options: t.value === 'TrueFalse' && !c.options.length ? trueFalse(lang) : [...c.options, ...blankOptions(count - c.options.length)],
  }))
  return {
    type: doc ? t.value : 'MCQ',
    difficulty: String(doc?.difficulty || 'medium').toLowerCase(),
    subject_id: idOf(doc?.subject_id),
    topic_id: idOf(doc?.topic_id),
    lang: Object.keys(content)[0],
    content,
    correct: correctIndexes(doc),
    natValue: doc?.answer?.value ?? '',
    subjectiveText: doc?.answer?.text ?? '',
    passageMode: doc?.passage_id ? 'existing' : Object.values(content).some((c) => c.passage) ? 'new' : 'none',
    passage_id: idOf(doc?.passage_id),
    positive: pos,
    negative: neg,
  }
}

const hasContent = (html) => /<(img|iframe|video|audio|math|svg|table)\b/i.test(html || '') || plainText(html) !== ''

/** Card with less padding, and its title closer to the content. */
const TIGHT = 'p-3.5! [&>div:first-child]:mb-2!'

/** A labelled set of buttons where one is chosen. Not a <Field>: its <label> would pass clicks on the text to the first button. */
function ChoiceGroup({ label, options, value, onChange, className }) {
  return (
    <div role="group" aria-label={label} className="grid content-start gap-1.5">
      <span className="text-sm font-semibold text-ink">{label}</span>
      <div className={cx('grid gap-2', className)}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
            className={cx(
              'flex h-9 items-center justify-center gap-1.5 rounded-lg border px-2 text-sm font-semibold whitespace-nowrap transition',
              value === o.value ? 'border-brand bg-brand-soft text-brand' : 'border-line bg-white text-ink-2 hover:border-brand/40 hover:text-ink',
            )}
          >
            {o.dot && <span className={cx('size-2 shrink-0 rounded-full', o.dot)} />}
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/** What still has to be written in one language of the question, or ''. */
function missingIn(c, isChoice) {
  if (!hasContent(c.question)) return 'Enter the question text.'
  const empty = isChoice ? c.options.findIndex((o) => !hasContent(o)) : -1
  return empty >= 0 ? `Option ${KEYS[empty]} is empty.` : ''
}

/** Tabs for the question's languages, with buttons to add the others. */
function LanguageBar({ content, lang, isChoice, onPick, onAdd, onRemove }) {
  const codes = Object.keys(content)
  return (
    <div role="group" aria-label="Languages" className="flex flex-wrap items-center gap-2">
      {codes.map((code) => {
        const on = code === lang
        const done = !missingIn(content[code], isChoice)
        return (
          <span key={code} className={cx('inline-flex h-9 items-center rounded-lg border text-sm font-semibold', on ? 'border-brand bg-brand-soft text-brand' : 'border-line bg-white text-ink-2')}>
            <button type="button" aria-pressed={on} onClick={() => onPick(code)} title={done ? 'Complete' : 'Not complete yet'} className={cx('flex h-full items-center gap-1.5 pl-3', codes.length > 1 ? 'pr-1' : 'pr-3')}>
              <span className={cx('size-2 shrink-0 rounded-full', done ? 'bg-green-500' : 'bg-amber-500')} />
              {langLabel(code)}
              <span className="sr-only">{done ? '(complete)' : '(not complete)'}</span>
            </button>
            {codes.length > 1 && (
              <button type="button" onClick={() => onRemove(code)} aria-label={`Remove ${langLabel(code)}`} title={`Remove ${langLabel(code)}`} className="mr-1 grid size-6 place-items-center rounded-md opacity-60 hover:bg-red-50 hover:text-red-600 hover:opacity-100"><X className="size-3.5" /></button>
            )}
          </span>
        )
      })}
      {LANGS.filter((l) => !content[l.value]).map((l) => (
        <button key={l.value} type="button" onClick={() => onAdd(l.value)} aria-label={`Add ${l.label}`} className="inline-flex h-9 items-center gap-1 rounded-lg border border-dashed border-line px-3 text-sm font-semibold text-ink-2 hover:border-brand/40 hover:text-brand"><Plus className="size-3.5" />{l.label}</button>
      ))}
    </div>
  )
}
const DIFF_DOT = { easy: 'bg-green-500', medium: 'bg-amber-500', hard: 'bg-red-500' }

/** The question as a student sees it. */
function StudentPreview({ form: f, passage, isChoice }) {
  if (!hasContent(f.question)) return <Card><p className="py-10 text-center text-sm text-ink-2">Write the question first, then preview it here.</p></Card>
  return (
    <Card>
      <div className="grid gap-4 text-base [&_img]:max-h-none!">
        {hasContent(passage) && <Html html={passage} className="rounded-xl bg-page p-4 text-sm leading-relaxed" />}
        {f.instruction && <i className="text-sm text-ink-2">{f.instruction}</i>}
        <Html html={f.question} className="font-medium" />
        {isChoice && (
          <ol className="grid gap-2">
            {f.options.map((o, i) => (
              <li key={i} className="flex items-start gap-3 rounded-xl border border-line px-3 py-2.5">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-page text-xs font-bold text-ink-2">{KEYS[i]}</span>
                <Html html={o} className="min-w-0 flex-1" />
              </li>
            ))}
          </ol>
        )}
        {f.type === 'NAT' && <div className="w-56 rounded-xl border border-line px-3 py-2.5 text-sm text-ink-2">Enter a number</div>}
        {f.type === 'SUBJECTIVE' && <div className="min-h-28 rounded-xl border border-line px-3 py-2.5 text-sm text-ink-2">Write your answer</div>}
      </div>
    </Card>
  )
}

export function QuestionEditorPage({ mode = 'new' }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const editing = mode === 'edit'
  const doc = useApi(editing ? `${QAPI}${id}` : null)
  const subjects = useSubjects()
  const topics = useTopics()
  const passages = useApi('/api/admin/passages/', { page: 1, size: 100 })
  // Opened from a test ("Write a new question"): save it straight into that test's section.
  const [params] = useSearchParams()
  const intoTest = !editing ? params.get('test') : null
  const intoSubject = params.get('subject') || ''
  const loaded = editing ? doc.data?.data ?? doc.stale?.data : null
  // Form state starts from the loaded question; `loadedFor` resets it when another question loads.
  const [state, setState] = useState({ loadedFor: null, form: formFrom(null), v: 0 })
  const loadKey = editing ? idOf(loaded?._id) || null : 'new'
  const f = state.loadedFor === loadKey ? state.form : { ...formFrom(loaded), ...(intoSubject && !editing ? { subject_id: intoSubject } : {}) }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const setF = (patch) => {
    setError('') // it was about the form as it stood before this edit
    setState((st) => ({ ...st, loadedFor: loadKey, form: { ...f, ...(typeof patch === 'function' ? patch(f) : patch) } }))
  }
  const [saved, setSaved] = useState('')
  const [view, setView] = useState('Write')
  const [removing, setRemoving] = useState(null) // language whose removal is being confirmed
  const [extras, setExtras] = useState(null) // passage & instruction open? null: open if either is filled in

  if (editing && !loaded) return <DetailState res={doc} back={{ to: '/admin/questions', label: 'Question bank' }} what="this question" icon={FileStack} />

  const isChoice = !['NAT', 'SUBJECTIVE'].includes(f.type)
  const multi = ['MAQ', 'VMAQ'].includes(f.type)
  const resetKey = `${loadKey}|${f.lang}|${state.v}`
  const c = f.content[f.lang]
  const langs = Object.keys(f.content)
  const setC = (patch) => setF({ content: { ...f.content, [f.lang]: { ...c, ...patch } } })
  // Translating: the main language is shown as a reference beside the empty fields.
  const main = f.lang !== langs[0] ? f.content[langs[0]] : null
  const hasInstruction = Object.values(f.content).some((x) => x.instruction)
  const extrasOpen = extras ?? (f.passageMode !== 'none' || hasInstruction)
  const setExtra = (patch) => { setExtras(true); setF(patch) } // stays open while its fields are being cleared
  const libraryPassage = f.passageMode === 'existing' ? withIds(passages.stale?.data).find((p) => p.id === f.passage_id) : null
  // A library passage without this language falls back to one it has; one not in the loaded list, to what the question stored.
  const libraryText = (lang) => [libraryPassage?.texts?.[lang], ...Object.values(libraryPassage?.texts || {}), f.content[lang].passage].find(hasContent) || ''
  const previewPassage = f.passageMode === 'new' ? c.passage : f.passageMode === 'existing' ? libraryText(f.lang) : ''

  function setType(type) {
    setF((p) => {
      const content = eachLang(p.content, (x, lang) => {
        let options = x.options
        if (type === 'TrueFalse') options = p.type === 'TrueFalse' ? options : trueFalse(lang)
        else if (p.type === 'TrueFalse') options = blankOptions(type === 'VMAQ' ? 5 : 4)
        else if (type === 'VMAQ' && options.length < 5) options = [...options, ...blankOptions(5 - options.length)]
        return { ...x, options }
      })
      const correct = ['MAQ', 'VMAQ'].includes(type) ? p.correct : p.correct.slice(0, 1)
      return { type, content, correct }
    })
  }
  const toggleCorrect = (i) => setF((p) => ({ correct: multi ? (p.correct.includes(i) ? p.correct.filter((x) => x !== i) : [...p.correct, i].sort()) : [i] }))

  const setOptions = (fn) => ({ content: eachLang(f.content, (x) => ({ ...x, options: fn(x.options) })) })
  const addLang = (code) => {
    setF({ lang: code, content: { ...f.content, [code]: blankContent(f.type === 'TrueFalse' ? trueFalse(code) : c.options.map(() => '')) } })
    setView('Write')
  }
  const removeLang = (code) => {
    const content = Object.fromEntries(Object.entries(f.content).filter(([k]) => k !== code))
    setF({ content, lang: code === f.lang ? Object.keys(content)[0] : f.lang })
    setRemoving(null)
  }
  const isWritten = (code) => {
    const x = f.content[code]
    return [x.question, x.solution, x.instruction, x.passage, ...(f.type === 'TrueFalse' ? [] : x.options)].some(hasContent)
  }
  /** Fill what is still empty in this language from the main one (numbers, formulas and images need no translation). */
  const copyFromMain = () => {
    const pick = (mine, theirs) => (hasContent(mine) ? mine : theirs)
    setC({ question: pick(c.question, main.question), solution: pick(c.solution, main.solution), instruction: pick(c.instruction, main.instruction), passage: pick(c.passage, main.passage), options: c.options.map((o, i) => pick(o, main.options[i])) })
    setState((st) => ({ ...st, v: st.v + 1 })) // reload the editors
  }

  async function save(another) {
    const badLang = langs.find((l) => missingIn(f.content[l], isChoice))
    const problem = !f.subject_id
      ? 'Choose a subject.'
      : badLang
        ? langs.length > 1
          ? `${langLabel(badLang)}: ${missingIn(f.content[badLang], isChoice)} Finish it, or remove ${langLabel(badLang)}.`
          : missingIn(f.content[badLang], isChoice)
        : isChoice && !f.correct.length
            ? 'Mark the correct answer.'
            : f.type === 'NAT' && (f.natValue === '' || isNaN(Number(f.natValue)))
              ? 'Enter the numerical answer.'
              : f.passageMode === 'existing' && !f.passage_id
                ? 'Choose a passage, or switch to New passage.'
                : ''
    if (problem) {
      if (f.subject_id && badLang) {
        setF({ lang: badLang })
        setView('Write')
      }
      return setError(problem)
    }

    // {en: …, hi: …} of one field, leaving out the languages where it is empty.
    const texts = (get) => Object.fromEntries(langs.map((l) => [l, get(f.content[l], l)]).filter(([, v]) => hasContent(v)))
    const some = (map) => Object.keys(map).length > 0
    const payload = {
      q_type: f.type,
      difficulty: f.difficulty,
      subject_id: f.subject_id,
      ...(f.topic_id ? { topic_id: f.topic_id } : {}),
      all_languages: true, // these are all the question's languages: one left out was removed
      question: texts((x) => x.question),
      options: [],
      answers: {},
      marks: { positive: Number(f.positive) || 0, negative: Number(f.negative) || 0 },
    }
    const solution = texts((x) => x.solution)
    const instruction = texts((x) => x.instruction)
    if (some(solution)) payload.solution = solution
    if (some(instruction)) payload.instruction = instruction
    if (f.type === 'SUBJECTIVE') payload.answers = { type: 'text', value: f.subjectiveText }
    else if (f.type === 'NAT') payload.answers = { type: 'number', value: Number(f.natValue) }
    else {
      payload.options = c.options.map((_, i) => ({ key: KEYS[i], text: texts((x) => x.options[i]) }))
      payload.answers = { type: 'option', value: f.correct.map((i) => KEYS[i]) }
    }

    setBusy(true)
    setError('')
    setSaved('')
    try {
      if (f.passageMode === 'existing') {
        payload.passage = texts((_, l) => libraryText(l))
        payload.passage_id = f.passage_id
      } else if (f.passageMode === 'new' && some(texts((x) => x.passage))) {
        const passage = texts((x) => x.passage)
        const r = await request('/api/admin/passages/', { method: 'POST', body: { title: plainText(Object.values(passage)[0]).slice(0, 60) || 'Passage', status: 'published', texts: passage } })
        payload.passage = passage
        payload.passage_id = idOf(r?.results?._id)
      }
      if (editing) await request(`${QAPI}${id}`, { method: 'PUT', body: payload })
      else if (intoTest) await request(`/api/admin/tests/addquestion/${intoTest}`, { method: 'POST', body: payload })
      else await request(`${QAPI}add`, { method: 'POST', body: payload })
      if (another) {
        setState((st) => ({ loadedFor: loadKey, v: st.v + 1, form: { ...formFrom(null), subject_id: f.subject_id, topic_id: f.topic_id, difficulty: f.difficulty, lang: langs[0], content: eachLang(f.content, () => blankContent(blankOptions(4))), positive: f.positive, negative: f.negative } }))
        setSaved('Question saved. Add the next one.')
        setView('Write')
        setExtras(null)
        window.scrollTo({ top: 0, behavior: 'smooth' })
      } else navigate(intoTest ? `/admin/tests/${intoTest}` : '/admin/questions')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    // Darker text than the rest of the panel: this page is read and typed in for long stretches.
    // `wide-page` lets it use the full width of the window (AdminLayout).
    <div className="wide-page text-ink [&>div:first-child]:mb-3! [--text-color-ink-2:#404040]">
      <PageHeader
        preview={false}
        title={editing ? 'Edit question' : 'Add question'}
        back={intoTest ? { to: `/admin/tests/${intoTest}`, label: 'Test' } : { to: '/admin/questions', label: 'Question bank' }}
        subtitle={intoTest ? 'The question is saved to your question bank and added to the test.' : undefined}
        actions={
          <>
            <LanguageBar content={f.content} lang={f.lang} isChoice={isChoice} onPick={(lang) => setF({ lang })} onAdd={addLang} onRemove={(code) => (isWritten(code) ? setRemoving(code) : removeLang(code))} />
            <div className="flex w-fit rounded-xl border border-line"><Segmented options={['Write', 'Student preview']} value={view} onChange={setView} /></div>
          </>
        }
      />
      {saved && <Notice tone="success" className="mb-4" onClose={() => setSaved('')}>{saved}</Notice>}
      {editing && loaded?.approved === false && <Notice tone="info" className="mb-4">This question is unapproved. Saving it complete will make it ready to approve.</Notice>}

      <div className="grid gap-3 xl:grid-cols-[290px_minmax(0,1fr)]">
        {/* settings: stay in view beside the question on wide screens */}
        <aside className="min-w-0">
          <Card title="Question settings" className={cx(TIGHT, 'xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:overflow-y-auto')}>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-1">
              <ChoiceGroup label="Type" className="grid-cols-2" options={Q_TYPES} value={f.type} onChange={setType} />
              <div className="grid content-start gap-3">
                <ChoiceGroup label="Difficulty" className="grid-cols-3" options={DIFFICULTIES.map((d) => ({ value: d, label: cap(d), dot: DIFF_DOT[d] }))} value={f.difficulty} onChange={(difficulty) => setF({ difficulty })} />
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Marks"><Input type="number" step="any" value={f.positive} onChange={(e) => setF({ positive: e.target.value })} /></Field>
                  <Field label="Negative"><Input type="number" step="any" value={f.negative} onChange={(e) => setF({ negative: e.target.value })} /></Field>
                </div>
              </div>
              <Field label="Subject" required hint={subjects.length ? undefined : 'No subjects yet — add one under Library → Categories & subjects.'}>
                <Select value={f.subject_id} onChange={(e) => setF({ subject_id: e.target.value })} options={[{ value: '', label: 'Choose a subject…' }, ...subjects.map((s) => ({ value: s.id, label: s.title }))]} />
              </Field>
              {topics.length > 0 && <Field label="Topic (optional)"><Select value={f.topic_id} onChange={(e) => setF({ topic_id: e.target.value })} options={[{ value: '', label: 'No topic' }, ...topics.map((t) => ({ value: t.id, label: t.title }))]} /></Field>}
            </div>
          </Card>
        </aside>

        <div className="min-w-0">
          {main && view === 'Write' && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand/20 bg-brand-soft px-3.5 py-1.5 text-sm">
              <span>Writing the <b>{langLabel(f.lang)}</b> version. Settings and answer are shared.</span>
              <Button size="sm" variant="secondary" icon={Copy} onClick={copyFromMain}>Fill empty fields from {langLabel(langs[0])}</Button>
            </div>
          )}
          {view === 'Student preview' ? <StudentPreview form={{ ...f, ...c }} passage={previewPassage} isChoice={isChoice} /> : (
            <div className="grid gap-3">
              <Card padded={false}>
                <button type="button" aria-expanded={extrasOpen} onClick={() => setExtras(!extrasOpen)} className="flex w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-left">
                  <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
                    <span className="text-sm font-bold">Passage & instruction <span className="font-normal text-ink-2">(optional)</span></span>
                    {!extrasOpen && <span className="truncate text-xs text-ink-2">{[f.passageMode !== 'none' && 'Passage added', hasInstruction && 'Instruction added'].filter(Boolean).join(' · ') || 'Shown to students above the question'}</span>}
                  </span>
                  <ChevronDown className={cx('size-4 shrink-0 text-ink-2 transition-transform', extrasOpen && 'rotate-180')} />
                </button>
                {extrasOpen && (
                  <div className="grid gap-3 border-t border-line p-4">
                    <div>
                      <div className="mb-1.5 text-sm font-semibold">Passage</div>
                      <Segmented options={['None', 'From library', 'Write new']} value={{ none: 'None', existing: 'From library', new: 'Write new' }[f.passageMode]} onChange={(v) => setExtra({ passageMode: { None: 'none', 'From library': 'existing', 'Write new': 'new' }[v] })} />
                      {f.passageMode === 'existing' && (
                        <Select aria-label="Passage from library" className="mt-3" value={f.passage_id} onChange={(e) => setExtra({ passage_id: e.target.value })} options={[{ value: '', label: 'Select a passage…' }, ...withIds(passages.stale?.data).map((p) => ({ value: p.id, label: p.title || 'Untitled' }))]} />
                      )}
                      {f.passageMode === 'new' && <QuestionEditor className="mt-3" resetKey={`${resetKey}|p`} value={c.passage} onChange={(v) => setC({ passage: v })} placeholder="Passage text — it is also saved to your passage library" minRows={4} />}
                    </div>
                    <Field label="Instruction"><Input value={c.instruction} onChange={(e) => { setExtras(true); setC({ instruction: e.target.value }) }} placeholder="e.g. Answer based on the passage above" /></Field>
                  </div>
                )}
              </Card>
              <Card className={TIGHT} title="Question">
                {main && hasContent(main.question) && (
                  <div className="mb-2 rounded-xl bg-page px-3 py-1.5 text-sm text-ink-2">
                    <div className="mb-0.5 text-xs font-semibold">{langLabel(langs[0])}</div>
                    <Html key={main.question} html={main.question} />
                  </div>
                )}
                <QuestionEditor minRows={2} resetKey={`${resetKey}|q`} value={c.question} onChange={(v) => setC({ question: v })} placeholder={langs.length > 1 ? `Type the question in ${langLabel(f.lang)}…` : 'Type the question…'} />
              </Card>

              {isChoice && (
                <Card className={TIGHT} title="Options & answer" actions={
                  <>
                    <span className="text-xs text-ink-2">{multi ? 'Tick every correct option' : 'Tick the correct option'}</span>
                    {f.type !== 'TrueFalse' && c.options.length < KEYS.length && <Button variant="soft" size="sm" icon={Plus} onClick={() => setF(setOptions((opts) => [...opts, '']))}>Add option</Button>}
                  </>
                }>
                  <div className="grid gap-2 lg:grid-cols-2">
                    {c.options.map((o, i) => {
                      const on = f.correct.includes(i)
                      return (
                        <div key={i} className={cx('flex min-w-0 items-start gap-2 rounded-xl border p-1.5 pl-2', on ? 'border-green-300 bg-green-50' : 'border-line')}>
                          <button type="button" onClick={() => toggleCorrect(i)} aria-pressed={on} aria-label={`Mark option ${KEYS[i]} correct`} className={cx('mt-1.5 grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold', on ? 'bg-green-500 text-white' : 'bg-page text-ink-2 hover:bg-green-100')}>
                            {on ? <Check className="size-4" /> : KEYS[i]}
                          </button>
                          {f.type === 'TrueFalse' ? (
                            <div className="py-2 text-sm font-semibold">{o}</div>
                          ) : (
                            <QuestionEditor compact className="flex-1" minRows={1} resetKey={`${resetKey}|o${i}|${c.options.length}`} value={o} onChange={(v) => setC({ options: c.options.map((x, j) => (j === i ? v : x)) })} placeholder={`Option ${KEYS[i]}${main && plainText(main.options[i]) ? ` (${langLabel(langs[0])}: ${plainText(main.options[i])})` : ''}`} />
                          )}
                          {f.type !== 'TrueFalse' && c.options.length > 2 && (
                            <IconButton icon={Trash2} label="Remove option" tone="danger" onClick={() => setF((p) => ({ ...setOptions((opts) => opts.filter((_, j) => j !== i)), correct: p.correct.filter((x) => x !== i).map((x) => (x > i ? x - 1 : x)) }))} />
                          )}
                        </div>
                      )
                    })}
                  </div>
                </Card>
              )}
              {f.type === 'NAT' && (
                <Card className={TIGHT} title="Answer"><Field label="Correct numerical answer" required><Input type="number" step="any" value={f.natValue} onChange={(e) => setF({ natValue: e.target.value })} className="sm:w-56" /></Field></Card>
              )}
              {f.type === 'SUBJECTIVE' && (
                <Card className={TIGHT} title="Model answer" actions={langs.length > 1 && <span className="text-xs text-ink-2">Shared by all languages</span>}><Textarea rows={4} value={f.subjectiveText} onChange={(e) => setF({ subjectiveText: e.target.value })} placeholder="What a good answer should contain (optional)" /></Card>
              )}
              <Card className={TIGHT} title="Solution (optional)"><QuestionEditor minRows={2} resetKey={`${resetKey}|s`} value={c.solution} onChange={(v) => setC({ solution: v })} placeholder="Explain how to reach the correct answer" /></Card>
            </div>
          )}

          {/* save bar: always in reach, with any problem shown right beside the buttons */}
          <div className="sticky bottom-0 z-10 -mx-1 mt-3 bg-page px-1 pb-2">
            <div className="rounded-2xl border border-line bg-white p-2 shadow-lg shadow-ink/5">
              {error && <Notice tone="error" className="mb-2" onClose={() => setError('')}>{error}</Notice>}
              <div className="flex flex-wrap justify-end gap-2 [&>*]:flex-1 sm:[&>*]:flex-none">
                {!editing && <Button variant="secondary" onClick={() => save(true)} disabled={busy}>Save & add another</Button>}
                <Button icon={Save} onClick={() => save(false)} disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Save question'}</Button>
              </div>
            </div>
          </div>
        </div>
      </div>
      {removing && (
        <ConfirmModal
          title={`Remove ${langLabel(removing)}?`}
          message={`The ${langLabel(removing)} text of this question will be removed when you save.`}
          confirmLabel="Remove"
          onConfirm={async () => removeLang(removing)}
          onClose={() => setRemoving(null)}
        />
      )}
    </div>
  )
}

/* ================= Import questions ================= */
const IMPORT_KINDS = {
  'DOCX import': { ext: '.doc,.docx', label: 'Question document (.docx)', path: 'import_qs', field: 'docfile' },
  'PDF import': { ext: '.pdf', label: 'Question PDF (.pdf)', path: 'import_pdf', field: 'pdffile' },
  'Excel import': { ext: '.xlsx', label: 'Question sheet (.xlsx)', path: 'import_xlsx', field: 'xlsxfile' },
  'JSON import': { ext: '.json', label: 'Question file (.json)', path: 'import_json', field: 'jsonfile' },
}

function ImportFilePicker({ kind, file, onFile, disabled }) {
  return (
    <label className={disabled ? 'block opacity-60' : 'block cursor-pointer'}>
      <input type="file" accept={kind.ext} disabled={disabled} className="sr-only" onChange={(e) => { onFile(e.target.files?.[0] || null); e.target.value = '' }} />
      <DropZone icon={FileUp} title={file ? file.name : kind.label} hint={file ? 'Click to choose another file' : 'Click to choose the file'} />
    </label>
  )
}

function ImportedQuestion({ q, index, status }) {
  const c = contentOf(q)
  const options = c.options.length ? c.options : Object.values(q.options || {})
  return (
    <div className="rounded-xl border border-line bg-white p-3 text-sm">
      <div className="flex gap-2"><b className="text-ink-2">Q{q.number || index + 1}.</b><Html html={c.question || q.question} className="min-w-0 flex-1" />{status}</div>
      {options.length > 0 && <ol className="mt-2 grid gap-1 text-xs sm:grid-cols-2">{options.map((o, j) => <li key={j} className={cx('rounded-md px-2 py-1', correctIndexes(q).includes(j) ? 'bg-green-50 text-green-800' : 'bg-page/60')}><b className="mr-1">{KEYS[j]}.</b>{plainText(o)}</li>)}</ol>}
    </div>
  )
}

/**
 * Import a file from a test's page: the questions are saved to the question bank and the complete
 * ones are attached to one of the test's subjects. Ones without an answer are saved unapproved, and
 * a test can't hold those, so they are listed with a link to finish them.
 */
export function ImportToTestPanel({ testId, subjects, startWith, onClose, onAttached, onAddSubject }) {
  const [tab, setTab] = useState('DOCX import')
  const kind = IMPORT_KINDS[tab]
  const [file, setFile] = useState(null)
  const [picked, setPicked] = useState(startWith || '')
  const subject = subjects.find((s) => s.subject_id === picked) || subjects[0]
  const [lang, setLang] = useState('en')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null) // {list, ready: ids, subject, attached: bool}

  async function attach(r) {
    if (r.ready.length) {
      await request(`/api/admin/tests/attachquestion/${testId}`, { method: 'POST', body: { subject_id: r.subject.subject_id, question_ids: r.ready } })
      onAttached()
    }
    setResult({ ...r, attached: true })
  }
  // The file is read once: if only attaching fails, "Try again" attaches what was already saved.
  async function run(fn) {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  const start = () =>
    run(async () => {
      const body = new FormData()
      body.append(kind.field, file)
      body.append('lang', lang)
      body.append('subject_id', subject.subject_id)
      const res = await request(`${QAPI}${kind.path}`, { method: 'POST', body })
      const list = res?.data ?? res?.questions ?? []
      const r = { list, subject, attached: false, ready: list.filter((q) => q._id && q.approved === true).map((q) => idOf(q._id)) }
      setResult(r)
      setFile(null)
      await attach(r)
    })

  const waiting = result ? result.list.length - result.ready.length : 0
  const name = (s) => s.subject_name || 'Untitled subject'
  return (
    <SidePanel
      title="Import questions"
      onClose={busy ? () => {} : onClose}
      top={error && <div className="px-4 pt-4 sm:px-5"><Notice tone="error">{error}</Notice></div>}
      footer={
        !subjects.length ? null : result ? (
          <>
            <Button variant="secondary" disabled={busy} onClick={() => { setResult(null); setError('') }}>Import another file</Button>
            {result.attached || !error ? <Button onClick={onClose} disabled={busy}>{busy ? 'Adding…' : 'Done'}</Button> : <Button onClick={() => run(() => attach(result))} disabled={busy}>{busy ? 'Adding…' : 'Try again'}</Button>}
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button icon={Upload} onClick={start} disabled={busy || !file}>{busy ? 'Importing…' : 'Import questions'}</Button>
          </>
        )
      }
    >
      {!subjects.length ? (
        <EmptyState icon={FileStack} title="Add a subject first" text="Imported questions go under a subject (section), and this test has none yet." action={<Button icon={Plus} onClick={onAddSubject}>Add a subject</Button>} />
      ) : result ? (
        <div className="grid gap-3">
          {result.attached && result.ready.length > 0 && <Notice tone="success">{plural(result.ready.length, 'question')} added to {name(result.subject)}.</Notice>}
          {!result.attached && !busy && <Notice tone="info">The questions are saved in your question bank but aren&apos;t on this test yet.</Notice>}
          {waiting > 0 && <Notice tone="info">{plural(waiting, 'question')} saved to your question bank only, because {waiting === 1 ? 'it is' : 'they are'} incomplete (usually no answer). Finish and approve {waiting === 1 ? 'it' : 'them'} in the <Link to="/admin/questions" className="font-semibold underline">question bank</Link>, then use Attach questions.</Notice>}
          {result.list.map((q, i) => (
            <ImportedQuestion
              key={i}
              q={q}
              index={i}
              status={q._id && q.approved === true ? null : <span className="flex shrink-0 items-start gap-2"><Badge tone="amber">Incomplete</Badge>{q._id && <Link to={`/admin/questions/${idOf(q._id)}/edit`} className="text-xs font-semibold text-brand underline">Edit</Link>}</span>}
            />
          ))}
        </div>
      ) : (
        <div className="grid gap-4">
          <Tabs tabs={Object.keys(IMPORT_KINDS)} value={tab} onChange={(t) => { if (busy) return; setTab(t); setFile(null); setError('') }} />
          <ImportFilePicker kind={kind} file={file} onFile={setFile} disabled={busy} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Add to subject"><Select value={subject.subject_id} disabled={busy} onChange={(e) => setPicked(e.target.value)} options={subjects.map((s) => ({ value: s.subject_id, label: name(s) }))} /></Field>
            <Field label="Language"><Select value={lang} disabled={busy} onChange={(e) => setLang(e.target.value)} options={LANGS} /></Field>
          </div>
          <p className="text-xs text-ink-2">
            {kind.path === 'import_pdf'
              ? 'Answers can\'t be read from a PDF, so its questions are saved to your question bank as incomplete. Add the answers there before using them in a test.'
              : 'Questions are saved to your question bank and added to this subject. Any without an answer stay in the question bank until you finish them.'}
          </p>
        </div>
      )}
    </SidePanel>
  )
}

export function ImportQuestionsPage() {
  const [tab, setTab] = useState('DOCX import')
  const kind = IMPORT_KINDS[tab]
  const subjects = useSubjects()
  const [file, setFile] = useState(null)
  const [subjectId, setSubjectId] = useState('')
  const [lang, setLang] = useState('en')
  const [saveToDb, setSaveToDb] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const [view, setView] = useState('Cards')

  async function run() {
    if (!file) return setError('Choose a file first.')
    const body = new FormData()
    body.append(kind.field, file)
    body.append('lang', lang)
    if (subjectId) body.append('subject_id', subjectId)
    if (kind.path === 'import_pdf') body.append('save_to_db', saveToDb ? 'true' : 'false')
    setBusy(true)
    setError('')
    setResult(null)
    try {
      setResult(await request(`${QAPI}${kind.path}`, { method: 'POST', body }))
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const list = result?.data ?? result?.questions ?? []
  const message = result ? result.message || (result.saved != null ? `Found ${result.total ?? list.length} questions, saved ${result.saved}.` : `Found ${list.length} questions.`) : ''

  return (
    <>
      <PageHeader preview={false} title="Import questions" back={{ to: '/admin/questions', label: 'Question bank' }} />
      <Tabs tabs={Object.keys(IMPORT_KINDS)} value={tab} onChange={(t) => { setTab(t); setFile(null); setResult(null); setError('') }} className="mb-5" />
      <div className="grid gap-5 lg:grid-cols-[400px_1fr]">
        <Card title={`Upload ${kind.label.toLowerCase()}`}>
          <div className="grid gap-4">
            <ImportFilePicker kind={kind} file={file} onFile={setFile} />
            <Field label="Subject (optional)" hint="Imported questions are filed under this subject.">
              <Select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} options={[{ value: '', label: '—' }, ...subjects.map((s) => ({ value: s.id, label: s.title }))]} />
            </Field>
            <Field label="Language"><Select value={lang} onChange={(e) => setLang(e.target.value)} options={LANGS} /></Field>
            {kind.path === 'import_pdf' && (
              <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-brand" checked={saveToDb} onChange={(e) => setSaveToDb(e.target.checked)} />Save questions to the question bank</label>
            )}
            {error && <Notice tone="error">{error}</Notice>}
            <Button icon={Upload} onClick={run} disabled={busy || !file}>{busy ? 'Importing…' : 'Import questions'}</Button>
            <p className="text-xs text-ink-2">Imported questions without an answer key are saved unapproved, so you can finish them before using them in a test.</p>
          </div>
        </Card>
        <Card title="Imported questions" actions={list.length > 0 && <Segmented options={['Cards', 'JSON']} value={view} onChange={setView} />}>
          {message && <Notice tone="success" className="mb-3">{message} <Link to="/admin/questions" className="font-semibold underline">Open the question bank</Link></Notice>}
          {!list.length ? (
            <div className="grid min-h-60 place-items-center text-center text-sm text-ink-2">{busy ? 'Reading the file…' : 'Imported questions will appear here.'}</div>
          ) : view === 'JSON' ? (
            <pre className="max-h-[60vh] overflow-auto rounded-xl bg-page p-3 text-xs">{JSON.stringify(list, null, 2)}</pre>
          ) : (
            <div className="grid gap-2.5">
              {list.map((q, i) => <ImportedQuestion key={i} q={q} index={i} />)}
            </div>
          )}
        </Card>
      </div>
    </>
  )
}

/* ================= Passages ================= */
const PAPI = '/api/admin/passages/'

function PassageForm({ value, onChange, resetKey }) {
  const [lang, setLang] = useState(Object.keys(value.texts || {})[0] || 'en')
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
        <Field label="Title" required><Input value={value.title} onChange={(e) => onChange({ ...value, title: e.target.value })} /></Field>
        <Field label="Status"><Select value={value.status} onChange={(e) => onChange({ ...value, status: e.target.value })} options={[{ value: 'draft', label: 'Draft' }, { value: 'published', label: 'Published' }]} /></Field>
      </div>
      <div className="grid gap-1.5">
        <span className="text-sm font-semibold text-ink">Passage text</span>
        <Segmented options={LANGS.map((l) => l.label)} value={LANGS.find((l) => l.value === lang)?.label} onChange={(v) => setLang(LANGS.find((l) => l.label === v).value)} />
        <QuestionEditor key={lang} resetKey={`${resetKey}|${lang}`} value={value.texts?.[lang] || ''} onChange={(html) => onChange({ ...value, texts: { ...value.texts, [lang]: html } })} placeholder={`Passage text in ${LANGS.find((l) => l.value === lang)?.label}…`} minRows={8} />
      </div>
    </div>
  )
}

const cleanTexts = (texts) => Object.fromEntries(Object.entries(texts || {}).filter(([, v]) => hasContent(v)))

export function PassagesPage() {
  const navigate = useNavigate()
  const [text, setText] = useState('')
  const search = useDebounced(text.trim())
  const [page, setPage] = usePage(search)
  const [modal, setModal] = useState(null)
  const [draft, setDraft] = useState({ title: '', status: 'draft', texts: {} })
  const [notice, setNotice] = useState(null)
  const res = useApi(PAPI, { page, size: PAGE_SIZE, search })
  const shown = res.data ?? res.stale
  const rows = withIds(shown?.data)

  return (
    <>
      <PageHeader preview={false} title="Passages" subtitle="Shared reading passages for comprehension questions." actions={<Button icon={Plus} onClick={() => { setDraft({ title: '', status: 'draft', texts: {} }); setModal('create') }}>Create passage</Button>} />
      <PageNotice notice={notice} onClose={() => setNotice(null)} />
      <LoadError res={res} what="passages" />
      <Toolbar><SearchInput placeholder="Search by title…" value={text} onChange={(e) => setText(e.target.value)} /></Toolbar>
      <Table
        loading={res.loading}
        rows={rows}
        empty={search ? 'No passages match your search.' : 'No passages yet.'}
        pagination={{ page, pageSize: PAGE_SIZE, total: shown?.total ?? 0, onPage: setPage }}
        columns={[
          { key: 'i', label: '#', render: (r) => (page - 1) * PAGE_SIZE + rows.indexOf(r) + 1 },
          { key: 'title', label: 'Title', render: (r) => <Link to={`/admin/passages/${r.id}`} className="font-semibold hover:text-brand">{r.title || 'Untitled'}</Link> },
          { key: 'preview', label: 'Preview', mobile: false, render: (r) => <span className="line-clamp-1 max-w-sm text-ink-2">{plainText(Object.values(r.texts || {})[0]) || '—'}</span> },
          { key: 'langs', label: 'Languages', render: (r) => Object.keys(cleanTexts(r.texts)).map((k) => LANGS.find((l) => l.value === k)?.label || k.toUpperCase()).join(', ') || '—' },
          { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status === 'published' ? 'Published' : 'Draft'} /> },
          {
            key: 'a',
            label: 'Action',
            align: 'right',
            render: (r) => (
              <div className="flex justify-end">
                <IconButton icon={Pencil} label="Edit" tone="brand" onClick={() => navigate(`/admin/passages/${r.id}`)} />
                <IconButton icon={Trash2} label="Delete" tone="danger" onClick={() => setModal({ del: r })} />
              </div>
            ),
          },
        ]}
      />
      {modal === 'create' && (
        <FormModal
          title="Create passage"
          size="lg"
          submitLabel="Create passage"
          onClose={() => setModal(null)}
          onSubmit={async () => {
            if (!draft.title.trim()) throw new Error('Enter a title.')
            await request(PAPI, { method: 'POST', body: { ...draft, title: draft.title.trim(), texts: cleanTexts(draft.texts) } })
            setModal(null)
            setNotice({ tone: 'success', text: 'Passage created.' })
            res.reload()
          }}
        >
          <PassageForm value={draft} onChange={setDraft} resetKey="new" />
        </FormModal>
      )}
      {modal?.del && (
        <ConfirmModal
          title="Delete passage?"
          message={`"${modal.del.title || 'Untitled'}" will be deleted. Questions that use it keep their own copy of the text.`}
          onConfirm={async () => {
            await request(`${PAPI}${modal.del.id}`, { method: 'DELETE' })
            setModal(null)
            setNotice({ tone: 'success', text: 'Passage deleted.' })
            res.reload()
          }}
          onClose={() => setModal(null)}
        />
      )}
    </>
  )
}

export function PassageDetailPage() {
  const { id } = useParams()
  const res = useApi(`${PAPI}${id}`)
  const loaded = res.data?.results ?? res.stale?.results
  const [edit, setEdit] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  if (!loaded) return <DetailState res={res} back={{ to: '/admin/passages', label: 'Passages' }} what="this passage" icon={FileText} />
  const value = edit ?? { title: loaded.title || '', status: loaded.status || 'draft', texts: loaded.texts || {} }

  async function save() {
    if (!value.title.trim()) return setNotice({ tone: 'error', text: 'Enter a title.' })
    setBusy(true)
    try {
      await request(`${PAPI}${id}`, { method: 'PUT', body: { ...value, title: value.title.trim(), texts: cleanTexts(value.texts) } })
      setNotice({ tone: 'success', text: 'Passage saved.' })
      setEdit(null)
      res.reload()
    } catch (err) {
      setNotice({ tone: 'error', text: err.message })
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <PageHeader preview={false} title={loaded.title || 'Untitled passage'} back={{ to: '/admin/passages', label: 'Passages' }} actions={<Button icon={Save} onClick={save} disabled={busy || !edit}>{busy ? 'Saving…' : 'Save changes'}</Button>} />
      <PageNotice notice={notice} onClose={() => setNotice(null)} />
      <Card><PassageForm value={value} onChange={setEdit} resetKey={idOf(loaded._id)} /></Card>
    </>
  )
}

/* ================= AI question generator ================= */
const GAPI = '/api/admin/gemini/'

/** AI answers come as {question, options[], correct_answer | answer, type, solutions}; normalise them. */
function normalise(q) {
  const options = Array.isArray(q.options) ? q.options.map((o) => String(typeof o === 'object' && o ? (o.option ?? o.text ?? '') : o)) : []
  const ans = String(q.answer ?? q.correct_answer ?? '').trim()
  let correctSet = []
  if (options.length) {
    const byText = options.findIndex((o) => o.trim() === ans)
    if (byText >= 0) correctSet = [byText]
    else if (/^([A-Za-z]|[A-Z]{2,})$/.test(ans)) correctSet = [...new Set(ans.toUpperCase().split('').map((c) => c.charCodeAt(0) - 65))]
    else if (/^\d+$/.test(ans) && Number(ans) < options.length) correctSet = [Number(ans)]
    correctSet = correctSet.filter((i) => i >= 0 && i < options.length).sort((a, b) => a - b)
  }
  const type = options.length ? (q.type === 'maq' || correctSet.length > 1 ? 'maq' : 'mcq') : q.type === 'nat' ? 'nat' : q.type === 'subjective' ? 'subjective' : 'mcq'
  return { question: q.question || '', type, options, correctSet, correct: correctSet.length === 1 ? correctSet[0] : -1, answer: options.length ? '' : ans, solution: q.solutions || q.solution || '', category: q.category || '' }
}

/** pdfextract streams NDJSON: progress lines, then one result (or error) line. */
async function readStream(res, onProgress) {
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  let result = null
  const handle = (line) => {
    if (!line.trim()) return
    const ev = JSON.parse(line)
    if (ev.type === 'progress') onProgress(ev)
    else if (ev.type === 'error') throw new Error(ev.detail || 'Could not read this PDF.')
    else if (ev.type === 'result') result = ev
  }
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf += decoder.decode(value, { stream: true })
    const lines = buf.split('\n')
    buf = lines.pop()
    lines.forEach(handle)
  }
  handle(buf)
  if (!result) throw new Error('The connection closed before the PDF was read. Please try again.')
  return result
}

/** AI output is plain text (with $…$ math): escape it so only MathJax, not stray tags from the PDF, gets interpreted. */
const plainToHtml = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export function AiGeneratorPage() {
  const cats = useApi(`${GAPI}categories`)
  const courses = withIds(cats.stale?.courses)
  const allSubjects = withIds(cats.stale?.subjects)
  const [file, setFile] = useState(null)
  const [mode, setMode] = useState('Generate questions')
  const extract = mode === 'Extract questions'
  const [s, setS] = useState({ course: '', subject: '', count: 10, difficulty: 'medium', q_type: 'mcq', language: 'en', positive: 4, negative: 1, pages: '', instructions: '', missing: 'blank', solutions: true })
  const set = (k) => (e) => setS((p) => ({ ...p, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))
  const subjects = allSubjects.filter((x) => !s.course || x.course_id === s.course)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(null)
  const [error, setError] = useState('')
  const [warn, setWarn] = useState('')
  const [questions, setQuestions] = useState([])
  const [selected, setSelected] = useState([])
  const [saving, setSaving] = useState(false)
  const [saveNote, setSaveNote] = useState(null)
  const [newCat, setNewCat] = useState(null) // 'course' | 'subject'

  async function run() {
    if (!file) return setError('Choose a PDF first.')
    const fd = new FormData()
    fd.append('file', file)
    Object.entries({ missing_answers: s.missing, subject_id: s.subject, count: s.count, difficulty: s.difficulty, q_type: s.q_type, language: s.language, pages: s.pages.trim(), instructions: s.instructions.trim(), with_solutions: s.solutions ? '1' : '0' }).forEach(([k, v]) => fd.append(k, v))
    setBusy(true)
    setError('')
    setWarn('')
    setSaveNote(null)
    setProgress(null)
    try {
      let data
      if (extract) {
        const token = getToken()
        let res
        try {
          res = await fetch(apiUrl(`${GAPI}pdfextract`), { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: fd })
        } catch {
          throw new Error('Cannot reach the server.')
        }
        if (!res.ok) {
          const d = await res.json().catch(() => null)
          throw new Error((d && (typeof d.detail === 'string' ? d.detail : d.error)) || `Request failed (${res.status})`)
        }
        data = await readStream(res, setProgress)
      } else {
        data = await request(`${GAPI}pdfupload`, { method: 'POST', body: fd })
      }
      const list = (Array.isArray(data?.result) ? data.result : []).map(normalise)
      if (!list.length) throw new Error(extract ? 'No questions were found in this PDF. Check the page range, or use Generate for chapters and notes.' : "The AI didn't return any questions for this PDF. Try another file or different settings.")
      const notes = []
      if (data.failed_pages?.length) notes.push(`Pages ${data.failed_pages.join(', ')} couldn't be read this time. Enter them under Pages and extract again.`)
      if (data.truncated) notes.push('Some pages had more text than the AI could return at once, so a few questions may be missing.')
      setWarn(notes.join('\n'))
      setQuestions(list)
      setSelected(list.map((_, i) => i))
    } catch (err) {
      setError(err.message || 'Could not generate questions.')
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  async function save() {
    if (!s.subject) return setSaveNote({ tone: 'error', text: 'Choose a course and subject on the left (or create them with +), then save again.' })
    const idxs = [...selected].sort((a, b) => a - b)
    setSaving(true)
    setSaveNote(null)
    let saved = 0
    let unapproved = 0
    const skipped = []
    try {
      for (let i = 0; i < idxs.length; i += 100) {
        const batch = idxs.slice(i, i + 100)
        const r = await request(`${GAPI}save-to-qbank`, {
          method: 'POST',
          body: {
            subject_id: s.subject,
            difficulty: s.difficulty,
            language: s.language,
            positive_marks: Number(s.positive) || 0,
            negative_marks: Number(s.negative) || 0,
            questions: batch.map((j) => ({ question: questions[j].question, type: questions[j].type, options: questions[j].options, correct: questions[j].correct, correct_indexes: questions[j].correctSet, answer: questions[j].answer, solution: questions[j].solution })),
          },
        })
        saved += r.saved || 0
        unapproved += Array.isArray(r.unapproved) ? r.unapproved.length : r.unapproved || 0
        if (Array.isArray(r.skipped)) skipped.push(...r.skipped)
      }
      setQuestions((qs) => qs.map((q, j) => (idxs.includes(j) ? { ...q, saved: true } : q)))
      setSelected([])
      setSaveNote({ tone: 'success', text: `Saved ${plural(saved, 'question')} to your question bank.${unapproved ? ` ${unapproved} saved unapproved (no answer yet) — finish them in the question bank.` : ''}${skipped.length ? ` ${skipped.length} skipped.` : ''}` })
    } catch (err) {
      setSaveNote({ tone: 'error', text: err.message })
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <PageHeader preview={false} title="AI question generator" subtitle="Upload a PDF and let AI write new questions or extract the ones printed in it." />
      <div className="grid gap-5 xl:grid-cols-[420px_1fr]">
        <Card>
          <div className="grid gap-4">
            <label className="block cursor-pointer">
              <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => { setFile(e.target.files?.[0] || null); e.target.value = '' }} />
              <DropZone icon={FileUp} title={file ? file.name : 'Upload a PDF'} hint={file ? `${(file.size / 1048576).toFixed(1)} MB · click to choose another` : 'Chapters, notes or past papers'} />
            </label>
            <Segmented options={['Generate questions', 'Extract questions']} value={mode} onChange={setMode} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Course">
                <div className="flex gap-2">
                  <Select value={s.course} onChange={(e) => setS((p) => ({ ...p, course: e.target.value, subject: '' }))} options={[{ value: '', label: 'Choose…' }, ...courses.map((c) => ({ value: c.id, label: c.name }))]} />
                  <IconButton icon={Plus} label="New course" tone="brand" onClick={() => setNewCat('course')} />
                </div>
              </Field>
              <Field label="Subject">
                <div className="flex gap-2">
                  <Select value={s.subject} onChange={set('subject')} options={[{ value: '', label: 'Choose…' }, ...subjects.map((c) => ({ value: c.id, label: c.name }))]} />
                  <IconButton icon={Plus} label="New subject" tone="brand" onClick={() => (s.course ? setNewCat('subject') : setError('Choose a course first, then add a subject to it.'))} />
                </div>
              </Field>
              {!extract && <Field label="Number of questions"><Select value={s.count} onChange={set('count')} options={[5, 10, 15, 20, 30].map((n) => ({ value: n, label: String(n) }))} /></Field>}
              <Field label="Difficulty"><Select value={s.difficulty} onChange={set('difficulty')} options={[...DIFFICULTIES, 'mixed'].map((d) => ({ value: d, label: cap(d) }))} /></Field>
              {!extract && <Field label="Question type"><Select value={s.q_type} onChange={set('q_type')} options={[{ value: 'mcq', label: 'MCQ – single correct' }, { value: 'maq', label: 'MCQ – multiple correct' }, { value: 'truefalse', label: 'True / False' }, { value: 'nat', label: 'Numerical' }]} /></Field>}
              <Field label="Language"><Select value={s.language} onChange={set('language')} options={[{ value: 'en', label: 'English' }, { value: 'hi', label: 'Hindi' }, { value: 'bilingual', label: 'English + Hindi' }]} /></Field>
              <Field label="Marks if correct"><Input type="number" step="any" value={s.positive} onChange={set('positive')} /></Field>
              <Field label="Negative marks"><Input type="number" step="any" value={s.negative} onChange={set('negative')} /></Field>
              {extract && (
                <Field label="Missing answers" className="sm:col-span-2">
                  <Select value={s.missing} onChange={set('missing')} options={[{ value: 'blank', label: 'Leave blank (save unapproved)' }, { value: 'solve', label: 'Let the AI solve them' }]} />
                </Field>
              )}
            </div>
            <Field label="Pages (optional)"><Input value={s.pages} onChange={set('pages')} placeholder="e.g. 1-5, 8" /></Field>
            <Field label="Extra instructions (optional)"><Textarea rows={2} value={s.instructions} onChange={set('instructions')} placeholder="e.g. focus on numericals from the kinematics section" /></Field>
            <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-brand" checked={s.solutions} onChange={set('solutions')} />Include solutions</label>
            {error && <Notice tone="error" onClose={() => setError('')}>{error}</Notice>}
            <Button icon={Sparkles} onClick={run} disabled={busy || !file}>{busy ? (extract ? 'Extracting…' : 'Generating…') : extract ? 'Extract questions' : 'Generate questions'}</Button>
            {busy && progress?.total > 1 && (
              <div className="grid gap-1 text-xs text-ink-2">
                <div className="h-2 overflow-hidden rounded-full bg-page"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }} /></div>
                Read {progress.done} of {progress.total} parts of the PDF
              </div>
            )}
          </div>
        </Card>
        <Card
          title={questions.length ? `Questions (${questions.length})` : 'Generated questions'}
          actions={
            questions.length > 0 && (
              <>
                <label className="inline-flex items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4 accent-brand" checked={selected.length > 0 && selected.length === questions.filter((q) => !q.saved).length} onChange={(e) => setSelected(e.target.checked ? questions.map((q, i) => (q.saved ? -1 : i)).filter((i) => i >= 0) : [])} />
                  Select all
                </label>
                <Button size="sm" icon={Save} onClick={save} disabled={saving || !selected.length}>{saving ? 'Saving…' : `Save to question bank (${selected.length})`}</Button>
              </>
            )
          }
        >
          {warn && <Notice tone="info" className="mb-3">{warn}</Notice>}
          {saveNote && <Notice tone={saveNote.tone} className="mb-3" onClose={() => setSaveNote(null)}>{saveNote.text}</Notice>}
          {!questions.length ? (
            <div className="grid min-h-80 place-items-center text-center">
              <div>
                <div className="mx-auto mb-3 grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand"><Sparkles className="size-7" /></div>
                <b>{busy ? 'The AI is reading your PDF…' : 'Your questions will appear here'}</b>
                <p className="mt-1 text-sm text-ink-2">{busy ? 'This can take a minute for long files.' : 'Upload a PDF and press Generate.'}</p>
              </div>
            </div>
          ) : (
            <div className="grid gap-3">
              {questions.map((q, i) => (
                <div key={i} className={cx('flex gap-3 rounded-xl border p-3', selected.includes(i) ? 'border-brand/40 bg-brand-soft/30' : 'border-line', q.saved && 'opacity-60')}>
                  <input type="checkbox" className="mt-1 size-4 shrink-0 accent-brand" disabled={q.saved} checked={selected.includes(i)} onChange={(e) => setSelected(e.target.checked ? [...selected, i] : selected.filter((x) => x !== i))} aria-label={`Select question ${i + 1}`} />
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="flex gap-1"><b className="text-ink-2">Q{i + 1}.</b><Html html={plainToHtml(q.question)} className="min-w-0 whitespace-pre-line" /></div>
                    {q.options.length > 0 && (
                      <ol className="mt-2 grid gap-1 sm:grid-cols-2">{q.options.map((o, j) => <li key={j} className={cx('rounded-md px-2 py-1', q.correctSet.includes(j) ? 'bg-green-50 text-green-800' : 'bg-page/60')}><b className="mr-1">{KEYS[j]}.</b><Html as="span" html={plainToHtml(o)} /></li>)}</ol>
                    )}
                    {q.answer && <div className="mt-1.5"><b>Answer:</b> <Html as="span" html={plainToHtml(q.answer)} /></div>}
                    {q.solution && <details className="mt-1.5 text-xs text-ink-2"><summary className="cursor-pointer font-semibold">Solution</summary><Html html={plainToHtml(q.solution)} className="mt-1 whitespace-pre-line" /></details>}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <Badge tone={TYPE_TONE[q.type]}>{typeOf({ type: q.type }).label}</Badge>
                      {q.category && <Badge>{q.category}</Badge>}
                      {q.options.length > 0 && !q.correctSet.length && <Badge tone="amber">No answer — saved unapproved</Badge>}
                      {q.saved && <Badge tone="green">Saved</Badge>}
                    </div>
                  </div>
                  {!q.saved && <IconButton icon={Trash2} label="Remove" tone="danger" onClick={() => { setQuestions((qs) => qs.filter((_, j) => j !== i)); setSelected((sel) => sel.filter((x) => x !== i).map((x) => (x > i ? x - 1 : x))) }} />}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {newCat && (
        <NewCategoryModal
          type={newCat}
          courseId={s.course}
          onClose={() => setNewCat(null)}
          onCreated={(row) => {
            setNewCat(null)
            cats.reload()
            setS((p) => (newCat === 'course' ? { ...p, course: row._id, subject: '' } : { ...p, subject: row._id }))
          }}
        />
      )}
    </>
  )
}

function NewCategoryModal({ type, courseId, onClose, onCreated }) {
  const [name, setName] = useState('')
  return (
    <FormModal
      title={type === 'course' ? 'New course' : 'New subject'}
      size="sm"
      submitLabel="Create"
      onClose={onClose}
      onSubmit={async () => {
        if (!name.trim()) throw new Error('Enter a name.')
        const r = await request(`${GAPI}categories`, { method: 'POST', body: { type, name: name.trim(), course_id: type === 'subject' ? courseId : undefined } })
        onCreated(r.data)
      }}
    >
      <Field label="Name" required><Input value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder={type === 'course' ? 'e.g. JEE 2027' : 'e.g. Physics'} /></Field>
    </FormModal>
  )
}

