// A list at its button lies above all windows, so none of them cuts it off.
import { useLayoutEffect, useRef } from 'react'
import { followSizes, putAtButton } from './place.js'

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
    const stopFollowing = followSizes(list, put)
    addEventListener('scroll', putAfterScroll, true)
    return () => {
      stopFollowing()
      removeEventListener('scroll', putAfterScroll, true)
    }
  }, [])
  return (
    <span popover="manual" ref={ref} {...rest}>
      {children}
    </span>
  )
}
