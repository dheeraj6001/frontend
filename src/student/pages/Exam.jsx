import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getProfile, getTestPreview, saveResponse, startTest, submitTest } from '../api'
import Icon from '../../components/Icon'
import Modal from '../../components/Modal'
import RichHtml from '../../components/RichHtml'

// The timed exam console, laid out like the computer-based tests of government
// exams: candidate bar on top, question on the left, coloured save buttons under
// it, status legend and question palette on the right.
//
// As in those exams, only the save buttons save: an option that is just picked
// (`draft`) is dropped when the candidate moves on without saving, and the
// palette always shows what is really saved.
//
// Question status follows the usual CBT model:
//   not-visited  -> never opened
//   not-answered -> opened, no answer saved
//   answered / marked / answered-marked
const LETTERS = 'ABCDEFGHIJ'
const LANG_LABELS = { en: 'English', hi: 'हिंदी' }
const optionHtml = (o) => (typeof o === 'string' ? o : o?.text ?? '')
const deadlineKey = (id) => `exam_deadline_${id}`
const hasValue = (v) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)
const isMulti = (q) => q.type === 'maq' || q.type === 'vmaq'
const TYPE_LABELS = { nat: 'Numerical', maq: 'Multiple correct', vmaq: 'Multiple correct', truefalse: 'True / False' }

function statusOf(r) {
  if (!r) return 'not-visited'
  if (r.status === 'marked_review') return hasValue(r.value) ? 'answered-marked' : 'marked'
  return hasValue(r.value) ? 'answered' : 'not-answered'
}

// The palette's shapes: grey square, red (cut below), green (cut above), violet circle, violet circle with a green dot.
const SHAPES = {
  'not-visited': 'rounded border border-slate-400 bg-gradient-to-b from-white to-slate-200 text-slate-800',
  'not-answered': 'bg-[#d63a12] text-white [clip-path:polygon(0_0,100%_0,100%_68%,78%_100%,22%_100%,0_68%)]',
  answered: 'bg-[#3f9a1f] text-white [clip-path:polygon(22%_0,78%_0,100%_32%,100%_100%,0_100%,0_32%)]',
  marked: 'rounded-full bg-[#5b3a8e] text-white',
  'answered-marked': 'rounded-full bg-[#5b3a8e] text-white',
}
const LEGEND = [
  ['not-visited', 'Not Visited'],
  ['not-answered', 'Not Answered'],
  ['answered', 'Answered'],
  ['marked', 'Marked for Review'],
  ['answered-marked', 'Answered & Marked for Review (will be considered for evaluation)'],
]

function Shape({ status, children, className = 'size-9' }) {
  return (
    <span className="relative inline-grid shrink-0">
      <span className={`grid place-items-center text-sm font-semibold ${className} ${SHAPES[status]}`}>{children}</span>
      {status === 'answered-marked' && <span aria-hidden="true" className="absolute right-0 bottom-0 size-3 rounded-full border border-white bg-[#3f9a1f]" />}
    </span>
  )
}

// The exam's square, coloured buttons.
const TONES = {
  green: 'border-[#3a8a1d] bg-[#3f9a1f] text-white hover:bg-[#35841a]',
  orange: 'border-[#c96a08] bg-[#c76607] text-white hover:bg-[#ac5806]',
  blue: 'border-[#22568c] bg-[#2a68a8] text-white hover:bg-[#22568c]',
  white: 'border-slate-400 bg-white text-slate-800 hover:bg-slate-100',
}
function ExamButton({ tone = 'white', className = '', ...props }) {
  return <button type="button" className={`rounded-sm border px-3 py-2 text-xs font-bold uppercase transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2a68a8] disabled:cursor-not-allowed disabled:opacity-50 sm:px-4 sm:text-[13px] ${TONES[tone]} ${className}`} {...props} />
}

// Sends one answer, retrying a busy/unreachable server; a 4xx can't be
// fixed by retrying, so that one is dropped rather than looping forever.
async function sendSave(payload, tries) {
  try {
    await saveResponse(payload)
  } catch (err) {
    if (err.status && err.status < 500 && err.status !== 429) return
    if (tries <= 1) throw err
    await new Promise((r) => setTimeout(r, 1000))
    return sendSave(payload, tries - 1)
  }
}

