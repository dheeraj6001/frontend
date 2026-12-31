import { useState } from 'react'
import { API_URL, BACKEND_URL } from '../api/client'
import { useApi } from '../api/useApi'
import { blogs, institutes as api } from './api'
import { ago, fmtDateTime } from '../utils/format'
import Icon from '../components/Icon'
import Switch from '../components/Switch'
import { useToast } from '../components/Toast'

// Paste-in blog for any website: the list, and one post at ?post=<slug>.
const snippet = (base, key) => `<div id="blog"></div>
<script>
(function () {
  var API = "${base}";
  var KEY = "${key}";
  var box = document.getElementById("blog");
  var slug = new URLSearchParams(location.search).get("post");
  function add(parent, tag, text) {
    var el = document.createElement(tag);
    if (text) el.textContent = text;
    parent.appendChild(el);
    return el;
  }
  function picture(parent, url) {
    if (!url) return;
    var img = add(parent, "img");
    img.src = url;
    img.alt = "";
    img.style.maxWidth = "100%";
  }
  fetch(API + "/posts" + (slug ? "/" + encodeURIComponent(slug) : "") + "?limit=9&api_key=" + KEY)
    .then(function (r) { return r.json(); })
    .then(function (d) {
      if (!d.status) return add(box, "p", d.detail || "Could not load the blog.");
      if (slug) {
        add(box, "h1", d.result.title);
        add(box, "p", d.result.date);
        picture(box, d.result.image);
        add(box, "div").innerHTML = d.result.content;
        return;
      }
      if (!d.results.length) add(box, "p", "No posts yet.");
      d.results.forEach(function (p) {
        var card = add(box, "article");
        picture(card, p.image);
        add(add(card, "h2"), "a", p.title).href = "?post=" + encodeURIComponent(p.slug);
        add(card, "p", p.excerpt);
      });
    })
    .catch(function () { add(box, "p", "Could not load the blog."); });
})();
</script>`

export function CopyButton({ text }) {
  const toast = useToast()
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      toast('Copied')
    } catch {
      toast('Could not copy. Select the text and copy it yourself.', 'bad')
    }
  }
  return <button type="button" className="btn-ghost shrink-0" onClick={copy}><Icon name="copy" className="size-4" /> Copy</button>
}

const BASE = `${(API_URL || BACKEND_URL).replace(/\/+$/, '')}/api/blogs`

function Copyable({ label, text, hint, prefix = '' }) {
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <div className="flex items-center justify-between gap-2"><b>{label}</b><CopyButton text={text} /></div>
      <code className="block text-xs break-all text-indigo-700">{prefix}{text}</code>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  )
}

// Older named keys (only their hash was kept): still work, can only be revoked.
function NamedKeys({ institute }) {
  const toast = useToast()
  const res = useApi(() => blogs.keys(institute).catch(() => null), [institute])
  const [revoking, setRevoking] = useState(null)
  const keys = res.data?.results || []
  if (!keys.length) return null
  const revoke = async (id) => {
    try {
      await blogs.revokeKey(id)
      toast('Key revoked')
      res.reload()
    } catch (e) {
      toast(e.message, 'bad')
    }
    setRevoking(null)
  }
  return (
    <div>
      <b>Older keys</b>
      <ul className="mt-1 divide-y divide-slate-100 rounded-xl border border-slate-200">
        {keys.map((k) => (
          <li key={k._id} className="flex flex-wrap items-center gap-2 p-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{k.name}</p>
              <p className="text-xs text-slate-500"><code>{k.prefix}…</code> · {k.last_used_at ? `last used ${ago(k.last_used_at)}` : 'never used'}</p>
            </div>
            {revoking === k._id ? (
              <>
                <button className="btn-danger btn-sm" onClick={() => revoke(k._id)}>Revoke</button>
                <button className="btn-ghost" onClick={() => setRevoking(null)}>Cancel</button>
              </>
            ) : <button className="btn-ghost text-red-600" onClick={() => setRevoking(k._id)}>Revoke</button>}
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * One institute's API: on/off, its key (always visible while on), the GET links and
 * paste-in code. onChange(api) reports a new state, eg. to the Institutes table.
 */
export default function InstituteApi({ institute, onChange }) {
  const toast = useToast()
  const res = useApi(() => api.api(institute), [institute])
  const [changed, setChanged] = useState(null)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const state = changed || res.data
  if (res.error) return <p className="text-sm text-red-600">{res.error.message}</p>
  if (!state) return <div className="h-12 animate-pulse rounded-xl bg-slate-100" />

  async function run(action, message) {
    setBusy(true)
    try {
      const next = await action()
      setChanged(next)
      onChange?.(next)
      toast(message)
    } catch (e) {
      toast(e.message, 'bad')
    } finally {
      setBusy(false)
      setConfirming(false)
    }
  }
  const key = state.key
  const code = key ? snippet(BASE, key) : ''

  return (
    <div className="grid gap-4 text-sm">
      <div className="flex items-center justify-between gap-3">
        <p className="text-slate-600">Lets another website show this institute’s published blog posts.</p>
        <Switch checked={state.enabled} disabled={busy} onChange={(on) => run(() => api.setApi(institute, on), on ? 'API switched on' : 'API switched off')} label="API" />
      </div>
      {!state.enabled && state.created_at && <p className="text-xs text-slate-500">Off: websites using the key get no posts. Switching it on brings the same key back.</p>}
      {key && (
        <>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
            <div className="flex items-center justify-between gap-2"><b>API key</b><CopyButton text={key} /></div>
            <code className="block break-all">{key}</code>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>Created {fmtDateTime(state.created_at)} · {state.last_used_at ? `last used ${ago(state.last_used_at)}` : 'never used'}</span>
              {confirming ? (
                <span className="ml-auto flex flex-wrap items-center gap-2">
                  <span className="text-red-600">Websites using this key will stop working.</span>
                  <button type="button" className="btn-danger btn-sm" disabled={busy} onClick={() => run(() => api.regenerateApiKey(institute), 'New key created')}>Replace key</button>
                  <button type="button" className="btn-ghost" onClick={() => setConfirming(false)}>Cancel</button>
                </span>
              ) : <button type="button" className="btn-ghost ml-auto" onClick={() => setConfirming(true)}><Icon name="refresh" className="size-3.5" /> Regenerate</button>}
            </div>
          </div>
          <Copyable label="All posts" prefix="GET " text={`${BASE}/posts?page=1&limit=9&api_key=${key}`} hint="Optional: category, search. Up to 50 posts per page." />
          <Copyable label="One post" prefix="GET " text={`${BASE}/posts/POST-SLUG?api_key=${key}`} hint="Full content. Use a “slug” from the list." />
          <Copyable label="Categories" prefix="GET " text={`${BASE}/categories?api_key=${key}`} />
          <Copyable label="From a server" text={`curl -H "X-API-Key: ${key}" "${BASE}/posts"`} hint="Sent as a header, the key stays out of URLs and web pages." />
          <div>
            <div className="flex items-center justify-between gap-2"><b>Ready-made code</b><CopyButton text={code} /></div>
            <p className="mb-2 text-xs text-slate-500">Paste it into an HTML page. It shows the latest 9 posts and opens each one on the same page. Visitors can see the key in the page source; it can only read published posts.</p>
            <pre className="max-h-60 overflow-auto rounded-xl bg-slate-900 p-3 text-xs text-slate-100">{code}</pre>
          </div>
        </>
      )}
      <NamedKeys institute={institute} />
    </div>
  )
}
