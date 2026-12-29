// A value that you write in a field, or choose from what opens below it: a time, a length or a day.
import { useRef } from 'react'
import { useOpenLists } from './open-lists.js'
import { useTyped } from './typed.js'

// `read` makes a value from a text, or null. `first` is the value that the lists show when there is none yet, and with
// `countsAtOnce` it is the value from then on.
export const useFieldValue = ({
  value,
  onChange,
  read,
  first,
  countsAtOnce,
  isTouch,
  disabled,
  onEnter,
  onOpen,
  input,
  lists,
}) => {
  const valueOfOpening = useRef(null)
  const typed = useTyped({ value, onChange, read })
  const panel = useOpenLists({ input, lists, isTouch, onOpen })

  const openLists = () => {
    if (panel.isOpen || disabled) {
      return
    }
    typed.setWrong(null)
    panel.open()
    const takesFirst = countsAtOnce && !value
    valueOfOpening.current = takesFirst ? first : null
    if (takesFirst) {
      onChange(first)
    }
  }
  const backToField = options => {
    input.current.focus(options)
    panel.close()
  }
  const pick = picked => {
    typed.clear()
    onChange(picked)
  }
  const leave = e => {
    if (!panel.contains(e.relatedTarget)) {
      typed.finish()
      panel.closeAfterPress()
    }
  }
  const takeBack = () => {
    const before = typed.valueBefore
    typed.clear()
    if (valueOfOpening.current && valueOfOpening.current === before) {
      onChange(null)
    } else {
      typed.change(before)
    }
    backToField()
  }
  const accept = e => {
    if (typed.isWrong) {
      e.preventDefault()
      typed.setWrong(typed.text)
      return
    }
    const chosen = typed.value ?? value ?? (panel.isOpen ? first : null)
    const next = typed.isEmptied ? null : chosen
    typed.clear()
    typed.change(next)
    if (panel.isOpen) {
      e.preventDefault()
      backToField()
    }
    if (onEnter && next !== null) {
      e.preventDefault()
      onEnter(next)
    }
  }
  return { typed, panel, openLists, backToField, pick, leave, takeBack, accept }
}

// On a button, Enter is a press of this button.
const isPlainEnter = e => e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.repeat && !e.target.closest('button')

export const keysOf = (field, { input, lists, onKeyDown }) => {
  const goToLists = () => {
    if (field.panel.isOpen) {
      lists.current.querySelector('.wheel, [role=gridcell][tabindex="0"]').focus()
    } else {
      field.openLists()
    }
  }
  return e => {
    const isInField = e.target === input.current
    if (e.key === 'Escape' && field.panel.isOpen) {
      e.preventDefault()
      e.stopPropagation()
      field.takeBack()
      return
    }
    if (isInField) {
      onKeyDown?.(e)
      if (e.defaultPrevented) {
        return
      }
    }
    if (isInField && e.key === 'ArrowDown') {
      e.preventDefault()
      goToLists()
    }
    if (isPlainEnter(e)) {
      field.accept(e)
    }
  }
}
