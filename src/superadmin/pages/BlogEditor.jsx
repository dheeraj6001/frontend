import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import PostEditor from '../../admin/components/PostEditor'
import { useApi } from '../../api/useApi'
import { blogs as api } from '../api'
import { postUrl } from '../blog'
import Icon from '../../components/Icon'
import { Badge, PageHeader } from '../../components/Status'
import { useToast } from '../../components/Toast'

const BLANK = { title: '', slug: '', category: 'General', excerpt: '', content: '', image: '', status: 'draft', seo_description: '', seo_keywords: '' }
const FIELDS = Object.keys(BLANK)

const Back = () => <Link className="btn-outline" to="/superadmin/blogs"><Icon name="arrowLeft" className="size-4" /> All posts</Link>

// /superadmin/blogs/new and /superadmin/blogs/:postId
export default function BlogEditor() {
  const { postId } = useParams()
  const [params] = useSearchParams()
  // Loaded once per post; the form below then owns the values.
  const res = useApi(() => (postId ? api.get(postId) : Promise.resolve(null)), [postId])
  const post = res.data?.results
  if (postId && res.error) return <><PageHeader title="Edit post"><Back /></PageHeader><div className="card text-sm text-red-600">{res.error.message}</div></>
  if (postId && post?._id !== postId) return <div className="card h-64 animate-pulse" />
  return <Editor key={postId || 'new'} post={postId ? post : null} defaultInstitute={params.get('institute_id') || ''} />
}

function Editor({ post, defaultInstitute }) {
  const toast = useToast()
  const navigate = useNavigate()
  const [f, setF] = useState(() => Object.fromEntries(FIELDS.map((k) => [k, post?.[k] ?? BLANK[k]])))
  const [institute, setInstitute] = useState(post?.created_by || defaultInstitute)
  const [busy, setBusy] = useState('')
  const sites = useApi(() => api.institutes())
  const cats = useApi(() => api.categories({ institute: institute || undefined }).catch(() => null), [institute])
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }))
  const live = !!post && f.status === 'published'
  const site = sites.data?.results?.find((s) => s._id === institute)
  const url = live && postUrl(site?.site_url, f.slug)

  async function upload(file) {
    if (!institute) throw new Error('Choose a website first.')
    if (!['image/png', 'image/jpeg'].includes(file.type)) throw new Error('Use a PNG or JPG image.')
    if (file.size > 5 * 1024 * 1024) throw new Error('Images must be 5 MB or smaller.')
    return (await api.upload(file, institute)).file
  }

  async function pickCover(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy('cover')
    try {
      const image = await upload(file)
      setF((p) => ({ ...p, image }))
    } catch (err) {
      toast(err.message, 'bad')
    } finally {
      setBusy('')
    }
  }

  async function save(status) {
    if (!institute) return toast('Choose the website this post is for.', 'bad')
    if (!f.title.trim()) return toast('Enter a title.', 'bad')
    setBusy('save')
    const body = { ...f, title: f.title.trim(), category: f.category.trim() || 'General', status }
    try {
      if (post) {
        await api.update(post._id, body)
        // The server may have adjusted the slug to keep it unique.
        const saved = (await api.get(post._id)).results
        setF((p) => ({ ...p, status, slug: saved.slug }))
      } else {
        const r = await api.create({ ...body, institute })
        navigate(`/superadmin/blogs/${r.results._id}`, { replace: true })
      }
      toast(status === 'published' ? 'Post published' : 'Draft saved')
    } catch (err) {
      toast(err.message, 'bad')
    } finally {
      setBusy('')
    }
  }

  return (
    <>
      <PageHeader title={post ? 'Edit post' : 'New post'} subtitle={site ? `${site.name}${site.site_url ? ` · ${site.site_url}` : ''}` : 'Choose a website, then write your post'}>
        <Back />
        {url && <a className="btn-outline" href={url} target="_blank" rel="noopener noreferrer"><Icon name="external" className="size-4" /> View</a>}
        <button className="btn-outline" disabled={!!busy} onClick={() => save('draft')}>{live ? 'Unpublish' : 'Save draft'}</button>
        <button className="btn" disabled={!!busy} onClick={() => save('published')}>{busy === 'save' ? 'Saving…' : live ? 'Update' : 'Publish'}</button>
      </PageHeader>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="card min-w-0">
          <input className="mb-4 w-full bg-transparent text-2xl font-bold text-slate-900 outline-none placeholder:text-slate-400" placeholder="Post title" aria-label="Post title" value={f.title} onChange={set('title')} />
          <PostEditor resetKey={post?._id || 'new'} value={f.content} uploadImage={upload} onChange={(content) => setF((p) => ({ ...p, content }))} />
        </div>

        <div className="grid content-start gap-5">
          <div className="card grid gap-4">
            <div className="flex items-center justify-between"><h2 className="card-title">Post settings</h2><Badge tone={live ? 'ok' : 'warn'}>{live ? 'Published' : 'Draft'}</Badge></div>
            <label className="field">
              Website
              <select className="select" value={institute} disabled={!!post} onChange={(e) => setInstitute(e.target.value)}>
                <option value="">Choose a website…</option>
                {(sites.data?.results || []).map((s) => <option key={s._id} value={s._id}>{s.name}{s.site_url ? ` · ${s.site_url}` : ''}</option>)}
              </select>
              {sites.error && <span className="text-xs text-red-600">{sites.error.message}</span>}
            </label>
            <div className="field">
              Cover image
              {f.image && <img src={f.image} alt="Cover" className="h-36 w-full rounded-lg object-cover" />}
              <div className="flex gap-2">
                <label className="btn-outline btn-sm cursor-pointer">
                  <input type="file" accept="image/png,image/jpeg" className="sr-only" disabled={!!busy} onChange={pickCover} />
                  <Icon name="upload" className="size-3.5" /> {busy === 'cover' ? 'Uploading…' : f.image ? 'Replace' : 'Upload'}
                </label>
                {f.image && <button type="button" className="btn-ghost" onClick={() => setF((p) => ({ ...p, image: '' }))}>Remove</button>}
              </div>
            </div>
            <label className="field">
              Category
              <input className="input" list="blog-categories" value={f.category} onChange={set('category')} />
              <datalist id="blog-categories">{(cats.data?.categories || []).map((c) => <option key={c} value={c} />)}</datalist>
            </label>
            <label className="field">URL slug<input className="input" value={f.slug} onChange={set('slug')} placeholder="Made from the title" /></label>
            <label className="field">Excerpt<textarea className="input" rows={3} maxLength={300} value={f.excerpt} onChange={set('excerpt')} placeholder="Short summary shown on the blog list" /></label>
          </div>
          <div className="card grid gap-4">
            <h2 className="card-title">SEO</h2>
            <label className="field">
              Meta description
              <textarea className="input" rows={3} maxLength={300} value={f.seo_description} onChange={set('seo_description')} placeholder="Shown under the title in Google" />
              <span className="text-xs font-normal text-slate-500">{f.seo_description.length}/160 recommended</span>
            </label>
            <label className="field">Keywords<input className="input" value={f.seo_keywords} onChange={set('seo_keywords')} placeholder="jee, preparation, tips" /></label>
          </div>
        </div>
      </div>
    </>
  )
}
