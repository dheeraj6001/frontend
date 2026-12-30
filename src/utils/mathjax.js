// TeX typesetting with MathJax, loaded once, on demand, the first time some HTML contains a formula.
// mhchem adds \ce{…} for chemistry, eg. \(\ce{2H2 + O2 -> 2H2O}\).
let loading
function loadMathJax() {
  if (!loading) {
    window.MathJax = {
      loader: { load: ['[tex]/mhchem'] },
      tex: { packages: { '[+]': ['mhchem'] }, inlineMath: [['\\(', '\\)'], ['$', '$']], displayMath: [['\\[', '\\]'], ['$$', '$$']] },
      options: { skipHtmlTags: ['script', 'noscript', 'style', 'textarea', 'pre'] },
      startup: { typeset: false },
    }
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script')
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/mathjax/3.2.2/es5/tex-mml-chtml.js'
      s.async = true
      s.onload = () => window.MathJax.startup.promise.then(resolve, reject)
      s.onerror = () => {
        loading = null // try again next time
        s.remove()
        reject(new Error('Formulas could not be loaded. Check your internet connection.'))
      }
      document.head.appendChild(s)
    })
  }
  return loading
}

export const hasMath = (html) => /\\\(|\\\[|\$/.test(html || '')

// MathJax works on one element at a time: calls that overlap would replace each other's element.
let queue = Promise.resolve()
/** Typesets the TeX inside el. Resolves when done; rejects if MathJax can't be loaded. */
export function typeset(el) {
  const run = queue.then(loadMathJax).then(() => (el.isConnected ? window.MathJax.typesetPromise([el]) : undefined))
  queue = run.catch(() => {})
  return run
}
