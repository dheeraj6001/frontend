import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'

// The fonts and decoders the book reader (src/admin/lib/pdf.js) loads by URL, straight from the
// pdfjs-dist package so they always match its version: /pdfjs/<folder>/<file>.
function pdfjsFiles() {
  const root = path.resolve('node_modules/pdfjs-dist')
  const folders = ['cmaps', 'standard_fonts', 'wasm', 'iccs']
  const types = { '.wasm': 'application/wasm', '.js': 'text/javascript' }
  return {
    name: 'pdfjs-files',
    configureServer(server) {
      server.middlewares.use('/pdfjs', (req, res, next) => {
        const [, folder, file] = req.url.split('?')[0].split('/')
        const full = path.join(root, folder || '', path.basename(file || ''))
        if (!folders.includes(folder) || !fs.statSync(full, { throwIfNoEntry: false })?.isFile()) return next()
        res.setHeader('Content-Type', types[path.extname(full)] || 'application/octet-stream')
        fs.createReadStream(full).pipe(res)
      })
    },
    generateBundle() {
      for (const folder of folders) {
        for (const file of fs.readdirSync(path.join(root, folder))) {
          this.emitFile({ type: 'asset', fileName: `pdfjs/${folder}/${file}`, source: fs.readFileSync(path.join(root, folder, file)) })
        }
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  // The FastAPI backend (backend/main.py). In dev, API calls go to the Vite
  // server and are proxied there, so the browser sees one origin: no CORS
  // setup is needed and the backend's access_token cookie just works.
  const backend = env.VITE_BACKEND_URL || 'http://localhost:8000'
  // The backend picks the institute from the Host header. A local backend
  // keeps the browser's Host (localhost:5173, registered as an institute's
  // site_url); a remote one (eg. https://psofts.com) needs its own Host.
  const changeOrigin = !/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(backend)
  const target = { target: backend, changeOrigin }

  return {
    plugins: [react(), tailwindcss(), pdfjsFiles()],
    server: {
      port: 5173,
      proxy: {
        '/auth': target,
        '/api': target,
        '/assets': target,
      },
    },
  }
})
