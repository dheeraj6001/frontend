// Dialog for writing a maths formula (TeX) or a chemical formula / equation (mhchem's \ce{…}).
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { typeset } from '../../utils/mathjax'
import { useDebounced } from '../lib/hooks'
import { Button, Modal, Segmented, cx } from './ui'

// [button label, TeX to insert, title]. "|" is where the cursor (or the selected text) goes.
const MATHS = [
  ['a/b', '\\frac{|}{}', 'Fraction'],
  ['x²', '^{|}', 'Power'],
  ['x₂', '_{|}', 'Subscript'],
  ['√x', '\\sqrt{|}', 'Square root'],
  ['ⁿ√x', '\\sqrt[n]{|}', 'nth root'],
  ['∫', '\\int_{|}^{} \\, dx', 'Integral'],
  ['∑', '\\sum_{|}^{}', 'Sum'],
  ['lim', '\\lim_{x \\to |}', 'Limit'],
  ['d/dx', '\\frac{d}{dx}\\left(|\\right)', 'Derivative'],
  ['( )', '\\left(|\\right)', 'Brackets that grow'],
  ['|x|', '\\left\\lvert | \\right\\rvert', 'Modulus'],
  ['Vector', '\\vec{|}', 'Vector'],
  ['Matrix', '\\begin{bmatrix} | & b \\\\ c & d \\end{bmatrix}', '2 × 2 matrix'],
  ['Cases', '\\begin{cases} | & x \\ge 0 \\\\ -x & x < 0 \\end{cases}', 'Piecewise function'],
  ['sin', '\\sin |', 'Sine'],
  ['cos', '\\cos |', 'Cosine'],
  ['tan', '\\tan |', 'Tangent'],
  ['log', '\\log_{|}', 'Logarithm'],
  ...Object.entries({ 'π': 'pi', 'θ': 'theta', 'α': 'alpha', 'β': 'beta', 'λ': 'lambda', 'μ': 'mu', 'ω': 'omega', 'Δ': 'Delta', 'Ω': 'Omega', '×': 'times', '÷': 'div', '±': 'pm', '≤': 'le', '≥': 'ge', '≠': 'ne', '≈': 'approx', '∞': 'infty', '→': 'to', '∈': 'in', '∠': 'angle', '°': '^\\circ' }).map(([label, tex]) => [label, `${tex.startsWith('^') ? tex : `\\${tex}`} |`, label === '°' ? 'Degree' : tex]),
]
const CHEMISTRY = [
  ['→', ' -> |', 'Gives'],
  ['⇌', ' <=> |', 'Reversible reaction'],
  ['→ with text', ' ->[|] ', 'Text above the arrow'],
  ['→ heat', ' ->[\\Delta] |', 'Heat above the arrow'],
  ['↑ gas', ' ^ |', 'Gas given off'],
  ['↓ solid', ' v |', 'Precipitate'],
  ['Charge +', '^{|+}', 'Positive ion, eg. Fe^{3+}'],
  ['Charge −', '^{|-}', 'Negative ion, eg. SO4^{2-}'],
  ['Isotope', '^{14}_{6}|', 'Mass and atomic number'],
  ['Single bond', '-|', 'eg. CH3-CH3'],
  ['Double bond', '=|', 'eg. CH2=CH2'],
  ['Triple bond', '#|', 'eg. CH#CH'],
  ['(s)', '(s) |', 'Solid'],
  ['(l)', '(l) |', 'Liquid'],
  ['(g)', '(g) |', 'Gas'],
  ['(aq)', '(aq) |', 'Dissolved in water'],
]
const KINDS = {
  Maths: { buttons: MATHS, label: 'Formula', placeholder: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}' },
  Chemistry: { buttons: CHEMISTRY, label: 'Chemical formula or equation', placeholder: '2H2 + O2 -> 2H2O' },
}

