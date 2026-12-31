import { useState } from 'react'
import { SidePanel } from '../admin/components/ui'
import { API_URL, BACKEND_URL } from '../api/client'
import { CopyButton } from './InstituteApi'

const HOST = (API_URL || BACKEND_URL).replace(/\/+$/, '')
const BASE = `${HOST}/api/superadmin/notebook`

const METHOD = {
  GET: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  POST: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  PUT: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  DELETE: 'bg-red-50 text-red-700 ring-red-600/20',
}

// backend app/controllers/superadmin/notebookController.py
const GROUPS = [
  ['Sign in', [
    { method: 'POST', url: `${HOST}/auth/superlogin`, title: 'Get a token', hint: 'The answer’s "token" works for 10 hours. Then sign in again.', open: true, body: { email: 'YOUR_EMAIL', password: 'YOUR_PASSWORD' } },
  ]],
  ['Pages', [
    { method: 'POST', path: '/pages', title: 'Write a new page', body: { section_id: 'SECTION_ID', title: 'My note', content: '<p>Text of the note</p>' } },
    { method: 'PUT', path: '/pages/PAGE_ID', title: 'Update a page', hint: 'Send both title and content: one left out is saved as empty. A section_id moves the page.', body: { title: 'My note', content: '<p>New text</p>' } },
    { method: 'DELETE', path: '/pages/PAGE_ID', title: 'Delete a page' },
  ]],
  ['Sections', [
    { method: 'GET', path: '', title: 'Read the whole notebook', hint: 'Every section with its pages. The ids for the other calls are here.' },
    { method: 'POST', path: '/sections', title: 'Add a section', hint: 'Use a section id as parent_id to make a sub-section.', body: { name: 'Meetings', color: '#6366f1', parent_id: null } },
    { method: 'PUT', path: '/sections/SECTION_ID', title: 'Update a section', body: { name: 'Meetings', color: '#10b981' } },
    { method: 'DELETE', path: '/sections/SECTION_ID', title: 'Delete a section and its pages' },
  ]],
  ['Images', [
    { method: 'POST', path: '/upload', title: 'Upload an image', hint: 'PNG or JPG, up to 5 MB. The answer’s "file" is the URL to use in a page.', file: true },
  ]],
]

const curl = ({ method, path, url = BASE + path, body, file, open }) =>
  [
    `curl -X ${method} "${url}"`,
    !open && '-H "Authorization: Bearer YOUR_TOKEN"',
    body && '-H "Content-Type: application/json"',
    body && `-d '${JSON.stringify(body)}'`,
    file && '-F "file=@photo.png"',
  ].filter(Boolean).join(' \\\n  ')

// The same call from a web page.
const js = ({ method, path, url = BASE + path, body, file, open }) => {
  const headers = [!open && "    Authorization: 'Bearer ' + token,", body && "    'Content-Type': 'application/json',"].filter(Boolean)
  return [
    !open && "const token = 'YOUR_TOKEN'",
    file && "const form = new FormData()\nform.append('file', document.querySelector('input[type=file]').files[0])",
    `const res = await fetch('${url}', {`,
    `  method: '${method}',`,
    '  headers: {',
    ...headers,
    '  },',
    body && `  body: JSON.stringify(${JSON.stringify(body, null, 2).replace(/\n/g, '\n  ')}),`,
    file && '  body: form,',
    '})',
    'const data = await res.json()',
    "if (!res.ok) throw new Error(data.detail || 'Request failed')",
    'console.log(data)',
  ].filter(Boolean).join('\n')
}

const LANGS = { js: ['JavaScript', js], curl: ['cURL', curl] }

function Endpoint({ e, lang }) {
  const example = LANGS[lang][1](e)
  return (
    <li className="min-w-0 rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex items-center gap-2">
        <span className={`badge w-16 shrink-0 justify-center font-mono ${METHOD[e.method]}`}>{e.method}</span>
        <b className="min-w-0 flex-1 text-sm">{e.title}</b>
        <CopyButton text={example} />
      </div>
      {e.hint && <p className="mt-1 text-xs text-slate-500">{e.hint}</p>}
      <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{example}</pre>
    </li>
  )
}

/** The notebook's API endpoints with ready-to-copy requests, in a panel on the right. */
export default function NotebookApi({ onClose }) {
  const [lang, setLang] = useState('js')
  return (
    <SidePanel title="Notebook API" subtitle={BASE} onClose={onClose}>
      <p className="mb-4 text-sm text-slate-600">
        Read and write your notes from another app. Replace YOUR_TOKEN with the token from the first call. It opens the whole superadmin panel, not only the notebook, so never put it in a public page or share it.
      </p>
      <div role="group" aria-label="Example language" className="mb-4 inline-flex gap-1 rounded-lg bg-slate-200/70 p-1">
        {Object.entries(LANGS).map(([key, [label]]) => (
          <button key={key} type="button" aria-pressed={lang === key} onClick={() => setLang(key)} className={`rounded-md px-3 py-1.5 text-sm font-semibold ${lang === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>{label}</button>
        ))}
      </div>
      {lang === 'js' && <p className="mb-4 text-xs text-slate-500">Run the code in a module script or an async function. If the server’s CORS_ORIGINS setting lists domains, your page’s domain must be one of them, or the browser blocks the call.</p>}
      {GROUPS.map(([name, list]) => (
        <section key={name} className="mb-5">
          <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">{name}</h3>
          <ul className="grid gap-3">{list.map((e) => <Endpoint key={e.title} e={e} lang={lang} />)}</ul>
        </section>
      ))}
    </SidePanel>
  )
}
