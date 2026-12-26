import { useApp } from '../app/context.js'
import { IconField } from '../special/icon-field.jsx'
import { titleHint } from '../special/words.js'
import { Button, Choice } from '../ui/button.jsx'
import { isEnter } from '../ui/enter.js'
import { Icon } from '../ui/icon.jsx'
import { TextArea } from '../ui/input.jsx'

const LONGEST_TITLE = 300
const EXAMPLES = { task: 'Buy milk tomorrow 18:00', event: 'Meeting Friday 10:00', note: 'Title' }

const hintOf = ({ isNew, isSpecial, values }) => {
  if (isSpecial) {
    return titleHint(values.special.type)
  }
  return isNew ? EXAMPLES[values.kind] : 'Title'
}

function Ring({ draft, onState }) {
  const { start } = useApp()
  const { state, values } = draft
  const isOpen = state === 'open'
  const list = start.lists.find(l => l.id === values.list_id)
  return (
    <button
      aria-label={isOpen ? 'Done' : 'Open again'}
      className={`ring task big c-${list?.color} ${isOpen ? '' : 'on'}`}
      onClick={() => onState(isOpen ? 'done' : 'open')}
      type="button"
    >
      {!isOpen && <Icon name={state === 'done' ? 'check' : 'close'} size={14} />}
    </button>
  )
}

export function Head({ draft, onLeave, onState, onWrite, save }) {
  const { say, start } = useApp()
  const { isNew, isSpecial, title, values } = draft
  const saveWithEnter = event => {
    if (isEnter(event) && !event.ctrlKey && !event.metaKey) {
      event.preventDefault()
      save()
    }
  }
  const sayWhenCut = event => {
    const pasted = event.clipboardData.getData('text')
    if (title.text.length + pasted.length > LONGEST_TITLE) {
      say(`A title has ${LONGEST_TITLE} letters at most: the end of the text is not here. The note takes all of it.`, {
        isError: true,
      })
    }
  }
  return (
    <div className="head">
      {!isNew && values.kind === 'task' && <Ring draft={draft} onState={onState} />}
      {isSpecial && (
        <IconField
          onChange={icon => draft.change({ special: { ...values.special, icon } })}
          value={values.special.icon || start.special[values.special.type].icon}
        />
      )}
      <TextArea
        aria-label="Title"
        className="title"
        data-first={isNew || undefined}
        elementRef={title.field}
        maxLength={LONGEST_TITLE}
        onChange={event => onWrite(event.target.value.replace(/\n/g, ' '))}
        onKeyDown={saveWithEnter}
        onPaste={sayWhenCut}
        placeholder={hintOf(draft)}
        rows={1}
        value={title.text}
      />
      <Button icon="close" label="Close" onClick={onLeave} />
    </div>
  )
}

export const PartOf = ({ children, onOpen }) => (
  <button className="link part-of" onClick={onOpen} type="button">
    Part of “{children}”<Icon name="right" size={13} />
  </button>
)

const WordsThatCount = ({ pieces, onTakeBack }) => (
  <p className="pieces">
    {pieces.map(({ kind, text }) => (
      <button key={kind + text} onClick={() => onTakeBack(text)} title="Leave this word in the title" type="button">
        {text}
        <Icon name="close" size={11} />
      </button>
    ))}
  </p>
)

const KINDS = [
  ['task', 'Task'],
  ['event', 'Event'],
  ['special', 'Special day'],
]
const WITH_NOTE = [...KINDS, ['note', 'Note']]

export function Kind({ draft }) {
  const { change, showsMore, title, values } = draft
  const pieces = title.read?.pieces || []
  return (
    <div className="kind">
      <Choice
        label="Kind"
        onChange={kind => change({ kind })}
        options={values.kind === 'note' || showsMore ? WITH_NOTE : KINDS}
        quiet
        value={values.kind}
      />
      {pieces.length > 0 && <WordsThatCount onTakeBack={title.takeBack} pieces={pieces} />}
    </div>
  )
}
