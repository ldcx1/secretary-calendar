import { useApp } from '../app/context.js'
import { Before } from '../picker/before-field.jsx'
import { Field, TextField } from '../ui/field.jsx'
import { Icon } from '../ui/icon.jsx'
import { Repeat } from './repeat.jsx'
import { SpecialProperties } from './special-fields.jsx'

export const Properties = ({ draft }) => (
  <div className="set">
    <ListField draft={draft} />
    {draft.isSpecial ? <SpecialProperties draft={draft} /> : <EntryProperties draft={draft} />}
  </div>
)

function ListField({ draft: { change, values } }) {
  const { start } = useApp()
  const list = start.lists.find(l => l.id === values.list_id)
  const choices = start.lists.filter(l => !l.archived || l === list)
  return (
    <Field label="List">
      <span className="val">
        <i className={`dot c-${list?.color}`} />
        <select
          aria-label="List"
          onChange={event => change({ list_id: event.target.value, section_id: null })}
          value={values.list_id}
        >
          {choices.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </span>
    </Field>
  )
}

const EntryProperties = ({ draft }) => (
  <>
    <SectionField draft={draft} />
    <PriorityField draft={draft} />
    <Repeat day={draft.values.day} onChange={rrule => draft.change({ rrule })} value={draft.values.rrule} />
    {draft.showsMore ? <MoreProperties draft={draft} /> : <MoreButton onClick={draft.showMore} />}
  </>
)

function SectionField({ draft: { change, values } }) {
  const { start } = useApp()
  const sections = start.sections.filter(section => section.list_id === values.list_id)
  if (!sections.length) {
    return null
  }
  return (
    <Field label="Section">
      <select
        aria-label="Section"
        onChange={event => change({ section_id: event.target.value || null })}
        value={values.section_id || ''}
      >
        <option value="">None</option>
        {sections.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </Field>
  )
}

const PriorityField = ({ draft: { change, values } }) => (
  <Field label="Priority">
    <select
      aria-label="Priority"
      onChange={event => change({ priority: Number(event.target.value) })}
      value={values.priority}
    >
      <option value="0">None</option>
      <option value="1">Low</option>
      <option value="3">Medium</option>
      <option value="5">High</option>
    </select>
  </Field>
)

const MoreButton = ({ onClick }) => (
  <button className="row" onClick={onClick} type="button">
    <span>Note, steps, tags, reminder</span>
    <Icon name="down" size={15} />
  </button>
)

const readTags = text =>
  text
    .split(/[,\s]+/)
    .map(word => word.replace(/^#/, ''))
    .filter(Boolean)

const MoreProperties = ({ draft: { change, values } }) => (
  <>
    <Before label="Reminder" onChange={remind => change({ remind })} usual value={values.remind ?? null} />
    <PlaceField onChange={place_id => change({ place_id })} value={values.place_id} />
    <Field label="Tags">
      <TextField
        onChange={tags => change({ tags })}
        placeholder="shop, phone"
        valueOf={readTags}
        textOf={tags => tags.join(', ')}
        value={values.tags}
      />
    </Field>
  </>
)

function PlaceField({ value, onChange }) {
  const { places, start } = useApp()
  if (!start.places.length) {
    return null
  }
  return (
    <Field label="Only possible at">
      <select onChange={event => onChange(event.target.value || null)} value={value || ''}>
        <option value="">Any place</option>
        {start.places.map(({ id }) => (
          <option key={id} value={id}>
            {places[id].name}
          </option>
        ))}
      </select>
    </Field>
  )
}
