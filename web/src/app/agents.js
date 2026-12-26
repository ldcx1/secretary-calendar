import { useCallback, useEffect, useRef, useState } from 'react'
import { WORKS } from '../boards/states.js'
import { door, NoAnswer, rpc, setDoor } from '../door.js'
import { useRepeat } from '../ui/repeat.js'
import { isSameRange } from './calendar-data.js'

const LOOK_AT_PROPOSALS = 3_000 // milliseconds
const LOOK_AT_BOARDS = 60_000
const LOOK_AT_RUNNING_CARDS = 15_000
const NO_WORK = []

const secretaryOf = (agents, name) => {
  const agent = agents.find(a => a.name === name && !a.off) || agents.find(a => a.is_default) || agents[0]
  return agent?.name || 'default'
}

export const useAgents = ({ start, data, proposals, tick, range, load, loadNews }) => {
  const [agents, setAgents] = useState([])
  const [can, setCan] = useState({ board: !!door.board, ...door.can })
  const [agentBoards, setAgentBoards] = useState(null)
  const isAsked = useRef(false)
  const work = agentBoards?.work || NO_WORK

  const askWhatItCan = async () => {
    const { name = door.name, agents: known, ...found } = await rpc('can')
    setDoor({ name })
    setCan({ ...found, ...door.can })
    setAgents(known || [])
  }
  useEffect(() => {
    if (isAsked.current) {
      return
    }
    isAsked.current = true
    askWhatItCan().catch(() => {
      isAsked.current = false // The next load asks again.
      setCan(door.can)
    })
  }, [tick])

  const loadWork = useCallback(async () => {
    const asked = range.current
    if (!can.board || !asked) {
      return
    }
    try {
      const found = await rpc('cards', asked)
      if (!isSameRange(asked, range.current)) {
        return
      }
      setAgentBoards(old => (JSON.stringify(old) === JSON.stringify(found) ? old : found))
      if (found.changed) {
        load() // A card gave its task a new state.
      }
    } catch (error) {
      const isBoardOff = !(error instanceof NoAnswer)
      if (isBoardOff) {
        setAgentBoards(null)
      }
    }
  }, [can.board])
  useEffect(() => {
    loadWork()
  }, [tick, data?.start, data?.end, loadWork])

  const isProposalInWork = proposals.some(proposal => proposal.state === 'working')
  const isCardInWork = work.some(card => WORKS.includes(card.state)) || !!agentBoards?.runs.some(run => !run.end)
  useRepeat(isProposalInWork, LOOK_AT_PROPOSALS, loadNews)
  useRepeat(can.board, isCardInWork ? LOOK_AT_RUNNING_CARDS : LOOK_AT_BOARDS, loadWork)

  return {
    agents,
    can,
    agentBoards,
    work,
    loadWork,
    canAssign: !!(can.model || can.board),
    canTalk: !!can.talk,
    hasModel: !!can.model,
    secretary: secretaryOf(agents, start?.settings.secretary),
  }
}
