// "Discuss" is a normal session of Hermes with the agent. These are the calls that Hermes itself makes for a chat.
import { NoAnswer } from '../door.js'
import { isNoConnection } from './no-connection.js'
import { host } from './sdk.js'

const withPlainWords = error => {
  throw isNoConnection(error) ? new NoAnswer('Hermes does not answer') : error
}

// The calls name the agent each time, because the calendar can be open under another one.
const askAgent = async (agent, method, params) => {
  const connection = host.activeConnectionId?.() || null
  const routes = await host.profileRoutes().catch(() => [])
  const isHere = route => (connection ? route.connectionId === connection : route.mode === 'local')
  const route = routes.find(route => route.targetProfile === agent && isHere(route)) || agent
  return host
    .requestProfile(route, method, { ...params, profile: agent }, undefined, { spawnPriority: 'foreground' })
    .catch(withPlainWords)
}

export const talk = {
  // Another agent has the tools and the facts of the calendar only when the plugin is installed for it too.
  can: async agent => {
    try {
      const answer = await askAgent(agent, 'plugin.secretary-calendar.can', {})
      return answer?.agent === agent
    } catch (error) {
      if (error instanceof NoAnswer) {
        throw error
      }
      return false
    }
  },
  create: async (agent, title) => {
    const session = await askAgent(agent, 'session.create', { title })
    return session.stored_session_id || session.session_id
  },
  read: (agent, session) => askAgent(agent, 'session.resume', { session_id: session }),
  send: (agent, session, text) => askAgent(agent, 'prompt.submit', { session_id: session, text }),
  // Before the agent begins, "interrupt" finds nothing to stop. Then the question itself is taken back.
  stop: async (agent, session, sent) => {
    if (sent?.admission_id) {
      const question = { session_id: session, admission_id: sent.admission_id }
      await askAgent(agent, 'prompt.cancel', question).catch(() => {})
    }
    return askAgent(agent, 'session.interrupt', { session_id: session })
  },
  settle: (agent, session, lost) =>
    askAgent(agent, 'prompt.resolve_unknown', { session_id: session, admission_id: lost.admission_id }),
  drop: async (agent, session) => {
    const { revision, execution_generation } = await askAgent(agent, 'session.resume', {
      session_id: session,
      omit_messages: true,
    })
    return askAgent(agent, 'session.mutate', {
      session_id: session,
      request_id: crypto.randomUUID(),
      expected_revision: revision,
      expected_generation: execution_generation,
      operation: 'delete',
      payload: {},
    })
  },
  open: (agent, session) => host.openSession(session, { profile: agent }),
  on: listener => host.onEvent('*', listener),
}
