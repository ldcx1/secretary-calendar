import { useEffect, useRef, useState } from 'react'
import { Float } from './float.jsx'
import { Icon } from './icon.jsx'

const ITEMS = '[role=menuitem]'

function MenuItem({ item, onClose }) {
  const choose = () => {
    onClose()
    item.do()
  }
  return (
    <button className={item.kind || ''} disabled={item.off} onClick={choose} role="menuitem" type="button">
      {item.icon && <Icon name={item.icon} size={16} />}
      <span>{item.text}</span>
      {item.key && <kbd>{item.key}</kbd>}
    </button>
  )
}

// items: {text, do, icon, key, kind, off}, '-' for a line, or a false value for nothing.
export const Menu = ({ label, icon = 'more', items, kind = '', start, children }) => {
  const [isOpen, setOpen] = useState(false)
  const ref = useRef(null)
  const close = () => setOpen(false)

  useEffect(() => {
    if (!isOpen) {
      return undefined
    }
    const closeWhenOutside = e => {
      if (!ref.current?.contains(e.target)) {
        close()
      }
    }
    document.addEventListener('pointerdown', closeWhenOutside)
    ref.current.querySelector(ITEMS)?.focus()
    return () => document.removeEventListener('pointerdown', closeWhenOutside)
  }, [isOpen])

  const onKey = e => {
    if (!isOpen) {
      return
    }
    if (e.key === 'Escape') {
      e.stopPropagation()
      close()
      ref.current.querySelector('button').focus()
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (step) {
      e.preventDefault()
      const all = [...ref.current.querySelectorAll(ITEMS)]
      const next = all.indexOf(document.activeElement) + step
      all.at(next % all.length).focus()
    }
  }

  return (
    <span className="menu" onKeyDown={onKey} ref={ref}>
      <button
        aria-expanded={isOpen}
        aria-haspopup="menu"
        aria-label={children ? undefined : label}
        className={`b ${kind} ${children ? '' : 'only'}`}
        onClick={() => setOpen(!isOpen)}
        title={label}
        type="button"
      >
        {children || <Icon name={icon} />}
      </button>
      {isOpen && (
        <Float className="list" alignsRight={!start} role="menu">
          {items
            .filter(Boolean)
            .map((item, n) =>
              item === '-' ? <hr key={`line ${n}`} /> : <MenuItem item={item} key={item.text} onClose={close} />,
            )}
        </Float>
      )}
    </span>
  )
}