/** Shows TeX typeset; says when it can't be read. */
function Preview({ tex }) {
  const ref = useRef(null)
  const [problem, setProblem] = useState('')
  useEffect(() => {
    const el = ref.current
    let current = true
    el.textContent = `\\[${tex}\\]`
    typeset(el).then(
      () => {
        if (!current) return
        const bad = el.querySelector('[data-mjx-error]')
        // With an unclosed { MathJax doesn't take it for a formula at all.
        setProblem(bad ? `This formula has a mistake: ${bad.getAttribute('data-mjx-error')}` : el.querySelector('mjx-container') ? '' : "This formula isn't finished: check that every { has a }.")
      },
      (err) => current && setProblem(err.message),
    )
    return () => { current = false }
  }, [tex])
  return (
    <>
      <div ref={ref} className="overflow-x-auto text-lg" />
      {problem && <p role="status" className="text-center text-xs text-amber-700">{problem}</p>}
    </>
  )
}

/** start: {kind, code, block} to open with. onInsert(tex): the TeX with its delimiters, \(…\) or \[…\]. */
export default function FormulaDialog({ start, editing, onInsert, onClose }) {
  const [kind, setKind] = useState(start.kind)
  const [code, setCode] = useState(start.code)
  const [block, setBlock] = useState(start.block)
  const input = useRef(null)
  const cursor = useRef(null) // where the cursor goes once an inserted snippet is in the box
  useLayoutEffect(() => {
    if (cursor.current === null) return
    input.current.focus()
    input.current.setSelectionRange(cursor.current, cursor.current)
    cursor.current = null
  }, [code])
  // Pasted with its delimiters ($…$, \(…\), \[…\]): they are added on insert.
  const bare = code.trim().replace(/^(\$\$?|\\\(|\\\[)([\s\S]*?)(\$\$?|\\\)|\\\])$/, '$2').trim()
  const tex = kind === 'Chemistry' && bare && !bare.startsWith('\\ce{') ? `\\ce{${bare}}` : bare
  const shown = useDebounced(tex, 250)

  function put(snippet) {
    const el = input.current
    const { selectionStart: a, selectionEnd: b } = el
    const cut = snippet.lastIndexOf('|')
    const before = code.slice(0, a) + snippet.slice(0, cut) + code.slice(a, b)
    setCode(before + snippet.slice(cut + 1) + code.slice(b))
    cursor.current = before.length
  }
  const insert = () => tex && onInsert(block ? `\\[${tex}\\]` : `\\(${tex}\\)`)

  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title={editing ? 'Edit formula' : 'Insert formula'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={insert} disabled={!tex}>{editing ? 'Update' : 'Insert'}</Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Segmented options={Object.keys(KINDS)} value={kind} onChange={setKind} />
        <div className="flex flex-wrap gap-1.5">
          {KINDS[kind].buttons.map(([label, snippet, title]) => (
            <button key={title} type="button" title={title} aria-label={title} onClick={() => put(snippet)} className="grid h-9 min-w-9 place-items-center rounded-lg border border-line px-2 text-sm font-medium hover:border-brand/40 hover:bg-brand-soft hover:text-brand">{label}</button>
          ))}
        </div>
        <label className="grid gap-1.5">
          <span className="text-[13px] font-semibold">{KINDS[kind].label}</span>
          <textarea
            ref={input}
            autoFocus
            rows={3}
            value={code}
            spellCheck={false}
            placeholder={KINDS[kind].placeholder}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) insert()
              if (e.key === 'Escape') { e.stopPropagation(); onClose() }
            }}
            className="w-full rounded-xl border border-line px-3 py-2.5 font-mono text-sm outline-none focus:border-brand focus:ring-4 focus:ring-brand/10"
          />
          {kind === 'Chemistry' && <span className="text-xs text-ink-2">Type it plainly, eg. H2SO4 or CaCO3 -&gt; CaO + CO2 ^. Small numbers are set for you.</span>}
        </label>
        <div className={cx('grid min-h-24 place-content-center rounded-xl bg-page p-3', !shown && 'text-sm text-ink-2')}>
          {shown ? <Preview tex={shown} /> : 'The formula will appear here.'}
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={block} onChange={(e) => setBlock(e.target.checked)} className="size-4 accent-brand" />Put it on its own line</label>
      </div>
    </Modal>
  )
}
