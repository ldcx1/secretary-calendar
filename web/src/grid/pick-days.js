import { addDays } from '../time.js'

const daysFrom = (a, b) => {
  const [first, last] = a < b ? [a, b] : [b, a]
  const days = []
  for (let day = first; day <= last; day = addDays(day, 1)) {
    days.push(day)
  }
  return days
}

const isDay = text => /^\d{4}-\d\d-\d\d$/.test(text)
export const dayAt = (root, { clientX, clientY }) => {
  const cells = document.elementsFromPoint(clientX, clientY).map(node => node.closest?.('[data-date]'))
  const day = cells.find(cell => cell && root.contains(cell))?.dataset.date
  return day && isDay(day) ? day : null
}

export const markDays = (root, days) =>
  root
    .querySelectorAll('[data-date]')
    .forEach(cell => cell.classList.toggle('picked', days.includes(cell.dataset.date)))

/** Follow a mouse from this day over others. `onEnd` gets these days. For one day alone there is no call. */
export const followDays = (first, root, onEnd) => {
  let last = first
  const pull = moved => {
    const day = moved.pointerType === 'touch' ? null : dayAt(root, moved)
    if (day && day !== last) {
      last = day
      markDays(root, last === first ? [] : daysFrom(first, last))
    }
  }
  const letGo = () => {
    removeEventListener('pointermove', pull)
    removeEventListener('pointerup', letGo)
    removeEventListener('pointercancel', letGo)
    markDays(root, [])
    if (last !== first) {
      onEnd(daysFrom(first, last))
    }
  }
  addEventListener('pointermove', pull)
  addEventListener('pointerup', letGo)
  addEventListener('pointercancel', letGo)
}

export const pickDays = (button, root, onDays) => {
  const first = button.dataset.day
  let wasPulled = false

  // The calendar library would begin a pull of its own.
  button.addEventListener('mousedown', event => event.stopPropagation())
  button.addEventListener('touchstart', event => event.stopPropagation(), { passive: true })

  button.addEventListener('pointerdown', event => {
    if (event.button) {
      return
    }
    wasPulled = false
    followDays(first, root, days => {
      wasPulled = true
      onDays(days, button)
    })
  })
  button.addEventListener('click', event => {
    event.stopPropagation()
    if (wasPulled) {
      wasPulled = false
      return
    }
    onDays([first], button)
  })
  return button
}
