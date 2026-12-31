// "Continue with Google": the backend (GET /auth/google/login?for=notebook) takes the visitor to Google
// and back to /notebook#token=…&nonce=… or #error=…. A fragment never reaches a server.
import { API_URL } from '../api/client'

const NONCE = 'notebook_google_nonce'

export function startGoogle() {
  // Sent along and checked on the way back, so a link made by someone else can't sign you in to their account.
  const nonce = crypto.getRandomValues(new Uint32Array(4)).join('-')
  sessionStorage.setItem(NONCE, nonce)
  window.location.assign(`${API_URL}/auth/google/login?${new URLSearchParams({ for: 'notebook', app: window.location.origin, nonce })}`)
}

function readReturn() {
  const p = new URLSearchParams(window.location.hash.slice(1))
  if (!p.has('nonce')) return null
  window.history.replaceState(window.history.state, '', window.location.pathname)
  let expected = null
  try {
    expected = sessionStorage.getItem(NONCE)
    sessionStorage.removeItem(NONCE)
  } catch {
    // storage blocked
  }
  if (!expected || p.get('nonce') !== expected) return { error: 'Your Google login expired. Please try again.' }
  if (!p.get('token')) return { error: p.get('error') || 'Google login failed. Please try again.' }
  return { token: p.get('token'), user: { name: p.get('name') || '', email: p.get('email') || '' } }
}

// Read once, when the page loads.
let returned = readReturn()

/** The answer Google login came back with, given out once: { token, user }, { error } or null. */
export function takeGoogleReturn() {
  const r = returned
  returned = null
  return r
}
