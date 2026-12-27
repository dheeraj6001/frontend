// Pieces of the Books page: covers, the empty shelf and the book details panel.
import { BookOpen, Pencil, Plus, Trash2 } from 'lucide-react'

import { Badge, Button, SidePanel, StatusBadge, cx } from './ui'

// Cloth-binding colours for books without a cover image.
const BINDINGS = ['bg-[#1f3a5f]', 'bg-[#7a2e2e]', 'bg-[#2f5d50]', 'bg-[#5b3a6b]', 'bg-[#8a5a1f]', 'bg-[#26545e]', 'bg-[#3d4663]']
const bindingFor = (id) => BINDINGS[[...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0) % BINDINGS.length]

/** ₹ price / MRP / % off, or Free. */
export function BookPrice({ b, size = 'sm' }) {
  const price = Number(b.price) || 0
  const mrp = Number(b.mrp) || 0
  const off = price && mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0
  const cls = size === 'lg' ? 'text-2xl' : 'text-sm'
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
      {price ? <b className={cls}>₹{price.toLocaleString('en-IN')}</b> : <b className={cx(cls, 'text-emerald-600')}>Free</b>}
      {off > 0 && <><s className="text-xs text-ink-2">₹{mrp.toLocaleString('en-IN')}</s><span className="text-xs font-semibold text-emerald-600">{off}% off</span></>}
    </span>
  )
}

/** Cover title size, as a share of the cover's width: smaller when a long word would not fit on a line. */
const titleSize = (title) => {
  const longest = Math.max(1, ...String(title || '').split(/\s+/).map((w) => w.length))
  return `clamp(9px, ${Math.min(11, 98 / longest).toFixed(1)}cqw, 24px)`
}

/** A bound book: the cover image, or a cloth cover with the title printed on it. `mini` for table rows. */
export function BookCover({ b, className, mini = false }) {
  return (
    <div className={cx('@container relative aspect-[3/4] overflow-hidden rounded-l-[3px] rounded-r-md text-left', !b.cover_image && bindingFor(b.id), className)}>
      {b.cover_image ? (
        <img src={b.cover_image} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
      ) : mini ? (
        <BookOpen className="absolute inset-0 m-auto size-1/2 text-white/80" />
      ) : (
        <div className="absolute inset-[7%] left-[14%] flex flex-col border border-white/25 p-[7%] pt-[26%] text-white">
          <span className="line-clamp-4 font-serif leading-tight font-semibold break-words" style={{ fontSize: titleSize(b.title) }}>{b.title}</span>
          {b.author && <span className="mt-auto truncate pt-1 text-[clamp(9px,7cqw,14px)] text-white/75">{b.author}</span>}
        </div>
      )}
      {/* spine crease */}
      <span className="absolute inset-y-0 left-0 w-[9%] bg-linear-to-r from-black/25 via-white/15 to-black/20" />
    </div>
  )
}

const Draft = () => <span className="absolute top-2 right-2 rounded bg-white/95 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 shadow-sm">Draft</span>
const Ribbon = ({ text }) => <span className="absolute top-2 left-0 rounded-r bg-accent px-1.5 py-0.5 text-[10px] font-bold text-ink shadow-sm">{text}</span>

/** Cover with its ribbon and Draft mark. */
export function MarkedCover({ b, className }) {
  const ribbon = b.badge || (b.featured ? '★ Featured' : '')
  return (
    <div className={cx('relative', className)}>
      <BookCover b={b} className="w-full shadow-[4px_4px_10px_-2px_rgb(20_26_46/0.4)]" />
      {ribbon && <Ribbon text={ribbon} />}
      {!b.shared && b.status !== 'published' && <Draft />}
    </div>
  )
}

/** The wooden board. The covers above it are 11rem (h-44) tall with 0.75rem of space on top. */
const Board = () => <span aria-hidden="true" className="absolute inset-x-0 top-47 h-3 rounded-[2px] bg-linear-to-b from-[#dcb98c] to-[#b98a57] shadow-[0_7px_10px_-4px_rgb(90_60_25/0.45)]" />

