import { Code } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../admin/components/ui'
import { NotebookView } from '../../admin/pages/notebook'
import { useApi } from '../../api/useApi'
import { notebook as api } from '../api'
import NotebookApi from '../NotebookApi'
import { PageHeader } from '../../components/Status'

// The signed-in superadmin's own notes: the admin panel's notebook on /api/superadmin/notebook.
export default function Notebook() {
  const res = useApi(api.get)
  const [showApi, setShowApi] = useState(false)
  if (res.data)
    return (
      <>
        <NotebookView
          initial={res.data.results}
          send={api.send}
          uploadImage={api.upload}
          extraActions={<Button variant="secondary" icon={Code} onClick={() => setShowApi(true)}>API</Button>}
        />
        {showApi && <NotebookApi onClose={() => setShowApi(false)} />}
      </>
    )
  return (
    <>
      <PageHeader title="Notebook" />
      {res.error ? (
        <div className="card text-sm text-red-600">
          {res.error.message} <button type="button" className="font-semibold underline" onClick={res.reload}>Try again</button>
        </div>
      ) : (
        <div className="card h-64 animate-pulse" />
      )}
    </>
  )
}
