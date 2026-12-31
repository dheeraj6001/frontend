import { Eye, EyeOff, NotebookPen } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Field, Input, Notice, cx } from '../admin/components/ui'
import { request } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { startGoogle, takeGoogleReturn } from './google'

// The index tabs on the cover, in the colours a new notebook starts with.
const TABS = [['Physics', '#6366f1'], ['Maths', '#10b981'], ['Revision', '#f59e0b'], ['To do', '#ef4444']]

const GoogleLogo = () => (
  <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
    <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.5 5.5 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.2 3.5-8.8Z" />
    <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3a7.2 7.2 0 0 1-10.8-3.8h-4v3.1A12 12 0 0 0 12 24Z" />
    <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" />
    <path fill="#EA4335" d="M12 4.8c1.8 0 3.4.6 4.6 1.8L20 3.2A12 12 0 0 0 1.3 6.6l4 3.1A7.2 7.2 0 0 1 12 4.8Z" />
  </svg>
)

/** /notebook when nobody is signed in: log in or sign up, by email or with Google (backend NotebookAuthService). */
export default function SignIn() {
  const { startSession } = useAuth()
  const [google] = useState(takeGoogleReturn)
  const [mode, setMode] = useState('login')
  const [f, setF] = useState({ name: '', email: '', password: '' })
  const [show, setShow] = useState(false)
  const [error, setError] = useState(google?.error || '')
  const [busy, setBusy] = useState(false)
  const signup = mode === 'signup'
  const set = (key) => (e) => setF((p) => ({ ...p, [key]: e.target.value }))

  useEffect(() => {
    if (google?.token) startSession('student', google)
  }, [google, startSession])

  async function submit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    const site = window.location.host
    try {
      const res = signup
        ? await request('/auth/notebook/signup', { method: 'POST', body: { name: f.name.trim(), email: f.email.trim(), password: f.password, site } })
        : await request('/auth/notebook/login', { method: 'POST', body: { username: f.email.trim(), password: f.password, site } })
      startSession(res.role || 'student', res) // an institute's login works here too
    } catch (err) {
      setError(err.status === 401 ? 'Wrong email, mobile or password.' : err.message)
      setBusy(false)
    }
  }

  function withGoogle() {
    setError('')
    try {
      startGoogle()
    } catch {
      setError('Your browser is blocking storage, which Google login needs. Please use email.')
    }
  }

  if (google?.token) return <div className="grid min-h-screen place-items-center bg-page text-sm text-ink-2">Signing in…</div>
  return (
    <main className="grid min-h-screen place-items-center bg-page p-4 sm:p-8">
      <div className="grid w-full max-w-4xl rounded-3xl bg-white shadow-2xl shadow-ink/10 md:grid-cols-[1fr_1.1fr]">
        {/* the notebook's cover, with its index tabs reaching over the sheet */}
        <div className="relative rounded-t-3xl bg-ink p-6 text-white sm:p-10 md:rounded-l-3xl md:rounded-tr-none">
          <NotebookPen className="size-8 text-accent" />
          <h1 className="mt-4 text-3xl font-bold tracking-tight md:mt-16 md:text-4xl">Notebook</h1>
          <p className="mt-2 max-w-60 text-white/75">Every subject in its own section. Notes save while you type.</p>
          <ul aria-hidden="true" className="absolute top-14 right-0 hidden translate-x-7 gap-3 md:grid">
            {TABS.map(([label, color]) => <li key={label} style={{ backgroundColor: color }} className="grid h-24 w-7 place-items-center rounded-r-lg text-xs font-semibold text-white [writing-mode:vertical-rl]">{label}</li>)}
          </ul>
        </div>

        <div className="p-6 sm:p-10 md:pl-16">
          <div role="group" aria-label="Log in or sign up" className="grid grid-cols-2 gap-1 rounded-xl bg-page p-1 text-sm font-semibold">
            {[['login', 'Log in'], ['signup', 'Sign up']].map(([key, label]) => (
              <button key={key} type="button" aria-pressed={mode === key} onClick={() => { setMode(key); setError('') }} className={cx('h-10 rounded-lg transition', mode === key ? 'bg-white text-brand shadow-sm' : 'text-ink-2 hover:text-ink')}>{label}</button>
            ))}
          </div>
          <h2 className="mt-6 text-xl font-bold">{signup ? 'Create your notebook' : 'Welcome back'}</h2>
          <button type="button" onClick={withGoogle} className="mt-4 flex h-11 w-full items-center justify-center gap-3 rounded-xl border border-line bg-white text-sm font-semibold transition hover:bg-page">
            <GoogleLogo /> {signup ? 'Sign up with Google' : 'Log in with Google'}
          </button>
          <div className="my-5 flex items-center gap-3 text-xs text-ink-2"><span className="h-px flex-1 bg-line" /> or use email <span className="h-px flex-1 bg-line" /></div>
          <form onSubmit={submit} className="grid gap-4">
            {error && <Notice tone="error">{error}</Notice>}
            {signup && <Field label="Full name"><Input value={f.name} onChange={set('name')} autoComplete="name" maxLength={120} required /></Field>}
            <Field label={signup ? 'Email' : 'Email or mobile'}>
              <Input type={signup ? 'email' : 'text'} value={f.email} onChange={set('email')} autoComplete={signup ? 'email' : 'username'} required />
            </Field>
            <div className="relative">
              <Field label="Password">
                <Input type={show ? 'text' : 'password'} value={f.password} onChange={set('password')} minLength={signup ? 6 : undefined} placeholder={signup ? 'At least 6 characters' : ''} autoComplete={signup ? 'new-password' : 'current-password'} className="pr-11" required />
              </Field>
              <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute right-2 bottom-1.5 grid size-8 place-items-center rounded-lg text-ink-2 hover:bg-page">
                {show ? <EyeOff className="size-4.5" /> : <Eye className="size-4.5" />}
              </button>
            </div>
            <button disabled={busy} className="h-12 rounded-xl bg-brand font-semibold text-white transition hover:bg-brand-dark disabled:cursor-progress disabled:opacity-70">
              {busy ? 'Please wait…' : signup ? 'Create account' : 'Log in'}
            </button>
          </form>
        </div>
      </div>
    </main>
  )
}
