// What YouTube tells about a video without an API key: picture, title and length.
// (The description is only available through the YouTube Data API, which needs a key.)

/** Video id in any kind of YouTube link (watch, youtu.be, shorts, live, embed), or ''. */
export const youtubeId = (url) => String(url || '').match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})(?![\w-])/)?.[1] ?? ''
export const isYoutubeThumb = (url) => /^https:\/\/i\.ytimg\.com\/vi\//.test(url || '')

/** Best 16:9 picture YouTube has for a video ('' when there is none). Not every video has the large one. */
export async function youtubeThumb(id) {
  for (const name of ['maxresdefault', 'mqdefault']) {
    const url = `https://i.ytimg.com/vi/${id}/${name}.jpg`
    const width = await new Promise((done) => {
      const img = new Image()
      img.onload = () => done(img.naturalWidth)
      img.onerror = () => done(0)
      img.src = url
    })
    if (width > 120) return url // 120 px wide is YouTube's grey "no picture" image
  }
  return ''
}

/** Title of a video, or '' when YouTube doesn't give one (private, removed, offline). */
export async function youtubeTitle(id) {
  try {
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`)
    return res.ok ? String((await res.json()).title || '').replace(/\s+/g, ' ').trim() : ''
  } catch {
    return ''
  }
}

let playerApi // promise of window.YT, loaded once
function loadPlayerApi() {
  playerApi ??= new Promise((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT)
    window.onYouTubeIframeAPIReady = () => resolve(window.YT)
    const script = document.createElement('script')
    script.src = 'https://www.youtube.com/iframe_api'
    script.onerror = () => {
      playerApi = undefined // try again next time
      script.remove()
      reject(new Error('YouTube player not available'))
    }
    document.head.append(script)
  })
  return playerApi
}

/** 65 → "1:05", 29640 → "8:14:00" */
function clock(seconds) {
  const t = Math.round(seconds)
  const two = (n) => String(n).padStart(2, '0')
  const h = Math.floor(t / 3600)
  const m = Math.floor(t / 60) % 60
  return h ? `${h}:${two(m)}:${two(t % 60)}` : `${m}:${two(t % 60)}`
}

/** Length of a video as text, or '' (live, private, embedding turned off, offline). Read from a hidden player that never plays. */
export async function youtubeDuration(id) {
  const YT = await loadPlayerApi().catch(() => null)
  if (!YT) return ''
  const box = document.createElement('div')
  box.setAttribute('aria-hidden', 'true')
  box.style.cssText = 'position:fixed;left:-9999px;top:0;width:320px;height:180px;visibility:hidden'
  box.append(document.createElement('div'))
  document.body.append(box)
  let player
  let poll
  const seconds = await new Promise((done) => {
    const giveUp = setTimeout(() => done(0), 10000)
    const finish = (n) => {
      clearTimeout(giveUp)
      done(n)
    }
    player = new YT.Player(box.firstChild, {
      videoId: id,
      events: {
        onReady: () => {
          const read = () => {
            if (player.getVideoData?.()?.isLive) return finish(0)
            const n = player.getDuration?.()
            if (n > 0) finish(n)
          }
          poll = setInterval(read, 250)
          read()
        },
        onError: () => finish(0),
      },
    })
  })
  clearInterval(poll)
  try {
    player.destroy()
  } catch {
    // The player never got ready; removing its box is enough.
  }
  box.remove()
  return seconds ? clock(seconds) : ''
}
