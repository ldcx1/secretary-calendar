import { useApp } from '../app/context.js'
import { AWAY } from './stay-words.js'

/** One of the places, or none, in one line. `nowhere`: the word for none. */
export function PlaceSelect({ label, className, value, onChange, nowhere = AWAY }) {
  const { start } = useApp()
  return (
    <select
      aria-label={label}
      className={className}
      onChange={e => onChange(e.target.value || null)}
      value={value || ''}
    >
      {start.places.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
      <option value="">{nowhere}</option>
    </select>
  )
}
