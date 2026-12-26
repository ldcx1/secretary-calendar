// A list at its button lies above all windows, so none of them cuts it off.
import { useLayoutEffect, useRef } from 'react'
import { gapOf } from './box.js'

const SPACE = 7
const LOWEST_LIST = 80

const putAtButton = (list, { alignsRight, belowElement }) => {
  const gap = gapOf(list)
  const page = list.closest('.wd').getBoundingClientRect()
  const button = list.parentElement.getBoundingClientRect()
  const bottom = belowElement ? list.closest(belowElement).getBoundingClientRect().bottom : button.bottom
  const lowest = Math.min(page.bottom, innerHeight) - gap
  const highest = Math.max(page.top, 0) + gap

  list.style.maxHeight = '' // Without a limit it shows how high it wants to be.
  const height = list.offsetHeight
  const width = list.offsetWidth
  const roomBelow = lowest - bottom - SPACE
  const roomAbove = button.top - SPACE - highest
  const opensBelow = height <= roomBelow || roomBelow >= roomAbove

  const topAbove = Math.max(highest, button.top - SPACE - Math.min(height, roomAbove))
  const top = opensBelow ? bottom + SPACE : topAbove
  const wishedLeft = alignsRight ? button.right - width : button.left
  const left = Math.max(page.left + gap, Math.min(wishedLeft, page.right - gap - width))
  list.style.maxHeight = `${Math.max(LOWEST_LIST, opensBelow ? roomBelow : roomAbove)}px`
  list.style.top = `${top}px`
  list.style.left = `${left}px`
}

export const Float = ({ alignsRight, belowElement, children, ...rest }) => {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const list = ref.current
    list.showPopover?.()
    const put = () => putAtButton(list, { alignsRight, belowElement })
    const putAfterScroll = e => {
      const isInside = list.contains(e.target)
      if (!isInside) {
        put()
      }
    }
    put()
    addEventListener('scroll', putAfterScroll, true)
    addEventListener('resize', put)
    return () => {
      removeEventListener('scroll', putAfterScroll, true)
      removeEventListener('resize', put)
    }
  }, [])
  return (
    <span popover="manual" ref={ref} {...rest}>
      {children}
    </span>
  )
}
