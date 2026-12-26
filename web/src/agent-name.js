import { door } from './door.js'

/** The name can begin with a small letter: "this program". */
export const hostAtStart = () => door.name[0].toUpperCase() + door.name.slice(1)

// Hermes calls the agent of its root folder "default". The person knows it by the name of the program.
export const agentName = name => (name === 'default' ? hostAtStart() : name)

const KEY = 'key:'
const AGENT = 'agent:'
const isProgram = who => who.startsWith(KEY)

/** `who` is "agent:NAME", or "key:NAME" for a program that came with a key. */
export const authorName = who => (isProgram(who) ? who.slice(KEY.length) : agentName(who.replace(AGENT, '')))
export const authorInWords = who => `${isProgram(who) ? 'program' : 'agent'} ${authorName(who)}`
export const isProgramOrAgent = who => isProgram(who) || who.startsWith(AGENT)
