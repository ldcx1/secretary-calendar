import { useApp } from '../app/context.js'
import { itemsStillWithAgent } from '../boards/states.js'
import { post } from '../door.js'
import { addDays } from '../time.js'
import { Button } from '../ui/button.jsx'
import { Menu } from '../ui/menu.jsx'
import { PRIORITIES, PRIORITY_NAMES } from './priorities.js'

export function ManyBar() {
  const { act, canAssign, now, picked, setOpen, setPicked, start, where, work } = useApp()
  const items = [...picked.values()]
  const today = now.slice(0, 10)
  const chooseNothing = () => setPicked(new Map())

  const change = async (what, value, words) => {
    const isDone = await act(
      () => post('/many', { items, do: what, value }),
      `${items.length === 1 ? items[0].title : `${items.length} tasks`}: ${words}`,
    )
    if (isDone) {
      chooseNothing()
    }
  }
  const remove = event => {
    const go = () => change('remove', null, 'in the bin')
    const withAgent = itemsStillWithAgent(work, items)
    if (withAgent.length) {
      setOpen({
        is: 'cut',
        at: where(event.currentTarget),
        itemsWithCard: withAgent,
        count: items.length,
        onRemove: go,
      })
    } else {
      go()
    }
  }
  const days = [
    { text: 'Today', do: () => change('day', today, 'today') },
    { text: 'Tomorrow', do: () => change('day', addDays(today, 1), 'tomorrow') },
    { text: 'In one week', do: () => change('day', addDays(today, 7), 'in one week') },
    { text: 'No day', do: () => change('day', null, 'without a day') },
  ]
  const lists = start.lists
    .filter(list => !list.archived)
    .map(({ id, name }) => ({ text: name, do: () => change('list', id, name) }))
  const priorities = PRIORITIES.map(priority => {
    const name = PRIORITY_NAMES[priority]
    return { text: name, do: () => change('priority', priority, name) }
  })
  return (
    <div className="many" role="toolbar">
      <b>{items.length} chosen</b>
      <Button icon="check" kind="line" onClick={() => change('done', null, 'done')}>
        Done
      </Button>
      <Menu items={days} kind="line" label="Move to a day">
        Day
      </Menu>
      <Menu items={lists} kind="line" label="Move to a list">
        List
      </Menu>
      <Menu items={priorities} kind="line" label="Priority">
        Priority
      </Menu>
      {canAssign && (
        <Button icon="agent" kind="line" onClick={() => setOpen({ is: 'assign', items })}>
          Assign
        </Button>
      )}
      <Button icon="trash" label="Remove" onClick={remove} />
      <Button icon="close" label="Choose nothing" onClick={chooseNothing} />
    </div>
  )
}
