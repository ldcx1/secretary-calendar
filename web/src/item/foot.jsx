import { useApp } from '../app/context.js'
import { Button } from '../ui/button.jsx'
import { Menu } from '../ui/menu.jsx'

export const Foot = ({ actions, draft, question }) => (
  <footer>{question || <Buttons actions={actions} draft={draft} />}</footer>
)

const Buttons = ({ actions, draft }) => (
  <>
    {!draft.isNew && <EntryButtons actions={actions} draft={draft} />}
    <span className="gap" />
    <Button kind="main" type="submit">
      {draft.isNew ? 'Add' : 'Save'}
    </Button>
  </>
)

function EntryButtons({ actions, draft }) {
  const { canAssign, canTalk, hasModel, narrow } = useApp()
  const { isSpecial, row, state, values } = draft
  const isTask = values.kind === 'task'
  const isOpen = state === 'open'
  const isSameKind = row.kind === values.kind
  const canFocus = isTask && isOpen
  const canAssignIt = (isSpecial && hasModel) || (isTask && canAssign)
  return (
    <>
      <MoreMenu actions={actions} canFocus={canFocus && narrow} draft={draft} />
      {canFocus && !narrow && <Button icon="play" label="Start a focus on this task" onClick={actions.startFocus} />}
      {canAssignIt && isSameKind && isOpen && (
        <Button icon={narrow ? null : 'agent'} kind="line" onClick={actions.assign}>
          Assign
        </Button>
      )}
      {canTalk && values.kind !== 'note' && isSameKind && (
        <Button icon={narrow ? null : 'talk'} kind="line" onClick={actions.discuss}>
          Discuss
        </Button>
      )}
    </>
  )
}

function MoreMenu({ actions, canFocus, draft: { isSpecial, row, state, values } }) {
  const isOpen = state === 'open'
  const items = [
    canFocus && { text: 'Start a focus on this task', icon: 'play', do: actions.startFocus },
    isOpen &&
      values.kind === 'task' && {
        text: 'Will not be done',
        icon: 'close',
        do: () => actions.changeState('wont'),
      },
    !isOpen && { text: 'Open again', icon: 'undo', do: () => actions.changeState('open') },
    { text: 'Make a copy', icon: 'copy', do: actions.copy },
    !isSpecial && {
      text: row.pinned ? 'Take the pin away' : 'Pin to the top of its list',
      icon: 'flag',
      do: actions.turnPin,
    },
    '-',
    { text: 'Remove', icon: 'trash', kind: 'danger', do: actions.remove },
  ]
  return <Menu items={items} label={`More for this ${isSpecial ? 'day' : values.kind}`} start />
}
