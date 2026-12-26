// The way to the server. Hermes and the small web server give their own functions: plugin.jsx and alone.jsx call
// setDoor().
export const door = {
  name: 'this program', // the program around the calendar, as the sentences of the page call it
  can: {}, // what the page knows of this program without a question: {model, board, later, talk}
  send: null, // (method, path, body) => the answer
  rpc: null, // (name, params) => the answer of a call that needs this program
  talk: null, // the calls for a talk with an agent
  board: null, // () => opens the board of the agents
  signOut: null, // () => ends the session of this browser. In Hermes, that is a thing of Hermes.
  themed: false, // There is a theme around the page that it can follow.
  home: '', // the address of the server, when it also has the feed
  note: () => {}, // (title, body) => a message of the computer
  storage: { get: () => null, set: () => {} }, // what this device keeps
}
export const setDoor = parts => Object.assign(door, parts)

// The calendar did not answer at all. That is another thing than an answer that says no, or that says "I have a fault".
export class NoAnswer extends Error {}

const asQuery = values => {
  if (!values) {
    return ''
  }
  const known = Object.entries(values).filter(([, value]) => value !== undefined && value !== null)
  return `?${new URLSearchParams(known)}`
}
export const get = (path, query) => door.send('GET', path + asQuery(query))
export const post = (path, body = {}) => door.send('POST', path, body)
export const put = (path, body = {}) => door.send('PUT', path, body)
export const patch = (path, body = {}) => door.send('PATCH', path, body)

// The page names a new row itself. So a row that it sends again, because the answer was lost, is still one row.
export const newId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(6)), byte => byte.toString(16).padStart(2, '0')).join('')

export const rpc = async (name, params = {}) => {
  const answer = await door.rpc(name, params)
  if (answer?.error) {
    throw new Error(answer.error)
  }
  return answer
}
