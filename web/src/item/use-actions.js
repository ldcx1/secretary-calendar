// Each button saves what you wrote before it does its work, only "Remove" does not.
import { doneWords } from '../app/blocks.js'
import { useApp } from '../app/context.js'
import { itemsStillWithAgent } from '../boards/states.js'
import { patch, post } from '../door.js'

export function useActions(draft, opened, saveThen) {
  const { act, close, discuss, setOpen, work } = useApp()
  const { id, at, day: occurrence } = opened
  const { row } = draft
  const title = draft.title.name || row.title
  const itemsWithCard = itemsStillWithAgent(work, [{ id, title: row.title }])

  const STATE_WORDS = {
    done: doneWords(title, itemsWithCard.length > 0),
    wont: `Will not be done: ${title}`,
    open: `Open again: ${title}`,
  }
  const changeState = state =>
    saveThen(() => act(() => post(`/item/${id}/state`, { state, key: occurrence }), STATE_WORDS[state]))()

  const removeWithCard = run => {
    if (itemsWithCard.length) {
      setOpen({ is: 'cut', at, itemsWithCard, onRemove: run })
      return
    }
    close()
    run()
  }
  const removeDays = scope => {
    const run = () => act(() => post(`/item/${id}/remove`, { key: occurrence, scope }), `Removed: ${row.title}`)
    if (scope === 'all') {
      removeWithCard(run)
      return
    }
    close()
    run()
  }
  const remove = () => {
    if (row.rrule && occurrence) {
      setOpen({ is: 'scope', at, title: row.title, remove: true, no: close, yes: removeDays })
      return
    }
    removeWithCard(() => act(() => post(`/item/${id}/remove`), `In the bin: ${row.title}`))
  }

  return {
    changeState,
    remove,
    openItem: other => saveThen(() => setOpen({ is: 'item', at, id: other }))(),
    copy: saveThen(() => act(() => post(`/item/${id}/copy`), `Copied: ${title}`)),
    turnPin: saveThen(() => act(() => patch(`/item/${id}`, { set: { pinned: !row.pinned } }))),
    startFocus: saveThen(() =>
      act(() => post('/focus', { owner: `item:${id}`, key: occurrence, kind: 'pomodoro' }), 'The focus runs'),
    ),
    assign: saveThen(() => setOpen({ is: 'assign', items: [{ id, title }], special: draft.isSpecial })),
    discuss: saveThen(() => discuss(`item:${id}`, { key: occurrence })),
  }
}
