// Superadmin panel endpoints: app/controllers/superadmin/*.py under /api/superadmin.
import { API_URL, request } from '../api/client'

const SA = '/api/superadmin'
const get = (path, query) => request(SA + path, { query })
const send = (method, path, body) => request(SA + path, { method, body })

const enc = encodeURIComponent

export const dashboard = () => get('/dashboard/overview').then((r) => r.result)
export const dashboardCounts = () => get('/dashboard/counts').then((r) => r.counts)

export const institutes = {
  list: (q) => get('/institutes/', q),
  stats: () => get('/institutes/stats'),
  get: (id) => get(`/institutes/edit/${encodeURIComponent(id)}`),
  overview: (id) => get(`/institutes/${encodeURIComponent(id)}/overview`),
  create: (body) => send('POST', '/institutes/', body),
  update: (id, body) => send('PUT', `/institutes/${encodeURIComponent(id)}`, body),
  remove: (id) => send('DELETE', `/institutes/${encodeURIComponent(id)}`),
  setStatus: (id, active) => send('PUT', `/institutes/${encodeURIComponent(id)}/status`, { active }),
  api: (id) => get(`/institutes/${enc(id)}/api`).then((r) => r.api),
  setApi: (id, enabled) => send('PUT', `/institutes/${enc(id)}/api`, { enabled }).then((r) => r.api),
  regenerateApiKey: (id) => send('POST', `/institutes/${enc(id)}/api/regenerate`).then((r) => r.api),
  openAdmin: (id) => send('POST', `/institutes/${encodeURIComponent(id)}/open-admin`),
}

export const students = {
  list: (q) => get('/students/', q),
  stats: (q) => get('/students/stats', q),
  institutes: () => get('/students/institutes'),
  get: (id) => get(`/students/${encodeURIComponent(id)}`),
}

export const tests = {
  list: (q) => get('/tests/', q),
  stats: (q) => get('/tests/stats', q),
  institutes: () => get('/tests/institutes'),
  get: (id) => get(`/tests/${encodeURIComponent(id)}`),
  update: (id, body) => send('PUT', `/tests/${encodeURIComponent(id)}`, body),
  remove: (id) => send('DELETE', `/tests/${encodeURIComponent(id)}`),
}

export const questions = {
  list: (q) => get('/qbank/', q),
  stats: (q) => get('/qbank/stats', q),
  institutes: () => get('/qbank/institutes'),
  update: (id, body) => send('PUT', `/qbank/${encodeURIComponent(id)}`, body),
  remove: (id) => send('DELETE', `/qbank/${encodeURIComponent(id)}`),
}

export const blogs = {
  list: (q) => get('/blog/', q),
  stats: (q) => get('/blog/stats', q),
  institutes: () => get('/blog/institutes'),
  categories: (q) => get('/blog/categories', q),
  get: (id) => get(`/blog/${enc(id)}`),
  create: (body) => send('POST', '/blog/', body),
  update: (id, body) => send('PUT', `/blog/${enc(id)}`, body),
  remove: (id) => send('DELETE', `/blog/${enc(id)}`),
  keys: (institute) => get('/blog/keys', { institute }),
  revokeKey: (id) => send('DELETE', `/blog/keys/${enc(id)}`),
  upload: (file, institute) => {
    const body = new FormData()
    body.append('file', file)
    body.append('institute', institute)
    return send('POST', '/blog/upload', body)
  },
}

// notebookController: the signed-in superadmin's own notes
export const notebook = {
  get: () => get('/notebook'),
  send: (path, options) => request(`${SA}/notebook${path}`, options),
  upload: (file) => {
    const body = new FormData()
    body.append('file', file)
    return send('POST', '/notebook/upload', body).then((r) => r.file)
  },
}

export const enquiries = {
  list: (q) => get('/enquiry/', q),
  stats: (q) => get('/enquiry/stats', q),
  institutes: () => get('/enquiry/institutes'),
  exportCsv: (q) => request(`${SA}/enquiry/export`, { query: q, raw: true }),
  setStatus: (id, status) => send('PUT', `/enquiry/${encodeURIComponent(id)}/status`, { status }),
  comment: (id, comment) => send('PUT', `/enquiry/${encodeURIComponent(id)}/comment`, { comment }),
  remove: (ids) => send('POST', '/enquiry/delete', { ids }),
}

export const support = {
  list: (q) => get('/support/tickets', q),
  get: (id) => get(`/support/tickets/${encodeURIComponent(id)}`),
  reply: (id, message) => send('POST', `/support/tickets/${encodeURIComponent(id)}/reply`, { message }),
  setStatus: (id, status) => send('PUT', `/support/tickets/${encodeURIComponent(id)}/status`, { status }),
}

export const usage = {
  summary: (q) => get('/usage/summary', q),
  module: (key, q) => get(`/usage/modules/${encodeURIComponent(key)}`, q),
  institutes: () => get('/usage/institutes'),
}

export const health = {
  summary: () => get('/health/summary'),
  errors: () => get('/health/errors'),
  institutes: () => get('/health/institutes'),
  routes: (institute_id) => request(`${SA}/health/routes`, { method: 'POST', query: { institute_id } }),
}

export const profile = {
  get: () => get('/profile'),
  update: (body) => send('PUT', '/profile', body),
  password: (current_password, new_password) => send('POST', '/profile/password', { current_password, new_password }),
}

// liveChatController. The streams are Server-Sent Events: EventSource can't
// send a Bearer header, so they authenticate with the access_token cookie.
export const livechat = {
  inboxUrl: () => `${API_URL}${SA}/livechat/stream`,
  threadUrl: (instituteId, thread) => `${API_URL}${SA}/livechat/${enc(instituteId)}/${enc(thread)}/stream`,
  send: (instituteId, thread, text) => send('POST', `/livechat/${enc(instituteId)}/${enc(thread)}/messages`, { text }),
  markRead: (instituteId, thread) => send('POST', `/livechat/${enc(instituteId)}/${enc(thread)}/read`),
}

// apiDocsController
export const apiDocs = () => get('/api-docs').then((r) => r.results)

// dbSchemaController: collections, fields, relationships, indexes, cleaned examples
export const dbSchema = ({ sample = 200, fresh = false } = {}) => get('/db-schema', { sample, fresh: fresh || undefined }).then((r) => r.results)
// The same as Markdown (apibackend/docs/DATABASE.md), or one collection's part of it.
export const dbSchemaMarkdown = async ({ sample = 200, collection } = {}) => {
  const res = await request(`${SA}/db-schema/markdown`, { query: { sample, collection }, raw: true })
  return res.text()
}

// Recycle bin: soft-deleted documents (is_deleted: true) in every collection.
export const recycleBin = {
  summary: () => get('/recycle-bin/summary'),
  items: (q) => get('/recycle-bin/items', q),
  get: (collection, id) => get(`/recycle-bin/items/${enc(collection)}/${enc(id)}`).then((r) => r.result),
  restore: (collection, ids) => send('POST', '/recycle-bin/restore', { collection, ids }),
  purge: (collection, ids) => send('POST', '/recycle-bin/purge', { collection, ids }),
  empty: (body) => send('POST', '/recycle-bin/empty', body),
}
