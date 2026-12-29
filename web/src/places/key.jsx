import { useApp } from '../app/context.js'
import { initialsOf } from './place-of-day.js'

// Where a day has only the colour of its places, or their letters too, this line says which place they are.
export function PlacesKey({ infoByDay, withLetters = true }) {
  const { arrange, narrow, places, start } = useApp()
  const ids = new Set(Object.values(infoByDay).flatMap(({ parts }) => parts.map(([, id]) => id)))
  const shown = Object.entries(places).filter(([id, place]) => ids.has(id) && place.color)
  const away = new Set(Object.values(infoByDay).flatMap(info => info.away || []))
  const rows = [...shown.map(([, place]) => place), ...[...away].map(name => ({ name, color: 'gray' }))]
  if (!start.settings.show.places || !rows.length) {
    return null
  }
  return (
    <ul aria-label="Places" className="places-key">
      {rows.map(({ color, name }) => (
        <li key={`${color} ${name}`}>
          {withLetters ? <b className={`pl c-${color}`}>{initialsOf(name)}</b> : <i className={`swatch c-${color}`} />}
          {name}
        </li>
      ))}
      {narrow && (
        <li>
          <button className="link" onClick={() => arrange()} type="button">
            Change
          </button>
        </li>
      )}
    </ul>
  )
}
