// /notebook: a student's own private notebook, on a page of its own. An institute or superadmin
// already signed in sees the notebook of their panel here.
import { useEffect } from 'react'
import { Notice } from '../admin/components/ui'
import { useApi } from '../api/useApi'
import { useAuth } from '../auth/AuthContext'
import { getNotebook } from './api'
import SignIn from './SignIn'
import Workspace from './Workspace'

// Same colours and font as the admin panel (index.css).
function useChrome() {
  useEffect(() => {
    const root = document.documentElement
    const title = document.title
    root.classList.add('admin-panel')
    document.title = 'Notebook'
    return () => {
      root.classList.remove('admin-panel')
      document.title = title
    }
  }, [])
}

function Loaded(props) {
  const { data, error, reload } = useApi(getNotebook)
  if (data) return <Workspace initial={data} {...props} />
  return (
    <div className="grid min-h-screen place-items-center bg-page p-4 text-sm text-ink-2">
      {error ? <Notice tone="error">{error.message} <button type="button" className="font-semibold underline" onClick={reload}>Try again</button></Notice> : 'Opening your notebook…'}
    </div>
  )
}

export default function NotebookApp() {
  const { role, user, logout } = useAuth()
  useChrome()
  if (!role) return <SignIn />
  return (
    // the key loads the notes again when another account signs in
    <Loaded
      key={`${role}:${user?.id || user?.email || ''}`}
      shared={role === 'admin'}
      name={user?.name || user?.email || 'My notes'}
      dashboard={`/${role}/dashboard`}
      onLogout={() => logout().catch(() => {})}
    />
  )
}
