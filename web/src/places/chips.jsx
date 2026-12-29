import { Draggable } from 'fullcalendar/interaction'
import { useEffect, useRef, useState } from 'react'
import { useApp } from '../app/context.js'
import { newId, put } from '../door.js'
import { Button } from '../ui/button.jsx'
import { isEnter } from '../ui/enter.js'
import { Input } from '../ui/input.jsx'
import { USUAL_MINUTES } from './arranging.js'
import { freeColor, LONGEST_NAME } from './normal-week.jsx'
import { AWAY } from './stay-words.js'

const FINGER_HOLDS_FOR = 350 // milliseconds, as in grid/options.js

// The calendar library brings a place to a day or an hour. The year has no part of the library: see agenda/year.jsx.
const usePlaceSource = box => {
  const root = useRef(null)
  useEffect(() => {
    root.current = box.current
    const source = new Draggable(root.current, {
      itemSelector: '[data-place]',
      appendTo: root.current.closest('.wd'),
      minDistance: 5,
      longPressDelay: FINGER_HOLDS_FOR,
      eventData: node => {
        const { id, name, color } = JSON.parse(node.dataset.place)
        const extendedProps = { place: id, color }
        return { title: name, duration: { minutes: USUAL_MINUTES }, create: true, extendedProps }
      },
    })
    return () => source.destroy()
  }, [])
}

function NewPlace({ onMade, onClose }) {
  const { act, start } = useApp()
  const [name, setName] = useState('')
  const make = async () => {
    const id = newId()
    const color = freeColor(start.colors, start.places)
    if (name.trim() && (await act(() => put('/simple/place', { new_id: id, name, color })))) {
      onMade(id)
    }
    onClose()
  }
  const onKeyDown = e => {
    if (isEnter(e)) {
      make()
    } else if (e.key === 'Escape') {
      e.stopPropagation()
      onClose()
    }
  }
  return (
    <Input
      aria-label="Name of the new place"
      autoFocus
      className="new-place"
      maxLength={LONGEST_NAME}
      onBlur={make}
      onChange={e => setName(e.target.value)}
      onKeyDown={onKeyDown}
      placeholder="Name"
      value={name}
    />
  )
}

export function PlaceChips() {
  const { arrange, arranging, start } = useApp()
  const [isNew, setNew] = useState(false)
  const box = useRef(null)
  usePlaceSource(box)
  const take = id => (arranging ? arranging.take(id) : arrange({ brush: { place: id } }))
  const held = arranging?.brush
  return (
    <div aria-label="Take a place" className="place-chips" ref={box} role="group">
      {[...start.places, { id: null, name: AWAY, color: 'gray' }].map(({ id, name, color }) => (
        <button
          aria-pressed={!!held && held.place === id}
          className={id ? `place chip c-${color}` : 'place chip nowhere'}
          data-place={JSON.stringify({ id, name, color })}
          key={id || 'none'}
          onClick={() => take(id)}
          type="button"
        >
          {id && <i className="swatch" />}
          {name}
        </button>
      ))}
      {isNew ? (
        <NewPlace onClose={() => setNew(false)} onMade={take} />
      ) : (
        <Button icon="plus" label="New place" onClick={() => setNew(true)} />
      )}
    </div>
  )
}
