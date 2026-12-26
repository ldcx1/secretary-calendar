import { useEffect, useId, useLayoutEffect, useRef } from 'react'

const REST = 140 // milliseconds without a scroll: the wheel stands still
const TIME_FOR_TWO_DIGITS = 900
const ONE_NOTCH = 40 // pixels

const wantsLessMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const linesOf = count => [...Array(count).keys()]

// A scroll of the person chooses a line. A scroll that the list makes itself, to show a new value, does not.
const useScroll = (box, { at, count, pick }) => {
  const wheel = useRef({ target: null, isByHand: false, timer: 0 }).current
  wheel.at = at
  wheel.pick = pick

  const heightOfLine = () => box.current.firstElementChild.offsetHeight
  const lineInTheMiddle = () => {
    const line = Math.round(box.current.scrollTop / heightOfLine())
    return Math.max(0, Math.min(count - 1, line))
  }
  const isAt = top => Math.abs(box.current.scrollTop - top) < 1
  const showChosen = behavior => {
    const top = wheel.at * heightOfLine()
    if (!isAt(top)) {
      wheel.target = top
      box.current.scrollTo({ top, behavior: wantsLessMotion() ? 'instant' : behavior })
    }
  }
  const letGo = () => {
    wheel.target = null
  }

  useLayoutEffect(() => showChosen('instant'), [])
  useEffect(() => {
    if (!wheel.isByHand && lineInTheMiddle() !== at) {
      showChosen('smooth')
    }
  }, [at])
  useEffect(() => {
    const element = box.current
    // One notch of a mouse is one line. The small steps of a touchpad scroll as usual.
    const onWheel = e => {
      const isNotch = e.deltaMode || Math.abs(e.deltaY) >= ONE_NOTCH
      if (isNotch) {
        e.preventDefault()
        wheel.pick(wheel.at + Math.sign(e.deltaY))
      } else {
        letGo()
      }
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      clearTimeout(wheel.timer)
      element.removeEventListener('wheel', onWheel)
    }
  }, [])

  const rest = () => {
    wheel.isByHand = false
    letGo()
    if (box.current && lineInTheMiddle() !== wheel.at) {
      showChosen('smooth')
    }
  }
  const onScroll = () => {
    clearTimeout(wheel.timer)
    wheel.timer = setTimeout(rest, REST)
    if (wheel.target !== null) {
      if (isAt(wheel.target)) {
        letGo()
      }
      return
    }
    wheel.isByHand = true
    const line = lineInTheMiddle()
    if (line !== wheel.at) {
      wheel.at = line
      wheel.pick(line)
    }
  }
  return { onScroll, onPointerDown: letGo }
}

// Two digits one after the other are one number. "a" and "p" choose the half of the day.
const useTyping = ({ count, textOf, pick }) => {
  const typed = useRef({ keys: '', timer: 0 }).current
  const lineOf = keys => {
    const isNumber = /\d/.test(keys)
    const isSame = line => (isNumber ? +textOf(line) === +keys : textOf(line)[0] === keys.toLowerCase())
    return linesOf(count).find(isSame)
  }
  return key => {
    typed.keys = (typed.keys + key).slice(-2)
    clearTimeout(typed.timer)
    typed.timer = setTimeout(() => {
      typed.keys = ''
    }, TIME_FOR_TWO_DIGITS)
    const line = lineOf(typed.keys) ?? lineOf(key)
    if (line !== undefined) {
      pick(line)
    }
  }
}

const focusBeside = (wheel, side) => {
  const all = [...wheel.closest('.wheels').querySelectorAll('.wheel')]
  all[all.indexOf(wheel) + side]?.focus()
}

export function Wheel({ name, count, at, textOf, onPick, onClicked }) {
  const box = useRef(null)
  const id = useId()
  const pick = line => onPick(Math.max(0, Math.min(count - 1, line)))
  const scroll = useScroll(box, { at, count, pick })
  const type = useTyping({ count, textOf, pick })

  const onKey = e => {
    if (e.ctrlKey || e.metaKey || e.altKey) {
      return
    }
    const step = { ArrowUp: -1, ArrowDown: 1, PageUp: -10, PageDown: 10, Home: -count, End: count }[e.key]
    const side = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (step) {
      pick(at + step)
    } else if (side) {
      focusBeside(box.current, side)
    } else if (/^[0-9ap]$/i.test(e.key)) {
      type(e.key)
    } else {
      return
    }
    e.preventDefault()
    e.stopPropagation()
  }
  const choose = line => {
    pick(line)
    onClicked?.()
  }

  return (
    <div
      aria-activedescendant={`${id}-${at}`}
      aria-label={name}
      className="wheel"
      onKeyDown={onKey}
      ref={box}
      role="listbox"
      tabIndex={0}
      {...scroll}
    >
      {linesOf(count).map(line => (
        <div
          aria-selected={line === at}
          className={line === at ? 'on' : ''}
          id={`${id}-${line}`}
          key={line}
          onClick={() => choose(line)}
          role="option"
        >
          {textOf(line)}
        </div>
      ))}
    </div>
  )
}
