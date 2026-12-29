import { useApp } from '../app/context.js'

/** One of the places, or none, in one line. */
export function PlaceSelect({ label, className, value, onChange }) {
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
      <option value="">No place</option>
    </select>
  )
}
