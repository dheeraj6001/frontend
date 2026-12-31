import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApi } from '../../api/useApi'
import { blogs as api } from '../api'
import { postUrl } from '../blog'
import BlogApiModal from '../BlogApiModal'
import { useListState } from '../useListState'
import { SearchInput, StatButton } from '../../components/Filters'
import Icon from '../../components/Icon'
import ListFooter from '../../components/ListFooter'
import Modal from '../../components/Modal'
import { Badge, PageHeader } from '../../components/Status'
import { useToast } from '../../components/Toast'
import { fmtDateTime, fmtDay, fmtNum } from '../../utils/format'

// Blog posts on every institute's website (backend superadmin/blogController.py).
export default function Blogs() {
  const toast = useToast()
  const L = useListState(api.list, { search: '', category: '', status: '' })
  const { filters, setFilter, list } = L
  const scope = { institute: filters.institute || undefined }
  const stats = useApi(() => api.stats(scope).catch(() => null), [filters.institute])
  const sites = useApi(() => api.institutes().catch(() => null))
  const cats = useApi(() => api.categories(scope).catch(() => null), [filters.institute])
  const [deleting, setDeleting] = useState(null)
  const [apiOpen, setApiOpen] = useState(false)
  const closeApi = useCallback(() => setApiOpen(false), [])
  const [busy, setBusy] = useState(null) // id of the post being changed
  const st = stats.data?.stats
  const newPost = `/superadmin/blogs/new${filters.institute ? `?institute_id=${filters.institute}` : ''}`

  async function toggle(p) {
    const status = p.status === 'published' ? 'draft' : 'published'
    setBusy(p._id)
    try {
      await api.update(p._id, { status })
      toast(status === 'published' ? 'Post published' : 'Post moved to drafts')
      L.reload()
      stats.reload()
    } catch (e) {
      toast(e.message, 'bad')
    } finally {
      setBusy(null)
    }
  }

  async function doDelete() {
    const p = deleting
    setDeleting(null)
    try {
      await api.remove(p._id)
      toast('Post deleted')
      L.afterRemove()
      ;[stats, sites, cats].forEach((r) => r.reload())
    } catch (e) {
      toast(e.message, 'bad')
    }
  }

  return (
    <>
      <PageHeader title="Blogs" subtitle="Blog posts on every institute's website">
        <button className="btn-outline" onClick={() => setApiOpen(true)}><Icon name="external" className="size-4" /> Website API</button>
        <Link className="btn" to={newPost}><Icon name="plus" className="size-4" /> New post</Link>
      </PageHeader>
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatButton icon="documents" value={st?.total} label="All posts" active={!filters.status} onClick={() => setFilter('status', '')} />
        <StatButton icon="checkCircle" tone="bg-emerald-50 text-emerald-600" value={st?.published} label="Published" active={filters.status === 'published'} onClick={() => setFilter('status', 'published')} />
        <StatButton icon="edit" tone="bg-amber-50 text-amber-600" value={st?.draft} label="Drafts" active={filters.status === 'draft'} onClick={() => setFilter('status', 'draft')} />
      </div>

      <div className="card overflow-hidden p-0">
        <div className="flex flex-col gap-2 border-b border-slate-100 p-4 lg:flex-row lg:flex-wrap">
          <SearchInput value={filters.search} onChange={(v) => setFilter('search', v)} placeholder="Search by title" />
          <select className="select lg:max-w-72" value={filters.institute} onChange={(e) => { setFilter('institute', e.target.value); setFilter('category', '') }} aria-label="Website">
            <option value="">All websites</option>
            {(sites.data?.results || []).map((i) => <option key={i._id} value={i._id}>{i.name}{i.site_url ? ` · ${i.site_url}` : ''} ({fmtNum(i.posts)})</option>)}
          </select>
          <select className="select" value={filters.category} onChange={(e) => setFilter('category', e.target.value)} aria-label="Category">
            <option value="">All categories</option>
            {(cats.data?.categories || []).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>{['Post', 'Website', 'Category', 'Status', 'Created', 'Actions'].map((h) => <th key={h} className="th">{h}</th>)}</tr>
            </thead>
            <tbody>
              {list.loading ? (
                [0, 1, 2, 3, 4].map((i) => <tr key={i}><td colSpan={6} className="td"><div className="h-5 animate-pulse rounded bg-slate-100" /></td></tr>)
              ) : list.error ? (
                <tr><td colSpan={6} className="td text-center text-red-600">{list.error}</td></tr>
              ) : !list.rows.length ? (
                <tr><td colSpan={6} className="td py-10 text-center text-slate-500">{Object.values(filters).some(Boolean) ? 'No posts match these filters.' : 'No blog posts yet. Write the first one with “New post”.'}</td></tr>
              ) : (
                list.rows.map((p) => {
                  const live = p.status === 'published'
                  const url = live && postUrl(p.site_url, p.slug)
                  return (
                    <tr key={p._id} className="hover:bg-slate-50/70">
                      <td className="td">
                        <div className="flex items-center gap-3">
                          {p.image ? <img src={p.image} alt="" loading="lazy" className="h-10 w-16 shrink-0 rounded-lg object-cover" /> : <span className="grid h-10 w-16 shrink-0 place-items-center rounded-lg bg-indigo-50 text-indigo-500"><Icon name="documents" className="size-4" /></span>}
                          <div className="min-w-0">
                            <Link to={`/superadmin/blogs/${p._id}`} className="block max-w-80 truncate font-medium text-slate-900 hover:text-indigo-600" title={p.title}>{p.title}</Link>
                            <p className="max-w-80 truncate text-xs text-slate-500">/blog/{p.slug}</p>
                          </div>
                        </div>
                      </td>
                      <td className="td max-w-44 truncate" title={p.site_url || ''}>{p.site || '—'}</td>
                      <td className="td">{p.category || 'General'}</td>
                      <td className="td"><Badge tone={live ? 'ok' : 'warn'}>{live ? 'Published' : 'Draft'}</Badge></td>
                      <td className="td text-xs text-slate-500" title={fmtDateTime(p.created_at)}>{fmtDay(p.created_at) || '—'}</td>
                      <td className="td">
                        <div className="flex items-center gap-1">
                          <Link className="btn-ghost" to={`/superadmin/blogs/${p._id}`}><Icon name="edit" className="size-4" /> Edit</Link>
                          <button className="btn-ghost" disabled={busy === p._id} onClick={() => toggle(p)}>{live ? 'Unpublish' : 'Publish'}</button>
                          {url && <a className="btn-ghost" href={url} target="_blank" rel="noopener noreferrer" aria-label="View on website" title="View on website"><Icon name="external" className="size-4" /></a>}
                          <button className="btn-ghost text-red-600" onClick={() => setDeleting(p)} aria-label={`Delete ${p.title}`} title="Delete"><Icon name="trash" className="size-4" /></button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
        <ListFooter page={L.page} size={L.size} total={list.total} onPage={L.setPage} onSize={L.setSize} />
      </div>

      <BlogApiModal open={apiOpen} onClose={closeApi} sites={sites.data?.results || []} defaultInstitute={filters.institute} />

      <Modal open={!!deleting} onClose={() => setDeleting(null)} title="Delete post?" size="sm" footer={<><button className="btn-outline" onClick={() => setDeleting(null)}>Cancel</button><button className="btn-danger" onClick={doDelete}>Delete</button></>}>
        <p className="text-sm text-slate-600">“{deleting?.title}” will be removed from the website. You can restore it from the recycle bin.</p>
      </Modal>
    </>
  )
}
