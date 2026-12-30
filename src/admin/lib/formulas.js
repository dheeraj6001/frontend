// Formulas inside question text are kept as TeX between \(…\) or \[…\] ($…$ and $$…$$ are read too).

/** Does this HTML hold a formula worth previewing? (A lone "$" is just a price.) */
export const showsFormula = (html) => /\\\(|\\\[|\$[^$]+\$/.test(html || '')

/** The formula the cursor (a DOM range) is in: {range, kind, code, block}, or null. */
export function formulaAt(range) {
  const node = range?.startContainer
  if (node?.nodeType !== Node.TEXT_NODE) return null
  for (const m of node.data.matchAll(/\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]|\$\$([^$]+)\$\$|\$([^$]+)\$/g)) {
    if (range.startOffset <= m.index || range.startOffset >= m.index + m[0].length) continue
    const whole = document.createRange()
    whole.setStart(node, m.index)
    whole.setEnd(node, m.index + m[0].length)
    const tex = (m[1] ?? m[2] ?? m[3] ?? m[4]).trim()
    const chem = /^\\ce\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}$/.exec(tex)
    return { range: whole, kind: chem ? 'Chemistry' : 'Maths', code: chem ? chem[1] : tex, block: (m[2] ?? m[3]) !== undefined }
  }
  return null
}
