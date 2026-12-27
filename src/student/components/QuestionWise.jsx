import { useMemo, useState } from 'react'
import { Badge } from '../../components/Status'
import { fmtSecs as secs } from '../../utils/format'
import { RESULTS, STATUS, levelLabel, statusOf, subjectOf } from '../reportMeta'

// Question-wise analysis that stays usable for long tests (200+ questions):
// a compact grid grouped by subject, filters, and a paginated table.
// When printing, the filters are ignored and every row is shown.

const PAGE = 25
const STATUS_FILTERS = [['all', 'All'], ...RESULTS.map((k) => [k, STATUS[k].label])]

// Questions per subject and status counts, in one pass: { name: { qs, all, correct, wrong, skipped } }
function bySubject(questions) {
  const out = new Map()
  const add = (key, q) => {
    if (!out.has(key)) out.set(key, { qs: [], all: 0, correct: 0, wrong: 0, skipped: 0 })
    const g = out.get(key)
    g.qs.push(q)
    g.all += 1
    if (q.status in g) g[q.status] += 1
  }
  for (const q of questions) {
    add(subjectOf(q), q)
    add('all', q)
  }
  return out
}

export default function QuestionWise({ questions, showGrid = false }) {
  const groups = useMemo(() => bySubject(questions), [questions])
  const subjects = useMemo(() => [...groups.keys()].filter((k) => k !== 'all'), [groups])
  const [status, setStatus] = useState('all')
  // Starts on the first subject; "All subjects" is the last tab.
  const [subject, setSubject] = useState(() => (subjects.length > 1 ? subjects[0] : 'all'))
  const [level, setLevel] = useState('all')
  const [sort, setSort] = useState('n')
  const [page, setPage] = useState(0)
  const [picked, setPicked] = useState(null)

  const levels = useMemo(() => [...new Set(questions.map((q) => q.difficulty).filter(Boolean))], [questions])

  const rows = useMemo(() => {
    let r = questions.filter(
      (q) =>
        (status === 'all' || q.status === status) &&
        (subject === 'all' || subjectOf(q) === subject) &&
        (level === 'all' || q.difficulty === level),
    )
    if (sort === 'time') r = [...r].sort((a, b) => (b.time_seconds || 0) - (a.time_seconds || 0))
    if (sort === 'marks') r = [...r].sort((a, b) => (a.awarded || 0) - (b.awarded || 0))
    return r
  }, [questions, status, subject, level, sort])

  const pages = Math.max(1, Math.ceil(rows.length / PAGE))
  const cur = Math.min(page, pages - 1)
  const visible = new Set(rows.slice(cur * PAGE, cur * PAGE + PAGE).map((q) => q.n))
  const counts = groups.get(subject) || groups.get('all') || { all: 0 }
  const inRows = new Set(rows)
  const set = (fn) => (v) => { fn(v); setPage(0); setPicked(null) }

  // Clicking a grid cell shows that question in the table.
  const pick = (q) => {
    const list = groups.get(subject === 'all' ? 'all' : subjectOf(q)).qs
    setStatus('all'); setLevel('all'); setSort('n')
    setPage(Math.floor(list.indexOf(q) / PAGE))
    setPicked(q.n)
    setTimeout(() => document.getElementById(`qrow-${q.n}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
  }

  const grouped = subjects.filter((name) => subject === 'all' || name === subject).map((name) => ({ name, ...groups.get(name) }))

  return (
    <div className="space-y-5">
      {/* subject tabs */}
      {subjects.length > 1 && (
        <div className="-mx-5 flex gap-1 overflow-x-auto border-b border-slate-200 px-5 print:hidden">
          {[...subjects, 'all'].map((name) => {
            const n = groups.get(name).all
            const on = subject === name
            return (
              <button
                key={name}
                type="button"
                onClick={() => set(setSubject)(name)}
                className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap ${on ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
              >
                {name === 'all' ? 'All subjects' : name}
                <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] ${on ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-500'}`}>{n}</span>
              </button>
            )
          })}
        </div>
      )}
      {/* compact grid, one block per subject; hidden until asked for */}
      {showGrid && (
      <div className="space-y-3">
        {grouped.map((g) => (
          <div key={g.name}>
            {subjects.length > 1 && (
              <p className="mb-1.5 text-xs font-medium text-slate-600">
                {g.name}
                <span className="ml-2 font-normal text-slate-400">
                  {g.correct} correct · {g.wrong} wrong · {g.skipped} skipped
                </span>
              </p>
            )}
            <div className="grid gap-1" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(1.75rem, 1fr))' }}>
              {g.qs.map((q) => (
                <button
                  key={q.n}
                  type="button"
                  onClick={() => pick(q)}
                  title={`Q${q.n}: ${statusOf(q.status).label} · ${secs(q.time_seconds)}`}
                  className={`h-7 rounded text-[10px] font-semibold tabular-nums transition hover:ring-2 hover:ring-indigo-300 ${statusOf(q.status).cell} ${picked === q.n ? 'ring-2 ring-indigo-500' : ''}`}
                >
                  {q.n}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      )}

      {/* filters */}
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        {STATUS_FILTERS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => set(setStatus)(k)}
            className={`rounded-full border px-3 py-1 text-xs font-medium ${status === k ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
          >
            {label} {counts[k] ?? 0}
          </button>
        ))}
        <div className="ml-auto flex flex-wrap gap-2">
          {levels.length > 1 && (
            <select className="input h-8 w-auto py-0 text-xs" value={level} onChange={(e) => set(setLevel)(e.target.value)}>
              <option value="all">All levels</option>
              {levels.map((l) => <option key={l} value={l}>{levelLabel(l)}</option>)}
            </select>
          )}
          <select className="input h-8 w-auto py-0 text-xs" value={sort} onChange={(e) => set(setSort)(e.target.value)}>
            <option value="n">Sort: question no.</option>
            <option value="time">Sort: most time</option>
            <option value="marks">Sort: lowest marks</option>
          </select>
        </div>
      </div>

      {/* table */}
      <div className="-mx-5 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr>
              {['Q.', 'Subject', 'Difficulty', 'Type', 'Result'].map((h) => <th key={h} className="th">{h}</th>)}
              {['Marks', 'Awarded', 'Time'].map((h) => <th key={h} className="th text-right">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {/* every row is rendered so print shows all; off-page rows are hidden on screen */}
            {[...rows, ...questions.filter((q) => !inRows.has(q))].map((q) => {
              const show = inRows.has(q) && visible.has(q.n)
              return (
                <tr key={q.n} id={`qrow-${q.n}`} className={`break-inside-avoid ${show ? '' : 'hidden print:table-row'} ${picked === q.n ? 'bg-indigo-50' : ''}`}>
                  <td className="td font-semibold text-slate-900">{q.n}</td>
                  <td className="td">{subjectOf(q)}</td>
                  <td className="td">{levelLabel(q.difficulty)}</td>
                  <td className="td">{q.type === 'nat' ? 'Numerical' : 'MCQ'}</td>
                  <td className="td"><Badge tone={statusOf(q.status).tone}>{statusOf(q.status).label}</Badge></td>
                  <td className="td text-right tabular-nums">+{q.marks}{q.neg_marks ? ` / −${q.neg_marks}` : ''}</td>
                  <td className="td text-right font-semibold text-slate-900 tabular-nums">{q.awarded_label || '0'}</td>
                  <td className="td text-right tabular-nums">{secs(q.time_seconds)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {!rows.length && <p className="px-5 py-6 text-center text-sm text-slate-500 print:hidden">No questions match these filters.</p>}
      </div>

      {/* pagination */}
      {rows.length > PAGE && (
        <div className="flex items-center justify-between text-sm text-slate-600 print:hidden">
          <span>
            Showing {cur * PAGE + 1}–{Math.min(rows.length, cur * PAGE + PAGE)} of {rows.length}
          </span>
          <div className="flex items-center gap-1">
            <button type="button" className="btn-outline btn-sm" disabled={cur === 0} onClick={() => setPage(cur - 1)}>Previous</button>
            <span className="px-2 tabular-nums">{cur + 1} / {pages}</span>
            <button type="button" className="btn-outline btn-sm" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>Next</button>
          </div>
        </div>
      )}
    </div>
  )
}
