import { useRef } from 'react'
import { authorInWords, isProgramOrAgent } from '../agent-name.js'
import { newId } from '../door.js'
import { dayShort } from '../time.js'
import { Button } from '../ui/button.jsx'
import { isEnter } from '../ui/enter.js'
import { Field } from '../ui/field.jsx'
import { Icon } from '../ui/icon.jsx'
import { Input, TextArea } from '../ui/input.jsx'

export function MoreFields({ draft, onOpen }) {
  const { change, isNew, row, values } = draft
  const isChangedByOther = !isNew && isProgramOrAgent(row.updated_by || '')
  return (
    <div className="more">
      <Note onChange={note => change({ note })} value={values.note} />
      <Steps onChange={checklist => change({ checklist })} value={values.checklist} />
      {!isNew && values.kind === 'task' && <Subtasks draft={draft} onOpen={onOpen} />}
      {isChangedByOther && <p className="quiet">Last changed by the {authorInWords(row.updated_by)}.</p>}
    </div>
  )
}

const LETTERS_OF_A_LINE = 60
const linesOf = text => text.split('\n').length + Math.floor(text.length / LETTERS_OF_A_LINE)

const Note = ({ value, onChange }) => (
  <Field label="Note">
    <TextArea
      onChange={event => onChange(event.target.value)}
      rows={Math.min(9, Math.max(2, linesOf(value)))}
      value={value}
    />
  </Field>
)

function Steps({ value: steps, onChange }) {
  const box = useRef(null)
  const change = (index, more) => onChange(steps.map((step, i) => (i === index ? { ...step, ...more } : step)))
  const remove = index => onChange(steps.filter((_, i) => i !== index))
  const add = index => {
    onChange([...steps.slice(0, index), { id: newId(), text: '', done: false }, ...steps.slice(index)])
    setTimeout(() => box.current?.querySelectorAll('.step input[type=text]')[index]?.focus(), 0)
  }
  return (
    <div className="steps" ref={box}>
      <span className="label">Steps</span>
      {steps.map((step, index) => (
        <Step
          key={index}
          onChange={more => change(index, more)}
          onNext={() => add(index + 1)}
          onRemove={() => remove(index)}
          step={step}
        />
      ))}
      <button className="link" onClick={() => add(steps.length)} type="button">
        Add a step
      </button>
    </div>
  )
}

function Step({ step, onChange, onNext, onRemove }) {
  const goOn = event => {
    if (isEnter(event)) {
      event.preventDefault()
      onNext()
    }
    if (event.key === 'Backspace' && !step.text) {
      event.preventDefault()
      onRemove()
    }
  }
  return (
    <div className="step">
      <input
        aria-label={`Done: ${step.text}`}
        checked={!!step.done}
        onChange={event => onChange({ done: event.target.checked })}
        type="checkbox"
      />
      <Input
        aria-label="Step"
        onChange={event => onChange({ text: event.target.value })}
        onKeyDown={goOn}
        type="text"
        value={step.text}
      />
      <Button icon="close" label="Take this step away" onClick={onRemove} />
    </div>
  )
}

function Subtasks({ draft, onOpen }) {
  const { newSubtask, row, values } = draft
  const addWithEnter = event => {
    if (isEnter(event) && newSubtask.isWritten) {
      event.preventDefault()
      event.stopPropagation()
      newSubtask.add(values.list_id)
    }
  }

  return (
    <div className="steps">
      <span className="label">Subtasks</span>
      {row.children.map(subtask => (
        <button className={`sub ${subtask.state}`} key={subtask.id} onClick={() => onOpen(subtask.id)} type="button">
          <Icon name={subtask.state === 'open' ? 'right' : 'check'} size={13} />
          {subtask.title}
          {subtask.start && <small>{dayShort(subtask.start)}</small>}
        </button>
      ))}
      <Input
        aria-label="New subtask"
        onChange={event => newSubtask.write(event.target.value)}
        onKeyDown={addWithEnter}
        placeholder="New subtask, then Enter"
        value={newSubtask.title}
      />
    </div>
  )
}
