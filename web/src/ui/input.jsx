// The fields that a person writes in. The element has no `value`: WebKit can draw the page between a new letter and its
// event "input", and React would then write the old text over the letter.
import { useLayoutEffect, useRef } from 'react'

const useText = (text, givenRef) => {
  const ownRef = useRef(null)
  const elementRef = givenRef || ownRef
  useLayoutEffect(() => {
    if (elementRef.current.value !== text) {
      elementRef.current.value = text
    }
  }, [text])
  return elementRef
}

export const Input = ({ value, elementRef, ...rest }) => <input {...rest} ref={useText(String(value), elementRef)} />

export const TextArea = ({ value, elementRef, ...rest }) => <textarea {...rest} ref={useText(value, elementRef)} />