const hhmmss = (sec) => {
  const s = Math.max(0, Math.round(sec || 0))
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':')
}

const mmss = (sec) => {
  const s = Math.max(0, Math.round(sec || 0))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function countStatuses(questions, responses) {
  const c = { 'not-visited': 0, 'not-answered': 0, answered: 0, marked: 0, 'answered-marked': 0 }
  questions.forEach((q) => c[statusOf(responses[q.question_id])]++)
  return c
}

// The arrow on the side panel's edge that slides it away and back.
function PanelTab({ open, onClick, className = '' }) {
  return (
    <button type="button" onClick={onClick} aria-expanded={open} aria-label={open ? 'Hide question panel' : 'Show question panel'} title={open ? 'Hide question panel' : 'Show question panel'} className={`absolute top-1/2 right-full z-10 grid h-14 w-5 -translate-y-1/2 place-items-center rounded-l bg-slate-800 text-white hover:bg-[#2a68a8] ${className}`}>
      <Icon name={open ? 'chevronRight' : 'chevronLeft'} className="size-4" />
    </button>
  )
}

// ---------------------------------------------------------------- Instructions
function Instructions({ preview, onBegin, starting, error }) {
  const [step, setStep] = useState(1)
  const [ack, setAck] = useState(false)
  const minutes = preview.time_limit || '—'
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 dark:bg-slate-950">
      <header className="bg-[#2a68a8] px-4 py-3 text-white">
        <div className="mx-auto flex max-w-4xl items-center gap-3">
          <Link to="/student/tests" className="btn-ghost text-white hover:bg-white/15 hover:text-white" aria-label="Back to tests"><Icon name="arrowLeft" className="size-4" /></Link>
          <h1 className="min-w-0 flex-1 truncate font-semibold">{preview.test_name || 'Test'}</h1>
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6">
        <div className="card">
          <h2 className="text-lg font-semibold">{step === 1 ? 'General instructions' : 'Paper-specific instructions'}</h2>
          <p className="mb-4 text-sm text-slate-500">Please read the following carefully.</p>
          {step === 1 ? (
            <ol className="list-decimal space-y-3 pl-5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              <li>The duration of the examination is <b>{minutes}</b> minutes. The countdown timer at the top of your screen shows the time left.</li>
              <li>When the timer reaches zero, the examination ends and is submitted automatically.</li>
              <li>
                The question palette shows the status of each question:
                <ul className="mt-2 space-y-2">
                  {[
                    ['not-visited', 'You have NOT visited the question yet.'],
                    ['not-answered', 'You have NOT answered the question.'],
                    ['answered', 'You have answered the question. This will be evaluated.'],
                    ['marked', 'You have NOT answered the question but marked it for review.'],
                    ['answered-marked', 'You have answered the question and marked it for review. This will also be evaluated.'],
                  ].map(([s, text], i) => (
                    <li key={s} className="flex items-center gap-3"><Shape status={s} className="size-8 shrink-0">{i + 1}</Shape>{text}</li>
                  ))}
                </ul>
              </li>
              <li>To go to a question, click its number in the palette. This does NOT save your answer to the current question.</li>
              <li>To save your answer, click <b>Save &amp; Next</b>. To save it and also mark the question for review, click <b>Save &amp; Mark for Review</b>.</li>
              <li><b>Mark for Review &amp; Next</b> marks the question without saving a newly selected option.</li>
              <li>To change an answer, select another option. To remove it, click <b>Clear Response</b>. Click <b>Save &amp; Next</b> again after every change.</li>
            </ol>
          ) : (
            <div className="space-y-4 text-sm">
              {preview.description && <p className="text-slate-600 dark:text-slate-300">{preview.description}</p>}
              <div className="grid grid-cols-3 divide-x divide-slate-200 rounded-xl bg-slate-50 py-4 text-center dark:divide-slate-700 dark:bg-slate-800/50">
                {[['Questions', preview.total_qs], ['Maximum marks', preview.max_score], ['Duration', `${minutes} min`]].map(([l, v]) => (
                  <div key={l}><p className="text-xl font-semibold tabular-nums">{v ?? '—'}</p><p className="text-xs text-slate-500">{l}</p></div>
                ))}
              </div>
              {preview.is_negative_marking && (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">Negative marking applies: marks are deducted for wrong answers.</p>
              )}
              {preview.instructions?.code && <div className="rounded-lg border border-slate-200 p-4 whitespace-pre-wrap text-slate-700 dark:border-slate-700 dark:text-slate-300">{preview.instructions.code}</div>}
              <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                <input type="checkbox" className="mt-0.5 size-4 accent-indigo-600" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                <span>I have read and understood the instructions. I agree that I am not carrying any prohibited material and that my answers are my own.</span>
              </label>
              {error && <p className="text-red-600">{error}</p>}
            </div>
          )}
          <div className="mt-6 flex justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            {step === 2 ? <ExamButton onClick={() => setStep(1)}>&lt;&lt; Previous</ExamButton> : <span />}
            {step === 1 ? (
              <ExamButton tone="blue" onClick={() => setStep(2)}>Next &gt;&gt;</ExamButton>
            ) : (
              <ExamButton tone="green" disabled={!ack || starting} onClick={onBegin}>{starting ? 'Starting…' : 'I am ready to begin'}</ExamButton>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}

// ---------------------------------------------------------------- Console
export default function Exam() {
  const { testId } = useParams()
  const navigate = useNavigate()
  const [phase, setPhase] = useState('loading') // loading | error | instructions | exam
  const [loadError, setLoadError] = useState('')
  const [preview, setPreview] = useState(null)
  const [candidate, setCandidate] = useState('Student')
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState('')

  const [exam, setExam] = useState(null)
  const [attempt, setAttempt] = useState(null)
  const [responses, setResponses] = useState({})
  const [index, setIndex] = useState(0)
  const [lang, setLang] = useState(null)
  const [draft, setDraft] = useState(null) // the open question's answer on screen: option index, [indexes] or typed number
  const [now, setNow] = useState(() => Date.now())
  const [deadline, setDeadline] = useState(null)
  const [spent, setSpent] = useState({}) // question_id -> seconds already counted
  const [enteredAt, setEnteredAt] = useState(null) // when the open question was opened
  const [paletteOpen, setPaletteOpen] = useState(false) // small screens: slides over the question
  const [panelOpen, setPanelOpen] = useState(true) // large screens: sits beside the question
  const [paperOpen, setPaperOpen] = useState(false)
  const [instrOpen, setInstrOpen] = useState(false)
  const [submitOpen, setSubmitOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [timeUp, setTimeUp] = useState(false)
  const [saveWarning, setSaveWarning] = useState(false)

  const unsaved = useRef({}) // question_id -> latest payload not yet on the server
  const saveChain = useRef(Promise.resolve())
  const scroller = useRef(null)
  const autoSubmitted = useRef(false)
  const opened = useRef(false)

  // ---- load preview + candidate name
  useEffect(() => {
    getTestPreview(testId)
      .then((r) => {
        setPreview(r.results)
        document.title = `${r.results.test_name || 'Exam'} | Student`
        setPhase('instructions')
      })
      .catch((err) => {
        setLoadError(err.message || 'Could not load this test.')
        setPhase('error')
      })
    getProfile()
      .then((r) => {
        const p = r.profile || {}
        setCandidate(`${p.firstname || ''} ${p.lastname || ''}`.trim() || p.email || 'Student')
      })
      .catch(() => {})
  }, [testId])

  const questions = useMemo(() => {
    if (!exam) return []
    return (exam.sections || []).flatMap((s, sIdx) =>
      (s.questions || []).map((q) => ({ ...q, subjectIndex: sIdx, subjectName: s.subjects?.subject_name || `Subject ${sIdx + 1}` })),
    )
  }, [exam])
  const q = questions[index]

  // ---- saving: one at a time, in order; failures retried on the next flush
  const flushSaves = useCallback(() => {
    saveChain.current = saveChain.current.then(async () => {
      for (const qid of Object.keys(unsaved.current)) {
        const payload = unsaved.current[qid]
        try {
          await sendSave(payload, 3)
          if (unsaved.current[qid] === payload) delete unsaved.current[qid]
        } catch {
          // stays queued
        }
      }
      setSaveWarning(Object.keys(unsaved.current).length > 0)
    })
    return saveChain.current
  }, [])

  const queueSave = useCallback(
    (payload) => {
      unsaved.current[payload.question_id] = payload
      return flushSaves()
    },
    [flushSaves],
  )

  // ---- per-question time
  // Seconds on a question: what's been counted, plus the current viewing.
  const timeOn = useCallback(
    (qid, at) => (spent[qid] || 0) + (enteredAt && q?.question_id === qid ? Math.round((at - enteredAt) / 1000) : 0),
    [spent, enteredAt, q],
  )
  const foldTime = useCallback(() => {
    if (!q || enteredAt == null) return
    const t = timeOn(q.question_id, Date.now())
    setSpent((s) => ({ ...s, [q.question_id]: t }))
    setEnteredAt(null)
  }, [q, enteredAt, timeOn])

  // ---- navigation
  const goTo = useCallback(
    (i) => {
      if (i < 0 || i >= questions.length) return
      foldTime()
      const next = questions[i]
      if (!responses[next.question_id]) {
        // Opening a question turns it from "not visited" to "not answered",
        // and that visit is saved so it survives a refresh.
        const t = spent[next.question_id] || 0
        const entry = { value: null, status: 'skipped', time_spent: t }
        queueSave({ attempt_id: attempt._id, question_id: next.question_id, ...entry })
        setResponses((prev) => (prev[next.question_id] ? prev : { ...prev, [next.question_id]: entry }))
      }
      setDraft(responses[next.question_id]?.value ?? null)
      setEnteredAt(Date.now())
      setIndex(i)
      setPaletteOpen(false)
      if (i !== index) scroller.current?.scrollTo({ top: 0 })
    },
    [questions, responses, spent, foldTime, queueSave, attempt, index],
  )

  // ---- start
  async function begin() {
    setStarting(true)
    setStartError('')
    try {
      const r = await startTest(testId)
      const att = r.attempt
      const saved = att.responses || {}
      setSpent(Object.fromEntries(Object.entries(saved).filter(([, v]) => v.time_spent).map(([qid, v]) => [qid, v.time_spent])))
      let stored = null
      try {
        stored = parseInt(localStorage.getItem(deadlineKey(att._id)), 10)
      } catch {
        // private mode
      }
      const end = stored || Date.now() + (r.results.time_limit || 60) * 60 * 1000
      setDeadline(end)
      try {
        localStorage.setItem(deadlineKey(att._id), String(end))
      } catch {
        // private mode: the timer still runs for this page
      }
      setResponses(saved)
      setAttempt(att)
      setExam(r.results)
      setPhase('exam')
    } catch (err) {
      setStartError(err.message || 'Could not start this test.')
    } finally {
      setStarting(false)
    }
  }

  // First question once the paper is in.
  useEffect(() => {
    if (phase === 'exam' && questions.length && !opened.current) {
      opened.current = true
      goTo(0)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, questions.length])

  // ---- clock
  useEffect(() => {
    if (phase !== 'exam') return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [phase])

  const remaining = deadline ? Math.max(0, Math.floor((deadline - now) / 1000)) : 0

  // ---- answering
  const savedValue = () => responses[q.question_id]?.value ?? null
  const givenValue = () => {
    if (!hasValue(draft)) return null
    if (q.type !== 'nat') return draft
    const n = parseFloat(draft)
    return Number.isNaN(n) ? null : n
  }
  function persist(value, status) {
    const t = timeOn(q.question_id, Date.now())
    setResponses((prev) => ({ ...prev, [q.question_id]: { value, status, time_spent: t } }))
    queueSave({ attempt_id: attempt._id, question_id: q.question_id, value, status, time_spent: t })
  }
  const afterSave = () => index < questions.length - 1 && goTo(index + 1)
  function saveAndNext() {
    const value = givenValue()
    persist(value, hasValue(value) ? 'answered' : 'skipped')
    afterSave()
  }
  function saveAndMark() {
    persist(givenValue(), 'marked_review')
    afterSave()
  }
  // Marks only: an answer saved earlier stays, a newly picked option isn't saved.
  function markAndNext() {
    const value = savedValue()
    persist(value, 'marked_review')
    setDraft(value)
    afterSave()
  }
  function clearResponse() {
    setDraft(null)
    persist(null, 'skipped')
  }
  function selectOption(i) {
    if (!isMulti(q)) return setDraft(i)
    setDraft((d) => {
      const picked = Array.isArray(d) ? d : hasValue(d) ? [d] : []
      return picked.includes(i) ? picked.filter((x) => x !== i) : [...picked, i].sort((a, b) => a - b)
    })
  }

  // ---- submit
  const doSubmit = useCallback(
    async (auto) => {
      foldTime()
      setSubmitting(true)
      setSubmitError('')
      try {
        await flushSaves()
        if (Object.keys(unsaved.current).length) throw new Error('unsaved')
        await submitTest({ attempt_id: attempt._id, time_spent: 0 })
        try {
          localStorage.removeItem(deadlineKey(attempt._id))
        } catch {
          // ignore
        }
        navigate(`/student/results/${attempt._id}`, { replace: true })
      } catch (err) {
        setSubmitting(false)
        setSubmitError(
          err.message === 'unsaved'
            ? 'Some of your answers could not be saved yet. Check your connection and try again.'
            : auto
              ? 'Time is up, but the test could not be submitted. Check your connection and try again.'
              : 'Could not submit the test. Check your connection and try again.',
        )
      }
    },
    [attempt, flushSaves, foldTime, navigate],
  )

  useEffect(() => {
    if (phase === 'exam' && deadline && remaining <= 0 && !autoSubmitted.current) {
      autoSubmitted.current = true
      setTimeUp(true)
      setSubmitOpen(true)
      doSubmit(true)
    }
  }, [phase, deadline, remaining, doSubmit])

  // Leaving mid-test (back button, closing the tab) should be deliberate.
  useEffect(() => {
    if (phase !== 'exam') return
    const warn = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [phase])

  // ---------------------------------------------------------------- render
  if (phase === 'loading') return <div className="grid min-h-screen place-items-center text-sm text-slate-500">Loading test…</div>
  if (phase === 'error')
    return (
      <div className="grid min-h-screen place-items-center p-6">
        <div className="card max-w-md text-center">
          <Icon name="alert" className="mx-auto mb-3 size-10 text-red-500" />
          <p className="font-semibold">Couldn&apos;t open this test</p>
          <p className="mt-1 text-sm text-slate-500">{loadError}</p>
          <Link className="btn-outline mt-5" to="/student/tests">Back to tests</Link>
        </div>
      </div>
    )
  if (phase === 'instructions') return <Instructions preview={preview} onBegin={begin} starting={starting} error={startError} />
  if (!q) return <div className="grid min-h-screen place-items-center text-sm text-slate-500">This test has no questions.</div>

  const sectionQs = questions.filter((x) => x.subjectIndex === q.subjectIndex)
  const posInSection = sectionQs.indexOf(q) + 1
  const counts = countStatuses(questions, responses)
  const langs = Object.keys(q.questionData || {})
  // The chosen language sticks across questions while the question has it.
  const shownLang = langs.includes(lang) ? lang : langs.includes('en') ? 'en' : exam.lang && langs.includes(exam.lang) ? exam.lang : langs[0]
  const block = q.questionData?.[shownLang] || Object.values(q.questionData || {})[0] || {}
  const multi = isMulti(q)
  const unsavedPick = JSON.stringify(givenValue()) !== JSON.stringify(savedValue())
  const low = remaining < 300

  const openSubmit = () => {
    setPaletteOpen(false)
    setSubmitOpen(true)
  }

  const palette = (
    <div className="flex h-full flex-col bg-white">
      <ul className="m-3 grid grid-cols-2 gap-x-2 gap-y-2.5 border border-dashed border-slate-500 p-3 text-xs">
        {LEGEND.map(([s, label]) => (
          <li key={s} className={`flex items-center gap-2 ${s === 'answered-marked' ? 'col-span-2' : ''}`}>
            <Shape status={s} className="size-8 text-xs">{counts[s]}</Shape>
            {label}
          </li>
        ))}
      </ul>
      <p className="bg-[#2a68a8] px-4 py-2 text-sm font-bold text-white">{q.subjectName}</p>
      <div className="min-h-0 flex-1 overflow-y-auto bg-[#e5f1fb] p-3">
        <p className="mb-2 text-sm font-bold">Choose a Question</p>
        <div className="grid grid-cols-5 justify-items-center gap-x-1 gap-y-2.5">
          {sectionQs.map((x, i) => {
            const gi = questions.indexOf(x)
            const st = statusOf(responses[x.question_id])
            return (
              <button key={x.question_id} type="button" onClick={() => goTo(gi)} aria-current={gi === index ? 'true' : undefined} aria-label={`Question ${i + 1}, ${st.replace('-', ' ')}`} title={`Time spent: ${mmss(timeOn(x.question_id, now))}`} className={`rounded p-0.5 ${gi === index ? 'outline-2 outline-[#2a68a8]' : ''}`}>
                <Shape status={st} className="size-10">{String(i + 1).padStart(2, '0')}</Shape>
              </button>
            )
          })}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 border-t border-slate-300 p-3">
        <ExamButton onClick={() => setPaperOpen(true)}>Question Paper</ExamButton>
        <ExamButton onClick={() => setInstrOpen(true)}>Instructions</ExamButton>
        <ExamButton tone="green" className="col-span-2 lg:hidden" onClick={openSubmit}>Submit</ExamButton>
      </div>
    </div>
  )

  const unanswered = counts['not-answered'] + counts['not-visited'] + counts.marked

  return (
    <div className="fixed inset-0 flex flex-col bg-white font-[Arial,Helvetica,sans-serif] text-slate-900">
      {/* Candidate bar */}
      <header className="flex items-center gap-3 border-b-2 border-[#f08a1d] px-3 py-2 sm:gap-4 sm:px-4">
        <span className="hidden h-20 w-16 shrink-0 place-items-center border border-slate-400 bg-slate-100 text-slate-400 sm:grid"><Icon name="user" className="size-10" /></span>
        <dl className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-xs sm:text-sm [&_dd]:truncate [&_dd]:font-bold [&_dd]:text-[#c25e00] [&_dt]:whitespace-nowrap">
          <dt className="hidden sm:block">Candidate Name</dt><dd className="hidden sm:block">: {candidate}</dd>
          <dt>Exam Name</dt><dd title={exam.test_name}>: {exam.test_name || 'Test'}</dd>
          <dt>Subject Name</dt><dd>: {q.subjectName}</dd>
          <dt className="self-center">Remaining Time</dt>
          <dd>: <span role="timer" aria-label="Time left" className={`inline-block rounded-full px-3 py-0.5 text-white tabular-nums ${low ? 'animate-pulse bg-red-600' : 'bg-[#2a68a8]'}`}>{hhmmss(remaining)}</span></dd>
        </dl>
        {langs.length > 1 && (
          <label className="flex shrink-0 flex-col gap-1 text-xs">
            <span className="hidden sm:block">Choose Language</span>
            <select className="border border-slate-400 bg-white px-2 py-1.5 text-sm" value={shownLang || ''} onChange={(e) => setLang(e.target.value)} aria-label="Question language">
              {langs.map((l) => <option key={l} value={l}>{LANG_LABELS[l] || l.toUpperCase()}</option>)}
            </select>
          </label>
        )}
        <button type="button" className="flex shrink-0 flex-col items-center rounded border border-slate-400 px-2 py-1 lg:hidden" onClick={() => setPaletteOpen(true)} aria-label="Open question palette">
          <Icon name="list" className="size-5" />
          <span className="text-xs tabular-nums">{counts.answered + counts['answered-marked']}/{questions.length}</span>
        </button>
      </header>

      {/* Sections */}
      <nav className="flex shrink-0 overflow-x-auto border-b border-slate-300 bg-slate-100" aria-label="Sections">
        {exam.sections.map((s, i) => {
          const c = countStatuses(questions.filter((x) => x.subjectIndex === i), responses)
          const first = questions.findIndex((x) => x.subjectIndex === i)
          return (
            <button
              key={i}
              type="button"
              onClick={() => goTo(first)}
              aria-current={i === q.subjectIndex ? 'true' : undefined}
              title={LEGEND.map(([k, label]) => `${label.split(' (')[0]}: ${c[k]}`).join('\n')}
              className={`shrink-0 border-r border-slate-300 px-4 py-2 text-sm font-bold whitespace-nowrap ${i === q.subjectIndex ? 'bg-[#2a68a8] text-white' : 'text-[#22568c] hover:bg-white'}`}
            >
              {s.subjects?.subject_name || `Subject ${i + 1}`}
            </button>
          )
        })}
      </nav>

      <div className="flex min-h-0 flex-1">
        <section className="flex min-w-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-300 px-4 py-2 text-xs sm:text-sm">
            <h1 className="text-base font-bold">Question {posInSection}:</h1>
            <span className="ml-auto">Type: <b>{TYPE_LABELS[q.type] || 'MCQ'}</b></span>
            <span>Marks: <b className="text-[#35841a]">+{q.marks}</b> <b className="text-red-700">−{q.negative || 0}</b></span>
            <span className="tabular-nums">Time: <b>{mmss(timeOn(q.question_id, now))}</b></span>
          </div>

          <div ref={scroller} className="flex-1 overflow-y-auto px-4 py-4 sm:px-6">
            {saveWarning && (
              <p className="mb-4 border border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Some answers haven&apos;t reached the server yet. They&apos;ll be retried automatically; check your connection.
              </p>
            )}
            <RichHtml html={block.question} className="mb-5 text-base leading-relaxed" />
            {q.type === 'nat' ? (
              <input type="number" step="any" inputMode="decimal" className="w-full max-w-xs border border-slate-500 px-3 py-2 text-lg" placeholder="Enter your answer" aria-label="Your answer" value={draft ?? ''} onChange={(e) => setDraft(e.target.value)} />
            ) : (
              <div className="space-y-1" role={multi ? 'group' : 'radiogroup'} aria-label="Options">
                {multi && <p className="mb-2 text-sm font-bold">Select all the correct options.</p>}
                {(block.options || []).map((o, i) => (
                  <label key={i} className="flex cursor-pointer items-start gap-3 px-2 py-2 hover:bg-[#e5f1fb]">
                    <input type={multi ? 'checkbox' : 'radio'} name={`opt-${q.question_id}`} className="mt-1 size-4 shrink-0 accent-[#2a68a8]" checked={Array.isArray(draft) ? draft.includes(i) : draft === i} onChange={() => selectOption(i)} />
                    <span className="font-bold">{LETTERS[i] || i + 1}.</span>
                    <RichHtml html={optionHtml(o)} className="min-w-0 flex-1" />
                  </label>
                ))}
              </div>
            )}
            {unsavedPick && <p className="mt-4 text-sm font-bold text-[#c25e00]">Not saved yet. Click Save &amp; Next to save this answer.</p>}
          </div>

          <footer className="shrink-0">
            <div className="grid grid-cols-2 gap-2 border-t border-slate-300 px-3 py-2.5 sm:flex sm:flex-wrap sm:px-4">
              <ExamButton tone="green" onClick={saveAndNext}>Save &amp; Next</ExamButton>
              <ExamButton onClick={clearResponse}>Clear Response</ExamButton>
              <ExamButton tone="orange" onClick={saveAndMark}>Save &amp; Mark for Review</ExamButton>
              <ExamButton tone="blue" onClick={markAndNext}>Mark for Review &amp; Next</ExamButton>
            </div>
            <div className="flex gap-2 border-t border-slate-300 bg-slate-200 px-3 py-2.5 sm:px-4">
              <ExamButton disabled={index === 0} onClick={() => goTo(index - 1)}>&lt;&lt; Back</ExamButton>
              <ExamButton disabled={index === questions.length - 1} onClick={() => goTo(index + 1)}>Next &gt;&gt;</ExamButton>
              <ExamButton tone="green" className="ml-auto" onClick={openSubmit}>Submit</ExamButton>
            </div>
          </footer>
        </section>

        <aside className={`relative hidden shrink-0 border-l border-slate-300 transition-[width] duration-200 lg:block ${panelOpen ? 'w-88' : 'w-0'}`}>
          <PanelTab open={panelOpen} onClick={() => setPanelOpen((v) => !v)} />
          <div className="h-full overflow-hidden" inert={!panelOpen}><div className="h-full w-88">{palette}</div></div>
        </aside>
      </div>

      {paletteOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setPaletteOpen(false)} />
          <aside className="absolute inset-y-0 right-0 w-80 max-w-[90vw] bg-white shadow-xl"><PanelTab open onClick={() => setPaletteOpen(false)} />{palette}</aside>
        </div>
      )}

      <Modal open={paperOpen} onClose={() => setPaperOpen(false)} title="Question paper" size="lg">
        {exam.sections.map((s, sIdx) => (
          <div key={sIdx} className="mb-6">
            <h3 className="mb-3 rounded bg-slate-100 px-3 py-1.5 text-sm font-semibold dark:bg-slate-800">{s.subjects?.subject_name || `Subject ${sIdx + 1}`}</h3>
            {questions.filter((x) => x.subjectIndex === sIdx).map((x, i) => {
              const b = x.questionData?.[shownLang] || Object.values(x.questionData || {})[0] || {}
              return (
                <div key={x.question_id} className="mb-4 flex gap-3 border-b border-slate-100 pb-4 text-sm dark:border-slate-800">
                  <b className="shrink-0">Q.{i + 1}</b>
                  <RichHtml html={b.question} className="min-w-0 flex-1" />
                </div>
              )
            })}
          </div>
        ))}
      </Modal>

      <Modal open={instrOpen} onClose={() => setInstrOpen(false)} title="Instructions">
        <p className="text-sm whitespace-pre-wrap text-slate-700 dark:text-slate-300">{preview?.instructions?.code || 'No instructions provided for this test.'}</p>
      </Modal>

      <Modal
        open={submitOpen}
        onClose={() => !timeUp && !submitting && setSubmitOpen(false)}
        title={timeUp ? 'Time is up' : 'Exam Summary'}
        size="lg"
        footer={
          <>
            {!timeUp && <ExamButton disabled={submitting} onClick={() => setSubmitOpen(false)}>Back to exam</ExamButton>}
            <ExamButton tone="green" disabled={submitting} onClick={() => doSubmit(timeUp)}>{submitting ? 'Submitting…' : submitError ? 'Try again' : 'Submit'}</ExamButton>
          </>
        }
      >
        <p className="mb-4 text-sm text-slate-500">{timeUp ? 'Your test is being submitted.' : "You won't be able to change your answers after submitting."}</p>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-center text-xs sm:text-sm [&_td]:border [&_td]:border-slate-300 [&_td]:p-2 [&_th]:border [&_th]:border-slate-300 [&_th]:p-2">
            <thead className="bg-[#2a68a8] text-white">
              <tr>{['Section', 'Questions', 'Answered', 'Not Answered', 'Marked for Review', 'Answered & Marked', 'Not Visited'].map((h) => <th key={h}>{h}</th>)}</tr>
            </thead>
            <tbody className="tabular-nums">
              {[...exam.sections.map((s, i) => [s.subjects?.subject_name || `Subject ${i + 1}`, questions.filter((x) => x.subjectIndex === i)]), ...(exam.sections.length > 1 ? [['Total', questions]] : [])].map(([name, list], i) => {
                const c = countStatuses(list, responses)
                return (
                  <tr key={i} className={name === 'Total' ? 'bg-slate-100 font-bold' : ''}>
                    <td className="text-left">{name}</td><td>{list.length}</td><td>{c.answered}</td><td>{c['not-answered']}</td><td>{c.marked}</td><td>{c['answered-marked']}</td><td>{c['not-visited']}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {unsavedPick && !submitting && <p className="mt-3 text-sm font-bold text-[#c25e00]">The answer on your current question isn&apos;t saved, so it won&apos;t be counted. Go back and click Save &amp; Next to keep it.</p>}
        {unanswered > 0 && !timeUp && <p className="mt-3 text-sm text-amber-700 dark:text-amber-400">{unanswered === 1 ? '1 question has' : `${unanswered} questions have`} no answer yet.</p>}
        {submitError && <p className="mt-3 text-sm text-red-600">{submitError}</p>}
      </Modal>
    </div>
  )
}
