import DOMPurify from 'dompurify'
import { useEffect, useMemo, useRef } from 'react'

import { hasMath, typeset } from '../utils/mathjax'

// Renders HTML authored in the admin panel (questions, solutions, blog posts),
// sanitised with DOMPurify, and typesets any TeX in it with MathJax
// (utils/mathjax.js).
const FORBID = ['style', 'form', 'input', 'button', 'iframe', 'object', 'embed']

export default function RichHtml({ html, className = '', as: Tag = 'div' }) {
  const ref = useRef(null)
  const clean = useMemo(() => DOMPurify.sanitize(String(html || ''), { FORBID_TAGS: FORBID }), [html])
  useEffect(() => {
    if (ref.current && hasMath(clean)) typeset(ref.current).catch(() => {})
  }, [clean])
  return <Tag ref={ref} className={`rich ${className}`} dangerouslySetInnerHTML={{ __html: clean }} />
}
