import { useRef, useState } from 'react'
import { useApp } from '../app/context.js'
import { useAnswer } from '../app/use-answer.js'
import { get, newId, put } from '../door.js'
import { Button } from '../ui/button.jsx'
import { Input } from '../ui/input.jsx'
import { freeColor } from './normal-week.jsx'
import { alwaysText, daysText, EACH_DAY, hoursText, nameOfPlace, weekdayWords } from './stay-words.js'

const PAUSE = 180 // milliseconds after a letter

const wordsOf = (found, places) => {
  const { always, first, hours, last, new_place: newPlace, place, weekdays } = found
  const name = newPlace ? `${newPlace} (a new place)` : nameOfPlace(places, place)
  if (always) {
    const nameWithHours = hours ? `${name} ${hoursText(hours)}` : name
    return alwaysText({ name: nameWithHours, weekdays: weekdays || EACH_DAY, first })
  }
  const when = [daysText(first, last), hours && hoursText(hours), weekdays && first !== last && weekdayWords(weekdays)]
  return `${name}: ${when.filter(Boolean).join(', ')}`
}

/** "Home 3 to 17 January". The server reads the words (core/quick_places.py), and says what it did not understand. */
export function TypedPlace() {
  const { act, arranging, places, say, setDay, start } = useApp()
  const [text, setText] = useState('')
  const isAdding = useRef(false)
  const read = words => get('/places/words', { text: words })
  const found = useAnswer(() => read(text), text, PAUSE)
  const isAnswer = !!text.trim() && !!found

  const placeOf = async ({ new_place: name, place }) => {
    const id = name ? newId() : place
    const color = freeColor(start.colors, start.places)
    const isThere = !name || (await act(() => put('/simple/place', { new_id: id, name, color })))
    return isThere ? { id } : null
  }
  const make = async understood => {
    const place = await placeOf(understood)
    if (!place) {
      return
    }
    const { always, first, hours, last, new_place: newPlace, weekdays } = understood
    const beThere = always ? arranging.beAlwaysAt : arranging.beAt
    if (await beThere(place.id, { first, last, hours, weekdays }, newPlace || undefined)) {
      setText('')
      setDay(first)
    }
  }
  /** Enter comes before the answer for the last letters is there, so it asks for these words itself. */
  const add = async e => {
    e.preventDefault()
    if (!text.trim() || isAdding.current) {
      return
    }
    isAdding.current = true
    try {
      const understood = await read(text)
      if (!understood.problem) {
        await make(understood)
      }
    } catch (error) {
      say(error.message, { isError: true })
    } finally {
      isAdding.current = false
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
        {isAnswer && !found.problem && <Button icon="plus" kind="main" label="Add" type="submit" />}
      </div>
      {isAnswer && (
        <p aria-live="polite" className="quiet">
          {found.problem || wordsOf(found, places)}
        </p>
      )}
    </form>
  )
}
