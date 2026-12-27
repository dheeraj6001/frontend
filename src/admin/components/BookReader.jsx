// Reads a book in the page's content area (the menus stay usable): two facing pages that turn like a real book (one page on narrow screens).
import { BookOpen, ChevronLeft, ChevronRight, Loader2, Maximize, Minimize, X, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'

import { request } from '../api/client'
import { Button, cx } from './ui'

const ZOOMS = [1, 1.25, 1.5, 2, 2.5]
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))

/** One page drawn into a w × h box. The old drawing stays until the new one is ready, so resizing doesn't flash. */
function PdfPage({ doc, n, w, h }) {
  const box = useRef(null)
  const [state, setState] = useState('loading')
  useEffect(() => {
    let task
    let stopped = false
    async function draw() {
      try {
        const page = await doc.getPage(n)
        if (stopped) return
        const natural = page.getViewport({ scale: 1 })
        const fit = Math.min(w / natural.width, h / natural.height)
        const sharp = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(16e6 / (w * h))) // 16 MP: the most phones can draw
        const viewport = page.getViewport({ scale: fit * sharp })
        const canvas = document.createElement('canvas')
        canvas.width = Math.floor(viewport.width)
        canvas.height = Math.floor(viewport.height)
        canvas.style.width = `${natural.width * fit}px`
        canvas.style.height = `${natural.height * fit}px`
        task = page.render({ canvas, viewport })
        await task.promise
        if (stopped) return
        box.current?.replaceChildren(canvas)
        setState('ready')
      } catch (err) {
        if (!stopped && err?.name !== 'RenderingCancelledException') setState('failed')
      }
    }
    draw()
    return () => {
      stopped = true
      task?.cancel()
    }
  }, [doc, n, w, h])
  return (
    <div className="absolute inset-0 grid place-items-center bg-white" data-page={n} data-state={state}>
      <div ref={box} className="grid place-items-center" />
      {state !== 'ready' && <div className="absolute inset-0 grid place-items-center text-sm text-ink-2">{state === 'failed' ? `Page ${n} can’t be shown` : <Loader2 className="size-5 animate-spin" />}</div>}
    </div>
  )
}

/**
 * The paper: each leaf has a page on its front and one on its back, and turns around the spine.
 * Page 1 is the cover, alone on the right; then 2-3, 4-5... Narrow screens show one page per leaf.
 */
