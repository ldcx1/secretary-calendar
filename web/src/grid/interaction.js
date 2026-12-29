// The calendar library measures at the start of a pull and knows only one kind of pixels and one kind of row. Two things
// are different here, for all pulls, also for the ones from the panel at the side:
// - Hermes can draw the page larger or smaller: ui/box.js.
// - The row for the things of a whole day stands still while the hours scroll below it.
// These parts of the library are not public, so package.json has its exact version.
import interaction from 'fullcalendar/interaction'
import { placeOf, zoomOf } from '../ui/box.js'

const changed = new WeakSet()
const changeOnce = (part, change) => {
  if (!changed.has(part)) {
    changed.add(part)
    Object.assign(part, change(part))
  }
}

const sum = numbers => numbers.reduce((all, number) => all + number, 0)

const followScroll = tracker => {
  const { el, origRect, scrollCaches } = tracker
  const zoom = zoomOf(el)
  const standsStill = !!el.closest('.below > [role=row]')
  const moved = scrolledOf => sum(scrollCaches.map(scrolledOf)) * zoom
  tracker.computeLeft = () => origRect.left + moved(cache => cache.origScrollLeft - cache.getScrollLeft())
  tracker.computeTop = () =>
    origRect.top + (standsStill ? 0 : moved(cache => cache.origScrollTop - cache.getScrollTop()))
}

const measuringHits = ({ prepareHits }) => ({
  prepareHits() {
    prepareHits.call(this)
    Object.values(this.offsetTrackers).forEach(followScroll)
  },
})

const timesOf = (box, factor) => Object.fromEntries(Object.entries(box).map(([side, at]) => [side, at * factor]))

const answeringWithZoom = el => component => {
  const { queryHit } = component
  return {
    queryHit(isRtl, ...pixels) {
      const zoom = zoomOf(el)
      const hit = queryHit.call(component, isRtl, ...pixels.map(number => number / zoom))
      return hit && { ...hit, rect: timesOf(hit.rect, zoom) }
    },
  }
}

// The picture of the thing that goes with the hand.
const followingWithZoom = ({ start, handleMove }) => ({
  start(source, x, y) {
    this.zoom = zoomOf(source)
    this.parentNode = source.closest('.wd') // Outside of the page it would have none of its colours.
    start.call(this, source, x / this.zoom, y / this.zoom)
    this.sourceElRect = placeOf(source, this.zoom)
    if (this.zoom !== 1) {
      this.revertDuration = 0 // Its way back would end at another place.
    }
  },
  handleMove(x, y) {
    handleMove.call(this, x / this.zoom, y / this.zoom)
  },
})

const change = Interaction =>
  class extends Interaction {
    constructor(settings) {
      super(settings)
      changeOnce(Object.getPrototypeOf(this.hitDragging), measuringHits)
      changeOnce(Object.getPrototypeOf(this.dragging.mirror), followingWithZoom)
      changeOnce(settings.component, answeringWithZoom(settings.el))
    }
  }

export default { ...interaction, componentInteractions: interaction.componentInteractions.map(change) }
