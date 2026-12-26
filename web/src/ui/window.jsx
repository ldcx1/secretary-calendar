import { useLayoutEffect, useRef, useState } from 'react'
import { gapOf } from './box.js'
import { Button } from './button.jsx'
import { useFocusInside } from './focus-inside.js'

const whenOutside = onClose => e => {
  if (e.target === e.currentTarget) {
    onClose()
  }
}

export const Dialog = ({ title, onClose, children, foot, size = '' }) => {
  const ref = useRef(null)
  useFocusInside(ref, onClose)
  return (
    <div className="veil" onPointerDown={whenOutside(onClose)}>
      <div aria-label={title} aria-modal="true" className={`dialog ${size}`} ref={ref} role="dialog" tabIndex={-1}>
        <header>
          <h2>{title}</h2>
          <Button icon="close" label="Close" onClick={onClose} />
        </header>
        <div className="in">{children}</div>
        {foot && <footer>{foot}</footer>}
      </div>
    </div>
  )
}

const OUT_OF_SIGHT = { left: -9999, top: 0 }
const SPACE_BESIDE = 8
const SPACE_BELOW = 6

const between = (low, value, high) => Math.max(low, Math.min(value, high))

const placeBeside = (at, card, page, gap) => {
  const right = at.x + at.w + SPACE_BESIDE
  if (right >= gap && right + card.width <= page.width - gap) {
    return { left: right, top: at.y }
  }
  const left = at.x - card.width - SPACE_BESIDE
  if (left >= gap) {
    return { left, top: at.y }
  }
  const below = at.y + at.h + SPACE_BELOW
  const isRoomBelow = below + card.height <= page.height - gap
  return { left: at.x, top: isRoomBelow ? below : at.y - card.height - SPACE_BELOW }
}

const usePlaceBeside = (ref, at, isSheet) => {
  const [place, setPlace] = useState(OUT_OF_SIGHT)
  useLayoutEffect(() => {
    if (isSheet) {
      return undefined
    }
    const element = ref.current
    const parent = element.offsetParent
    const gap = gapOf(element)
    let top = 0
    let sizeBefore = ''
    const put = () => {
      const card = { width: element.offsetWidth, height: element.offsetHeight }
      const page = { width: parent.clientWidth, height: parent.clientHeight }
      const wish = placeBeside(at, card, page, gap)
      // A card that grows goes up when it must. It comes down again only when the page has a new size.
      const size = `${page.width} ${page.height}`
      const wishedTop = size === sizeBefore ? top : wish.top
      sizeBefore = size
      top = between(gap, wishedTop, page.height - card.height - gap)
      setPlace({ left: between(gap, wish.left, page.width - card.width - gap), top })
    }
    put()
    const watch = new ResizeObserver(put)
    watch.observe(element)
    watch.observe(parent)
    return () => watch.disconnect()
  }, [at.x, at.y, at.w, at.h, isSheet])
  return place
}

export const Popover = ({ at, onClose, children, label, narrow }) => {
  const ref = useRef(null)
  useFocusInside(ref, onClose)
  const place = usePlaceBeside(ref, at, narrow)
  return (
    <div className={`veil clear ${narrow ? 'low' : ''}`} onPointerDown={whenOutside(onClose)}>
      <div
        aria-label={label}
        className={narrow ? 'sheet' : 'pop'}
        ref={ref}
        role="dialog"
        style={narrow ? undefined : place}
        tabIndex={-1}
      >
        {children}
      </div>
    </div>
  )
}
