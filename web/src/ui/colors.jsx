import { useState } from 'react'
import { useApp } from '../app/context.js'
import { Float } from './float.jsx'

export function Colors({ value, onChange, label = 'Colour' }) {
  const { start } = useApp()
  const [isOpen, setOpen] = useState(false)
  const closeWhenLeft = e => {
    if (!e.currentTarget.contains(e.relatedTarget)) {
      setOpen(false)
    }
  }
  const closeWithEscape = e => {
    if (e.key === 'Escape' && isOpen) {
      e.stopPropagation()
      setOpen(false)
    }
  }
  const choose = color => {
    onChange(color)
    setOpen(false)
  }
  return (
    <span className="colors" onBlur={closeWhenLeft} onKeyDown={closeWithEscape}>
      <button aria-expanded={isOpen} aria-label={`${label}: ${value}`} onClick={() => setOpen(!isOpen)} type="button">
        <i className={`swatch big c-${value}`} />
      </button>
      {isOpen && (
        <Float aria-label={label} role="radiogroup">
          {start.colors.map(color => (
            <button
              aria-checked={color === value}
              aria-label={color}
              key={color}
              onClick={() => choose(color)}
              role="radio"
              title={color}
              type="button"
            >
              <i className={`swatch big c-${color}`} />
            </button>
          ))}
        </Float>
      )}
    </span>
  )
}
