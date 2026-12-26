import { useRef } from 'react'
import { useApp } from '../app/context.js'
import { useOpenLists } from './open-lists.js'
import { readLength, readTime } from './typed-time.js'
import { useTyped } from './typed.js'

const MORNING = '09:00'

const readUpTo = max => text => {
  const minutes = readLength(text)
  return minutes && Math.min(max, minutes)
}

export const useTimeValue = ({
  value,
  onChange,
  isTime,
  isTouch,
  openAt,
  max,
  opensWithFocus,
  disabled,
  onEnter,
  onOpen,
  input,
  lists,
}) => {
  const { start } = useApp()
  const first = openAt ?? (isTime ? MORNING : start.settings.length)
  const valueOfOpening = useRef(null)
  const typed = useTyped({ value, onChange, read: isTime ? readTime : readUpTo(max) })
  const panel = useOpenLists({ input, lists, isTouch, onOpen })

  const openLists = () => {
    if (panel.isOpen || disabled) {
      return
    }
    typed.setWrong(null)
    panel.open()
    const countsAtOnce = (isTouch || opensWithFocus) && !value
    valueOfOpening.current = countsAtOnce ? first : null
    if (countsAtOnce) {
      onChange(first)
    }
  }
  const backToField = options => {
    input.current.focus(options)
    panel.close()
  }
  const pick = picked => {
    typed.clear()
    onChange(isTime ? picked : Math.max(1, Math.min(max, picked)))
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
  return { typed, panel, first, openLists, backToField, pick, leave, takeBack, accept }
}

const isPlainEnter = e => e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.repeat

export const keysOf = (field, { input, lists, onKeyDown }) => {
  const goToLists = () => {
    if (field.panel.isOpen) {
      lists.current.querySelector('.wheel').focus()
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
