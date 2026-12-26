import { itemsStillWithAgent } from '../boards/states.js'
import { post } from '../door.js'

const withSubtasks = count => (count ? `, and ${count} ${count === 1 ? 'subtask' : 'subtasks'}` : '')

// A tick leaves the card of the agent alone.
export const doneWords = (title, isWithAgent) => answer =>
  `Done: ${title}${withSubtasks(answer.below)}${isWithAgent ? '. The agent still works on its card' : ''}`

const toggle = (picked, block, id) => {
  const next = new Map(picked)
  if (!next.delete(block.id)) {
    next.set(block.id, { id, key: block.key, title: block.title })
  }
  return next
}

const windowOf = (block, isTaskAbove) => {
  const [kind, id] = block.owner.split(':')
  if (kind === 'habit') {
    return { is: 'habitday', block }
  }
  if (isTaskAbove) {
    return { is: 'item', id: block.parent_id }
  }
  return { is: 'item', id, day: block.key, block }
}

export const blockActions = ({ act, setOpen, setPicked, where, work }) => {
  const isWithAgent = id => itemsStillWithAgent(work, [{ id }]).length > 0

  const tickOff = block => {
    const [kind, id] = block.owner.split(':')
    const isOpen = block.state === 'open'
    const state = isOpen ? 'done' : 'open'
    const words = isOpen ? doneWords(block.title, isWithAgent(id)) : `Open again: ${block.title}`
    if (kind === 'habit') {
      const day = block.key ? { key: block.key } : { key: 'new', start: null, day: block.day }
      return act(() => post(`/habit/${id}/day`, { ...day, state }), words)
    }
    return act(() => post(`/item/${id}/state`, { state, key: block.key }), words)
  }

  // A step can be a subtask without a day. In a repeated task a step is done on this day only.
  const tickStep = (block, step) => {
    const [, id] = block.owner.split(':')
    const send = step.task
      ? () => post(`/item/${step.id}/state`, { state: 'done' })
      : () => post(`/item/${id}/step`, { step: step.id, done: true, key: block.key })
    return act(send, doneWords(step.text))
  }

  const openBlock = (block, element, { event, isMany, isRing, stepId, isTaskAbove } = {}) => {
    if (!block.owner) {
      return
    }
    const [kind, id] = block.owner.split(':')
    if (isMany && kind === 'item') {
      setPicked(picked => toggle(picked, block, id))
      return
    }
    if (isRing) {
      tickOff(block)
      return
    }
    if (stepId) {
      const step = block.todo.find(s => s.id === stepId)
      tickStep(block, step)
      return
    }
    setOpen({ at: where(element, event), ...windowOf(block, isTaskAbove) })
  }

  return { openBlock, tickOff }
}
