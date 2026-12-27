// Shared vocabulary of the exam report (Result page, its charts and the question table).

// How a question ended up. `color` is the chart fill; `dot` / `cell` are Tailwind classes.
export const STATUS = {
  correct: { label: 'Correct', tone: 'ok', color: '#10b981', dot: 'bg-emerald-500', cell: 'bg-emerald-500 text-white' },
  wrong: { label: 'Wrong', tone: 'bad', color: '#ef4444', dot: 'bg-red-500', cell: 'bg-red-500 text-white' },
  skipped: { label: 'Not attempted', tone: 'slate', color: '#cbd5e1', dot: 'bg-slate-300', cell: 'bg-slate-100 text-slate-500' },
  unknown: { label: 'Unavailable', tone: 'slate', color: '#e2e8f0', dot: 'bg-slate-200', cell: 'bg-slate-50 text-slate-400' },
}
export const RESULTS = ['correct', 'wrong', 'skipped']
export const statusOf = (k) => STATUS[k] || STATUS.unknown

export const LEVEL = { easy: 'Easy', medium: 'Medium', hard: 'Hard' }
export const levelLabel = (l) => LEVEL[l] || l || '—'

export const subjectOf = (q) => q.subject_name || '—'
