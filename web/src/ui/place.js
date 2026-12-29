// The place of all that opens over the page: menus, lists of colours, cards. It stands at what it belongs to, and always
// inside the part of the page that you see.
import { gapOf, placeOf, visiblePart } from './box.js'

const SPACE_BESIDE = 8
const SPACE_BELOW = 6
const SPACE_OF_A_LIST = 7
const LOWEST_LIST = 80

const between = (low, value, high) => Math.max(low, Math.min(value, high))

const roomFor = element => {
  const page = element.closest('.wd')
  const gap = gapOf(element)
  const seen = visiblePart(page)
  // With two fingers you can look at a part that is narrower than a list.
  const isRoomInSight = seen.right - seen.left >= element.offsetWidth + 2 * gap
  const { left, top, right, bottom } = isRoomInSight ? seen : placeOf(page)
  return { left: left + gap, top: top + gap, right: right - gap, bottom: bottom - gap }
}

/** A list is below its button, or above it where there is more room, and it scrolls when it is still too high. */
export const putAtButton = (list, { alignsRight, belowElement }) => {
  const button = placeOf(list.parentElement)
  const { bottom } = belowElement ? placeOf(list.closest(belowElement)) : button
  const { scrollTop } = list

  list.style.maxHeight = '' // Without a limit it shows how high it wants to be.
  const { offsetHeight: height, offsetWidth: width } = list
  const room = roomFor(list)
  const roomBelow = room.bottom - bottom - SPACE_OF_A_LIST
  const roomAbove = button.top - SPACE_OF_A_LIST - room.top
  const opensBelow = height <= roomBelow || roomBelow >= roomAbove
  const most = Math.max(LOWEST_LIST, opensBelow ? roomBelow : roomAbove)
  const wishedTop = opensBelow ? bottom + SPACE_OF_A_LIST : button.top - SPACE_OF_A_LIST - Math.min(height, most)
  const wishedLeft = alignsRight ? button.right - width : button.left

  list.style.maxHeight = `${most}px`
  list.style.top = `${between(room.top, wishedTop, room.bottom - Math.min(height, most))}px`
  list.style.left = `${between(room.left, wishedLeft, room.right - width)}px`
  list.scrollTop = scrollTop
}

const beside = (at, card, room) => {
  const right = at.x + at.w + SPACE_BESIDE
  if (right >= room.left && right + card.width <= room.right) {
    return { left: right, top: at.y }
  }
  const left = at.x - card.width - SPACE_BESIDE
  if (left >= room.left) {
    return { left, top: at.y }
  }
  const below = at.y + at.h + SPACE_BELOW
  const isRoomBelow = below + card.height <= room.bottom
  return { left: at.x, top: isRoomBelow ? below : at.y - card.height - SPACE_BELOW }
}

/**
 * A card is beside its block. `at` is the box of the block on the page, and so is the place that this returns.
 * `before` is the place that the card has: a card that grows goes up when it must, and it comes down again only when the
 * page has a new size.
 */
export const placeBeside = (card, at, before) => {
  const page = placeOf(card.closest('.wd'))
  const seen = roomFor(card)
  const room = {
    left: seen.left - page.left,
    top: seen.top - page.top,
    right: seen.right - page.left,
    bottom: seen.bottom - page.top,
  }
  const size = { width: card.offsetWidth, height: card.offsetHeight }
  const wish = beside(at, size, room)
  const roomIs = Object.values(room).join()
  const wishedTop = before?.room === roomIs ? before.top : wish.top
  return {
    left: between(room.left, wish.left, room.right - size.width),
    top: between(room.top, wishedTop, room.bottom - size.height),
    room: roomIs,
  }
}

/** `put` runs again when the page, the window, the part that you see or the element itself gets another size. */
export const followSizes = (element, put) => {
  const screen = window.visualViewport
  const isZoomedByFingers = () => screen.scale > 1.01
  // Two fingers that zoom or move the view do not pull the list along.
  const putInView = () => isZoomedByFingers() || put()
  const watch = new ResizeObserver(put)
  watch.observe(element)
  watch.observe(element.closest('.wd'))
  addEventListener('resize', put)
  screen?.addEventListener('resize', putInView)
  return () => {
    watch.disconnect()
    removeEventListener('resize', put)
    screen?.removeEventListener('resize', putInView)
  }
}