/** Nothing here yet: an empty shelf, with the first slot ready to fill (`onAdd`). */
export function EmptyShelf({ title, text, onAdd }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-white pb-8 shadow-sm shadow-ink/5">
      <div className="relative flex justify-center gap-5 px-6 pt-3">
        <Board />
        {onAdd && (
          <button type="button" onClick={onAdd} className="grid h-44 w-33 shrink-0 place-items-center content-center gap-2 rounded-l-[3px] rounded-r-md border-2 border-dashed border-brand/40 bg-brand-soft text-sm font-bold text-brand transition hover:border-brand">
            <Plus className="size-6" /> Add book
          </button>
        )}
        {['hidden sm:block', 'hidden md:block', 'hidden xl:block', 'hidden xl:block'].map((c, i) => (
          <span key={i} aria-hidden="true" className={cx('h-44 w-33 shrink-0 rounded-l-[3px] rounded-r-md border border-b-0 border-line bg-page', c)} />
        ))}
        {!onAdd && <span aria-hidden="true" className="h-44 w-33 rounded-l-[3px] rounded-r-md border border-b-0 border-line bg-page sm:hidden" />}
      </div>
      <div className="mt-9 px-6 text-center">
        <h2 className="text-lg font-bold">{title}</h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-ink-2">{text}</p>
      </div>
    </section>
  )
}

/** Everything about one book, with its actions. */
export function BookDetails({ b, onClose, onRead, onEdit, onDelete }) {
  const facts = [['Publisher', b.publisher], ['Edition', b.edition], ['Language', b.language], ['Published', b.published_year], ['Pages', b.pages], ['ISBN', b.isbn], ['File', b.file_type && String(b.file_type).toUpperCase()]].filter(([, v]) => v)
  const contents = String(b.table_of_contents || '').trim()
  return (
    <SidePanel
      title="Book details"
      onClose={onClose}
      footer={
        <>
          {onDelete && <Button variant="ghost" icon={Trash2} onClick={onDelete}>Delete</Button>}
          <Button variant={onEdit ? 'secondary' : 'primary'} icon={BookOpen} onClick={onRead}>Read</Button>
          {onEdit && <Button icon={Pencil} onClick={onEdit}>Edit</Button>}
        </>
      }
    >
      <div className="flex flex-col gap-5 sm:flex-row sm:gap-6">
        <MarkedCover b={b} className="w-36 shrink-0 self-start sm:w-44" />
        <div className="min-w-0">
          <h3 className="text-xl leading-snug font-extrabold break-words sm:text-2xl">{b.title}</h3>
          {b.subtitle && <p className="mt-1 text-sm text-ink-2">{b.subtitle}</p>}
          <p className="mt-2 text-sm">{b.author ? `by ${b.author}` : <span className="text-ink-2">Author not set</span>}</p>
          <div className="mt-3"><BookPrice b={b} size="lg" /></div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {b.category && <Badge tone="blue">{b.category}</Badge>}
            {b.shared ? <Badge tone="purple">Store book</Badge> : <StatusBadge status={b.status === 'published' ? 'Published' : 'Draft'} />}
            {(b.tags || []).map((t) => <Badge key={t}>{t}</Badge>)}
          </div>
        </div>
      </div>
      {facts.length > 0 && (
        <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl border border-line bg-white p-4 text-sm sm:grid-cols-3">
          {facts.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs text-ink-2">{k}</dt><dd className="font-semibold break-words">{v}</dd></div>)}
        </dl>
      )}
      {b.description && <section className="mt-6"><h4 className="text-sm font-bold">About this book</h4><p className="mt-1.5 text-sm leading-relaxed whitespace-pre-line text-ink-2">{b.description}</p></section>}
      {contents && <section className="mt-6"><h4 className="text-sm font-bold">Contents</h4><p className="mt-1.5 text-sm leading-relaxed whitespace-pre-line text-ink-2">{contents}</p></section>}
    </SidePanel>
  )
}
