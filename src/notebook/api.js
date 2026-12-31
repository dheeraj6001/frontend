// The notebook API: backend app/routes/notebook_router.py. The login token decides whose notebook it is.
import { request } from '../api/client'

const API = '/api/notebook'

export const getNotebook = () => request(API).then((r) => r.results)
export const send = (path, options) => request(API + path, options)
export const uploadImage = (file) => {
  const body = new FormData()
  body.append('file', file)
  return send('/upload', { method: 'POST', body }).then((r) => r.file)
}
