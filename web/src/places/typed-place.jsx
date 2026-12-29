import { useState } from 'react'
import { useApp } from '../app/context.js'
import { useAnswer } from '../app/use-answer.js'
import { get, newId, put } from '../door.js'
import { Button } from '../ui/button.jsx'
import { Input } from '../ui/input.jsx'
import { freeColor } from './normal-week.jsx'
import { daysText, hoursText, nameOfPlace, weekdayWords } from './stay-words.js'

const PAUSE = 180 // milliseconds after a letter

const wordsOf = ({ first, last, hours, weekdays }) =>
  [daysText(first, last), hours && hoursText(hours), weekdays && first !== last && weekdayWords(weekdays)]
    .filter(Boolean)
    .join(', ')

const missingWords = ({ place, unknown, is_no_place: isNoPlace, first }) => {
  if (!first) {
    return 'When? For example: 3 to 17 January'
  }
  return !place && !unknown && !isNoPlace ? 'Where? Write the name of a place' : null
}

/** "Home 3 to 17 January". The server reads the words (core/quick_places.py), and says what it did not understand. */
export function TypedPlace() {
  const { act, arranging, places, setDay, start } = useApp()
  const [text, setText] = useState('')
  const found = useAnswer(() => get('/places/words', { text }), text, PAUSE)
  const isAnswer = !!text.trim() && !!found
  const missing = isAnswer && missingWords(found)
  const newName = isAnswer && !found.place && !found.is_no_place && found.unknown
  const canAdd = isAnswer && !missing

  const add = async e => {
    e.preventDefault()
    if (!canAdd) {
      return
    }
    let { place } = found
    if (newName) {
      place = newId()
      const color = freeColor(start.colors, start.places)
      if (!(await act(() => put('/simple/place', { new_id: place, name: newName, color })))) {
        return
      }
    }
    const { first, last, hours, weekdays } = found
    if (await arranging.beAt(place, { first, last, hours, weekdays }, newName || undefined)) {
      setText('')
      setDay(first)
    }
  }
  return (
    <form className="typed-place" onSubmit={add}>
      <div className="line">
        <Input
          aria-label="Write where and when"
          onChange={e => setText(e.target.value)}
          placeholder="Or write: home 3 to 17 January"
          value={text}
        />
        {canAdd && <Button icon="plus" kind="main" label="Add" type="submit" />}
      </div>
      {isAnswer && (
        <p aria-live="polite" className="quiet">
          {missing || `${newName ? `${newName} (a new place)` : nameOfPlace(places, found.place)}: ${wordsOf(found)}`}
        </p>
      )}
    </form>
  )
}
