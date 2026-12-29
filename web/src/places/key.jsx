import { useApp } from '../app/context.js'
import { initialsOf } from './place-of-day.js'

// Where a day has only the colour and the letters of its places, this line says which place they are.
export function PlacesKey({ infoByDay }) {
  const { arrange, narrow, places, start } = useApp()
  const ids = new Set(Object.values(infoByDay).flatMap(({ parts }) => parts.map(([, id]) => id)))
  const shown = Object.entries(places).filter(([id, place]) => ids.has(id) && place.color)
  if (!start.settings.show.places || !shown.length) {
    return null
  }
  return (
    <ul aria-label="Places" className="places-key">
      {shown.map(([id, { color, name }]) => (
        <li key={id}>
          <b className={`pl c-${color}`}>{initialsOf(name)}</b> {name}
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
