import { useApp } from '../app/context.js'
import { Button } from '../ui/button.jsx'
import { PlaceChips } from './chips.jsx'

/** Your places among the things without a time: pull one onto a day or an hour, as a task. */
export function PlacesOfSide() {
  const { arrange, start } = useApp()
  if (!start.places.length) {
    return null
  }
  return (
    <section aria-label="Places">
      <h3>
        Places <Button icon="edit" label="Change places" onClick={() => arrange()} />
      </h3>
      <PlaceChips />
    </section>
  )
}