function Pages({ doc, page, count, two, w, h, onTurn }) {
  const turned = two ? Math.floor(page / 2) : page - 1 // how many leaves lie on the left
  const leaves = two ? Math.ceil(count / 2) : count
  const [prev, setPrev] = useState(turned)
  const [moving, setMoving] = useState(-1) // the leaf in the air: drawn above the others
  if (prev !== turned) {
    setPrev(turned)
    setMoving(Math.abs(turned - prev) === 1 ? Math.min(turned, prev) : -1)
  }
  // The open pages plus one leaf each way, so the next turn is already drawn.
  const from = Math.max(0, turned - 2)
  const shown = Array.from({ length: Math.min(leaves, turned + 2) - from }, (_, i) => from + i)
  const shift = !two ? 0 : turned === 0 ? -w / 2 : page === count && count % 2 === 0 ? w / 2 : 0 // a lone cover sits in the middle
  return (
    <div className="book-sheets relative shrink-0" style={{ width: two ? w * 2 : w, height: h, transform: `translateX(${shift}px)`, perspective: `${w * 5}px` }}>
      {shown.map((i) => {
        const front = two ? i * 2 + 1 : i + 1
        const back = two && front + 1 <= count ? front + 1 : 0
        const over = i < turned
        return (
          <div
            key={i}
            className="book-leaf absolute top-0 cursor-pointer"
            data-turned={over}
            style={{ left: two ? w : 0, width: w, height: h, transform: `rotateY(${over ? -180 : 0}deg)`, zIndex: i === moving ? leaves + 1 : over ? i : leaves - i }}
            onTransitionEnd={(e) => e.target === e.currentTarget && setMoving(-1)}
            onClick={() => onTurn(over ? -1 : 1)}
          >
            <div className="book-side shadow-xl">
              <PdfPage doc={doc} n={front} w={w} h={h} />
              {two && <div className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-linear-to-r from-black/10 to-transparent" />}
            </div>
            {two && (
              <div className="book-side book-back shadow-xl">
                {back > 0 && <PdfPage doc={doc} n={back} w={w} h={h} />}
                <div className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-linear-to-l from-black/10 to-transparent" />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

const BarButton = ({ icon: Icon, label, ...rest }) => (
  <button type="button" aria-label={label} title={label} {...rest} className="grid size-9 shrink-0 place-items-center rounded-lg text-ink-2 hover:bg-page hover:text-ink disabled:pointer-events-none disabled:opacity-30">
    <Icon className="size-5" />
  </button>
)

/** `path`: the API path the book's file is streamed from. */
export function BookReader({ title, author, path, onClose }) {
  const [book, setBook] = useState(null) // {doc, count, ratio} | {text}
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [typed, setTyped] = useState(null) // page number being typed
  const [zoom, setZoom] = useState(1)
  const [room, setRoom] = useState(null) // {w, h} available for the book
  const [full, setFull] = useState(false)
  const reader = useRef(null)
  const stage = useRef(null)
  const touch = useRef(null)

  useEffect(() => {
    let stopped = false
    let close
    async function load() {
      try {
        const res = await request(path, { raw: true })
        if ((res.headers.get('Content-Type') || '').startsWith('text/')) {
          const text = await res.text()
          if (!stopped) setBook({ text })
          return
        }
        const [{ openPdf }, data] = await Promise.all([import('../lib/pdf'), res.arrayBuffer()])
        if (stopped) return
        const pdf = await openPdf(data)
        close = pdf.close
        if (stopped) return close()
        const first = (await pdf.doc.getPage(1)).getViewport({ scale: 1 })
        if (!stopped) setBook({ doc: pdf.doc, count: pdf.doc.numPages, ratio: first.width / first.height })
      } catch (err) {
        if (!stopped) setError(err.message || 'This book could not be opened.')
      }
    }
    load()
    return () => {
      stopped = true
      close?.()
    }
  }, [path])

  useEffect(() => {
    const before = document.activeElement
    window.scrollTo(0, 0)
    reader.current?.focus({ preventScroll: true })
    const watch = new ResizeObserver(([e]) => setRoom({ w: e.contentRect.width, h: e.contentRect.height }))
    watch.observe(stage.current)
    return () => {
      watch.disconnect()
      before?.focus?.({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    const sync = () => setFull(document.fullscreenElement === reader.current)
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])
  const toggleFull = async () => {
    if (document.fullscreenElement) return document.exitFullscreen()
    if (full) return setFull(false)
    try {
      await reader.current.requestFullscreen()
    } catch {
      setFull(true) // iPhones can't make a page full screen: fill the browser window instead
    }
  }

  const count = book?.count || 0
  const two = !!room && room.w >= 720 && room.w > room.h && count > 1
  // In two-page view `page` is the left page (1 = the cover alone).
  const at = two && page > 1 ? page - (page % 2) : page
  const last = two ? count - (count > 1 && count % 2) : count
  const turn = (by) => {
    setTyped(null)
    setPage(two ? (by > 0 ? (at === 1 ? 2 : Math.min(at + 2, last)) : Math.max(at - 2, 1)) : clamp(at + by, 1, count))
  }
  const goTo = (n) => {
    setTyped(null)
    if (n >= 1) setPage(clamp(Math.floor(n), 1, count))
  }
  const step = (by) => setZoom((z) => ZOOMS[clamp(ZOOMS.indexOf(z) + by, 0, ZOOMS.length - 1)])

  const onKey = useEffectEvent((e) => {
    // Keys typed in the menus or the top search belong to them.
    if (e.target !== document.body && !reader.current?.contains(e.target)) return
    if (e.key === 'Escape') return full ? toggleFull() : onClose()
    if (!count || e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return
    const act = { ArrowRight: () => turn(1), PageDown: () => turn(1), ArrowLeft: () => turn(-1), PageUp: () => turn(-1), Home: () => goTo(1), End: () => goTo(count), '+': () => step(1), '=': () => step(1), '-': () => step(-1), f: toggleFull }[e.key]
    if (!act) return
    e.preventDefault()
    act()
  })
  useEffect(() => {
    const listen = (e) => onKey(e)
    document.addEventListener('keydown', listen)
    return () => document.removeEventListener('keydown', listen)
  }, [])

  let size = null
  if (book?.doc && room) {
    const pad = room.w < 720 ? 16 : 48
    const w = Math.min((room.w - pad * 2) / (two ? 2 : 1), (room.h - pad) * book.ratio)
    size = { w: Math.max(80, Math.floor(w * zoom)), h: Math.max(80, Math.floor((w * zoom) / book.ratio)) }
  }
  const label = two && at > 1 && at < count ? `${at}–${at + 1}` : String(at)

  return (
    <section ref={reader} tabIndex={-1} aria-label={`Reading ${title}`} className={cx('flex flex-col overflow-hidden bg-white outline-none', full ? 'fixed inset-0 z-50' : 'h-[calc(100dvh-6rem)] min-h-96 rounded-2xl border border-line shadow-sm shadow-ink/5 lg:h-[calc(100dvh-7.5rem)]')}>
      <div className="flex items-center gap-3 border-b border-line px-3 py-2 sm:px-4">
        <BookOpen className="size-5 shrink-0 text-brand" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-bold">{title}</h2>
          {author && <p className="truncate text-xs text-ink-2">{author}</p>}
        </div>
        {count > 0 && (
          <>
            <BarButton icon={ZoomOut} label="Zoom out" disabled={zoom === ZOOMS[0]} onClick={() => step(-1)} />
            <span className="hidden w-11 text-center text-xs tabular-nums sm:block">{Math.round(zoom * 100)}%</span>
            <BarButton icon={ZoomIn} label="Zoom in" disabled={zoom === ZOOMS.at(-1)} onClick={() => step(1)} />
          </>
        )}
        <BarButton icon={full ? Minimize : Maximize} label={full ? 'Exit full screen' : 'Full screen'} onClick={toggleFull} />
        <BarButton icon={X} label="Close book" onClick={onClose} />
      </div>

      <div
        ref={stage}
        className={cx('relative isolate flex min-h-0 flex-1 bg-page', zoom > 1 || book?.text !== undefined ? 'overflow-auto' : 'overflow-hidden')}
        onTouchStart={(e) => { touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null }}
        onTouchEnd={(e) => {
          const start = touch.current
          touch.current = null
          if (!start || zoom > 1 || !count) return
          const dx = e.changedTouches[0].clientX - start.x
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.changedTouches[0].clientY - start.y)) turn(dx < 0 ? 1 : -1)
        }}
      >
        {error ? (
          <div role="alert" className="m-auto max-w-sm p-6 text-center">
            <p className="font-semibold">This book can’t be opened</p>
            <p className="mt-1 mb-4 text-sm text-ink-2">{error}</p>
            <Button variant="secondary" onClick={onClose}>Close</Button>
          </div>
        ) : book?.text !== undefined ? (
          <pre className="mx-auto my-6 h-fit w-full max-w-3xl rounded-lg bg-white p-6 font-sans text-sm leading-relaxed whitespace-pre-wrap text-ink sm:p-10">{book.text}</pre>
        ) : size ? (
          <div className="m-auto p-2"><Pages key={two ? 'two' : 'one'} doc={book.doc} page={at} count={count} two={two} w={size.w} h={size.h} onTurn={turn} /></div>
        ) : (
          <div role="status" className="m-auto flex items-center gap-2 text-sm text-ink-2"><Loader2 className="size-5 animate-spin" /> Opening book…</div>
        )}
      </div>

      {count > 0 && (
        <div className="flex items-center justify-center gap-2 border-t border-line px-3 py-2 text-sm">
          <BarButton icon={ChevronLeft} label="Previous page" disabled={at <= 1} onClick={() => turn(-1)} />
          <form onSubmit={(e) => { e.preventDefault(); goTo(Number(typed ?? at)) }} className="flex items-center gap-1.5">
            <input
              aria-label="Page number"
              inputMode="numeric"
              value={typed ?? label}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setTyped(e.target.value.replace(/\D/g, ''))}
              onBlur={() => setTyped(null)}
              className="w-16 rounded-lg border border-line bg-white px-2 py-1 text-center tabular-nums outline-none focus:border-brand"
            />
            <span className="text-ink-2 tabular-nums">of {count}</span>
          </form>
          <BarButton icon={ChevronRight} label="Next page" disabled={at >= last} onClick={() => turn(1)} />
        </div>
      )}
    </section>
  )
}
