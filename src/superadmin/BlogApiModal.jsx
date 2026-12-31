import { useCallback, useState } from 'react'
import Modal from '../components/Modal'
import InstituteApi from './InstituteApi'

/** Pick a website, then its API key and links (the same ones as on the Institutes page). */
export default function BlogApiModal({ open, onClose, sites, defaultInstitute }) {
  const [picked, setPicked] = useState('')
  const id = picked || defaultInstitute
  const close = useCallback(() => {
    setPicked('')
    onClose()
  }, [onClose])
  return (
    <Modal open={open} onClose={close} title="Blog API for another website" size="lg">
      <div className="grid gap-5 text-sm">
        <label className="field">
          Website
          <select className="select" value={id} onChange={(e) => setPicked(e.target.value)}>
            <option value="">Choose a website…</option>
            {sites.map((s) => <option key={s._id} value={s._id}>{s.name}{s.site_url ? ` · ${s.site_url}` : ''}</option>)}
          </select>
        </label>
        {id && <InstituteApi key={id} institute={id} />}
      </div>
    </Modal>
  )
}
