import { useApp } from '../app/context.js'
import { Button } from '../ui/button.jsx'
import { Icon } from '../ui/icon.jsx'
import { dayOfDone, FIELDS, placeWords, signOf, spanWords, stayWords, valueWords } from './words.js'

const DIFFS = { place: NewTime, add: NewTime, edit: NewFields, done: AllThatIsDone, order: NewOrder, stay: NewStay }

export function Change({ line, ownTime, isRefused, onOpen, onRefuse, onYes }) {
  const Diff = DIFFS[line.do]
  const sign = signOf(line)
  return (
    <li className={`c-${line.color || 'gray'} ${isRefused ? 'no' : ''}`}>
      <button className="what" onClick={onOpen} type="button">
        <b>
          {sign && <i className="new">{sign}</i>}
          {line.do === 'order' ? 'New order' : line.title}
        </b>
        {Diff && (
          <span className="diff">
            <Diff line={line} ownTime={ownTime} />
          </span>
        )}
        {line.why && <span className="why">{line.why}</span>}
        {line.warn && (
          <span className="why bad">
            <Icon name="bell" size={13} />
            {line.warn}
          </span>
        )}
      </button>
      <span className="answer">
        <Button icon="check" label={`Yes: ${line.title}`} onClick={onYes} />
        <Button
          aria-pressed={isRefused}
          icon="close"
          label={isRefused ? `Take it in again: ${line.title}` : `No: ${line.title}`}
          onClick={onRefuse}
        />
      </span>
    </li>
  )
}

const Lines = ({ texts }) =>
  texts.map((text, index) => (
    <span className="li" key={index}>
      {text}
    </span>
  ))

const NewValue = ({ name, before, children }) => (
  <span>
    <small>{name}</small>
    {before && <del>{before}</del>}
    <ins>{children}</ins>
  </span>
)

function NewTime({ line, ownTime }) {
  const { before, item, when } = line
  const { start, end } = ownTime || line
  const steps = item?.checklist || []
  return (
    <>
      {line.do === 'place' && before?.start && <del>{spanWords(before.start, before.end)}</del>}
      <ins>{when ? when[1] : spanWords(start, end)}</ins>
      {ownTime && <em>changed by you</em>}
      {item && <WhereItGoes line={line} />}
      {steps.length > 0 && (
        <NewValue name="Steps">
          <Lines texts={steps.map(step => step.text)} />
        </NewValue>
      )}
      {item?.note && <NewValue name="Note">{item.note}</NewValue>}
    </>
  )
}

function WhereItGoes({ line }) {
  const words = placeWords(line, useApp().start.lists)
  return words.length > 0 && <em>{words.join(' · ')}</em>
}

function NewStay({ line }) {
  const { before } = line
  const isSameTitle = before?.title === line.title
  return (
    <>
      {before && <del>{stayWords(isSameTitle ? { ...before, title: '' } : before)}</del>}
      <ins>{line.remove ? 'As in the normal week' : stayWords({ ...line, title: '' })}</ins>
    </>
  )
}

function AllThatIsDone({ line }) {
  const day = dayOfDone(line)
  return (
    <>
      {day && <ins>{spanWords(day)}</ins>}
      {line.below && (
        <NewValue name="Subtasks that are done too">
          <Lines texts={line.below.map(task => task.title)} />
        </NewValue>
      )}
    </>
  )
}

function NewFields({ line: { before, key: day, set, when } }) {
  const keys = Object.keys(FIELDS).filter(key => key in set)
  return (
    <>
      {when && (
        <NewValue before={when[0]} name="Day">
          {when[1]}
        </NewValue>
      )}
      {keys.map(key => (
        <NewField before={before[key]} key={key} name={key} value={set[key]} />
      ))}
      {day && <em>on all days of the repeat</em>}
    </>
  )
}

function NewField({ name, before, value }) {
  if (name === 'steps') {
    return (
      <NewValue name={FIELDS.steps}>
        <Lines texts={value} />
      </NewValue>
    )
  }
  const old = valueWords(name, before)
  return (
    <NewValue before={old === 'none' ? null : old} name={FIELDS[name]}>
      {valueWords(name, value)}
    </NewValue>
  )
}

function NewOrder({ line }) {
  const titles = line.titles.map((title, index) => `${index + 1}. ${title}`)
  const more = line.ids.length - titles.length
  return (
    <ins>
      <Lines texts={more > 0 ? [...titles, `and ${more} more`] : titles} />
    </ins>
  )
}
