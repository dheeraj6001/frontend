import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { getSession } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import Icon from '../../components/Icon'
import { Notice } from '../../components/Status'
import { getInvite, joinInvite, loginInvite, signupInvite } from '../api'

// Where a test's share link lands: /student/join?invite=<token>.
// Log in or register, then straight to the test. A student who is already
// logged in at that institute skips the form.
export default function Join() {
  const [params] = useSearchParams()
  const invite = params.get('invite') || ''
  const navigate = useNavigate()
  const { role, startSession } = useAuth()
  const [test, setTest] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [mode, setMode] = useState('signup') // signup | login
  const [f, setF] = useState({ name: '', email: '', password: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }))

  useEffect(() => {
    let live = true
    async function load() {
      try {
        const info = (await getInvite(invite)).results
        if (getSession()?.role === 'student') {
          try {
            await joinInvite(invite)
            if (live) navigate(`/student/exam/${info.test_id}`, { replace: true })
            return
          } catch {
            // Expired login, or a student of another institute: show the form.
          }
        }
        if (live) setTest(info)
      } catch (err) {
        if (live) setLoadError(err.message || 'Could not open this link.')
      }
    }
    load()
    return () => {
      live = false
    }
  }, [invite, navigate])

  async function submit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const email = f.email.trim()
      const res = signup
        ? await signupInvite({ invite, name: f.name.trim(), email, password: f.password })
        : await loginInvite({ invite, username: email, password: f.password })
      startSession('student', res)
      navigate(`/student/exam/${res.test_id}`, { replace: true })
    } catch (err) {
      setError(err.status === 401 ? 'Wrong email, mobile or password.' : err.message)
      setBusy(false)
    }
  }

  if (loadError)
    return (
      <div className="grid min-h-screen place-items-center p-6">
        <div className="card max-w-md text-center">
          <Icon name="alert" className="mx-auto mb-3 size-10 text-red-500" />
          <p className="font-semibold">Couldn&apos;t open this test</p>
          <p className="mt-1 text-sm text-slate-500">{loadError}</p>
        </div>
      </div>
    )
  if (!test) return <div className="grid min-h-screen place-items-center text-sm text-slate-500">Opening test…</div>

  const signup = mode === 'signup'
  return (
    <div className="grid min-h-screen place-items-center bg-slate-50 p-4 dark:bg-slate-950">
      <div className="card w-full max-w-md">
        {test.institute && <p className="text-sm font-medium text-indigo-600 dark:text-indigo-400">{test.institute}</p>}
        <h1 className="mt-1 text-xl font-semibold break-words">{test.test_name}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {test.total_qs} questions{test.time_limit ? ` · ${test.time_limit} minutes` : ''}
        </p>

        <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 text-sm font-medium dark:bg-slate-800">
          {[['signup', 'Register'], ['login', 'Log in']].map(([m, label]) => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); setError('') }} className={`rounded-lg py-2 transition ${mode === m ? 'bg-white shadow-sm dark:bg-slate-950' : 'text-slate-500'}`}>
              {label}
            </button>
          ))}
        </div>

        <form className="mt-5 flex flex-col gap-4" onSubmit={submit}>
          {signup && (
            <label className="field">
              Full name
              <input className="input" value={f.name} onChange={set('name')} autoComplete="name" maxLength={120} required />
            </label>
          )}
          <label className="field">
            {signup ? 'Email' : 'Email or mobile'}
            <input className="input" type={signup ? 'email' : 'text'} value={f.email} onChange={set('email')} autoComplete={signup ? 'email' : 'username'} required />
          </label>
          <label className="field">
            Password
            <div className="relative">
              <input className="input pr-12" type={showPassword ? 'text' : 'password'} value={f.password} onChange={set('password')} minLength={signup ? 6 : undefined} placeholder={signup ? 'At least 6 characters' : ''} autoComplete={signup ? 'new-password' : 'current-password'} required />
              <button type="button" className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-slate-400" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
                <Icon name="eye" className="size-4.5" />
              </button>
            </div>
          </label>
          {error && <Notice tone="bad">{error}</Notice>}
          {(role === 'admin' || role === 'superadmin') && (
            <p className="text-xs text-slate-500">You are logged in as an admin in this browser. Continuing here logs you out of the admin panel; use a private window to try the link.</p>
          )}
          <button className="btn h-11 w-full" disabled={busy}>
            {busy ? 'Please wait…' : signup ? 'Register and start test' : 'Log in and start test'}
          </button>
        </form>
      </div>
    </div>
  )
}
