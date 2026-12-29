// The lanes beside the page are drawn, but nobody sees them: no key and no screen reader goes there, and a long list of
// a whole day there makes no room above the hours here.
import { placeOf, zoomOf } from '../ui/box.js'

const lanesArea = (box, scroller) => {
  const { left } = placeOf(scroller)
  const rail = parseFloat(box.style.getPropertyValue('--rail'))
  return { left: left + rail, right: left + scroller.clientWidth }
}

/** How much of an element you see from side to side, in pixels. */
const seenWidth = (box, scroller) => {
  const { left, right } = lanesArea(box, scroller)
  const zoom = zoomOf(box)
  return element => {
    const place = placeOf(element, zoom)
    return Math.min(place.right, right) - Math.max(place.left, left)
  }
}
const isSeen = width => width > 1

export const hideOthers = (box, scroller) => {
  const parts = [...box.querySelectorAll('.ln, .hd, .cl [role=listitem], .cl .more-link')]
  const widths = parts.map(seenWidth(box, scroller))
  parts.forEach((part, index) => {
    part.toggleAttribute('inert', !isSeen(widths[index]))
    if (part.querySelector(':scope > .long')) {
      part.style.setProperty('--seen', `${widths[index]}px`) // for its name: style/strip.css
    }
  })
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
  const widthOf = seenWidth(box, scroller)
  const allCells = [...(row?.querySelectorAll('.cl') ?? [])]
  const cells = allCells.filter(cell => isSeen(widthOf(cell)))
  if (!cells.length) {
    return 0
  }
  if (!allCells.every(isMeasured)) {
    // A long block can begin before the days that you see.
    return undefined
  }
  const before = heightOf(row)
  const height = Math.ceil(Math.max(...cells.map(contentOf)) + edgesOf(cells[0]))
  box.style.setProperty('--whole-days', `${height}px`)
  return height - before
}
