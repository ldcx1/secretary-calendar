import { patch, post, rpc } from '../door.js'
import { dayShort, timeText } from '../time.js'

const startInWords = to => (to.all_day ? dayShort(to.start) : `${dayShort(to.start)}, ${timeText(to.start)}`)

export const blockMover = ({ act, setMoved, setOpen, where }) => {
  const actOr = (revert, run, text) =>
    act(run, text).then(done => {
      if (!done) {
        revert()
      }
    })

  const moveCard = (card, to) => {
    const { start, end, all_day } = to
    act(() => rpc('look', { ...card, start, end, all_day }), `In your calendar: ${startInWords(to)}`)
  }

  const moveHabit = (block, id, { start, end }, revert) => {
    const time = `${timeText(start)} to ${timeText(end)}`
    actOr(
      revert,
      () => post(`/habit/${id}/day`, { key: block.key || 'new', start, end }),
      `${block.title}: ${dayShort(start)}, ${time}. Only on this day`,
    )
  }

  const moveItem = (block, id, to, { revert, el }) => {
    const { start, end, all_day } = to
    // From the top of a day to an hour: the server knows the length of the task.
    const isLengthUnknown = block.all_day && !all_day
    const set = isLengthUnknown ? { start, all_day } : { start, end, all_day }
    const hasEnd = !all_day && set.end
    const text = `${block.title}: ${startInWords(to)}${hasEnd ? ` to ${timeText(end)}` : ''}`
    const send = scope => actOr(revert, () => patch(`/item/${id}`, { set, key: block.key, scope }), text)

    const isOneOfMany = block.repeat && block.key
    if (!isOneOfMany) {
      send('one')
      return
    }
    setOpen({
      is: 'scope',
      at: where(el),
      title: block.title,
      no: () => {
        revert()
        setOpen(null)
      },
      yes: scope => {
        setOpen(null)
        send(scope)
      },
    })
  }

  return ({ block, ghost, line }, to, { revert, el, copy }) => {
    if (block.card) {
      moveCard(block.card, to)
      return
    }
    if (ghost) {
      setMoved(moved => ({ ...moved, [line]: { start: to.start, end: to.end } }))
      return
    }
    const [kind, id] = block.owner.split(':')
    if (kind === 'habit') {
      moveHabit(block, id, to, revert)
      return
    }
    if (copy) {
      revert()
      act(() => post(`/item/${id}/copy`, { start: to.start }), `Copied: ${block.title}`)
      return
    }
    moveItem(block, id, to, { revert, el })
  }
}
