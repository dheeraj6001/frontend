// CKEditor 5 super-build, loaded once from its CDN. Used by components/PostEditor.jsx and QuestionEditor.jsx.
import { upload } from '../api/client'

const CKEDITOR_URL = 'https://cdn.ckeditor.com/ckeditor5/41.4.2/super-build/ckeditor.js'
// Premium plugins in the super-build need a licence, so they are switched off.
export const PREMIUM = [
  'AIAssistant', 'CKBox', 'CKFinder', 'EasyImage', 'MultiLevelList', 'RealTimeCollaborativeComments',
  'RealTimeCollaborativeTrackChanges', 'RealTimeCollaborativeRevisionHistory', 'PresenceList', 'Comments',
  'TrackChanges', 'TrackChangesData', 'RevisionHistory', 'Pagination', 'WProofreader', 'MathType',
  'SlashCommand', 'Template', 'DocumentOutline', 'FormatPainter', 'TableOfContents',
  'PasteFromOfficeEnhanced', 'CaseChange',
]
// What the media upload API accepts (apibackend app/utils/upload.py, MEDIA_API).
export const IMAGE_TYPES = ['image/png', 'image/jpeg']
const MAX_IMAGE_BYTES = 5 * 1024 * 1024

let loading
/** Resolves with the build's editors: {ClassicEditor, InlineEditor, …}. */
export function loadCKEditor() {
  if (window.CKEDITOR?.ClassicEditor) return Promise.resolve(window.CKEDITOR)
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script')
      s.src = CKEDITOR_URL
      s.onload = () => (window.CKEDITOR?.ClassicEditor ? resolve(window.CKEDITOR) : reject(new Error('Editor failed to load.')))
      s.onerror = () => {
        loading = null
        s.remove()
        reject(new Error('Editor failed to load. Check your internet connection.'))
      }
      document.head.appendChild(s)
    })
  }
  return loading
}

/** Upload an image to the media library; resolves with its URL. */
export async function uploadImage(file, folder) {
  if (!IMAGE_TYPES.includes(file.type)) throw new Error('Use a PNG or JPG image.')
  if (file.size > MAX_IMAGE_BYTES) throw new Error('Images must be 5 MB or smaller.')
  const res = await upload('/api/admin/media/upload', file, { folder })
  const url = res?.file || res?.url
  if (!url) throw new Error('Upload failed. Please try again.')
  return url
}

/** CKEditor plugin: images pasted, dropped or picked go to the media library (`folder`, eg. "questions"), or through `send(file)`. */
export const mediaUploadAdapter = (folder, send = uploadImage) =>
  function MediaUploadAdapter(editor) {
    editor.plugins.get('FileRepository').createUploadAdapter = (loader) => ({
      // CKEditor shows a rejected upload's reason (a string) as an "Upload failed" warning.
      upload: () =>
        loader.file
          .then((file) => send(file, folder))
          .then((url) => ({ default: url }))
          .catch((err) => Promise.reject(err?.message || 'Upload failed. Please try again.')),
      abort: () => {},
    })
  }
