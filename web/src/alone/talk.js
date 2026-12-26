// "Discuss" with an agent of the program that started this server (docs/host.md). The page has no events of this
// program, so it asks for the answer again and again.
import { post } from '../door.js'

const ask = (what, params) => post('/host/talk', { do: what, ...params })

// The page knows a talk that is gone by this reason, as Hermes gives it.
const withReason = error => {
  if (error.status === 404) {
    error.data = { reason: 'not_found' }
  }
  throw error
}

export const talk = {
  can: async () => true,
  create: async (agent, title) => (await ask('create', { agent, title })).session,
  read: (agent, session) => ask('read', { agent, session }).catch(withReason),
  send: (agent, session, text) => ask('send', { agent, session, text }),
  stop: (agent, session) => ask('stop', { agent, session }),
  drop: (agent, session) => ask('drop', { agent, session }).catch(withReason),
}
