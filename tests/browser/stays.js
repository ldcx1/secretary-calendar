// What the tests of the mode "Places" have in common.
import { expect } from '@playwright/test'
import { dayAfter } from './server.js'

export const JAN = '2027-01-'

const withNames = async (server, parts = []) => {
  const { places } = await server.state()
  return parts.map(([hour, id]) => `${hour} ${places.find(place => place.id === id)?.name ?? 'No place'}`)
}
export const partsOf = async (server, day) => {
  const { places } = await server.api('GET', `/range?from=${day}&to=${dayAfter(day)}`)
  return withNames(server, places[day]?.parts)
}
export const staysOf = async server => (await server.api('GET', '/places')).stays

export const openJanuary = async calendar => {
  await calendar.openPlaces()
  await calendar.view('Month')
  await calendar.button('Forward', { exact: true }).click()
  await expect(calendar.cell(`${JAN}31`)).toBeVisible()
  await calendar.settled()
}

/** The ground of a day in the month, below its things. */
export const groundOf = async (calendar, day) => {
  const { x, y, width, height } = await calendar.cell(day).boundingBox()
  return { x: x + width / 2, y: y + height - 9 }
}

export const sweepDays = async (calendar, first, last) =>
  calendar.pull(await groundOf(calendar, first), await groundOf(calendar, last))

/** A time at a place, made without the page. `more`: its hours, its days of the week, its name. */
export const beAt = async (server, name, first, last, more = {}) => {
  const { places } = await server.state()
  const place = places.find(known => known.name === name)?.id ?? null
  return server.api('PUT', '/stay', { place, first, last, ...more })
}

const overlaps = (one, two) =>
  one.x < two.x + two.width - 2 &&
  two.x < one.x + one.width - 2 &&
  one.y < two.y + two.height &&
  two.y < one.y + one.height

/** The words of the bars that lie on this day of the month. */
export const barsOn = async (calendar, day) => {
  const cell = await calendar.cell(day).boundingBox()
  const words = []
  for (const bar of await calendar.seen(calendar.grid.locator('.ev.stay')).all()) {
    if (overlaps(await bar.boundingBox(), cell)) {
      words.push(await bar.textContent())
    }
  }
  return words
}
