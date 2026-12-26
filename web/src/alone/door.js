import { get, NoAnswer, post } from '../door.js'
import { talk } from './talk.js'

const STORAGE_PREFIX = 'secretary-calendar.'

let askForPassword = () => {}
export const onSignedOut = listener => {
  askForPassword = listener
}

const ask = async (method, path, body) => {
  const headers = body ? { 'Content-Type': 'application/json' } : {}
  try {
    return await fetch('api' + path, { method, headers, body: body ? JSON.stringify(body) : undefined })
  } catch {
    throw new NoAnswer('No connection to the calendar.')
  }
}

export const send = async (method, path, body) => {
  const answer = await ask(method, path, body)
  const data = await answer.json().catch(() => ({}))
  if (answer.status === 401) {
    askForPassword()
  }
  if (!answer.ok) {
    throw Object.assign(new Error(data.error || 'The calendar does not answer.'), { status: answer.status })
  }
  return data
}

const storage = {
  get: key => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_PREFIX + key))
    } catch {
      return null
    }
  },
  set: (key, value) => {
    try {
      localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value))
    } catch {
      // A private window can have no storage. The page works without it.
    }
  },
}

const forgetThisPerson = () => {
  try {
    const ours = Object.keys(localStorage).filter(key => key.startsWith(STORAGE_PREFIX))
    ours.forEach(key => localStorage.removeItem(key))
  } catch {
    // Without a storage there is nothing to forget.
  }
}

// The other tabs of this browser do not show the calendar any more either.
const otherTabs = new BroadcastChannel('secretary-calendar.sign-out')
otherTabs.onmessage = () => askForPassword()

const signOut = async () => {
  await send('POST', '/logout')
  forgetThisPerson()
  askForPassword()
  otherTabs.postMessage('signed out')
}

/** Without a password there is no way out, so the menu does not show one. */
export const findSignOut = async () => {
  const { needed } = await get('/login')
  return needed ? signOut : null
}

const note = (title, body) => {
  if (window.Notification?.permission === 'granted') {
    new Notification(title, { body })
  }
}

const rpc = (name, params) => post(`/host/${name}`, params)

// A proxy can put a path before the page.
const home = new URL('.', location.href).href.replace(/\/$/, '')

export const doorOfServer = { send, rpc, talk, storage, note, home }
