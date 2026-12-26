import { useState } from 'react'
import { Float } from '../ui/float.jsx'

const ALL_ICONS = '🎂🎁🎈🎉🥂💐❤️👶🎓🏆✈️🚆🏖️⛰️🏕️🎵🎭🎨📚⚽🏃🏠💰⏳⭐'
// Some of them are two characters: the sign, and U+FE0F, which asks for its picture.
const ICONS = ALL_ICONS.match(/\p{Emoji}\uFE0F?/gu)
const hasPicture = text => /\p{Extended_Pictographic}/u.test(text)

function IconList({ value, onChoose }) {
  const chooseOwn = e => {
    const text = e.target.value.trim()
    if (hasPicture(text)) {
      onChoose(text)
    }
  }
  return (
    <Float aria-label="Icon" role="group" belowElement=".head">
      {ICONS.map(icon => (
        <button aria-label={icon} aria-pressed={icon === value} key={icon} onClick={() => onChoose(icon)} type="button">
          <i className="em">{icon}</i>
        </button>
      ))}
      <input aria-label="Your own icon" maxLength={12} onChange={chooseOwn} placeholder="Another emoji" />
    </Float>
  )
}

export function IconField({ value, onChange }) {
  const [isOpen, setOpen] = useState(false)
  const choose = icon => {
    onChange(icon)
    setOpen(false)
  }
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
  return (
    <span className="icons" onBlur={closeWhenLeft} onKeyDown={closeWithEscape}>
      <button
        aria-expanded={isOpen}
        aria-label={`Icon: ${value}`}
        onClick={() => setOpen(!isOpen)}
        title="Icon"
        type="button"
      >
        <i className="em">{value}</i>
      </button>
      {isOpen && <IconList onChoose={choose} value={value} />}
    </span>
  )
}
