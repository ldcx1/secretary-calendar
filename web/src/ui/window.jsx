import { useLayoutEffect, useRef, useState } from 'react'
import { Button } from './button.jsx'
import { useFocusInside } from './focus-inside.js'
import { followSizes, placeBeside } from './place.js'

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
const usePlaceBeside = (ref, at, isSheet) => {
  const [place, setPlace] = useState(null)
  useLayoutEffect(() => {
    if (isSheet) {
      return undefined
    }
    let last = null
    const put = () => {
      last = placeBeside(ref.current, at, last)
      setPlace({ left: last.left, top: last.top })
    }
    put()
    return followSizes(ref.current, put)
  }, [at.x, at.y, at.w, at.h, isSheet])
  return place ?? OUT_OF_SIGHT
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
