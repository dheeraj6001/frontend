import { useState } from 'react'
import { useApi } from '../../api/useApi'
import { recycleBin as api } from '../api'
import { SearchInput } from '../../components/Filters'
import Icon from '../../components/Icon'
import ListFooter from '../../components/ListFooter'
import Modal from '../../components/Modal'
import { Badge, Empty, ErrorBox, Loading, Notice, PageHeader } from '../../components/Status'
import { useToast } from '../../components/Toast'
import { ago, fmtDateTime, fmtNum, humanize as label, plural } from '../../utils/format'

// Everything the app deleted (is_deleted: true) stays here until a superadmin
// restores it or removes it for good. Backend: app/controllers/superadmin/recycleBinController.py
const AGES = [['', 'Any age'], ['7', 'Older than 7 days'], ['30', 'Older than 30 days'], ['90', 'Older than 90 days']]

export default function RecycleBin() {
  const toast = useToast()
  const summary = useApi(() => api.summary(), [])
  const [picked, setPicked] = useState(null)
  const [kind, setKind] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [size, setSize] = useState(20)
  const [selected, setSelected] = useState([])
  const [view, setView] = useState(null) // { id, doc }
  const [confirm, setConfirm] = useState(null) // { title, body, run } or { empty: true, scope }
  const [busy, setBusy] = useState(false)

  const cols = summary.data?.collections || []
  const current = picked && cols.some((c) => c.collection === picked) ? picked : cols[0]?.collection || null
  const col = cols.find((c) => c.collection === current)

  const list = useApi(
    () => (current ? api.items({ collection: current, kind: kind || undefined, search: search || undefined, page, size }) : Promise.resolve({ results: [], total: 0 })),
    [current, kind, search, page, size],
  )
  const rows = list.data?.results || []

  const choose = (name) => {
    setPicked(name)
    setKind('')
    setSearch('')
    resetPaging()
  }
  const resetPaging = () => {
    setPage(1)
    setSelected([])
  }
  const refresh = () => {
    setSelected([])
    summary.reload()
    list.reload()
  }

  async function act(fn, done) {
    setBusy(true)
    try {
      const r = await fn()
      toast(done(r))
      setConfirm(null)
      setView(null)
      refresh()
    } catch (e) {
      toast(e.message, 'bad')
    } finally {
      setBusy(false)
    }
  }

  const restore = (ids) => act(() => api.restore(current, ids), (r) => `Restored ${plural(r.restored, 'item')}`)
  const purge = (ids) =>
    setConfirm({
      title: `Delete ${plural(ids.length, 'item')} forever?`,
      body: `They are removed from "${label(current)}" permanently and can't be restored.`,
      run: () => act(() => api.purge(current, ids), (r) => `Removed ${r.removed} for good`),
    })

  const allOnPage = rows.length > 0 && rows.every((r) => selected.includes(r.id))
  const toggleAll = () => setSelected(allOnPage ? selected.filter((id) => !rows.some((r) => r.id === id)) : [...new Set([...selected, ...rows.map((r) => r.id)])])
  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))

  async function open(id) {
    try {
      setView({ id, doc: await api.get(current, id) })
    } catch (e) {
      toast(e.message, 'bad')
    }
  }

  if (summary.loading && !summary.data) return <Loading />
  if (summary.error) return <ErrorBox error={summary.error} onRetry={summary.reload} />

  return (
    <div>
      <PageHeader title="Recycle bin" subtitle="Items deleted anywhere in the app. Restore them, or delete them for good.">
        <button className="btn-outline btn-sm text-red-600" disabled={!summary.data?.total} onClick={() => setConfirm({ empty: true, scope: 'all' })}>
          <Icon name="trash" className="size-4" /> Empty recycle bin
        </button>
      </PageHeader>

      {!cols.length ? (
        <div className="card">
          <Empty icon="trash">The recycle bin is empty. Deleted items appear here.</Empty>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
          {/* collections */}
          <aside className="card h-fit p-2">
            <p className="px-3 pt-2 pb-1 text-xs font-medium tracking-wide text-slate-500 uppercase">
              {plural(summary.data.total, 'deleted item')}
            </p>
            <ul className="space-y-0.5">
              {cols.map((c) => (
                <li key={c.collection}>
                  <button
                    type="button"
                    onClick={() => choose(c.collection)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm ${c.collection === current ? 'bg-indigo-50 font-medium text-indigo-700' : 'text-slate-700 hover:bg-slate-50'}`}
                  >
                    <span className="truncate">{label(c.collection)}</span>
                    <span className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${c.collection === current ? 'bg-indigo-100' : 'bg-slate-100 text-slate-500'}`}>{fmtNum(c.count)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </aside>

          {/* items */}
          <section className="card min-w-0 p-0">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
              <h2 className="mr-auto font-semibold text-slate-900">
                {label(current)}
                {col?.oldest && <span className="ml-2 text-xs font-normal text-slate-500">oldest deleted {ago(col.oldest)}</span>}
              </h2>
              {col?.kinds?.length > 1 && (
                <KindSelect kinds={col.kinds} value={kind} onChange={(v) => { setKind(v); resetPaging() }} className="select py-1.5 text-sm" />
              )}
              <SearchInput value={search} onChange={(v) => { setSearch(v); resetPaging() }} placeholder="Search name, title, email, id" className="sm:w-64" />
              <button className="btn-outline btn-sm text-red-600" onClick={() => setConfirm({ empty: true, scope: current })}>
                Empty {label(current)}
              </button>
            </div>

            {selected.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-b border-indigo-100 bg-indigo-50/60 px-4 py-2 text-sm">
                <span className="mr-auto font-medium text-indigo-800">{selected.length} selected</span>
                <button className="btn-outline btn-sm" disabled={busy} onClick={() => restore(selected)}>
                  <Icon name="refresh" className="size-4" /> Restore
                </button>
                <button className="btn-outline btn-sm text-red-600" disabled={busy} onClick={() => purge(selected)}>
                  <Icon name="trash" className="size-4" /> Delete forever
                </button>
              </div>
            )}

            {list.error ? (
              <div className="p-4"><ErrorBox error={list.error} onRetry={list.reload} /></div>
            ) : list.loading && !list.data ? (
              <Loading />
            ) : !rows.length ? (
              <Empty icon="search">Nothing matches.</Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr>
                      <th className="th w-10"><input type="checkbox" checked={allOnPage} onChange={toggleAll} aria-label="Select all on this page" /></th>
                      <th className="th">Item</th>
                      <th className="th">Type</th>
                      <th className="th">Institute</th>
                      <th className="th">Deleted</th>
                      <th className="th text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className={list.loading ? 'opacity-60' : ''}>
                    {rows.map((r) => (
                      <tr key={r.id} className={selected.includes(r.id) ? 'bg-indigo-50/40' : ''}>
                        <td className="td"><input type="checkbox" checked={selected.includes(r.id)} onChange={() => toggle(r.id)} aria-label={`Select ${r.title}`} /></td>
                        <td className="td max-w-md">
                          <button type="button" className="block max-w-full truncate text-left font-medium text-slate-900 hover:text-indigo-600" onClick={() => open(r.id)} title={r.title}>
                            {r.title}
                          </button>
                          <span className="font-mono text-xs text-slate-400">{r.id}</span>
                        </td>
                        <td className="td">{r.kind ? <Badge>{label(r.kind)}</Badge> : <span className="text-slate-400">—</span>}</td>
                        <td className="td">{r.institute || <span className="text-slate-400">—</span>}</td>
                        <td className="td whitespace-nowrap" title={r.deleted_at ? fmtDateTime(r.deleted_at) : ''}>{r.deleted_at ? ago(r.deleted_at) : '—'}</td>
                        <td className="td">
                          <div className="flex justify-end gap-1">
                            {[
                              ['eye', 'View', 'text-slate-500 hover:bg-slate-100', () => open(r.id)],
                              ['refresh', 'Restore', 'text-emerald-600 hover:bg-emerald-50', () => restore([r.id])],
                              ['trash', 'Delete forever', 'text-red-600 hover:bg-red-50', () => purge([r.id])],
                            ].map(([icon, name, tone, run]) => (
                              <button key={name} className={`rounded-md p-1.5 ${tone}`} disabled={busy} onClick={run} aria-label={name} title={name}>
                                <Icon name={icon} className="size-4" />
                              </button>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <ListFooter page={page} size={size} total={list.data?.total || 0} onPage={setPage} onSize={(n) => { setSize(n); setPage(1) }} />
          </section>
        </div>
      )}

      {/* view one */}
      <Modal
        open={!!view}
        onClose={() => setView(null)}
        title={`${label(current)} · deleted item`}
        size="lg"
        footer={
          <>
            <button className="btn-outline" onClick={() => setView(null)}>Close</button>
            <button className="btn-outline text-red-600" disabled={busy} onClick={() => purge([view.id])}>Delete forever</button>
            <button className="btn" disabled={busy} onClick={() => restore([view.id])}>Restore</button>
          </>
        }
      >
        {view && <pre className="max-h-[60vh] overflow-auto rounded-lg bg-slate-50 p-4 text-xs leading-relaxed text-slate-700">{JSON.stringify(view.doc, null, 2)}</pre>}
      </Modal>

      {/* confirmations */}
      {confirm && (confirm.empty ? (
        <EmptyDialog
          scope={confirm.scope}
          kinds={confirm.scope !== 'all' ? col?.kinds : null}
          busy={busy}
          onClose={() => setConfirm(null)}
          onRun={(body) => act(() => api.empty(body), (r) => `Removed ${r.removed} for good`)}
        />
      ) : (
        <Modal
          open
          onClose={() => setConfirm(null)}
          title={confirm.title}
          size="sm"
          footer={
            <>
              <button className="btn-outline" onClick={() => setConfirm(null)}>Cancel</button>
              <button className="btn bg-red-600 hover:bg-red-700" disabled={busy} onClick={confirm.run}>{busy ? 'Deleting…' : 'Delete forever'}</button>
            </>
          }
        >
          <p className="text-sm text-slate-600">{confirm.body}</p>
        </Modal>
      ))}
    </div>
  )
}

// Empty the whole bin or one collection, optionally only older items. Typing DELETE confirms.
function EmptyDialog({ scope, kinds, busy, onClose, onRun }) {
  const [age, setAge] = useState('')
  const [kind, setKind] = useState('')
  const [word, setWord] = useState('')
  const all = scope === 'all'
  const ready = word.trim().toUpperCase() === 'DELETE'
  return (
    <Modal
      open
      onClose={onClose}
      title={all ? 'Empty the whole recycle bin?' : `Empty "${label(scope)}"?`}
      size="sm"
      footer={
        <>
          <button className="btn-outline" onClick={onClose}>Cancel</button>
          <button
            className="btn bg-red-600 hover:bg-red-700"
            disabled={!ready || busy}
            onClick={() => onRun({ collection: all ? null : scope, kind: kind || null, older_than_days: age ? Number(age) : null })}
          >
            {busy ? 'Deleting…' : 'Delete forever'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <Notice tone="bad">
          {all ? 'Every deleted item in every collection' : `Every deleted item in "${label(scope)}"`} matching the options below is removed permanently. Live data is never touched.
        </Notice>
        <label className="field">
          Which items
          <select className="select" value={age} onChange={(e) => setAge(e.target.value)}>
            {AGES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </label>
        {kinds?.length > 1 && (
          <label className="field">
            Type
            <KindSelect kinds={kinds} value={kind} onChange={setKind} className="select" />
          </label>
        )}
        <label className="field">
          Type DELETE to confirm
          <input className="input" value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" />
        </label>
      </div>
    </Modal>
  )
}

// "All types" plus one option per kind of record in the collection, with its count.
function KindSelect({ kinds, value, onChange, className }) {
  return (
    <select className={className} value={value} onChange={(e) => onChange(e.target.value)} aria-label="Type">
      <option value="">All types</option>
      {kinds.map((k) => <option key={k.kind} value={k.kind}>{label(k.kind)} ({k.count})</option>)}
    </select>
  )
}
