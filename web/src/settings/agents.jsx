import { agentName } from '../agent-name.js'
import { useApp } from '../app/context.js'
import { door, put } from '../door.js'
import { Switch } from '../ui/button.jsx'
import { Field, Group, TextLine } from '../ui/field.jsx'
import { ListField, SelectField, useSettings } from './fields.jsx'

const RIGHTS = [
  ['propose', 'only propose'],
  ['write', 'may write'],
]

const Secretary = () => {
  const { agents } = useApp()
  const [{ secretary }, change] = useSettings()
  const others = agents.filter(agent => !agent.is_default).map(({ name }) => [name, agentName(name)])
  const isKnown = agents.some(agent => agent.name === secretary)
  return (
    <Group help="This agent answers when you press “Discuss”. “Assign” offers it first." title="Secretary">
      <SelectField
        label="Agent"
        onChange={name => change({ secretary: name })}
        options={[['', `The default agent of ${door.name}`], ...others]}
        value={isKnown ? secretary : ''}
      />
    </Group>
  )
}

const Rights = () => {
  const { start, act } = useApp()
  return (
    <Group
      help={[
        'With “may write”, an agent changes the tasks of a list without a question. You see its name on each change.',
        'It still asks before it changes an event, a repeat or a habit. It never deletes.',
      ]}
      title="What an agent may do in a list"
    >
      {start.lists.map(list => (
        <ListField
          key={list.id}
          list={list}
          name={`Agents in ${list.name}`}
          onChange={agent => act(() => put('/simple/list', { id: list.id, agent }))}
          options={RIGHTS}
          value={list.agent}
        />
      ))}
    </Group>
  )
}

const BoardOfEachAgent = () => {
  const { agents } = useApp()
  const [{ boards }, change] = useSettings()
  const setBoard = (agent, board) => {
    const { [agent]: _, ...rest } = boards
    return change({ boards: board ? { ...rest, [agent]: board } : rest })
  }
  return (
    <Group
      help={`“Do it” makes a card on this board. Empty: the board that ${door.name} uses now.`}
      title="Boards for “Do it”"
    >
      {agents.map(({ name }) => (
        <Field key={name} label={agentName(name)}>
          <TextLine
            aria-label={`Board of ${name}`}
            onSend={board => setBoard(name, board)}
            placeholder="board"
            type="text"
            value={boards[name] || ''}
          />
        </Field>
      ))}
    </Group>
  )
}

const BoardsInTheCalendar = () => {
  const { agentBoards } = useApp()
  const [{ cards }, change] = useSettings()
  if (!agentBoards) {
    return null
  }
  const { boards, problem } = agentBoards
  const setCards = part => change({ cards: part })
  const turn = (slug, on) => {
    const chosen = boards.filter(board => (board.slug === slug ? on : board.on)).map(board => board.slug)
    const areAll = chosen.length === boards.length
    setCards({ boards: areAll ? null : chosen }) // null: a board that comes later is on too
  }
  return (
    <Group
      help={
        problem ||
        'A thin line in the calendar shows when an agent worked. A card that waits for you is in the panel at the side.'
      }
      title="Boards of the agents"
    >
      {!boards.length && !problem && (
        <p className="field">
          <span>There is no board with a card yet.</span>
        </p>
      )}
      {boards.map(board => (
        <Switch hint={board.problem} key={board.slug} on={board.on} onChange={on => turn(board.slug, on)}>
          {board.name}
        </Switch>
      ))}
      {boards.length > 0 && (
        <Switch
          hint={`Leave it off when ${door.name} sends you this already`}
          on={cards.remind}
          onChange={remind => setCards({ remind })}
        >
          Remind me when a card waits for me
        </Switch>
      )}
      {boards.length > 0 && cards.remind && (
        <Switch
          hint="An agent wrote this title, and it goes to Matrix or ntfy"
          on={cards.title}
          onChange={title => setCards({ title })}
        >
          With the title of the card
        </Switch>
      )}
    </Group>
  )
}

export function Agents() {
  const { agents, can } = useApp()
  const hasAgents = agents.length > 0
  return (
    <>
      {hasAgents && <Secretary />}
      <Rights />
      {hasAgents && can.board && <BoardOfEachAgent />}
      <BoardsInTheCalendar />
    </>
  )
}
