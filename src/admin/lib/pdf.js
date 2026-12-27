// Opens a PDF with PDF.js (Mozilla's viewer library). Import this file lazily: it is large.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.min.mjs'
import PdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker'

// Fonts and decoders some PDFs need (scanned books, Hindi/Chinese/Japanese encodings...).
// vite.config.js serves them from the pdfjs-dist package.
const FILES = `${import.meta.env.BASE_URL}pdfjs/`

/** {doc, close()} for the PDF in `data` (an ArrayBuffer). close() stops the worker and frees the memory. */
export async function openPdf(data) {
  const port = new PdfWorker()
  const worker = pdfjs.PDFWorker.create({ port })
  const task = pdfjs.getDocument({
    data,
    worker,
    cMapUrl: `${FILES}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${FILES}standard_fonts/`,
    wasmUrl: `${FILES}wasm/`,
    iccUrl: `${FILES}iccs/`,
  })
  const close = () => {
    task.destroy().catch(() => {}).finally(() => {
      worker.destroy()
      port.terminate()
    })
  }
  try {
    return { doc: await task.promise, close }
  } catch (err) {
    close()
    throw new Error(err?.name === 'PasswordException' ? 'This PDF is locked with a password, so it can’t be shown.' : 'This file is damaged or isn’t a PDF. Edit the book and upload the file again.', { cause: err })
  }
}
