// The lanes beside the page are drawn, but nobody sees them: no key and no screen reader goes there, and a long list of
// a whole day there makes no room above the hours here.
import { placeOf, zoomOf } from '../ui/box.js'

const lanesArea = (box, scroller) => {
  const { left } = placeOf(scroller)
  const rail = parseFloat(box.style.getPropertyValue('--rail'))
  return { left: left + rail, right: left + scroller.clientWidth }
}

const isInside = ({ left, right }, zoom) => {
  return element => {
    const place = placeOf(element, zoom)
    return place.right > left + 1 && place.left < right - 1
  }
}

export const hideOthers = (box, scroller) => {
  const parts = [...box.querySelectorAll('.ln, .hd, .cl [role=listitem], .cl .more-link')]
  const isVisible = parts.map(isInside(lanesArea(box, scroller), zoomOf(box)))
  parts.forEach((part, index) => part.toggleAttribute('inert', !isVisible[index]))
}

const heightOf = element => placeOf(element).height
const sum = numbers => numbers.reduce((all, number) => all + number, 0)
const listOf = cell => cell.querySelector('.ci')
const contentOf = cell => sum([...listOf(cell).parentElement.children].map(heightOf))
const edgesOf = cell => sum([...cell.querySelectorAll(':scope > :is(.ct, .cb)')].map(heightOf))

// The library measures new blocks after it drew them. Until then they have no place.
const isMeasured = cell => [...listOf(cell).children].every(block => block.style.top !== '')

/**
 * The room for the things of a whole day is as high as the days need that you see. It returns how much higher the room
 * is, or nothing when the library has not measured the blocks yet.
 */
export const fitWholeDays = (box, scroller) => {
  const row = box.querySelector('.below > [role=row]')
  const cells = [...(row?.querySelectorAll('.cl') ?? [])].filter(isInside(lanesArea(box, scroller), zoomOf(box)))
  if (!cells.length) {
    return 0
  }
  if (!cells.every(isMeasured)) {
    return undefined
  }
  const before = heightOf(row)
  const height = Math.ceil(Math.max(...cells.map(contentOf)) + edgesOf(cells[0]))
  box.style.setProperty('--whole-days', `${height}px`)
  return height - before
}
